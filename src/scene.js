import * as THREE from 'three';
import { createBuildingMaterial, createCutoutMaterial, createWindowMaterial } from './shaders.js?v=6';
import { getSectionInfo } from './music.js?v=6';

// Subtle 22° 3/4 forward perspective angle: deep enough to see 2–3 bars approaching
// along the viaduct, gentle enough that architectural facades + 3D extruded side walls look completely natural!
const CAMERA_YAW = 0.38; // radians (~22°)
const TAN_YAW = Math.tan(CAMERA_YAW);

// All static city/viaduct objects share the EXACT same physical train speed so Three.js
// 3D perspective produces 100% real optical parallax while every layer crosses center at beatDelta = 0.
const TRAIN_SPEED = 8.6; // world units per beat

const LAYER_CONFIG = {
  pillar:     { z: -12.0, speed: TRAIN_SPEED, width: 4.2,  height: 8.4,  y: -0.35 },
  streetlamp: { z: -15.5, speed: TRAIN_SPEED, width: 3.5,  height: 6.8,  y: -0.45 },
  train:      { z: -18.2, speed: 13.5,        width: 15.8, height: 8.9,  y: -2.55 }, // grounded directly on parallel rails!
  building1:  { z: -35.5, speed: TRAIN_SPEED, width: 7.4,  height: 13.2, y: -0.75 },
  building2:  { z: -40.5, speed: TRAIN_SPEED, width: 8.4,  height: 15.0, y: -0.25 },
};

// Procedural weathered dusk concrete texture for 3D building side walls (zero flat-slab look)
function createConcreteSideTexture() {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  // Base dusk slate-concrete vertical gradient (slightly lighter near sky, darker at street level)
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#3a3d49');
  g.addColorStop(0.55, '#2b2d37');
  g.addColorStop(1.0, '#181a22');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle floor slab seams & concrete weathering streaks
  for (let y = 16; y < h; y += 28) {
    ctx.fillStyle = 'rgba(12, 14, 20, 0.32)';
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = 'rgba(120, 130, 150, 0.08)';
    ctx.fillRect(0, y + 2, w, 1);
  }
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const v = Math.random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},0.035)`;
    ctx.fillRect(x, y, 2 + Math.random() * 6, 4 + Math.random() * 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLampGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 228, 158, 0.96)');
  g.addColorStop(0.25, 'rgba(255, 162, 64, 0.58)');
  g.addColorStop(0.6, 'rgba(255, 118, 30, 0.16)');
  g.addColorStop(1.0, 'rgba(255, 90, 20, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class GondryScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1222);

    // Wider 9:16 cinema lens (56°) angled 3/4 forward along the viaduct
    this.camera = new THREE.PerspectiveCamera(56, 9 / 16, 0.1, 260);
    this.camera.position.set(0, 0.25, 0);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = -CAMERA_YAW;

    // Camera-locked foreground train window frame & dirty glass overlay
    this.overlayScene = new THREE.Scene();
    this.overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.textures = {};
    this.pools = {};
    this.catenaryLines = [];
    this.viaductGroup = null;
    this.viaductRails = [];
    this.skyMesh = null;
    this.windowMat = null;

    this.time = 0;
    this.ready = false;

    this.resize();
  }

  async loadAssets(onProgress) {
    const loader = new THREE.TextureLoader();
    const files = {
      windowFrame:      './assets/window_frame.jpg',
      windowNormals:    './assets/window_normals.jpg',
      skyBackdrop:      './assets/sky_backdrop.jpg',
      pillar:           './assets/pillar.jpg',
      streetlamp:       './assets/streetlamp.jpg',
      building1:        './assets/building_1.jpg',
      building1Depth:   './assets/building_1_depth.jpg',
      building1Normals: './assets/building_1_normals.jpg',
      building2:        './assets/building_2.jpg',
      building2Depth:   './assets/building_2_depth.jpg',
      building2Normals: './assets/building_2_normals.jpg',
      passingTrain:     './assets/passing_train.jpg',
    };

    const keys = Object.keys(files);
    let loaded = 0;

    await Promise.all(
      keys.map(
        (key) =>
          new Promise((resolve, reject) => {
            loader.load(
              files[key],
              (tex) => {
                const isData = key.includes('Depth') || key.includes('Normals');
                tex.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.generateMipmaps = false;
                if (key === 'skyBackdrop') {
                  // ClampToEdge + sub-window repeat guarantees zero visible seam forever!
                  tex.wrapS = THREE.ClampToEdgeWrapping;
                  tex.wrapT = THREE.ClampToEdgeWrapping;
                  tex.repeat.set(0.72, 1.0);
                  tex.offset.set(0.14, 0.0);
                }
                this.textures[key] = tex;
                loaded++;
                if (onProgress) onProgress(loaded / keys.length);
                resolve();
              },
              undefined,
              reject
            );
          })
      )
    );

    this._buildSky();
    this._buildViaductAndTracks();
    this._buildObjectPools();
    this._buildCatenaryWires();
    this._buildWindowOverlay();
    this.ready = true;
  }

  _buildSky() {
    // Positioned directly along the 3/4 camera forward vector so it fills the entire window cleanly
    const dist = 145;
    const geo = new THREE.PlaneGeometry(185, 148);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.skyBackdrop,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(geo, mat);
    this.skyMesh.position.set(
      Math.sin(CAMERA_YAW) * dist,
      28.0,
      -Math.cos(CAMERA_YAW) * dist
    );
    this.skyMesh.rotation.y = -CAMERA_YAW;
    this.scene.add(this.skyMesh);
  }

  _buildViaductAndTracks() {
    // Long 3D elevated steel viaduct deck & guardrail stretching deep into the 3/4 horizon (+X)
    this.viaductGroup = new THREE.Group();

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x171b26,
      roughness: 0.72,
      metalness: 0.58,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x4b5362,
      roughness: 0.35,
      metalness: 0.85,
    });
    const groundMat = new THREE.MeshBasicMaterial({
      color: 0x0a0d16,
    });

    const hemi = new THREE.HemisphereLight(0x52699a, 0x3b2618, 1.3);
    this.scene.add(hemi);
    const warmLight = new THREE.DirectionalLight(0xff9c4a, 0.95);
    warmLight.position.set(-4, -2, -6);
    this.scene.add(warmLight);

    // Dark urban avenue below the viaduct (prevents sky bleed beneath the deck)
    const cityFloor = new THREE.Mesh(new THREE.PlaneGeometry(340, 180), groundMat);
    cityFloor.rotation.x = -Math.PI / 2;
    cityFloor.position.set(60, -9.0, -70);
    this.viaductGroup.add(cityFloor);

    // Elevated steel viaduct deck stretching 240 units ahead along +X
    const deck = new THREE.Mesh(new THREE.BoxGeometry(240, 1.6, 10.5), steelMat);
    deck.position.set(65, -4.45, -13.2);
    this.viaductGroup.add(deck);

    // Parallel tracks for the passing express train
    const rail1 = new THREE.Mesh(new THREE.BoxGeometry(240, 0.14, 0.16), railMat);
    rail1.position.set(65, -3.6, -16.8);
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(240, 0.14, 0.16), railMat);
    rail2.position.set(65, -3.6, -19.2);
    this.viaductGroup.add(rail1, rail2);

    // Horizontal steel safety guardrail running into the 3/4 vanishing point
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(240, 0.09, 0.1), steelMat);
    topBar.position.set(65, -2.55, -10.2);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(240, 0.07, 0.08), steelMat);
    midBar.position.set(65, -3.15, -10.2);
    this.viaductGroup.add(topBar, midBar);

    // Scrolling vertical guardrail posts along the viaduct edge
    const postGeo = new THREE.BoxGeometry(0.12, 1.5, 0.12);
    for (let i = 0; i < 64; i++) {
      const post = new THREE.Mesh(postGeo, steelMat);
      post.position.set(-16 + i * 2.8, -3.35, -10.2);
      this.viaductGroup.add(post);
      this.viaductRails.push(post);
    }

    this.scene.add(this.viaductGroup);
  }

  _buildObjectPools() {
    const lampGlowTex = createLampGlowTexture();

    // Pool: Viaduct Catenary Pillars (Kick)
    const pillarGeo = new THREE.PlaneGeometry(LAYER_CONFIG.pillar.width, LAYER_CONFIG.pillar.height);
    const pillarMat = createCutoutMaterial({
      colorMap: this.textures.pillar,
      emissiveBoost: 0.05,
      motionBlur: 0.0035,
      fogAmount: 0.07,
    });
    this.pools.pillar = this._makePool(22, () => new THREE.Mesh(pillarGeo, pillarMat));

    // Pool: Sodium Streetlamps (Offbeat Hi-Hats) with tight, subtle 35mm film halation (no cartoonish orb)
    const lampGeo = new THREE.PlaneGeometry(LAYER_CONFIG.streetlamp.width, LAYER_CONFIG.streetlamp.height);
    const lampMat = createCutoutMaterial({
      colorMap: this.textures.streetlamp,
      emissiveBoost: 0.72,
      motionBlur: 0.0015,
      fogAmount: 0.09,
    });
    this.pools.streetlamp = this._makePool(24, () => {
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(lampGeo, lampMat);
      const glowMat = new THREE.SpriteMaterial({
        map: lampGlowTex,
        color: 0xffa84c,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.24,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(-0.82, 2.86, 0.12);
      glow.scale.set(0.78, 0.48, 1);
      group.add(mesh, glow);
      group.userData.glow = glow;
      return group;
    });

    // Shared 3D weathered dusk concrete side-wall material (textured & cool-toned to match the real facade)
    const sideWallMat = new THREE.MeshBasicMaterial({
      map: createConcreteSideTexture(),
      color: 0xb8c0d4,
    });

    // Pool: Building 1 (Depth-Displaced + Normal-Relit 2.5D Apartments + Flush 3D Concrete Side Walls)
    // Note: front facade depth map displaces concrete wall forward to z ≈ +1.45, so side walls
    // span from z = +1.40 (tucked flush into the front corner, ZERO gap!) back to z = -3.40.
    const b1Geo = new THREE.PlaneGeometry(
      LAYER_CONFIG.building1.width,
      LAYER_CONFIG.building1.height,
      64,
      112
    );
    const b1SideGeo = new THREE.PlaneGeometry(4.8, LAYER_CONFIG.building1.height * 0.72);
    this.pools.building1 = this._makePool(22, () => {
      const group = new THREE.Group();
      const mat = createBuildingMaterial({
        colorMap: this.textures.building1,
        depthMap: this.textures.building1Depth,
        normalMap: this.textures.building1Normals,
      });
      mat.uniforms.uDepthScale.value = 1.9;
      const front = new THREE.Mesh(b1Geo, mat);

      const sideL = new THREE.Mesh(b1SideGeo, sideWallMat);
      sideL.rotation.y = -Math.PI / 2;
      sideL.position.set(-LAYER_CONFIG.building1.width * 0.268, -LAYER_CONFIG.building1.height * 0.08, -1.0);

      const sideR = new THREE.Mesh(b1SideGeo, sideWallMat);
      sideR.rotation.y = Math.PI / 2;
      sideR.position.set(LAYER_CONFIG.building1.width * 0.268, -LAYER_CONFIG.building1.height * 0.08, -1.0);

      group.add(front, sideL, sideR);
      group.userData.frontMat = mat;
      return group;
    });

    // Pool: Building 2 (Depth-Displaced + Normal-Relit Brutalist Tower + Flush 3D Concrete Side Walls)
    const b2Geo = new THREE.PlaneGeometry(
      LAYER_CONFIG.building2.width,
      LAYER_CONFIG.building2.height,
      64,
      112
    );
    const b2SideGeo = new THREE.PlaneGeometry(5.0, LAYER_CONFIG.building2.height * 0.68);
    this.pools.building2 = this._makePool(18, () => {
      const group = new THREE.Group();
      const mat = createBuildingMaterial({
        colorMap: this.textures.building2,
        depthMap: this.textures.building2Depth,
        normalMap: this.textures.building2Normals,
      });
      mat.uniforms.uDepthScale.value = 2.0;
      const front = new THREE.Mesh(b2Geo, mat);

      const sideL = new THREE.Mesh(b2SideGeo, sideWallMat);
      sideL.rotation.y = -Math.PI / 2;
      sideL.position.set(-LAYER_CONFIG.building2.width * 0.270, -LAYER_CONFIG.building2.height * 0.10, -1.05);

      const sideR = new THREE.Mesh(b2SideGeo, sideWallMat);
      sideR.rotation.y = Math.PI / 2;
      sideR.position.set(LAYER_CONFIG.building2.width * 0.270, -LAYER_CONFIG.building2.height * 0.10, -1.05);

      group.add(front, sideL, sideR);
      group.userData.frontMat = mat;
      return group;
    });

    // Pool: Passing Elevated Metro Train (6 coupled carriages for a majestic ~4s musical crossing!)
    const trainGeo = new THREE.PlaneGeometry(LAYER_CONFIG.train.width, LAYER_CONFIG.train.height);
    const trainMat = createCutoutMaterial({
      colorMap: this.textures.passingTrain,
      emissiveBoost: 0.95,
      motionBlur: 0.0055,
      fogAmount: 0.05,
    });
    this.pools.train = this._makePool(3, () => {
      const group = new THREE.Group();
      for (let c = -2.5; c <= 2.5; c += 1) {
        const car = new THREE.Mesh(trainGeo, trainMat);
        car.position.x = c * (LAYER_CONFIG.train.width * 0.94);
        group.add(car);
      }
      return group;
    });
  }

  _makePool(count, factory) {
    const items = [];
    for (let i = 0; i < count; i++) {
      const obj = factory();
      obj.visible = false;
      this.scene.add(obj);
      items.push(obj);
    }
    return items;
  }

  _buildCatenaryWires() {
    // 2 taut, rigid overhead steel catenary wires receding cleanly into the 3/4 horizon (no artificial bounce!)
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x141822,
      transparent: true,
      opacity: 0.72,
    });

    const heights = [3.35, 2.78];
    for (let w = 0; w < heights.length; w++) {
      const z = LAYER_CONFIG.pillar.z + 0.22 - w * 0.14;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-24, heights[w], z),
        new THREE.Vector3(185, heights[w], z),
      ]);
      const line = new THREE.Line(geo, wireMat);
      this.scene.add(line);
      this.catenaryLines.push({ line });
    }
  }

  _buildWindowOverlay() {
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.windowMat = createWindowMaterial({
      frameMap: this.textures.windowFrame,
      normalMap: this.textures.windowNormals,
    });
    const quad = new THREE.Mesh(quadGeo, this.windowMat);
    this.overlayScene.add(quad);
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth || 360;
    const h = parent.clientHeight || 640;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = 9 / 16;
    this.camera.updateProjectionMatrix();
  }

  update(dt, currentBeat, events) {
    if (!this.ready) return;
    this.time += dt;

    const bar = currentBeat / 4;
    const sec = getSectionInfo(bar);

    // 1. Subtle train suspension sway & rhythmic kick micro-thump
    const beatFrac = currentBeat % 1;
    const kickBump = sec.kick ? Math.exp(-beatFrac * 10.0) * 0.036 : 0.0;
    const swayX = Math.sin(this.time * 1.35) * 0.03;
    const swayY = Math.sin(this.time * 2.5) * 0.022 + Math.sin(this.time * 16.0) * 0.0035 - kickBump;
    this.camera.position.set(swayX, 0.25 + swayY, 0);
    this.camera.rotation.y = -CAMERA_YAW + Math.sin(this.time * 0.7) * 0.004;
    this.camera.rotation.z = Math.sin(this.time * 1.05) * 0.004;

    // 2. Seamless, ultra-slow sky drift (oscillates strictly within [0.04, 0.24] — zero seam ever!)
    if (this.skyMesh) {
      this.textures.skyBackdrop.offset.x = 0.14 + 0.10 * Math.sin(currentBeat * 0.008);
    }

    // 3. Scroll viaduct guardrail posts smoothly at true physical train speed
    const railStep = 2.8;
    const railScroll = (currentBeat * TRAIN_SPEED) % railStep;
    for (let i = 0; i < this.viaductRails.length; i++) {
      this.viaductRails[i].position.x = -16 + i * railStep - railScroll;
    }

    // 4. Reset pools & place all visible events along the 3/4 viaduct corridor
    const used = { pillar: 0, streetlamp: 0, building1: 0, building2: 0, train: 0 };
    for (const key of Object.keys(this.pools)) {
      for (const obj of this.pools[key]) obj.visible = false;
    }

    let closestLampX = 0;
    let closestLampBeatDist = 999;
    let trainLightX = 0;
    let trainFlash = 0;

    for (const ev of events) {
      const pool = this.pools[ev.type];
      if (!pool) continue;
      const idx = used[ev.type];
      if (idx >= pool.length) continue;

      const cfg = LAYER_CONFIG[ev.type];
      const beatDelta = ev.beat - currentBeat;

      // Exact playhead center in 3/4 perspective: xPlayhead = -z * tan(CAMERA_YAW)
      // When beatDelta === 0, this object crosses dead-center of the 9:16 train window!
      const xPlayhead = -cfg.z * TAN_YAW;
      const x = xPlayhead + beatDelta * cfg.speed;

      // Frustum cull behind camera or far beyond horizon (keep 6-carriage train visible longer!)
      const minBeat = ev.type === 'train' ? -6.0 : -3.2;
      if (beatDelta < minBeat || beatDelta > 18.0) continue;

      const obj = pool[idx];
      used[ev.type]++;
      obj.visible = true;

      // Photographic "playhead" pulse right as the object crosses center (beatDelta ≈ 0)
      const hitPulse = Math.exp(-Math.pow(beatDelta * 4.5, 2));

      if (ev.type === 'pillar') {
        obj.position.set(x, cfg.y, cfg.z);
      } else if (ev.type === 'streetlamp') {
        obj.position.set(x, cfg.y, cfg.z);
        // Subtle 35mm film halation pulse right on the hi-hat hit (no cartoonish orb)
        const glow = obj.userData.glow;
        if (glow) {
          const sx = 0.78 + hitPulse * 0.34;
          const sy = 0.48 + hitPulse * 0.20;
          glow.scale.set(sx, sy, 1);
          glow.material.opacity = 0.22 + hitPulse * 0.24;
        }
        if (Math.abs(beatDelta) < closestLampBeatDist) {
          closestLampBeatDist = Math.abs(beatDelta);
          closestLampX = x - xPlayhead;
        }
      } else if (ev.type === 'train') {
        obj.position.set(x, cfg.y, cfg.z);
        const env = Math.max(0, 1.0 - Math.abs(beatDelta) / 3.2);
        // Subtle rhythmic golden window pulse matching the 16th-note musical carriage rush
        const carriagePulse = 0.68 + 0.32 * Math.sin(currentBeat * Math.PI * 4.0);
        const proximity = env * carriagePulse;
        if (proximity > trainFlash) {
          trainFlash = proximity;
          trainLightX = x;
        }
      } else if (ev.type === 'building1' || ev.type === 'building2') {
        // Pitch-mapped silhouette height so higher notes = taller buildings on the musical staff!
        const pitchNorm = Math.max(0, Math.min(1, (ev.pitch - 52) / 22));
        const scaleY = 0.86 + pitchNorm * 0.28;
        const scaleX = 0.94 + ev.variant * 0.12;
        const zOffset = (ev.variant - 0.5) * 3.0;
        const zFinal = cfg.z + zOffset;
        const xFinal = -zFinal * TAN_YAW + beatDelta * cfg.speed;

        obj.scale.set(scaleX, scaleY, 1);
        obj.position.set(xFinal, cfg.y + (scaleY - 1) * 4.6, zFinal);

        // Update custom Nano Banana 3 depth + normal relighting shader on front facade
        const mat = obj.userData.frontMat;
        mat.uniforms.uFlipX.value = ev.variant > 0.5 ? 1.0 : 0.0;
        mat.uniforms.uBeatGlow.value = hitPulse * (0.95 + ev.velocity * 0.45);
        const distFog = THREE.MathUtils.clamp(beatDelta * 0.025, 0.0, 0.45);
        mat.uniforms.uFogAmount.value = 0.12 + distFog;
        const warmShift = 0.94 + ev.variant * 0.12;
        mat.uniforms.uTint.value.setRGB(warmShift, 0.97, 1.05 - ev.variant * 0.1);
      }
    }

    // 6. Push real-time sodium lamp & passing-train lights to visible buildings
    const lampIntensity = Math.max(0.25, 1.25 - closestLampBeatDist * 0.65);
    const lampPlayheadX = -LAYER_CONFIG.streetlamp.z * TAN_YAW;
    for (const key of ['building1', 'building2']) {
      for (let i = 0; i < used[key]; i++) {
        const u = this.pools[key][i].userData.frontMat.uniforms;
        u.uLampLightPos.value.set(lampPlayheadX + closestLampX, 2.0, LAYER_CONFIG.streetlamp.z);
        u.uLampLightIntensity.value = lampIntensity;
        u.uTrainLightPos.value.set(trainLightX, -2.0, LAYER_CONFIG.train.z);
        u.uTrainLightIntensity.value = trainFlash * 1.6;
      }
    }

    // 7. Update Train Window Frame Normal Relighting & Glass Reflection
    if (this.windowMat) {
      this.windowMat.uniforms.uTime.value = this.time;
      this.windowMat.uniforms.uLightX.value = THREE.MathUtils.clamp(closestLampX / 6.5, -1.5, 1.5);
      this.windowMat.uniforms.uLightIntensity.value = lampIntensity * 0.9;
      this.windowMat.uniforms.uTrainFlash.value = trainFlash;
      this.windowMat.uniforms.uSway.value.set(swayX * 4.0, swayY * 4.0);
    }

    // 8. Render 3D world + Train Window Foreground Pass
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.overlayScene, this.overlayCamera);
  }
}
