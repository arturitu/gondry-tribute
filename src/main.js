import { GondryScene } from './scene.js?v=16';
import { StarGuitarAudio, getStepEvents, STEPS_PER_BEAT } from './music.js?v=16';

const canvas = document.getElementById('webgl');
const overlay = document.getElementById('overlay');
const statusText = document.getElementById('status-text');
const audioToggle = document.getElementById('audio-toggle');

const scene = new GondryScene(canvas);
const audio = new StarGuitarAudio();

let started = false;
let idleBeat = 0;
let lastTime = performance.now();
let wakeLock = null;

async function acquireWakeLock() {
  if (!('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch (_) {
    // Ignore if browser denies wake lock (e.g., low battery mode)
  }
}

async function releaseWakeLock() {
  if (!wakeLock) return;
  try {
    await wakeLock.release();
  } catch (_) {}
  wakeLock = null;
}

overlay.classList.add('loading');

scene
  .loadAssets((progress) => {
    const pct = Math.round(progress * 100);
    statusText.textContent = `LOADING 35MM LAYERS ${pct}%`;
  })
  .then(() => {
    overlay.classList.remove('loading');
    statusText.textContent = 'TAP TO BOARD';
  })
  .catch((err) => {
    console.error('Asset loading failed:', err);
    statusText.textContent = 'ERROR LOADING ASSETS';
  });

function showPausedState() {
  statusText.textContent = 'PAUSED — TAP TO RESUME';
  overlay.classList.remove('hidden');
  releaseWakeLock();
}

async function startExperience() {
  if (!scene.ready) return;
  if (!started) {
    started = true;
    overlay.classList.add('hidden');
    audioToggle.classList.remove('hidden');
    await audio.start();
    acquireWakeLock();
  }
}

const inspiredLink = document.getElementById('inspired-link');
if (inspiredLink) {
  inspiredLink.addEventListener('click', (e) => e.stopPropagation());
}

// Provisional Window A / Window B live comparison buttons
const winButtons = document.querySelectorAll('.win-btn');
winButtons.forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const variant = btn.dataset.win;
    scene.setWindowVariant(variant);
    winButtons.forEach((b) => b.classList.toggle('active', b === btn));
  });
});

overlay.addEventListener('click', startExperience);
overlay.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    startExperience();
  }
});

// Tap anywhere while playing to pause/resume cleanly without cluttering the screen
audioToggle.addEventListener('click', () => {
  if (!started) return;
  audio.toggle();
  if (!audio.isPlaying) {
    showPausedState();
  } else {
    overlay.classList.add('hidden');
    acquireWakeLock();
  }
});

// If overlay is clicked while paused, resume
overlay.addEventListener('click', () => {
  if (started && !audio.isPlaying) {
    audio.start();
    overlay.classList.add('hidden');
    acquireWakeLock();
  }
});

// Auto-pause cleanly if the user switches tabs or leaves the browser app
document.addEventListener('visibilitychange', () => {
  if (document.hidden && started && audio.isPlaying) {
    audio.pause();
    showPausedState();
  }
});
window.addEventListener('pagehide', () => {
  if (started && audio.isPlaying) {
    audio.pause();
    showPausedState();
  }
});

window.addEventListener('resize', () => scene.resize());
if ('ResizeObserver' in window) {
  new ResizeObserver(() => scene.resize()).observe(document.getElementById('viewport'));
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!scene.ready) return;

  // Before pressing Play, gently glide through a rich cityscape preview
  let beat;
  if (!started) {
    idleBeat += dt * 0.42;
    beat = 48.0 + (idleBeat % 16.0);
  } else {
    beat = audio.getCurrentBeat();
  }

  const events = audio.isPlaying
    ? audio.getVisibleEvents(7, 18)
    : getPreviewEvents(beat);

  scene.update(dt, beat, events);
}

// Helper for pre-play atmospheric preview before AudioContext starts
function getPreviewEvents(beat) {
  const minStep = Math.max(0, Math.floor((beat - 7) * STEPS_PER_BEAT));
  const maxStep = Math.ceil((beat + 18) * STEPS_PER_BEAT);
  const list = [];
  for (let s = minStep; s <= maxStep; s++) {
    const stepEvents = getStepEvents(s);
    for (let i = 0; i < stepEvents.length; i++) list.push(stepEvents[i]);
  }
  return list;
}

requestAnimationFrame(animate);
