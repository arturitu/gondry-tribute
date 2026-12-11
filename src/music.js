// Procedural Web Audio engine — Gondry Tribute
// 116 BPM living musical score: reveals one visual/musical instrument at a time
// with clear empty-sky gaps so every silhouette reads unmistakably as a musical note.

export const BPM = 116;
export const SECONDS_PER_BEAT = 60 / BPM;
export const STEPS_PER_BEAT = 4; // 16th-note resolution
export const LOOP_BARS = 32;
export const LOOP_BEATS = LOOP_BARS * 4;

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 4-chord dusk progression (Am9 -> Fmaj9 -> Dm9 -> Em7)
const CHORD_PROGRESSION = [
  { root: 45, chord: [57, 60, 64, 67, 71], arp: [64, 67, 69, 71, 72, 76] }, // Am9
  { root: 41, chord: [53, 57, 60, 64, 67], arp: [60, 64, 65, 67, 69, 72] }, // Fmaj9
  { root: 38, chord: [50, 53, 57, 60, 64], arp: [57, 60, 62, 64, 65, 69] }, // Dm9
  { root: 40, chord: [52, 55, 59, 62, 67], arp: [59, 62, 64, 67, 69, 71] }, // Em7
];

// Sparse, unmistakable rhythmic patterns with generous empty sky between notes!
// Building 1 (3 crisp guitar plucks per bar: beat 1, beat 2.5, beat 3.5)
const ARP_PATTERN_A       = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0];
// Climax Building 1 (adds a 4th pickup note on step 14)
const ARP_PATTERN_A_DENSE = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0];
// Building 2 (distinct call-and-response neon tower on beats 2 & 4)
const ARP_PATTERN_B       = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
// Streetlamps: crisp offbeat hi-hats sitting cleanly halfway between every two viaduct pillars
const HAT_OFFBEAT         = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0];
// Warm bassline
const BASS_PATTERN        = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0];

// Tight 32-bar (~66s) Gondry-style journey that loops seamlessly back to the simple pillars landscape:
//   0-1  : Pillars only (= kick 1-2-3-4, simple open twilight sky)
//   2-5  : + Streetlamps enter early! (= offbeat hi-hats)
//   6-9  : + Building 1 (= spaced 3-note guitar pluck riff + warm bass)
//  10-13 : + Building 2 (= call-and-response neon tower + snare)
//  14-21 : + Passing Express Train every 4 bars (= rhythmic chord rush)
//  22-25 : Blue Hour Breakdown (kick & lamps drop out -> solo floating glowing buildings)
//  26-29 : Full Living Score Climax + Passing Train
//  30-31 : Clean Outro -> strips back to simple pillars so Bar 32 loops seamlessly to Bar 0!
export function getSectionInfo(barFloat) {
  const bar = ((Math.floor(barFloat) % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
  if (bar < 2)  return { index: 0, name: 'pillars',    intensity: 0.38, kick: true,  hats: 0, arpA: 0, arpB: false, bass: false, snare: false, trains: false };
  if (bar < 6)  return { index: 1, name: 'lamps',      intensity: 0.54, kick: true,  hats: 1, arpA: 0, arpB: false, bass: false, snare: false, trains: false };
  if (bar < 10) return { index: 2, name: 'apartments', intensity: 0.70, kick: true,  hats: 1, arpA: 1, arpB: false, bass: true,  snare: false, trains: false };
  if (bar < 14) return { index: 3, name: 'towers',     intensity: 0.84, kick: true,  hats: 1, arpA: 1, arpB: true,  bass: true,  snare: true,  trains: false };
  if (bar < 22) return { index: 4, name: 'crossing',   intensity: 0.96, kick: true,  hats: 1, arpA: 1, arpB: true,  bass: true,  snare: true,  trains: true  };
  if (bar < 26) return { index: 5, name: 'blue_hour',  intensity: 0.46, kick: false, hats: 0, arpA: 1, arpB: false, bass: false, snare: false, trains: false };
  if (bar < 30) return { index: 6, name: 'climax',     intensity: 1.00, kick: true,  hats: 1, arpA: 2, arpB: true,  bass: true,  snare: true,  trains: true  };
  return               { index: 7, name: 'outro',      intensity: 0.42, kick: true,  hats: 0, arpA: 0, arpB: false, bass: false, snare: false, trains: false };
}

// Pure deterministic generator: every visual element maps 1:1 to a musical note/hit
export function getStepEvents(stepIndex) {
  if (stepIndex < 0) return [];
  const beat = stepIndex / STEPS_PER_BEAT;
  const bar = Math.floor(stepIndex / 16);
  const stepInBar = stepIndex % 16;
  const sec = getSectionInfo(bar);
  const chordIdx = Math.floor(bar / 2) % CHORD_PROGRESSION.length;
  const harmony = CHORD_PROGRESSION[chordIdx];

  const events = [];

  // 1. PILLARS = Kick on beats 1, 2, 3, 4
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
  }

  // 2. STREETLAMPS = Offbeat hi-hats (cleanly halfway between pillars)
  if (sec.hats > 0 && HAT_OFFBEAT[stepInBar]) {
    const open = stepInBar === 10;
    events.push({
      id: stepIndex * 10 + 2,
      type: 'streetlamp',
      beat,
      stepIndex,
      velocity: open ? 0.92 : 0.68,
      open,
      pitch: open ? 76 : 72,
      variant: hash01(stepIndex * 3.1),
    });
  }

  // 3. BUILDING 1 = Spaced plucked guitar arpeggio (clear silhouettes with open sky between them)
  const arpPattern = sec.arpA === 2 ? ARP_PATTERN_A_DENSE : ARP_PATTERN_A;
  if (sec.arpA > 0 && arpPattern[stepInBar]) {
    // Memorable repeating 3-note contour per chord
    const contour = stepInBar === 0 ? 0 : stepInBar === 6 ? 2 : stepInBar === 10 ? 4 : 3;
    const midi = harmony.arp[contour % harmony.arp.length];
    events.push({
      id: stepIndex * 10 + 3,
      type: 'building1',
      beat,
      stepIndex,
      velocity: stepInBar === 0 ? 0.95 : 0.78,
      pitch: midi,
      variant: hash01(stepIndex * 5.7),
    });
  }

  // 4. BUILDING 2 = Call-and-response resonant neon tower on beats 2 & 4
  if (sec.arpB && ARP_PATTERN_B[stepInBar]) {
    const contour = stepInBar === 4 ? 1 : 5;
    const midi = harmony.arp[contour % harmony.arp.length] - 12;
    events.push({
      id: stepIndex * 10 + 4,
      type: 'building2',
      beat,
      stepIndex,
      velocity: 0.88,
      pitch: midi,
      variant: hash01(stepIndex * 7.3),
    });
  }

  // 5. PASSING TRAIN = Dramatic musical carriage rush every 4 bars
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

  // 6. LIGHTNING CLIMAX = Structural downbeat drop at Bar 14 (crossing entry) & Bar 26 (post-breakdown climax)
  const loopBar = ((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
  if ((loopBar === 14 || loopBar === 26) && stepInBar === 0) {
    events.push({
      id: stepIndex * 10 + 6,
      type: 'lightning',
      beat,
      stepIndex,
      velocity: loopBar === 26 ? 1.0 : 0.85,
      pitch: 36,
      variant: hash01(stepIndex * 11.3),
    });
  }

  // 7. OUTRO RESOLUTION (Bar 30): clear descending 4-note guitar cadence resolving cleanly into Bar 0 (Am9)
  if (loopBar === 30 && (stepInBar === 0 || stepInBar === 4 || stepInBar === 8 || stepInBar === 12)) {
    const cadenceNotes = [76, 74, 72, 71]; // E5 -> D5 -> C5 -> B4 -> resolves to A (Bar 0!)
    const midi = cadenceNotes[stepInBar / 4];
    events.push({
      id: stepIndex * 10 + 3,
      type: 'building1',
      beat,
      stepIndex,
      velocity: 0.92 - (stepInBar / 16) * 0.2,
      pitch: midi,
      variant: hash01(stepIndex * 5.7),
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

    this.rumbleGain = null;
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4.2;
    this.compressor.attack.value = 0.006;
    this.compressor.release.value = 0.18;

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.86;

    this.compressor.connect(this.master);
    this.master.connect(this.ctx.destination);

    // Stereo ping-pong dotted-8th delay
    this.delayInput = this.ctx.createGain();
    this.delayInput.gain.value = 0.36;

    const dTimeL = SECONDS_PER_BEAT * 0.75;
    const dTimeR = SECONDS_PER_BEAT * 0.5;
    this.delayL = this.ctx.createDelay(2.0);
    this.delayR = this.ctx.createDelay(2.0);
    this.delayL.delayTime.value = dTimeL;
    this.delayR.delayTime.value = dTimeR;

    const fbL = this.ctx.createGain();
    const fbR = this.ctx.createGain();
    fbL.gain.value = 0.36;
    fbR.gain.value = 0.32;

    const dFilter = this.ctx.createBiquadFilter();
    dFilter.type = 'lowpass';
    dFilter.frequency.value = 2400;

    const panL = this.ctx.createStereoPanner();
    const panR = this.ctx.createStereoPanner();
    panL.pan.value = -0.6;
    panR.pan.value = 0.6;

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

    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this._initRailBed();
  }

  _initRailBed() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 110;
    bp.Q.value = 1.5;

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
      this.rumbleGain.gain.setTargetAtTime(0.075, now, 0.8);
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

  getVisibleEvents(beatsBehind = 4, beatsAhead = 18) {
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

    // Warm dusk pad on every 2-bar chord change
    if (stepInBar === 0 && bar % 2 === 0) {
      this._playPad(time, harmony.chord, SECONDS_PER_BEAT * 8.2, sec.intensity);
    }

    // Warm bassline anchored with Building 1
    if (sec.bass && BASS_PATTERN[stepInBar]) {
      this._playBass(time, midiToFreq(harmony.root), SECONDS_PER_BEAT * 0.55, sec.intensity);
    }

    // Snare accent on beats 2 & 4 when towers are active
    if (sec.snare && (stepInBar === 4 || stepInBar === 12)) {
      this._playSnare(time, 0.36 * sec.intensity);
    }

    // Bar 31 turnaround pickup (soft double-hat + crisp snare on beat 4) hooking cleanly into Bar 0 Beat 1!
    const loopBar = ((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
    if (loopBar === 31 && stepInBar === 12) {
      this._playSnare(time, 0.28);
    }
    if (loopBar === 31 && stepInBar === 14) {
      this._playHat(time, 0.72, true);
    }

    // Trigger passing train musical swell 2 full beats BEFORE center crossing (stepInBar 0 -> peaks at stepInBar 8!)
    if (sec.trains && (bar % 4 === 2) && stepInBar === 0) {
      this._playPassingTrain(time, harmony.chord);
    }

    // 1:1 visual-to-audio triggers
    const events = getStepEvents(stepIndex);
    for (const ev of events) {
      if (ev.type === 'pillar') {
        this._playKick(time, ev.velocity);
      } else if (ev.type === 'streetlamp') {
        this._playHat(time, ev.velocity, ev.open);
      } else if (ev.type === 'building1') {
        this._playGuitarPluck(time, midiToFreq(ev.pitch), ev.velocity, -0.2 + ev.variant * 0.4);
      } else if (ev.type === 'building2') {
        this._playNeonSynth(time, midiToFreq(ev.pitch), ev.velocity, 0.28 - ev.variant * 0.56);
      } else if (ev.type === 'lightning') {
        this._playLightningDrop(time, ev.velocity);
      }
    }
  }

  _playKick(time, vel) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.075);
    osc.frequency.exponentialRampToValueAtTime(34, time + 0.28);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.75 * vel, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.34);

    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(400, time);
    clickOsc.frequency.exponentialRampToValueAtTime(85, time + 0.02);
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
    hp.frequency.value = open ? 6000 : 8200;

    const gain = this.ctx.createGain();
    const dur = open ? 0.18 : 0.055;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime((open ? 0.18 : 0.13) * vel, time + 0.003);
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
    bp.frequency.value = 1800;
    bp.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.24 * vel, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.compressor);
    gain.connect(this.delayInput);

    src.start(time, Math.random() * 0.4, 0.21);
  }

  // Distinct bright plucked guitar tone bound 1:1 to Building 1
  _playGuitarPluck(time, freq, vel, panVal) {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2.002, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.8;
    filter.frequency.setValueAtTime(freq * 7.0, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.4), time + 0.28);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.20 * vel, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.48);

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
    osc1.stop(time + 0.52);
    osc2.stop(time + 0.52);
  }

  // Distinct resonant metallic/neon chord stab bound 1:1 to Building 2
  _playNeonSynth(time, freq, vel, panVal) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const fifth = this.ctx.createOscillator();
    fifth.type = 'triangle';
    fifth.frequency.setValueAtTime(freq * 1.498, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 3.5, time);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.15, time + 0.34);
    filter.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.19 * vel, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);

    const pan = this.ctx.createStereoPanner();
    pan.pan.value = panVal;

    osc.connect(filter);
    fifth.connect(filter);
    filter.connect(gain);
    gain.connect(pan);
    pan.connect(this.compressor);
    pan.connect(this.delayInput);

    osc.start(time);
    fifth.start(time);
    osc.stop(time + 0.46);
    fifth.stop(time + 0.46);
  }

  _playBass(time, freq, dur, intensity) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340 + intensity * 340, time);
    lp.frequency.exponentialRampToValueAtTime(135, time + dur);
    lp.Q.value = 2.8;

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
    lp.frequency.setValueAtTime(480 + intensity * 720, time);
    lp.frequency.linearRampToValueAtTime(860 + intensity * 540, time + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(450, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.048, time + 1.2);
    gain.gain.setValueAtTime(0.046, time + dur - 1.2);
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

  // Musically integrated 2-bar passing train: starts right as carriage 1 enters (step 0), peaks at center (step 8)
  _playPassingTrain(time, chordMidis) {
    const peakAt = time + SECONDS_PER_BEAT * 2.0;
    const endAt = time + SECONDS_PER_BEAT * 4.5;
    const startAt = Math.max(this.ctx.currentTime, time);

    // Resonant lowpass filter sweeping open cleanly as the train approaches, then closing
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(300, startAt);
    filter.frequency.exponentialRampToValueAtTime(3400, peakAt);
    filter.frequency.exponentialRampToValueAtTime(260, endAt);

    // Tempo-locked 16th-note trance/big-beat gate synced to the passing carriage windows!
    const gate = this.ctx.createGain();
    gate.gain.setValueAtTime(0.55, startAt);
    const lfo = this.ctx.createOscillator();
    const lfoDepth = this.ctx.createGain();
    lfo.type = 'sawtooth';
    lfo.frequency.value = (BPM / 60) * 4.0; // crisp 16th-note rhythmic pump
    lfoDepth.gain.value = 0.42;
    lfo.connect(lfoDepth);
    lfoDepth.connect(gate.gain);

    // Musical swell envelope rising from entry to center crossing, then fading smoothly as tail exits
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(0.19, peakAt);
    env.gain.exponentialRampToValueAtTime(0.0001, endAt);

    // Stereo sweep matching the train crossing right-to-left
    const pan = this.ctx.createStereoPanner();
    pan.pan.setValueAtTime(0.8, startAt);
    pan.pan.linearRampToValueAtTime(-0.8, endAt);

    filter.connect(gate);
    gate.connect(env);
    env.connect(pan);
    pan.connect(this.compressor);
    pan.connect(this.delayInput);

    // Lush detuned chord + high octave shimmer
    const notes = chordMidis && chordMidis.length ? chordMidis.slice(0, 4) : [57, 60, 64, 67];
    notes.forEach((m, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const oct = i >= 2 ? 12 : 0;
      osc.frequency.setValueAtTime(midiToFreq(m + oct) * (1 + (i - 1.5) * 0.0025), startAt);
      osc.connect(filter);
      osc.start(startAt);
      osc.stop(endAt + 0.05);
    });

    lfo.start(startAt);
    lfo.stop(endAt + 0.05);
  }

  // Musical lightning climax drop: crisp bright crash + deep sub-bass drop + warm filtered thunder tail
  _playLightningDrop(time, vel = 1.0) {
    // 1. Deep cinematic sub-bass drop (78 Hz -> 28 Hz)
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(78, time);
    sub.frequency.exponentialRampToValueAtTime(30, time + 1.1);
    subGain.gain.setValueAtTime(0.0001, time);
    subGain.gain.linearRampToValueAtTime(0.45 * vel, time + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, time + 1.6);
    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(time);
    sub.stop(time + 1.65);

    // 2. Crisp electronic cymbal crash + stereo delay wash
    const crashSrc = this.ctx.createBufferSource();
    crashSrc.buffer = this.noiseBuffer;
    crashSrc.loop = true;
    const crashHP = this.ctx.createBiquadFilter();
    crashHP.type = 'highpass';
    crashHP.frequency.setValueAtTime(4800, time);
    crashHP.frequency.exponentialRampToValueAtTime(2200, time + 1.4);
    const crashGain = this.ctx.createGain();
    crashGain.gain.setValueAtTime(0.0001, time);
    crashGain.gain.linearRampToValueAtTime(0.22 * vel, time + 0.006);
    crashGain.gain.exponentialRampToValueAtTime(0.0001, time + 1.5);
    crashSrc.connect(crashHP);
    crashHP.connect(crashGain);
    crashGain.connect(this.compressor);
    crashGain.connect(this.delayInput);
    crashSrc.start(time);
    crashSrc.stop(time + 1.55);

    // 3. Distant low-passed thunder rumble tail tucked musically under the groove
    const thunderSrc = this.ctx.createBufferSource();
    thunderSrc.buffer = this.noiseBuffer;
    thunderSrc.loop = true;
    const thunderLP = this.ctx.createBiquadFilter();
    thunderLP.type = 'lowpass';
    thunderLP.frequency.setValueAtTime(360, time);
    thunderLP.frequency.exponentialRampToValueAtTime(85, time + 2.6);
    const thunderGain = this.ctx.createGain();
    thunderGain.gain.setValueAtTime(0.0001, time);
    thunderGain.gain.linearRampToValueAtTime(0.26 * vel, time + 0.09);
    thunderGain.gain.exponentialRampToValueAtTime(0.0001, time + 2.8);
    thunderSrc.connect(thunderLP);
    thunderLP.connect(thunderGain);
    thunderGain.connect(this.compressor);
    thunderSrc.start(time);
    thunderSrc.stop(time + 2.85);
  }
}
