import { GondryScene } from './scene.js';
import { StarGuitarAudio } from './music.js';

const canvas = document.getElementById('webgl');
const overlay = document.getElementById('overlay');
const statusText = document.getElementById('status-text');
const audioToggle = document.getElementById('audio-toggle');

const scene = new GondryScene(canvas);
const audio = new StarGuitarAudio();

let started = false;
let idleBeat = 0;
let lastTime = performance.now();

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

async function startExperience() {
  if (!scene.ready) return;
  if (!started) {
    started = true;
    overlay.classList.add('hidden');
    audioToggle.classList.remove('hidden');
    await audio.start();
  }
}

const inspiredLink = document.getElementById('inspired-link');
if (inspiredLink) {
  inspiredLink.addEventListener('click', (e) => e.stopPropagation());
}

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
    statusText.textContent = 'PAUSED — TAP TO RESUME';
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
  }
});

// If overlay is clicked while paused, resume
overlay.addEventListener('click', () => {
  if (started && !audio.isPlaying) {
    audio.start();
    overlay.classList.add('hidden');
  }
});

window.addEventListener('resize', () => scene.resize());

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
    ? audio.getVisibleEvents(4, 18)
    : getPreviewEvents(beat);

  scene.update(dt, beat, events);
}

// Helper for pre-play atmospheric preview before AudioContext starts
import { getStepEvents, STEPS_PER_BEAT } from './music.js';
function getPreviewEvents(beat) {
  const minStep = Math.max(0, Math.floor((beat - 4) * STEPS_PER_BEAT));
  const maxStep = Math.ceil((beat + 18) * STEPS_PER_BEAT);
  const list = [];
  for (let s = minStep; s <= maxStep; s++) {
    const stepEvents = getStepEvents(s);
    for (let i = 0; i < stepEvents.length; i++) list.push(stepEvents[i]);
  }
  return list;
}

requestAnimationFrame(animate);
