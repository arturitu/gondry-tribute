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

        // Base blue-hour dusk ambient (rich 35mm film color)
        vec3 skyAmbient = mix(vec3(0.76, 0.68, 0.64), vec3(0.84, 0.90, 1.06), N.y * 0.5 + 0.5);
        vec3 duskSunDir = normalize(vec3(-0.45, 0.38, 0.80));
        float duskDiff = max(dot(N, duskSunDir), 0.0);
        vec3 lighting = skyAmbient * 0.84 + vec3(0.45, 0.36, 0.30) * duskDiff * 0.38;

        // Dynamic sodium streetlamp relighting using real 3D normals
        vec3 toLamp = uLampLightPos - vWorldPos;
        float lampDist = length(toLamp);
        vec3 lampDir = toLamp / max(lampDist, 0.001);
        float lampAtten = 1.0 / (1.0 + 0.009 * lampDist * lampDist);
        float lampDiff = max(dot(N, lampDir), 0.0);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfLamp = normalize(lampDir + viewDir);
        float lampSpec = pow(max(dot(N, halfLamp), 0.0), 24.0) * 0.35;
        lighting += vec3(1.0, 0.66, 0.28) * (lampDiff * 1.05 + lampSpec) * lampAtten * uLampLightIntensity;

        // Cool fluorescent passing-train glow sweeping across facades
        if (uTrainLightIntensity > 0.01) {
          vec3 toTrain = uTrainLightPos - vWorldPos;
          float tDist = length(toTrain);
          vec3 tDir = toTrain / max(tDist, 0.001);
          float tAtten = 1.0 / (1.0 + 0.008 * tDist * tDist);
          float tDiff = max(dot(N, tDir), 0.0);
          lighting += vec3(0.76, 0.91, 1.0) * tDiff * 1.15 * tAtten * uTrainLightIntensity;
        }

        // Electric blue-white lightning flash illuminating top edges and 3D balcony normals
        if (uLightning > 0.01) {
          vec3 boltDir = normalize(vec3(0.15, 0.82, 0.55));
          float boltDiff = max(dot(N, boltDir), 0.0);
          lighting += vec3(0.76, 0.88, 1.0) * (0.28 + boltDiff * 1.30) * uLightning;
        }

        // Compose shaded facade + emissive lit windows (pulsing subtly on its musical beat)
        vec3 litColor = albedo * lighting;
        vec3 emissiveColor = albedo * (1.26 + uBeatGlow * 0.55);
        vec3 finalCol = mix(litColor, emissiveColor, emissiveMask * 0.85);

        // Atmospheric blue-hour haze
        vec3 fogCol = mix(uFogColor, vec3(0.55, 0.68, 0.88), uLightning * 0.45);
        finalCol = mix(finalCol, fogCol, uFogAmount);

        // Smooth bottom gradient melting building base & ground-floor doorway seamlessly into the dark urban floor (#06080f)
        float baseFade = smoothstep(0.11, 0.34, vUv.y);
        finalCol = mix(vec3(0.024, 0.031, 0.059), finalCol, baseFade);

        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}

// 2. Crisp Chroma-Keyed + Despilled Cutout Shader (Pillar, Streetlamp, Passing Train)
export function createCutoutMaterial({ colorMap, emissiveBoost = 0.0, motionBlur = 0.0, fogAmount = 0.08, coolWindows = 0.0 }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uColorMap: { value: colorMap },
      uEmissiveBoost: { value: emissiveBoost },
      uMotionBlur: { value: motionBlur },
      uCoolWindows: { value: coolWindows },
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
      uniform float uCoolWindows;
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

        // Detect warm glowing areas (sodium lamp head or metro passenger windows)
        float warmGlow = smoothstep(0.48, 0.82, c.r) * smoothstep(0.10, 0.34, c.r - c.b);
        vec3 baseRgb = c.rgb;
        if (uCoolWindows > 0.5) {
          // Shift passing metro carriage body slightly cool silver-blue & interior passenger windows to crisp cool fluorescent white!
          float luma = dot(baseRgb, vec3(0.299, 0.587, 0.114));
          vec3 coolBody = mix(baseRgb * vec3(0.84, 0.93, 1.06), vec3(luma) * vec3(0.86, 0.93, 1.04), 0.45);
          vec3 coolWin  = vec3(luma * 1.12) * vec3(0.80, 0.93, 1.08);
          baseRgb = mix(coolBody, coolWin, warmGlow);
        }

        vec3 col = baseRgb * (0.94 + uFlash * 0.22) + baseRgb * warmGlow * uEmissiveBoost;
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
      uCoolCabin: { value: 0.0 },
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
      uniform float uCoolCabin;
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

      // Layer A: Dynamic landing/fading micro-droplets spawning in NEW positions every cycle
      vec3 freshDropsLayer(vec2 uv, float scale, float rate, float t) {
        vec2 st = uv * vec2(scale * 0.5625, scale);
        vec2 id = floor(st);
        vec2 gv = fract(st) - 0.5;
        vec2 baseRnd = hash22(id);

        float cycle = t * rate * (0.65 + baseRnd.y * 0.75) + baseRnd.x * 19.3;
        float gen = floor(cycle);
        float age = fract(cycle);

        // Brand-new random position, visibility & size each generation so drops truly appear & vanish!
        vec2 rnd = hash22(id + gen * 17.31);
        if (rnd.x > 0.48) return vec3(0.0);

        vec2 center = (rnd - 0.5) * 0.58;
        // Subtle natural creep as wind nudges the droplet slightly before it evaporates
        center += vec2(-0.04, -0.05) * age;
        vec2 d = gv - center;
        d.x *= 0.88;

        // Crisp pop-in (impact) -> hold -> gentle evaporation fade-out
        float popIn = smoothstep(0.0, 0.06, age);
        float fadeOut = smoothstep(1.0, 0.72, age);
        float radius = (0.065 + rnd.y * 0.115) * (0.75 + 0.25 * popIn);
        float mask = smoothstep(radius, radius * 0.36, length(d)) * popIn * fadeOut;
        vec2 normal2d = (d / max(radius, 0.001)) * mask;
        return vec3(normal2d, mask);
      }

      // Layer B: Smaller individual raindrops falling/sliding down-left at slower, widely varied random speeds
      vec3 fallingDropsLayer(vec2 uv, float cols, float speed, float t) {
        // Tilt coordinates slightly (~16°) so drops fall downward while pulled slightly left by train wind
        float ca = 0.961, sa = 0.276;
        vec2 ruv = vec2(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);
        vec2 aspect = vec2(cols * 0.5625, cols * 0.28);
        vec2 st = ruv * aspect;

        float colId = floor(st.x);
        float colRnd = hash12(vec2(colId, cols * 3.1));
        float spdRnd = hash12(vec2(colId * 5.7, cols * 9.3));
        if (colRnd > 0.52) return vec3(0.0);

        // Slower, highly varied random speed per drop (0.35x .. 1.55x) with gentle natural stick-slip
        float fallT = t * speed * (0.35 + spdRnd * 1.20) + colRnd * 31.0;
        float slip = fallT + sin(fallT * 1.6 + colRnd * 6.0) * 0.14;
        st.y += slip;

        vec2 id = floor(st);
        vec2 gv = fract(st) - 0.5;
        vec2 cellRnd = hash22(id + cols * 7.7);
        if (cellRnd.x > 0.42) return vec3(0.0);

        // Gentle organic meander left/right as the small drop rolls down
        float xPos = (cellRnd.y - 0.5) * 0.52 + sin(st.y * 2.2 + colRnd * 10.0) * 0.06;
        float yPos = sin(fallT * 1.6 + colRnd * 6.0) * 0.10;
        vec2 d = (gv - vec2(xPos, yPos)) * vec2(1.0, 2.0);
        float radius = 0.062 + cellRnd.y * 0.052;
        float beadMask = smoothstep(radius, radius * 0.30, length(d));

        // Delicate tiny micro-droplet wake left behind above the falling drop
        float above = smoothstep(yPos, yPos + 0.05, gv.y) * smoothstep(0.42, yPos + 0.05, gv.y);
        vec2 trailUv = vec2(gv.x - xPos, fract(gv.y * 9.0) - 0.5);
        float trailBead = smoothstep(0.032, 0.010, length(trailUv * vec2(1.0, 0.35))) * above * 0.48;

        float mask = max(beadMask, trailBead);
        vec2 nLocal = beadMask > trailBead
          ? (d / max(radius, 0.001)) * beadMask
          : (trailUv / 0.032) * trailBead * 0.55;
        vec2 nScreen = vec2(nLocal.x * ca + nLocal.y * sa, -nLocal.x * sa + nLocal.y * ca);
        return vec3(nScreen, mask);
      }

      // Layer C: 3 large, very subtle elongated water smears at varied organic angles (whisper-quiet distortion)
      vec3 longRivulets(vec2 uv, float t) {
        vec2 totalN = vec2(0.0);
        float totalM = 0.0;

        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float seed = fi * 3.19 + 0.71;
          float yBase = 0.22 + fi * 0.27 + sin(seed * 5.0) * 0.05;
          float slope = i == 0 ? 0.09 : (i == 1 ? 0.37 : 0.20);
          float halfW = 0.016 + fract(sin(seed * 29.3) * 19341.2) * 0.011;
          float speed = 0.032 + fract(sin(seed * 41.1) * 12983.7) * 0.026;

          float sCurve = sin((uv.x - 0.5) * 3.14159 + seed) * 0.004;
          float pathY = yBase + (uv.x - 0.5) * slope + sCurve;
          float dy = uv.y - pathY;

          float phase = fract(1.0 - (t * speed + seed * 0.43));
          float centerX = phase * 1.75 - 0.375;

          float halfLen = 0.22 + fract(sin(seed * 53.0) * 9812.3) * 0.14;
          float dx = (uv.x - centerX) / halfLen;
          float lenEnv = clamp(1.0 - dx * dx, 0.0, 1.0);
          float localW = halfW * pow(lenEnv, 0.48);

          float m = smoothstep(localW, localW * 0.10, abs(dy)) * smoothstep(0.0, 0.25, lenEnv);
          vec2 n = vec2(-dx * 0.18, dy / max(localW, 0.001)) * m;

          totalN += n;
          totalM = max(totalM, m);
        }

        return vec3(totalN, totalM);
      }

      void main() {
        // Flip window frame horizontally so its natural camera angle matches the 3/4 right-vanishing viaduct
        vec2 fUv = vec2(1.0 - vUv.x, vUv.y);
        vec3 rawFrame = texture2D(uFrameMap, fUv).rgb;
        vec4 keyed = keyAndDespill(rawFrame, 0.14, 0.30);

        float grain = (hash12(vUv * vec2(576.0, 1024.0) + fract(uTime * 24.0) * 100.0) - 0.5) * 0.030;

        // Combine fresh landing/fading drops + smaller slower random falling drops + whisper-subtle smears
        vec3 drops1 = freshDropsLayer(vUv, 24.0, 0.22, uTime);
        vec3 drops2 = freshDropsLayer(vUv + vec2(0.37, 0.19), 42.0, 0.34, uTime + 11.0);
        vec3 fall1  = fallingDropsLayer(vUv, 20.0, 0.14, uTime);
        vec3 fall2  = fallingDropsLayer(vUv + vec2(0.23, 0.51), 30.0, 0.22, uTime + 7.4);
        vec3 rivs   = longRivulets(vUv, uTime);

        vec2 refrOffset = (drops1.xy * 0.026 + drops2.xy * 0.015 + fall1.xy * 0.022 + fall2.xy * 0.015 + rivs.xy * 0.011);
        float dropMask = clamp(drops1.z * 0.85 + drops2.z * 0.65 + fall1.z * 0.88 + fall2.z * 0.68 + rivs.z * 0.26, 0.0, 1.0);

        // Refract the live 3D cityscape behind the wet glass
        vec2 sampleUv = clamp(vUv - refrOffset, 0.002, 0.998);
        vec3 sceneCol = texture2D(uSceneTex, sampleUv).rgb;

        // Realistic water-drop shading: subtle dark underside + crisp bright upper meniscus specular
        vec2 nDir = normalize(refrOffset + vec2(0.0001));
        float topCatch = smoothstep(0.30, 0.92, dot(nDir, normalize(vec2(0.30, 0.90)))) * dropMask;
        float botShadow = smoothstep(0.35, 0.95, dot(nDir, normalize(vec2(-0.30, -0.90)))) * dropMask;
        vec3 dropHighlight = mix(vec3(0.80, 0.87, 1.0), vec3(1.0, 0.82, 0.56), clamp(uLightIntensity * 0.45 + uTrainFlash * 0.45, 0.0, 1.0));
        dropHighlight = mix(dropHighlight, vec3(0.90, 0.96, 1.0), uLightning * 0.85);
        sceneCol *= (1.0 - botShadow * 0.22);
        sceneCol += dropHighlight * topCatch * (0.20 + uLightIntensity * 0.12 + uLightning * 0.42);

        // Delicate exterior wind-blown rain streaks
        vec2 rainUv = vec2(vUv.x * 0.88 + vUv.y * 0.47, -vUv.x * 0.47 + vUv.y * 0.88);
        float streakX = floor(rainUv.x * 135.0);
        float streakRand = hash12(vec2(streakX, 17.0));
        float streakY = fract(rainUv.y * 7.5 + uTime * (4.0 + streakRand * 2.2) + streakRand * 10.0);
        float streak = smoothstep(0.965, 1.0, fract(rainUv.x * 135.0)) * smoothstep(0.0, 0.15, streakY) * smoothstep(0.55, 0.15, streakY);
        sceneCol += vec3(0.80, 0.85, 0.96) * streak * (0.035 + uLightning * 0.20 + uTrainFlash * 0.03);

        // Subtle interior cabin fluorescent strip reflection & edge vignette
        vec2 gUv = vUv + uSway * 0.015;
        float diag = (gUv.y - 0.72) - (gUv.x - 0.5) * 0.42;
        float strip = exp(-abs(diag) * 26.0) * smoothstep(0.08, 0.22, gUv.x) * (1.0 - smoothstep(0.75, 0.92, gUv.x));
        float panels = smoothstep(0.12, 0.25, abs(sin(gUv.x * 16.5)));
        float reflection = strip * panels * (0.075 + uTrainFlash * 0.025);

        float edgeDist = length((vUv - vec2(0.5, 0.5)) * vec2(1.25, 0.95));
        float vignette = smoothstep(0.52, 0.95, edgeDist) * 0.16;

        vec3 glassView = sceneCol * (1.0 - vignette) + vec3(0.76, 0.85, 1.0) * reflection + vec3(grain * 0.55);

        if (keyed.a < 0.05) {
          gl_FragColor = vec4(clamp(glassView, 0.0, 1.0), 1.0);
          return;
        }

        // Train interior metallic frame, rubber gasket, and handrail (rich original colors, balanced realistic lights)
        vec3 nSample = texture2D(uNormalMap, fUv).rgb;
        vec3 N = normalize(nSample * 2.0 - 1.0);
        N.x = -N.x;

        vec3 lampDir = normalize(vec3(uLightX - (vUv.x - 0.5) * 2.0, 0.35 - (vUv.y - 0.5), 0.75));
        float lampDiff = max(dot(N, lampDir), 0.0);
        float lampSpec = pow(max(dot(N, normalize(lampDir + vec3(0.0, 0.0, 1.0))), 0.0), 30.0);

        vec3 skyDir = normalize(vec3((0.5 - vUv.x) * 1.6, (0.55 - vUv.y) * 1.2, 0.65));
        float skyDiff = max(dot(N, skyDir), 0.0);

        // Dramatic cool-white fluorescent wash across cabin door, bevels & handrail when the oncoming train rushes past!
        vec3 trainLight = vec3(0.78, 0.92, 1.0) * (0.65 + lampDiff * 1.45 + lampSpec * 1.15) * uTrainFlash * 1.55;
        vec3 boltLight  = vec3(0.76, 0.88, 1.0) * (0.32 + skyDiff * 1.15 + lampSpec * 0.48) * uLightning * 1.25;

        vec3 base = keyed.rgb;

        // Permanent Cool White Fluorescent Metro Interior (Window B) contrasting with warm sunset outside
        vec3 coolBase = vec3(dot(base, vec3(0.28, 0.58, 0.14))) * vec3(0.90, 0.96, 1.05);
        coolBase = mix(base * vec3(0.84, 0.94, 1.08), coolBase, 0.52);
        vec3 cabinDir = normalize(vec3(-0.12, 0.88, 0.46)); // directional overhead fluorescent ceiling tube
        float cabinDiff = max(dot(N, cabinDir), 0.0);
        float cabinSpec = pow(max(dot(N, normalize(cabinDir + vec3(0.0, 0.0, 1.0))), 0.0), 22.0);
        vec3 relit = coolBase * (0.42 + cabinDiff * 0.66 + skyDiff * 0.16)
          + vec3(0.88, 0.95, 1.0) * cabinSpec * 0.40
          + coolBase * vec3(1.0, 0.72, 0.36) * (lampDiff * 0.62 + lampSpec * 0.52) * uLightIntensity
          + vec3(1.0, 0.78, 0.48) * lampSpec * 0.28 * uLightIntensity
          + coolBase * trainLight
          + vec3(0.82, 0.94, 1.0) * lampSpec * 0.55 * uTrainFlash
          + coolBase * boltLight
          + vec3(grain);

        vec3 finalOut = mix(glassView, clamp(relit, 0.0, 1.0), keyed.a);
        gl_FragColor = vec4(finalOut, 1.0);
      }
    `,
  });
}
