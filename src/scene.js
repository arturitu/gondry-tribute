import * as THREE from 'three';
import { createBuildingMaterial, createCutoutMaterial, createWindowMaterial } from './shaders.js';
import { getSectionInfo } from './music.js';

// Layer depth & horizontal scroll speed (world units per beat)
// Speed scales naturally with depth so foreground viaduct poles rush past while
// midground buildings glide in true 3D perspective — all hitting x = 0 on their exact beat!
const LAYER_CONFIG = {
  pillar:     { z: -8.8,  speed: 14.5, width: 5.4,  height: 9.6,  y: -0.2 },
  streetlamp: { z: -11.4, speed: 12.2, width: 4.5,  height: 8.0,  y: -0.3 },
  train:      { z: -14.2, speed: 24.0, width: 17.5, height: 9.8,  y: -1.1 }, // opposite-direction express!
  building1:  { z: -26.5, speed: 7.4,  width: 11.2, height: 19.9, y: -0.9 },
  building2:  { z: -31.5, speed: 6.4,  width: 12.4, height: 22.0, y: -0.6 },
};

// Procedural soft radial glow texture for sodium streetlamps
function createLampGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 224, 150, 0.95)');
  g.addColorStop(0.25, 'rgba(255, 160, 62, 0.55)');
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
    this.renderer.toneMappingExposure = 1.04;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1222);

    // 9:16 cinema perspective camera looking out the train window
    this.camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.1, 220);
    this.camera.position.set(0, 0.15, 0);

    // Separate overlay scene for camera-locked train window frame & dirty glass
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
                // Depth & Normal maps stay linear; color plates use sRGB
                const isData = key.includes('Depth') || key.includes('Normals');
                tex.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.generateMipmaps = false;
                if (key === 'skyBackdrop') {
                  tex.wrapS = THREE.RepeatWrapping;
                  tex.wrapT = THREE.ClampToEdgeWrapping;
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
    // Wide panoramic dusk sky + distant city skyline aligned to the viaduct horizon
    const geo = new THREE.PlaneGeometry(175, 92);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.skyBackdrop,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(geo, mat);
    this.skyMesh.position.set(0, 17.5, -105);
    this.scene.add(this.skyMesh);
  }

  _buildViaductAndTracks() {
    // Grounded 3D elevated steel viaduct deck, steel railing & parallel tracks along bottom of window
    this.viaductGroup = new THREE.Group();

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x181c26,
      roughness: 0.72,
      metalness: 0.58,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x4b5362,
      roughness: 0.35,
      metalness: 0.85,
    });
    const groundMat = new THREE.MeshBasicMaterial({
      color: 0x0b0e18,
    });

    // Ambient & warm city bounce lights for the 3D viaduct metalwork
    const hemi = new THREE.HemisphereLight(0x52699a, 0x3b2618, 1.25);
    this.scene.add(hemi);
    const warmLight = new THREE.DirectionalLight(0xff9c4a, 0.9);
    warmLight.position.set(-4, -2, -6);
    this.scene.add(warmLight);

    // Dark urban valley floor below the viaduct so sky never shows beneath the steel deck
    const cityFloor = new THREE.Mesh(new THREE.PlaneGeometry(180, 95), groundMat);
    cityFloor.rotation.x = -Math.PI / 2;
    cityFloor.position.set(0, -8.5, -52);
    this.viaductGroup.add(cityFloor);

    // Viaduct steel girder deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(90, 1.4, 7.5), steelMat);
    deck.position.set(0, -3.95, -9.8);
    this.viaductGroup.add(deck);

    // Parallel steel rails (for the oncoming train track!)
    const rail1 = new THREE.Mesh(new THREE.BoxGeometry(90, 0.12, 0.14), railMat);
    rail1.position.set(0, -3.2, -12.6);
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(90, 0.12, 0.14), railMat);
    rail2.position.set(0, -3.2, -14.8);
    this.viaductGroup.add(rail1, rail2);

    // Viaduct steel parapet edge + horizontal safety rails
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(90, 0.08, 0.09), steelMat);
    topBar.position.set(0, -2.25, -7.8);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(90, 0.06, 0.07), steelMat);
    midBar.position.set(0, -2.75, -7.8);
    this.viaductGroup.add(topBar, midBar);

    // Scrolling vertical guardrail posts along the viaduct edge
    const postGeo = new THREE.BoxGeometry(0.11, 1.4, 0.11);
    for (let i = 0; i < 30; i++) {
      const post = new THREE.Mesh(postGeo, steelMat);
      post.position.set((i - 15) * 2.2, -2.95, -7.8);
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
      motionBlur: 0.0045,
      fogAmount: 0.06,
    });
    this.pools.pillar = this._makePool(14, () => new THREE.Mesh(pillarGeo, pillarMat));

    // Pool: Sodium Streetlamps (Hi-Hats) with real warm additive volumetric glow halo
    const lampGeo = new THREE.PlaneGeometry(LAYER_CONFIG.streetlamp.width, LAYER_CONFIG.streetlamp.height);
    const lampMat = createCutoutMaterial({
      colorMap: this.textures.streetlamp,
      emissiveBoost: 0.75,
      motionBlur: 0.002,
      fogAmount: 0.08,
    });
    const glowMat = new THREE.SpriteMaterial({
      map: lampGlowTex,
      color: 0xffb156,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.85,
    });
    this.pools.streetlamp = this._makePool(24, () => {
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(lampGeo, lampMat);
      const glow = new THREE.Sprite(glowMat);
      // Positioned directly over the glowing sodium lamp head in streetlamp.jpg
      glow.position.set(-1.02, 3.32, 0.15);
      glow.scale.set(2.5, 2.5, 1);
      group.add(mesh, glow);
      return group;
    });

    // Pool: Building 1 (Depth-Displaced + Normal-Relit 2.5D Residential Apartments)
    const b1Geo = new THREE.PlaneGeometry(
      LAYER_CONFIG.building1.width,
      LAYER_CONFIG.building1.height,
      72,
      128
    );
    this.pools.building1 = this._makePool(16, () => {
      const mat = createBuildingMaterial({
        colorMap: this.textures.building1,
        depthMap: this.textures.building1Depth,
        normalMap: this.textures.building1Normals,
      });
      return new THREE.Mesh(b1Geo, mat);
    });

    // Pool: Building 2 (Depth-Displaced + Normal-Relit Brutalist Tower with Water Tank & Neon)
    const b2Geo = new THREE.PlaneGeometry(
      LAYER_CONFIG.building2.width,
      LAYER_CONFIG.building2.height,
      72,
      128
    );
    this.pools.building2 = this._makePool(16, () => {
      const mat = createBuildingMaterial({
        colorMap: this.textures.building2,
        depthMap: this.textures.building2Depth,
        normalMap: this.textures.building2Normals,
      });
      return new THREE.Mesh(b2Geo, mat);
    });

    // Pool: Passing Elevated Metro Train (3 coupled carriages rushing past!)
    const trainGeo = new THREE.PlaneGeometry(LAYER_CONFIG.train.width, LAYER_CONFIG.train.height);
    const trainMat = createCutoutMaterial({
      colorMap: this.textures.passingTrain,
      emissiveBoost: 0.9,
      motionBlur: 0.008,
      fogAmount: 0.05,
    });
    this.pools.train = this._makePool(3, () => {
      const group = new THREE.Group();
      for (let c = -1; c <= 1; c++) {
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
    // 2 swooping overhead railway catenary wires undulating continuously between pillars
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x161a24,
      transparent: true,
      opacity: 0.78,
    });

    for (let w = 0; w < 2; w++) {
      const points = [];
      const segs = 90;
      for (let i = 0; i <= segs; i++) {
        points.push(new THREE.Vector3(0, 0, -8.55 - w * 0.12));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(geo, wireMat);
      this.scene.add(line);
      this.catenaryLines.push({ line, segs, offsetY: w === 0 ? 3.55 : 2.95, sag: w === 0 ? 0.55 : 0.14 });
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
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt, currentBeat, events) {
    if (!this.ready) return;
    this.time += dt;

    const bar = currentBeat / 4;
    const sec = getSectionInfo(bar);

    // 1. Subtle train suspension sway & rhythmic track micro-vibration
    const beatFrac = currentBeat % 1;
    const kickBump = sec.kick ? Math.exp(-beatFrac * 9.0) * 0.032 : 0.0;
    const swayX = Math.sin(this.time * 1.4) * 0.035;
    const swayY = Math.sin(this.time * 2.7) * 0.025 + Math.sin(this.time * 17.0) * 0.004 - kickBump;
    this.camera.position.set(swayX, 0.15 + swayY, 0);
    this.camera.rotation.z = Math.sin(this.time * 1.1) * 0.0045;

    // 2. Slow twilight sky drift
    if (this.skyMesh) {
      this.textures.skyBackdrop.offset.x = (currentBeat * 0.0045) % 1;
    }

    // 3. Scroll viaduct guardrail posts smoothly at foreground track speed
    const railStep = 2.2;
    const railSpan = this.viaductRails.length * railStep;
    const railScroll = (currentBeat * LAYER_CONFIG.pillar.speed) % railStep;
    for (let i = 0; i < this.viaductRails.length; i++) {
      this.viaductRails[i].position.x = (i * railStep - railSpan / 2) - railScroll;
    }

    // 4. Update swooping 3D catenary wires locked to pillar spacing (1 pillar per beat)
    const spanLen = LAYER_CONFIG.pillar.speed; // 1 beat between pillars
    for (const wire of this.catenaryLines) {
      const posAttr = wire.line.geometry.attributes.position;
      for (let i = 0; i <= wire.segs; i++) {
        const x = -14 + (28 * i) / wire.segs;
        // Phase along the span between consecutive pillars
        const worldPhase = (x + currentBeat * spanLen) / spanLen;
        const t = worldPhase - Math.floor(worldPhase); // 0..1 between two pillars
        const sagY = -4.0 * wire.sag * t * (1.0 - t);
        posAttr.setXYZ(i, x, wire.offsetY + sagY, wire.line.geometry.attributes.position.getZ(i));
      }
      posAttr.needsUpdate = true;
    }

    // 5. Reset pools before placing active scheduled events
    const used = { pillar: 0, streetlamp: 0, building1: 0, building2: 0, train: 0 };
    for (const key of Object.keys(this.pools)) {
      for (const obj of this.pools[key]) obj.visible = false;
    }

    // Track nearest active sodium lamp & passing train for real-time normal relighting!
    let closestLampX = 0;
    let closestLampDist = 999;
    let trainLightX = 0;
    let trainFlash = 0;

    for (const ev of events) {
      const pool = this.pools[ev.type];
      if (!pool) continue;
      const idx = used[ev.type];
      if (idx >= pool.length) continue;

      const cfg = LAYER_CONFIG[ev.type];
      const beatDelta = ev.beat - currentBeat;

      // Exact Michel Gondry sync: object crosses x = 0 at exact beatDelta = 0!
      // Passing train moves right-to-left faster; all static city objects scroll right-to-left
      const x = beatDelta * cfg.speed;

      // Cull far outside 9:16 frustum
      if (Math.abs(x) > 48) continue;

      const obj = pool[idx];
      used[ev.type]++;
      obj.visible = true;

      if (ev.type === 'pillar') {
        obj.position.set(x, cfg.y, cfg.z);
      } else if (ev.type === 'streetlamp') {
        obj.position.set(x, cfg.y, cfg.z);
        if (Math.abs(x) < closestLampDist) {
          closestLampDist = Math.abs(x);
          closestLampX = x;
        }
      } else if (ev.type === 'train') {
        obj.position.set(x, cfg.y, cfg.z);
        const proximity = Math.max(0, 1.0 - Math.abs(x) / 26.0);
        if (proximity > trainFlash) {
          trainFlash = proximity;
          trainLightX = x;
        }
      } else if (ev.type === 'building1' || ev.type === 'building2') {
        // Subtle pitch-mapped height & organic variation so repeated buildings feel like a real city
        const pitchNorm = Math.max(0, Math.min(1, (ev.pitch - 52) / 24));
        const scaleY = 0.88 + pitchNorm * 0.24;
        const scaleX = 0.92 + ev.variant * 0.16;
        const zJitter = (ev.variant - 0.5) * 4.5;
        obj.scale.set(scaleX, scaleY, 1);
        obj.position.set(x, cfg.y + (scaleY - 1) * 5.2, cfg.z + zJitter);

        // Update custom building shader uniforms (depth + normals relighting + beat window glow)
        const mat = obj.material;
        mat.uniforms.uFlipX.value = ev.variant > 0.52 ? 1.0 : 0.0;
        const triggerGlow = Math.exp(-Math.pow(beatDelta * 3.8, 2));
        mat.uniforms.uBeatGlow.value = triggerGlow * ev.velocity;
        mat.uniforms.uFogAmount.value = 0.16 + Math.abs(zJitter) * 0.025 + (1.0 - sec.intensity) * 0.08;
        // Subtle warm/cool architectural tint variety
        const warmShift = 0.92 + ev.variant * 0.14;
        mat.uniforms.uTint.value.setRGB(warmShift, 0.96, 1.06 - ev.variant * 0.12);
      }
    }

    // 6. Push real-time sodium lamp & passing-train lights to all visible buildings
    const lampIntensity = Math.max(0.25, 1.15 - closestLampDist * 0.08);
    for (const key of ['building1', 'building2']) {
      for (let i = 0; i < used[key]; i++) {
        const u = this.pools[key][i].material.uniforms;
        u.uLampLightPos.value.set(closestLampX, 2.2, LAYER_CONFIG.streetlamp.z);
        u.uLampLightIntensity.value = lampIntensity;
        u.uTrainLightPos.value.set(trainLightX, -1.0, LAYER_CONFIG.train.z);
        u.uTrainLightIntensity.value = trainFlash * 1.4;
      }
    }

    // 7. Update camera-locked Train Window Frame Normal Relighting & Glass Reflection
    if (this.windowMat) {
      this.windowMat.uniforms.uTime.value = this.time;
      this.windowMat.uniforms.uLightX.value = THREE.MathUtils.clamp(closestLampX / 8.0, -1.5, 1.5);
      this.windowMat.uniforms.uLightIntensity.value = lampIntensity * 0.85;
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
