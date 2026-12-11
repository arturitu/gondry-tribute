// Procedural Web Audio engine inspired by The Chemical Brothers' "Star Guitar"
// Generates a hypnotic 122 BPM evolving track and exposes an exact musical timeline
// so every 3D landscape element crosses the train window at the exact millisecond of its note.

export const BPM = 122;
export const SECONDS_PER_BEAT = 60 / BPM;
export const STEPS_PER_BEAT = 4; // 16th-note resolution
export const LOOP_BARS = 64;
export const LOOP_BEATS = LOOP_BARS * 4;

// Deterministic hash for repeatable organic variations per beat/id
function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 4-bar harmonic progression in A minor / Dorian dusk mood
// [bassMidi, chordMidis, arpScaleMidis]
const CHORD_PROGRESSION = [
  { root: 45, chord: [57, 60, 64, 67, 71], arp: [64, 67, 69, 71, 72, 76] }, // Am9
  { root: 41, chord: [53, 57, 60, 64, 67], arp: [60, 64, 65, 67, 69, 72] }, // Fmaj9
  { root: 38, chord: [50, 53, 57, 60, 64], arp: [57, 60, 62, 64, 65, 69] }, // Dm9
  { root: 40, chord: [52, 55, 59, 62, 67], arp: [59, 62, 64, 67, 69, 71] }, // Em7(9)
];

// Iconic Star Guitar–style syncopated 16th-note building riff patterns
const ARP_PATTERN_A = [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0];
const ARP_PATTERN_B = [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1];
const BASS_PATTERN = [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const HAT_DENSE = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 0];
const HAT_FULL = [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1];

// Section structure across 64 bars (loops smoothly, rich cityscape right from bar 0)
export function getSectionInfo(barFloat) {
  const bar = ((Math.floor(barFloat) % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
  if (bar < 4)  return { index: 0, name: 'departure',  intensity: 0.48, kick: true,  hats: 1, arpA: true,  arpB: false, bass: false, snare: false, trains: false };
  if (bar < 12) return { index: 1, name: 'lights',     intensity: 0.68, kick: true,  hats: 2, arpA: true,  arpB: true,  bass: true,  snare: false, trains: false };
  if (bar < 20) return { index: 2, name: 'viaduct',    intensity: 0.85, kick: true,  hats: 2, arpA: true,  arpB: true,  bass: true,  snare: true,  trains: true  };
  if (bar < 32) return { index: 3, name: 'crossing',   intensity: 0.96, kick: true,  hats: 2, arpA: true,  arpB: true,  bass: true,  snare: true,  trains: true  };
  if (bar < 40) return { index: 4, name: 'blue_hour',  intensity: 0.45, kick: false, hats: 1, arpA: true,  arpB: false, bass: false, snare: false, trains: false };
  if (bar < 56) return { index: 5, name: 'climax',     intensity: 1.00, kick: true,  hats: 2, arpA: true,  arpB: true,  bass: true,  snare: true,  trains: true  };
  return               { index: 6, name: 'horizon',    intensity: 0.62, kick: true,  hats: 1, arpA: true,  arpB: true,  bass: true,  snare: false, trains: false };
}

// Pure deterministic generator: returns all visual/musical events for a single 16th-note step index
export function getStepEvents(stepIndex) {
  if (stepIndex < 0) return [];
  const beat = stepIndex / STEPS_PER_BEAT;
  const bar = Math.floor(stepIndex / 16);
  const stepInBar = stepIndex % 16;
  const sec = getSectionInfo(bar);
  const chordIdx = Math.floor(bar / 2) % CHORD_PROGRESSION.length;
  const harmony = CHORD_PROGRESSION[chordIdx];

  const events = [];

  // 1. PILLARS (Kick on every quarter note when kick is active, or half-note in breakdown)
  if (sec.kick && stepInBar % 4 === 0) {
    events.push({
      id: stepIndex * 10 + 1,
      type: 'pillar',
      beat,
      stepIndex,
      velocity: stepInBar === 0 ? 1.0 : 0.88,
      pitch: 36,
      variant: hash01(stepIndex * 1.7),
    });
  } else if (!sec.kick && stepInBar % 8 === 0) {
    // Breakdown: sparse ghostly pillars every 2 beats
    events.push({
      id: stepIndex * 10 + 1,
      type: 'pillar',
      beat,
      stepIndex,
      velocity: 0.45,
      pitch: 36,
      variant: hash01(stepIndex * 1.7),
      silentKick: true,
    });
  }

  // 2. STREETLAMPS (Hi-hats — offbeat 8ths or dense 16ths)
  const hatActive = sec.hats === 2 ? HAT_FULL[stepInBar] : HAT_DENSE[stepInBar];
  if (hatActive) {
    const open = stepInBar % 4 === 2;
    events.push({
      id: stepIndex * 10 + 2,
      type: 'streetlamp',
      beat,
      stepIndex,
      velocity: open ? 0.85 : 0.48,
      open,
      pitch: open ? 76 : 72,
      variant: hash01(stepIndex * 3.1),
    });
  }

  // 3. BUILDING 1 (Warm residential apartments -> Hypnotic Star Guitar plucked arpeggio)
  if (sec.arpA && ARP_PATTERN_A[stepInBar]) {
    const noteIdx = (stepInBar + bar * 2) % harmony.arp.length;
    const midi = harmony.arp[noteIdx];
    events.push({
      id: stepIndex * 10 + 3,
      type: 'building1',
      beat,
      stepIndex,
      velocity: 0.72 + 0.25 * hash01(stepIndex * 2.3),
      pitch: midi,
      variant: hash01(stepIndex * 5.7),
    });
  } else if (!sec.arpA && stepInBar === 0 && bar % 2 === 0) {
    // Intro: occasional distant apartment silhouette on chord change
    events.push({
      id: stepIndex * 10 + 3,
      type: 'building1',
      beat,
      stepIndex,
      velocity: 0.5,
      pitch: harmony.arp[0],
      variant: hash01(stepIndex * 5.7),
      ambientOnly: true,
    });
  }

  // 4. BUILDING 2 (Brutalist neon tower -> Counter-melody / synth stab & bass anchor)
  if (sec.arpB && ARP_PATTERN_B[stepInBar]) {
    const noteIdx = (stepInBar * 3 + bar) % harmony.arp.length;
    const midi = harmony.arp[noteIdx] - 12;
    events.push({
      id: stepIndex * 10 + 4,
      type: 'building2',
      beat,
      stepIndex,
      velocity: 0.75 + 0.2 * hash01(stepIndex * 4.1),
      pitch: midi,
      variant: hash01(stepIndex * 7.3),
    });
  }

  // 5. PASSING TRAIN (Snare/whoosh climax event every 4 bars on beat 3 during crossing/climax)
  if (sec.trains && (bar % 4 === 2) && stepInBar === 8) {
    events.push({
      id: stepIndex * 10 + 5,
      type: 'train',
      beat,
      stepIndex,
      velocity: 1.0,
      pitch: 48,
      variant: hash01(stepIndex * 9.9),
    });
  }

  return events;
}

export class StarGuitarAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.delayL = null;
    this.delayR = null;
    this.noiseBuffer = null;

    this.isPlaying = false;
    this.startTime = 0;
    this.pausedBeat = 0;
    this.nextStepToSchedule = 0;
    this.schedulerTimer = null;

    // Live reactive envelopes for subtle visual polish
    this.kickPulse = 0;
    this.snarePulse = 0;
    this.trainWhoosh = 0;

    // Rail rumble nodes
    this.rumbleGain = null;
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // Master bus with warm glue compression
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.006;
    this.compressor.release.value = 0.18;

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;

    this.compressor.connect(this.master);
    this.master.connect(this.ctx.destination);

    // Stereo ping-pong dotted-8th delay for the signature Star Guitar shimmer
    this.delayInput = this.ctx.createGain();
    this.delayInput.gain.value = 0.42;

    const dTimeL = SECONDS_PER_BEAT * 0.75; // dotted 8th
    const dTimeR = SECONDS_PER_BEAT * 0.5;  // 8th
    this.delayL = this.ctx.createDelay(2.0);
    this.delayR = this.ctx.createDelay(2.0);
    this.delayL.delayTime.value = dTimeL;
    this.delayR.delayTime.value = dTimeR;

    const fbL = this.ctx.createGain();
    const fbR = this.ctx.createGain();
    fbL.gain.value = 0.42;
    fbR.gain.value = 0.38;

    const dFilter = this.ctx.createBiquadFilter();
    dFilter.type = 'lowpass';
    dFilter.frequency.value = 2600;

    const panL = this.ctx.createStereoPanner();
    const panR = this.ctx.createStereoPanner();
    panL.pan.value = -0.65;
    panR.pan.value = 0.65;

    this.delayInput.connect(dFilter);
    dFilter.connect(this.delayL);
    this.delayL.connect(panL);
    panL.connect(this.compressor);

    this.delayL.connect(fbL);
    fbL.connect(this.delayR);
    this.delayR.connect(panR);
    panR.connect(this.compressor);
    this.delayR.connect(fbR);
    fbR.connect(this.delayL);

    // Pre-build 2s white noise buffer for hats, snares, train whoosh, and rail bed
    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous subtle elevated-train rail ambience
    this._initRailBed();
  }

  _initRailBed() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 115;
    bp.Q.value = 1.4;

    this.rumbleGain = this.ctx.createGain();
    this.rumbleGain.gain.value = 0.0;

    src.connect(bp);
    bp.connect(this.rumbleGain);
    this.rumbleGain.connect(this.compressor);
    src.start();
  }

  async start() {
    this.init();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (this.isPlaying) return;

    this.isPlaying = true;
    const now = this.ctx.currentTime;
    this.startTime = now - this.pausedBeat * SECONDS_PER_BEAT;
    this.nextStepToSchedule = Math.floor(this.pausedBeat * STEPS_PER_BEAT);

    if (this.rumbleGain) {
      this.rumbleGain.gain.setTargetAtTime(0.085, now, 0.8);
    }

    this._schedule();
    this.schedulerTimer = setInterval(() => this._schedule(), 25);
  }

  pause() {
    if (!this.isPlaying || !this.ctx) return;
    this.pausedBeat = this.getCurrentBeat();
    this.isPlaying = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.rumbleGain) {
      this.rumbleGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.15);
    }
  }

  toggle() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.start();
    }
  }

  getCurrentBeat() {
    if (!this.ctx || !this.isPlaying) return this.pausedBeat;
    return Math.max(0, (this.ctx.currentTime - this.startTime) / SECONDS_PER_BEAT);
  }

  // Collect all scheduled visual events around currentBeat for 3D rendering
  getVisibleEvents(beatsBehind = 4, beatsAhead = 14) {
    const currentBeat = this.getCurrentBeat();
    const minStep = Math.max(0, Math.floor((currentBeat - beatsBehind) * STEPS_PER_BEAT));
    const maxStep = Math.ceil((currentBeat + beatsAhead) * STEPS_PER_BEAT);
    const list = [];
    for (let s = minStep; s <= maxStep; s++) {
      const stepEvents = getStepEvents(s);
      for (let i = 0; i < stepEvents.length; i++) {
        list.push(stepEvents[i]);
      }
    }
    return list;
  }

  _schedule() {
    if (!this.isPlaying || !this.ctx) return;
    const lookaheadSec = 0.14;
    const now = this.ctx.currentTime;

    while (true) {
      const stepTime = this.startTime + (this.nextStepToSchedule / STEPS_PER_BEAT) * SECONDS_PER_BEAT;
      if (stepTime > now + lookaheadSec) break;
      this._triggerStep(this.nextStepToSchedule, Math.max(now, stepTime));
      this.nextStepToSchedule++;
    }
  }

  _triggerStep(stepIndex, time) {
    const bar = Math.floor(stepIndex / 16);
    const stepInBar = stepIndex % 16;
    const sec = getSectionInfo(bar);
    const chordIdx = Math.floor(bar / 2) % CHORD_PROGRESSION.length;
    const harmony = CHORD_PROGRESSION[chordIdx];

    // Warm Juno dusk pad on every 2-bar chord change
    if (stepInBar === 0 && bar % 2 === 0) {
      this._playPad(time, harmony.chord, SECONDS_PER_BEAT * 8.2, sec.intensity);
    }

    // Driving warm bassline
    if (sec.bass && BASS_PATTERN[stepInBar]) {
      const octaveBoost = stepInBar === 14 ? 12 : 0;
      this._playBass(time, midiToFreq(harmony.root + octaveBoost), SECONDS_PER_BEAT * 0.45, sec.intensity);
    }

    // Crisp snare/clap on beats 2 & 4 during viaduct/crossing/climax
    if (sec.snare && (stepInBar === 4 || stepInBar === 12)) {
      this._playSnare(time, 0.42 * sec.intensity);
    }

    // Trigger sounds bound 1:1 to visual landscape objects
    const events = getStepEvents(stepIndex);
    for (const ev of events) {
      if (ev.type === 'pillar' && !ev.silentKick) {
        this._playKick(time, ev.velocity);
      } else if (ev.type === 'streetlamp') {
        this._playHat(time, ev.velocity, ev.open);
      } else if (ev.type === 'building1' && !ev.ambientOnly) {
        this._playStarGuitarPluck(time, midiToFreq(ev.pitch), ev.velocity, -0.25 + ev.variant * 0.5);
      } else if (ev.type === 'building2') {
        this._playNeonSynth(time, midiToFreq(ev.pitch), ev.velocity, 0.35 - ev.variant * 0.7);
      } else if (ev.type === 'train') {
        this._playPassingTrain(time);
      }
    }
  }

  _playKick(time, vel) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.075);
    osc.frequency.exponentialRampToValueAtTime(34, time + 0.28);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.72 * vel, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.34);

    // Soft punchy click transient
    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(420, time);
    clickOsc.frequency.exponentialRampToValueAtTime(90, time + 0.02);
    clickGain.gain.setValueAtTime(0.18 * vel, time);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.025);

    osc.connect(gain);
    gain.connect(this.compressor);
    clickOsc.connect(clickGain);
    clickGain.connect(this.compressor);

    osc.start(time);
    osc.stop(time + 0.36);
    clickOsc.start(time);
    clickOsc.stop(time + 0.03);
  }

  _playHat(time, vel, open) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 6200 : 8400;

    const gain = this.ctx.createGain();
    const dur = open ? 0.16 : 0.045;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime((open ? 0.16 : 0.11) * vel, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.compressor);

    src.start(time, Math.random() * 0.5, dur + 0.02);
  }

  _playSnare(time, vel) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 0.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.28 * vel, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.compressor);
    gain.connect(this.delayInput);

    src.start(time, Math.random() * 0.4, 0.22);
  }

  // Iconic warm filtered plucked guitar/arp tone
  _playStarGuitarPluck(time, freq, vel, panVal) {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2.002, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.6;
    filter.frequency.setValueAtTime(freq * 6.5, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.4), time + 0.26);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.16 * vel, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);

    const pan = this.ctx.createStereoPanner();
    pan.pan.value = panVal;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(pan);
    pan.connect(this.compressor);
    pan.connect(this.delayInput);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.45);
    osc2.stop(time + 0.45);
  }

  // Deeper metallic/neon counter-melody for building_2
  _playNeonSynth(time, freq, vel, panVal) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 3.2, time);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.1, time + 0.3);
    filter.Q.value = 2.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.15 * vel, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.38);

    const pan = this.ctx.createStereoPanner();
    pan.pan.value = panVal;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(pan);
    pan.connect(this.compressor);
    pan.connect(this.delayInput);

    osc.start(time);
    sub.start(time);
    osc.stop(time + 0.42);
    sub.stop(time + 0.42);
  }

  _playBass(time, freq, dur, intensity) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360 + intensity * 380, time);
    lp.frequency.exponentialRampToValueAtTime(140, time + dur);
    lp.Q.value = 3.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.24, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.compressor);

    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  _playPad(time, midis, dur, intensity) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520 + intensity * 780, time);
    lp.frequency.linearRampToValueAtTime(920 + intensity * 600, time + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(480, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.052, time + 1.1);
    gain.gain.setValueAtTime(0.05, time + dur - 1.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    lp.connect(gain);
    gain.connect(this.compressor);

    midis.forEach((m, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(m) * (1 + (idx - 2) * 0.0018), time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    });
  }

  // Dramatic passing elevated train whoosh (Doppler filter sweep)
  _playPassingTrain(time) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(220, time - 0.35);
    bp.frequency.exponentialRampToValueAtTime(1450, time);
    bp.frequency.exponentialRampToValueAtTime(180, time + 0.75);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, Math.max(this.ctx.currentTime, time - 0.35));
    gain.gain.linearRampToValueAtTime(0.32, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.8);

    const pan = this.ctx.createStereoPanner();
    pan.pan.setValueAtTime(0.85, Math.max(this.ctx.currentTime, time - 0.35));
    pan.pan.linearRampToValueAtTime(-0.85, time + 0.75);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(pan);
    pan.connect(this.compressor);

    const startAt = Math.max(this.ctx.currentTime, time - 0.35);
    src.start(startAt);
    src.stop(time + 0.85);
  }
}
