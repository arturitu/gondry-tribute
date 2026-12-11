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
      uLightning: { value: 0.0 },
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
      uniform float uLightning;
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

        // Electric blue-white lightning flash illuminating top edges and 3D balcony normals
        if (uLightning > 0.01) {
          vec3 boltDir = normalize(vec3(0.15, 0.82, 0.55));
          float boltDiff = max(dot(N, boltDir), 0.0);
          lighting += vec3(0.76, 0.88, 1.0) * (0.28 + boltDiff * 1.35) * uLightning;
        }

        // Compose shaded facade + emissive lit windows (pulsing subtly on its musical beat)
        vec3 litColor = albedo * lighting;
        vec3 emissiveColor = albedo * (1.28 + uBeatGlow * 0.58);
        vec3 finalCol = mix(litColor, emissiveColor, emissiveMask * 0.85);

        // Subtle atmospheric blue-hour haze (flashes slightly brighter during lightning)
        vec3 fogCol = mix(uFogColor, vec3(0.55, 0.68, 0.88), uLightning * 0.45);
        finalCol = mix(finalCol, fogCol, uFogAmount);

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

// 3. Full-screen Train Window Compositor:
//    - Real-time rain-on-glass refraction of uSceneTex (static micro-droplets + wind-inertia diagonal rivulets)
//    - Subtle exterior wind-blown rain streaks
//    - Mirrored Nano Banana 3 window frame + normal-map relighting (sodium lamps + passing train + lightning)
//    - Cabin fluorescent reflection & 35mm Kodak film grain
export function createWindowMaterial({ frameMap, normalMap, sceneTex }) {
  return new THREE.ShaderMaterial({
    transparent: false,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uFrameMap: { value: frameMap },
      uNormalMap: { value: normalMap },
      uSceneTex: { value: sceneTex },
      uTime: { value: 0.0 },
      uLightX: { value: 0.0 },
      uLightIntensity: { value: 0.5 },
      uTrainFlash: { value: 0.0 },
      uLightning: { value: 0.0 },
      uKickBump: { value: 0.0 },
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
      uniform sampler2D uSceneTex;
      uniform float uTime;
      uniform float uLightX;
      uniform float uLightIntensity;
      uniform float uTrainFlash;
      uniform float uLightning;
      uniform float uKickBump;
      uniform vec2 uSway;

      varying vec2 vUv;

      ${CHROMA_DESPILL_GLSL}

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec2 hash22(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
      }

      // Layer A: Static micro-droplets clinging to the glass (lens refraction like photo 1)
      vec3 staticDropsLayer(vec2 uv, float scale, float t) {
        vec2 st = uv * vec2(scale * 0.5625, scale);
        vec2 id = floor(st);
        vec2 gv = fract(st) - 0.5;
        vec2 rnd = hash22(id);

        // Keep glass mostly clear (~42% cells have a crisp bead) so cityscape shines cleanly
        if (rnd.x > 0.42) return vec3(0.0);

        vec2 center = (rnd - 0.5) * 0.58;
        // Subtle bead vibration on kick beat
        center.x -= uKickBump * 0.09;
        vec2 d = gv - center;
        // Slightly wind-elongated teardrop shape
        d.x *= 0.86;
        float radius = 0.08 + rnd.y * 0.14;
        float dist = length(d);

        // Lifecycle gentle fade in/out so droplets feel alive
        float life = sin(fract(t * 0.035 + rnd.x * 7.3) * 3.14159);
        float mask = smoothstep(radius, radius * 0.42, dist) * smoothstep(0.0, 0.15, life);
        vec2 normal2d = (d / max(radius, 0.001)) * mask;
        return vec3(normal2d, mask);
      }

      // Layer B: Wind-driven diagonal rivulets streaming right->left-down with train inertia (like photo 2!)
      vec3 windRivuletLayer(vec2 uv, float cols, float speed, float t) {
        // Rotate UV by ~24° so water streams backward-downward from train airspeed + gravity
        float ca = 0.9135, sa = 0.4067;
        vec2 ruv = vec2(uv.x * ca + uv.y * sa, -uv.x * sa + uv.y * ca);
        // Aspect-corrected cells stretched along the horizontal wind-stream axis
        vec2 aspect = vec2(cols * 0.34, cols * 1.45);
        vec2 st = ruv * aspect;

        // Stream flows right -> left (+x moves leftward in screen space)
        float colId = floor(st.y);
        float colRand = hash12(vec2(colId, cols));
        if (colRand > 0.48) return vec3(0.0);

        float streamT = t * speed * (0.72 + colRand * 0.55) + colRand * 19.0;
        // Organic stick-slip hesitation as drops push against glass friction
        float slip = streamT + sin(streamT * 2.3) * 0.28 + uKickBump * 0.15;
        st.x += slip;

        vec2 id = floor(st);
        vec2 gv = fract(st) - 0.5;
        float cellRand = hash12(id + cols * 3.7);
        if (cellRand > 0.55) return vec3(0.0);

        // Subtle organic wavy rivulet wiggle
        float wiggle = sin(st.x * 4.5 + colRand * 12.0) * 0.14;
        float dropX = -0.18 + sin(streamT + cellRand * 6.28) * 0.12;
        vec2 headPos = vec2(dropX, wiggle);
        vec2 dHead = (gv - headPos) * vec2(1.45, 0.72);
        float headMask = smoothstep(0.22, 0.07, length(dHead));

        // Wet shimmering streak trail behind the moving drop (to the right of headPos)
        float behind = smoothstep(dropX - 0.04, dropX + 0.06, gv.x) * smoothstep(0.48, dropX + 0.05, gv.x);
        float trailDist = abs(gv.y - wiggle);
        float trailMask = smoothstep(0.095, 0.02, trailDist) * behind * 0.65;

        float mask = max(headMask, trailMask);
        vec2 nLocal = headMask > trailMask
          ? (dHead / 0.22) * headMask
          : vec2(0.0, (gv.y - wiggle) / 0.095) * trailMask * 0.7;

        // Rotate normal back into screen space
        vec2 nScreen = vec2(nLocal.x * ca - nLocal.y * sa, nLocal.x * sa + nLocal.y * ca);
        return vec3(nScreen, mask);
      }

      void main() {
        // Flip window frame horizontally so its natural camera angle matches the 3/4 right-vanishing viaduct
        vec2 fUv = vec2(1.0 - vUv.x, vUv.y);
        vec3 rawFrame = texture2D(uFrameMap, fUv).rgb;
        vec4 keyed = keyAndDespill(rawFrame, 0.14, 0.30);

        float grain = (hash12(vUv * vec2(576.0, 1024.0) + fract(uTime * 24.0) * 100.0) - 0.5) * 0.032;

        // Compute glass view with real refraction of uSceneTex!
        vec3 drops1 = staticDropsLayer(vUv, 26.0, uTime);
        vec3 drops2 = staticDropsLayer(vUv + vec2(0.37, 0.19), 44.0, uTime + 11.0);
        vec3 riv1   = windRivuletLayer(vUv, 10.0, 0.42, uTime);
        vec3 riv2   = windRivuletLayer(vUv + vec2(0.13, 0.41), 16.0, 0.62, uTime + 5.3);

        vec2 refrOffset = (drops1.xy * 0.026 + drops2.xy * 0.015 + riv1.xy * 0.034 + riv2.xy * 0.022);
        float dropMask = clamp(drops1.z + drops2.z * 0.7 + riv1.z + riv2.z * 0.8, 0.0, 1.0);

        // Refract the live 3D cityscape behind the wet glass
        vec2 sampleUv = clamp(vUv - refrOffset, 0.002, 0.998);
        vec3 sceneCol = texture2D(uSceneTex, sampleUv).rgb;

        // Subtle bright lens rim & warm/electric specular glint on raindrops
        float rim = smoothstep(0.15, 0.85, length(refrOffset) * 32.0);
        vec3 dropGlintColor = mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.78, 0.46), clamp(uLightIntensity * 0.55 + uTrainFlash * 0.6, 0.0, 1.0));
        dropGlintColor = mix(dropGlintColor, vec3(0.85, 0.94, 1.0), uLightning * 0.85);
        sceneCol += dropGlintColor * rim * dropMask * (0.20 + uLightIntensity * 0.16 + uLightning * 0.45);

        // Delicate exterior wind-blown rain streaks catching streetlamp & lightning light
        vec2 rainUv = vec2(vUv.x * 0.88 + vUv.y * 0.47, -vUv.x * 0.47 + vUv.y * 0.88);
        float streakX = floor(rainUv.x * 130.0);
        float streakRand = hash12(vec2(streakX, 17.0));
        float streakY = fract(rainUv.y * 7.5 + uTime * (4.2 + streakRand * 2.5) + streakRand * 10.0);
        float streak = smoothstep(0.96, 1.0, fract(rainUv.x * 130.0)) * smoothstep(0.0, 0.15, streakY) * smoothstep(0.55, 0.15, streakY);
        sceneCol += vec3(0.78, 0.84, 0.96) * streak * (0.045 + uLightning * 0.22 + uTrainFlash * 0.05);

        // Subtle interior cabin fluorescent strip reflection & edge glass haze
        vec2 gUv = vUv + uSway * 0.015;
        float diag = (gUv.y - 0.72) - (gUv.x - 0.5) * 0.42;
        float strip = exp(-abs(diag) * 26.0) * smoothstep(0.08, 0.22, gUv.x) * (1.0 - smoothstep(0.75, 0.92, gUv.x));
        float panels = smoothstep(0.12, 0.25, abs(sin(gUv.x * 16.5)));
        float reflection = strip * panels * (0.085 + uTrainFlash * 0.035);

        float edgeDist = length((vUv - vec2(0.5, 0.5)) * vec2(1.25, 0.95));
        float vignette = smoothstep(0.52, 0.95, edgeDist) * 0.16;

        vec3 glassView = sceneCol * (1.0 - vignette) + vec3(0.76, 0.85, 1.0) * reflection + vec3(grain * 0.55);

        // If pure glass opening, output immediately
        if (keyed.a < 0.05) {
          gl_FragColor = vec4(clamp(glassView, 0.0, 1.0), 1.0);
          return;
        }

        // Train interior metallic frame, rubber gasket, and handrail:
        // Relight dynamically using flipped Nano Banana 3 camera-space normal map
        vec3 nSample = texture2D(uNormalMap, fUv).rgb;
        vec3 N = normalize(nSample * 2.0 - 1.0);
        N.x = -N.x;

        vec3 lampDir = normalize(vec3(uLightX - (vUv.x - 0.5) * 2.0, 0.35 - (vUv.y - 0.5), 0.75));
        float lampDiff = max(dot(N, lampDir), 0.0);
        float lampSpec = pow(max(dot(N, normalize(lampDir + vec3(0.0, 0.0, 1.0))), 0.0), 28.0);

        vec3 skyDir = normalize(vec3((0.5 - vUv.x) * 1.6, (0.55 - vUv.y) * 1.2, 0.65));
        float skyDiff = max(dot(N, skyDir), 0.0);

        vec3 trainLight = vec3(1.0, 0.76, 0.38) * (0.45 + lampDiff * 0.85 + lampSpec * 0.6) * uTrainFlash * 0.9;
        vec3 boltLight  = vec3(0.72, 0.86, 1.0) * (0.35 + skyDiff * 1.25 + lampSpec * 0.5) * uLightning * 1.1;

        vec3 base = keyed.rgb;
        vec3 relit = base * (0.78 + skyDiff * 0.28)
          + base * vec3(1.0, 0.66, 0.30) * (lampDiff * 0.55 + lampSpec * 0.45) * uLightIntensity
          + vec3(1.0, 0.74, 0.42) * lampSpec * 0.24 * uLightIntensity
          + base * trainLight
          + base * boltLight
          + vec3(grain);

        vec3 finalOut = mix(glassView, clamp(relit, 0.0, 1.0), keyed.a);
        gl_FragColor = vec4(finalOut, 1.0);
      }
    `,
  });
}
