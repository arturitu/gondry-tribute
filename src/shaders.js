import * as THREE from 'three';

// Shared GLSL chroma key + green despill for JPEG-compressed #00FF00 plates
const CHROMA_DESPILL_GLSL = /* glsl */ `
  vec4 keyAndDespill(vec3 rgb, float threshLow, float threshHigh) {
    float maxRB = max(rgb.r, rgb.b);
    float greenExcess = rgb.g - maxRB;
    float keyMask = smoothstep(threshLow, threshHigh, greenExcess) * step(0.28, rgb.g);
    float alpha = 1.0 - keyMask;

    // Broadcast-grade green despill so JPEG chroma borders never show neon fringe
    float spill = max(0.0, rgb.g - maxRB * 1.03);
    vec3 clean = rgb;
    clean.g -= spill * 0.88;
    // Slight warm/neutral compensation where green was removed
    clean.r += spill * 0.08;
    clean.b += spill * 0.06;

    return vec4(clamp(clean, 0.0, 1.0), alpha);
  }
`;

// 1. Depth-displaced + Normal-relit 2.5D Building Material (Nano Banana 3 Color + Depth + Normals)
export function createBuildingMaterial({ colorMap, depthMap, normalMap }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uColorMap: { value: colorMap },
      uDepthMap: { value: depthMap },
      uNormalMap: { value: normalMap },
      uDepthScale: { value: 2.1 },
      uFogColor: { value: new THREE.Color(0x1b2238) },
      uFogAmount: { value: 0.22 },
      uLampLightPos: { value: new THREE.Vector3(0, 2, -10) },
      uLampLightIntensity: { value: 1.0 },
      uTrainLightPos: { value: new THREE.Vector3(0, -1, -13) },
      uTrainLightIntensity: { value: 0.0 },
      uBeatGlow: { value: 0.0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uFlipX: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform sampler2D uDepthMap;
      uniform float uDepthScale;
      uniform float uFlipX;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vDepth;

      void main() {
        vUv = uv;
        vec2 sampleUv = vec2(mix(uv.x, 1.0 - uv.x, uFlipX), uv.y);
        float d = texture2D(uDepthMap, sampleUv).r;
        vDepth = d;

        vec3 displaced = position;
        // Only displace valid foreground geometry (ignore pure black background)
        float valid = smoothstep(0.06, 0.16, d);
        displaced.z += d * uDepthScale * valid;

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uColorMap;
      uniform sampler2D uDepthMap;
      uniform sampler2D uNormalMap;
      uniform vec3 uFogColor;
      uniform float uFogAmount;
      uniform vec3 uLampLightPos;
      uniform float uLampLightIntensity;
      uniform vec3 uTrainLightPos;
      uniform float uTrainLightIntensity;
      uniform float uBeatGlow;
      uniform vec3 uTint;
      uniform float uFlipX;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vDepth;

      ${CHROMA_DESPILL_GLSL}

      void main() {
        vec2 uv = vec2(mix(vUv.x, 1.0 - vUv.x, uFlipX), vUv.y);
        vec3 rawCol = texture2D(uColorMap, uv).rgb;
        vec4 keyed = keyAndDespill(rawCol, 0.12, 0.28);

        // Combine chroma alpha with depth mask for razor-clean edges without stretched depth skirts
        float depthVal = texture2D(uDepthMap, uv).r;
        float depthMask = smoothstep(0.03, 0.12, depthVal);
        float alpha = keyed.a * mix(0.35, 1.0, depthMask);
        if (alpha < 0.42) discard;

        // Decode Nano Banana 3 camera-space 3D surface normals
        vec3 nSample = texture2D(uNormalMap, uv).rgb;
        vec3 N = normalize(nSample * 2.0 - 1.0);
        if (uFlipX > 0.5) N.x = -N.x;
        // Fallback if pixel is near black in normal map
        if (length(nSample) < 0.08) N = vec3(0.0, 0.0, 1.0);

        vec3 albedo = keyed.rgb * uTint;

        // Detect warm lit windows & cyan/amber neon signs so they glow authentically
        float warmWindow = smoothstep(0.45, 0.78, albedo.r) * smoothstep(0.12, 0.40, albedo.r - albedo.b);
        float cyanNeon = smoothstep(0.55, 0.85, albedo.b) * smoothstep(0.45, 0.78, albedo.g) * (1.0 - smoothstep(0.35, 0.65, albedo.r));
        float emissiveMask = clamp(warmWindow + cyanNeon * 1.4, 0.0, 1.0);

        // Base twilight ambient preserving Nano Banana 3's true blue-hour film exposure
        vec3 skyAmbient = mix(vec3(0.76, 0.68, 0.64), vec3(0.84, 0.90, 1.06), N.y * 0.5 + 0.5);
        vec3 duskSunDir = normalize(vec3(-0.45, 0.38, 0.80));
        float duskDiff = max(dot(N, duskSunDir), 0.0);
        vec3 lighting = skyAmbient * 0.84 + vec3(0.45, 0.36, 0.30) * duskDiff * 0.38;

        // Dynamic sodium streetlamp relighting using real 3D normals
        vec3 toLamp = uLampLightPos - vWorldPos;
        float lampDist = length(toLamp);
        vec3 lampDir = toLamp / max(lampDist, 0.001);
        float lampAtten = 1.0 / (1.0 + 0.008 * lampDist * lampDist);
        float lampDiff = max(dot(N, lampDir), 0.0);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfLamp = normalize(lampDir + viewDir);
        float lampSpec = pow(max(dot(N, halfLamp), 0.0), 22.0) * 0.38;
        lighting += vec3(1.0, 0.64, 0.26) * (lampDiff * 1.15 + lampSpec) * lampAtten * uLampLightIntensity;

        // Dynamic passing-train golden glow sweeping across facades
        if (uTrainLightIntensity > 0.01) {
          vec3 toTrain = uTrainLightPos - vWorldPos;
          float tDist = length(toTrain);
          vec3 tDir = toTrain / max(tDist, 0.001);
          float tAtten = 1.0 / (1.0 + 0.007 * tDist * tDist);
          float tDiff = max(dot(N, tDir), 0.0);
          lighting += vec3(1.0, 0.78, 0.44) * tDiff * 1.45 * tAtten * uTrainLightIntensity;
        }

        // Compose shaded facade + emissive lit windows (pulsing subtly on its musical beat)
        vec3 litColor = albedo * lighting;
        vec3 emissiveColor = albedo * (1.28 + uBeatGlow * 0.58);
        vec3 finalCol = mix(litColor, emissiveColor, emissiveMask * 0.85);

        // Subtle atmospheric blue-hour haze
        finalCol = mix(finalCol, uFogColor, uFogAmount);

        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}

// 2. Crisp Chroma-Keyed + Despilled Cutout Shader (Pillar, Streetlamp, Passing Train)
export function createCutoutMaterial({ colorMap, emissiveBoost = 0.0, motionBlur = 0.0, fogAmount = 0.08 }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uColorMap: { value: colorMap },
      uEmissiveBoost: { value: emissiveBoost },
      uMotionBlur: { value: motionBlur },
      uFogColor: { value: new THREE.Color(0x1b2238) },
      uFogAmount: { value: fogAmount },
      uFlash: { value: 0.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uColorMap;
      uniform float uEmissiveBoost;
      uniform float uMotionBlur;
      uniform vec3 uFogColor;
      uniform float uFogAmount;
      uniform float uFlash;
      uniform float uOpacity;

      varying vec2 vUv;

      ${CHROMA_DESPILL_GLSL}

      void main() {
        vec4 c = keyAndDespill(texture2D(uColorMap, vUv).rgb, 0.13, 0.30);

        // Optional subtle horizontal motion blur for fast foreground pillars/trains
        if (uMotionBlur > 0.0005) {
          vec4 cL = keyAndDespill(texture2D(uColorMap, clamp(vUv - vec2(uMotionBlur, 0.0), 0.0, 1.0)).rgb, 0.13, 0.30);
          vec4 cR = keyAndDespill(texture2D(uColorMap, clamp(vUv + vec2(uMotionBlur, 0.0), 0.0, 1.0)).rgb, 0.13, 0.30);
          float a = (c.a * 0.56 + cL.a * 0.22 + cR.a * 0.22);
          vec3 premul = c.rgb * c.a * 0.56 + cL.rgb * cL.a * 0.22 + cR.rgb * cR.a * 0.22;
          c = vec4(premul / max(a, 0.001), a);
        }

        if (c.a < 0.18) discard;

        // Preserve glowing warm amber lights (sodium streetlamp head & metro passenger windows)
        float warmGlow = smoothstep(0.55, 0.85, c.r) * smoothstep(0.12, 0.35, c.r - c.b);
        vec3 col = c.rgb * (0.94 + uFlash * 0.22) + c.rgb * warmGlow * uEmissiveBoost;
        col = mix(col, uFogColor, uFogAmount * (1.0 - warmGlow * 0.8));

        gl_FragColor = vec4(col, c.a * uOpacity);
      }
    `,
  });
}

// 3. Camera-locked Train Window Frame + Real-time Normal Relighting + Reflective Dirty Glass + 35mm Film Grain
export function createWindowMaterial({ frameMap, normalMap }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uFrameMap: { value: frameMap },
      uNormalMap: { value: normalMap },
      uTime: { value: 0.0 },
      uLightX: { value: 0.0 },
      uLightIntensity: { value: 0.5 },
      uTrainFlash: { value: 0.0 },
      uSway: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uFrameMap;
      uniform sampler2D uNormalMap;
      uniform float uTime;
      uniform float uLightX;
      uniform float uLightIntensity;
      uniform float uTrainFlash;
      uniform vec2 uSway;

      varying vec2 vUv;

      ${CHROMA_DESPILL_GLSL}

      // Lightweight 35mm Kodak Vision3 film grain
      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        // Flip window frame horizontally so its natural camera angle matches the 3/4 right-vanishing viaduct
        vec2 fUv = vec2(1.0 - vUv.x, vUv.y);
        vec3 rawFrame = texture2D(uFrameMap, fUv).rgb;
        vec4 keyed = keyAndDespill(rawFrame, 0.14, 0.30);

        float grain = (hash12(vUv * vec2(576.0, 1024.0) + fract(uTime * 24.0) * 100.0) - 0.5) * 0.036;

        // Inside the window glass opening (where chroma green was punched out)
        if (keyed.a < 0.08) {
          // Subtle interior cabin fluorescent strip reflection mirrored to match cabin angle
          vec2 gUv = vUv + uSway * 0.015;
          float diag = (gUv.y - 0.72) - (gUv.x - 0.5) * 0.42;
          float strip = exp(-abs(diag) * 26.0) * smoothstep(0.08, 0.22, gUv.x) * (1.0 - smoothstep(0.75, 0.92, gUv.x));
          float panels = smoothstep(0.12, 0.25, abs(sin(gUv.x * 16.5)));
          float reflection = strip * panels * (0.09 + uTrainFlash * 0.04);

          float edgeDist = length((vUv - vec2(0.5, 0.5)) * vec2(1.25, 0.95));
          float dust = smoothstep(0.45, 0.85, edgeDist) * 0.07;

          vec3 glassTint = vec3(0.76, 0.85, 1.0) * reflection + vec3(0.18, 0.22, 0.30) * dust + vec3(grain * 0.45);
          float glassAlpha = clamp(reflection * 1.15 + dust * 0.75, 0.0, 0.24);
          gl_FragColor = vec4(glassTint, glassAlpha);
          return;
        }

        // Train interior metallic frame, rubber gasket, and handrail:
        // Relight dynamically using flipped Nano Banana 3 camera-space normal map
        vec3 nSample = texture2D(uNormalMap, fUv).rgb;
        vec3 N = normalize(nSample * 2.0 - 1.0);
        N.x = -N.x;

        // Moving warm exterior sodium light sweeping across the window bevel & handrail
        vec3 lampDir = normalize(vec3(uLightX - (vUv.x - 0.5) * 2.0, 0.35 - (vUv.y - 0.5), 0.75));
        float lampDiff = max(dot(N, lampDir), 0.0);
        float lampSpec = pow(max(dot(N, normalize(lampDir + vec3(0.0, 0.0, 1.0))), 0.0), 28.0);

        // Cool blue-hour skylight pouring from the window center onto the frame edges
        vec3 skyDir = normalize(vec3((0.5 - vUv.x) * 1.6, (0.55 - vUv.y) * 1.2, 0.65));
        float skyDiff = max(dot(N, skyDir), 0.0);

        // Passing oncoming train golden strobe wash across the cabin
        vec3 trainLight = vec3(1.0, 0.76, 0.38) * (0.45 + lampDiff * 0.85 + lampSpec * 0.6) * uTrainFlash * 0.9;

        vec3 base = keyed.rgb;
        vec3 relit = base * (0.78 + skyDiff * 0.28)
          + base * vec3(1.0, 0.66, 0.30) * (lampDiff * 0.55 + lampSpec * 0.45) * uLightIntensity
          + vec3(1.0, 0.74, 0.42) * lampSpec * 0.24 * uLightIntensity
          + base * trainLight
          + vec3(grain);

        gl_FragColor = vec4(clamp(relit, 0.0, 1.0), keyed.a);
      }
    `,
  });
}
