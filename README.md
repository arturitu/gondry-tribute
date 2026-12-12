![Gondry Tribute — Real-Time 3D Composition with Nano Banana 3 Layers](./assets/readme_header.jpg)

# Gondry Tribute (9:16)

A real-time **9:16** 3D audiovisual tribute to **Michel Gondry's** iconic [*Star Guitar*](https://youtu.be/0S43IwBF0uM?is=iIU4SvRmPR1kjYsq) music video — built with **vanilla Three.js**, **procedural Web Audio API**, and **Nano Banana 3** dense visual perception maps (created entirely from a phone using **Google Antigravity** with **Gemini 4 Neon**).

**[▶ Live Demo](https://arturitu.github.io/gondry-tribute/)**

---

## How It Works

* **Living Musical Score (1:1 Audio-Visual Sync):** A zero-sample procedural Web Audio engine (116 BPM, seamless 32-bar loop) drives the 3D world directly from `AudioContext.currentTime`. Every passing element crosses the center of the train window at the exact millisecond its sound triggers:
  * **Viaduct pillars** → kick drum
  * **Sodium streetlamps** → offbeat hi-hats
  * **Apartment buildings (`building_1`)** → plucked guitar arpeggio (height mapped to pitch)
  * **Brutalist neon towers (`building_2`)** → call-and-response synth & snare
  * **6-carriage express train** → tempo-synced 16th-note gated chord rush & cool cabin strobe
  * **3D branching lightning** → structural climax sub-drop & crash
* **Nano Banana 3 → Real-Time 2.5D/3D Pipeline:** All visual layers (metro door frame, buildings, viaduct pillars, streetlamps, oncoming train, dusk sky) were generated with **Nano Banana 3** alongside pixel-aligned **grayscale depth maps** (for 3D vertex displacement) and **camera-space 3D surface normal maps** (for real-time dynamic relighting across both building facades and the brushed-steel metro door).
* **Wet Glass Compositor:** Renders the 3D scene to an offscreen `WebGLRenderTarget` and composites real-time refracting raindrops (landing/fading beads, gravity-falling drops, and subtle wind-inertia streaks) plus 35mm film grain.
* **Zero-Bundler Vanilla Stack:** Pure HTML/CSS/ES Modules with Three.js via `importmap`, locked to exact `9:16` across mobile and desktop, with Screen Wake Lock and tab-visibility auto-pause.

---

## Inspiration & Credits

* **Michel Gondry & The Chemical Brothers** — [*Star Guitar* (Official Music Video)](https://youtu.be/0S43IwBF0uM?is=iIU4SvRmPR1kjYsq)
* **Google AI Studio** — [Promptable Visual Perception with Nano Banana 3](https://aistudio.google.com/learn/visual-perception-with-nano-banana-3)
* **Shikhar (`@xikhar` at `@fal`)** — [`playbanana3`](https://github.com/xikhar/playbanana3) (inspiration for the Nano Banana 3 depth + normal-map real-time Three.js relighting workflow)

---

## Run Locally

No build step required — serve the root directory with any static server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
