// Procedural 140 BPM Dubstep + 80s Electronic Chiptune Synthesizer
// Persists seamlessly across Astro ViewTransitions

const BASS_ROOT_SEQ = [
  32.70, 32.70, 65.41, 32.70,  0,     32.70, 38.89, 32.70,
  32.70, 0,     65.41, 58.27,  48.99, 43.65, 38.89, 36.71,
  51.91, 51.91, 103.83,51.91,  0,     51.91, 58.27, 65.41,
  51.91, 0,     77.78, 65.41,  58.27, 51.91, 48.99, 43.65,
  43.65, 43.65, 87.31, 43.65,  0,     43.65, 51.91, 58.27,
  43.65, 0,     87.31, 77.78,  65.41, 58.27, 51.91, 43.65,
  48.99, 48.99, 97.99, 48.99,  51.91, 48.99, 61.74, 73.42,
  97.99, 87.31, 77.78, 73.42,  65.41, 61.74, 51.91, 48.99
];

const WOBBLE_RATES = [
  2.33, 2.33, 7.00, 7.00, 0, 4.66, 9.33, 9.33,
  4.66, 0,    7.00, 7.00, 9.33, 9.33, 14.0, 14.0
];

const JUNO_CHORDS = [
  [130.81, 155.56, 196.00, 233.08, 293.66],
  [103.83, 130.81, 155.56, 196.00, 233.08],
  [174.61, 207.65, 261.63, 311.13, 392.00],
  [196.00, 246.94, 293.66, 349.23, 415.30]
];

const OUTRUN_LEAD_MELODY = [
  523.25, 0, 622.25, 587.33, 523.25, 0, 392.00, 466.16,
  523.25, 587.33, 622.25, 783.99, 698.46, 622.25, 587.33, 0,
  622.25, 0, 698.46, 622.25, 523.25, 0, 415.30, 523.25,
  587.33, 622.25, 698.46, 830.61, 783.99, 698.46, 622.25, 587.33,
  698.46, 0, 783.99, 698.46, 622.25, 0, 523.25, 622.25,
  698.46, 783.99, 932.33, 783.99, 698.46, 622.25, 523.25, 0,
  587.33, 0, 622.25, 698.46, 783.99, 0, 932.33, 830.61,
  783.99, 698.46, 622.25, 587.33, 493.88, 523.25, 587.33, 783.99
];

let audioCtx = null;
let masterBus = null;
let delayBus = null;
let droneOsc = null;
let droneGain = null;
let noiseBuffer = null;
let seqTimer = null;
let currentStep64 = 0;
let audioActive = false;
let warpBoost = 0;
let lastAudioTapTime = 0;

function isMobile() {
  return window.innerWidth < 820;
}

function initAudioEngine() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioCtx = new AudioContextClass();

    masterBus = audioCtx.createGain();
    masterBus.gain.value = 0.55;
    masterBus.connect(audioCtx.destination);

    delayBus = audioCtx.createDelay(1.0);
    delayBus.delayTime.value = 0.321;
    const delayFeedback = audioCtx.createGain();
    delayFeedback.gain.value = 0.36;
    const delayFilter = audioCtx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2600;

    delayBus.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayBus);
    delayFilter.connect(masterBus);

    const bufSize = Math.floor(audioCtx.sampleRate * 1.0);
    noiseBuffer = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    droneOsc = audioCtx.createOscillator();
    droneGain = audioCtx.createGain();
    droneOsc.type = 'sawtooth';
    droneOsc.frequency.value = 55;
    const droneFilter = audioCtx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 140;
    droneGain.gain.value = 0.0;
    droneOsc.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(masterBus);
    droneOsc.start(0);
  }

  if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
    audioCtx.resume();
  }
  try {
    const unlockBuf = audioCtx.createBuffer(1, 1, 22050);
    const unlockSrc = audioCtx.createBufferSource();
    unlockSrc.buffer = unlockBuf;
    unlockSrc.connect(audioCtx.destination);
    unlockSrc.start(0);
  } catch (_) {}
}

export function setChiptuneWarpBoost(level) {
  warpBoost = Math.max(0, Math.min(2, level));
  if (droneOsc && audioCtx && audioActive) {
    droneOsc.frequency.setTargetAtTime(55 + warpBoost * 110, audioCtx.currentTime, 0.05);
  }
}

export function playVortexSwoosh(direction = 'in') {
  if (!audioCtx || !audioActive) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  if (direction === 'in') {
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.36);
  } else {
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.32);
  }
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
  osc.connect(gain);
  gain.connect(masterBus || audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.39);
}

export function playBlipSound(freq = 880, duration = 0.08) {
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.5, now + duration);
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(masterBus || audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export function isChiptuneActive() {
  return audioActive;
}

export function toggleChiptune(onStateChange) {
  const nowMs = performance.now();
  if (nowMs - lastAudioTapTime < 220) return audioActive;
  lastAudioTapTime = nowMs;

  initAudioEngine();
  if (!audioCtx) return false;
  if (audioCtx.state !== 'running') {
    audioCtx.resume();
  }

  audioActive = !audioActive;

  if (audioActive) {
    if (droneGain) droneGain.gain.setTargetAtTime(0.032, audioCtx.currentTime, 0.1);
    currentStep64 = 0;
    if (seqTimer) clearInterval(seqTimer);
    const stepMs = (60 / 140 / 4) * 1000;
    stepChiptuneSequencer();
    seqTimer = setInterval(stepChiptuneSequencer, stepMs);
  } else {
    if (droneGain) droneGain.gain.setTargetAtTime(0.0, audioCtx.currentTime, 0.08);
    if (seqTimer) {
      clearInterval(seqTimer);
      seqTimer = null;
    }
  }

  if (typeof onStateChange === 'function') {
    onStateChange(audioActive);
  }
  return audioActive;
}

function stepChiptuneSequencer() {
  if (!audioActive || !audioCtx) return;
  if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
    audioCtx.resume();
  }
  const step16 = currentStep64 % 16;
  const barIdx = Math.floor(currentStep64 / 16);
  const stepDur = 60 / 140 / 4;

  playDubstep80sDrums(step16, barIdx);

  const bassFreq = BASS_ROOT_SEQ[currentStep64];
  const lfoRate = WOBBLE_RATES[step16];
  if (bassFreq > 0) {
    playDubstepWobbleBass(bassFreq, stepDur * 1.9, lfoRate, step16 === 0 || step16 === 14);
  }

  if (step16 === 0 || step16 === 6 || step16 === 12) {
    const chordVoices = isMobile() ? JUNO_CHORDS[barIdx].slice(0, 3) : JUNO_CHORDS[barIdx];
    play80sJunoPolysynthChord(chordVoices, step16 === 0 ? stepDur * 5.5 : stepDur * 2.8);
  }

  const leadFreq = OUTRUN_LEAD_MELODY[currentStep64];
  if (leadFreq > 0) {
    play80sOutrunLead(leadFreq, stepDur * 1.75);
  }

  const chordNotes = JUNO_CHORDS[barIdx];
  const arpBase = chordNotes[currentStep64 % chordNotes.length] * 2;
  playYM2149ChipArp(arpBase, stepDur * 0.9, step16);

  warpBoost *= 0.85;
  currentStep64 = (currentStep64 + 1) % 64;
}

function playDubstep80sDrums(step16, barIdx) {
  const now = audioCtx.currentTime;

  if (step16 === 0 || step16 === 10 || (barIdx % 2 === 1 && step16 === 7)) {
    const osc = audioCtx.createOscillator();
    const clickOsc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.24);

    clickOsc.type = 'square';
    clickOsc.frequency.setValueAtTime(820, now);
    clickOsc.frequency.exponentialRampToValueAtTime(95, now + 0.025);

    gain.gain.setValueAtTime(0.30, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    clickOsc.connect(gain);
    gain.connect(masterBus);

    osc.start(now);
    clickOsc.start(now);
    osc.stop(now + 0.26);
    clickOsc.stop(now + 0.03);
  }

  if (step16 === 8) {
    const bodyOsc = audioCtx.createOscillator();
    const bodyGain = audioCtx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(235, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(98, now + 0.11);
    bodyGain.gain.setValueAtTime(0.22, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(masterBus);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.15);

    const noiseSrc = audioCtx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    const bandpass = audioCtx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1850;
    bandpass.Q.value = 0.75;

    const nGain = audioCtx.createGain();
    nGain.gain.setValueAtTime(0.20, now);
    nGain.gain.setValueAtTime(0.17, now + 0.14);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    noiseSrc.connect(bandpass);
    bandpass.connect(nGain);
    nGain.connect(masterBus);
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.23);
  }

  if (barIdx % 2 === 1 && step16 >= 13) {
    const tomPitches = [220, 175, 130];
    const startPitch = tomPitches[step16 - 13] || 130;
    const tomOsc = audioCtx.createOscillator();
    const tomGain = audioCtx.createGain();
    tomOsc.type = 'triangle';
    tomOsc.frequency.setValueAtTime(startPitch, now);
    tomOsc.frequency.exponentialRampToValueAtTime(startPitch * 0.42, now + 0.14);
    tomGain.gain.setValueAtTime(0.16, now);
    tomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    tomOsc.connect(tomGain);
    tomGain.connect(masterBus);
    tomOsc.start(now);
    tomOsc.stop(now + 0.16);
  }

  if (step16 % 2 === 0 || step16 === 11 || step16 === 15) {
    const hatSrc = audioCtx.createBufferSource();
    hatSrc.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;

    const isOpen = step16 === 4 || step16 === 12;
    const hatDur = isOpen ? 0.11 : 0.035;
    const hatGain = audioCtx.createGain();
    hatGain.gain.setValueAtTime(isOpen ? 0.07 : 0.04, now);
    hatGain.gain.exponentialRampToValueAtTime(0.001, now + hatDur);

    hatSrc.connect(hp);
    hp.connect(hatGain);
    hatGain.connect(masterBus);
    hatSrc.start(now);
    hatSrc.stop(now + hatDur + 0.01);
  }
}

function playDubstepWobbleBass(freq, duration, lfoRate, isDropAccent) {
  const now = audioCtx.currentTime;

  const saw1 = audioCtx.createOscillator();
  const saw2 = audioCtx.createOscillator();
  const subOsc = audioCtx.createOscillator();

  saw1.type = 'sawtooth';
  saw2.type = 'sawtooth';
  subOsc.type = 'sine';

  saw1.frequency.setValueAtTime(freq * 2, now);
  saw2.frequency.setValueAtTime(freq * 2, now);
  saw1.detune.value = -18;
  saw2.detune.value = +18;
  subOsc.frequency.setValueAtTime(freq, now);

  if (isDropAccent) {
    saw1.frequency.setValueAtTime(freq * 3, now);
    saw1.frequency.exponentialRampToValueAtTime(freq * 2, now + 0.08);
    saw2.frequency.setValueAtTime(freq * 3, now);
    saw2.frequency.exponentialRampToValueAtTime(freq * 2, now + 0.08);
  }

  const lpFilter = audioCtx.createBiquadFilter();
  lpFilter.type = 'lowpass';
  const boostFreq = Math.min(1800, warpBoost * 950);
  lpFilter.frequency.setValueAtTime(340 + boostFreq, now);
  lpFilter.Q.value = 6.2;

  const formantFilter = audioCtx.createBiquadFilter();
  formantFilter.type = 'peaking';
  formantFilter.frequency.setValueAtTime(1150, now);
  formantFilter.Q.value = 4.0;
  formantFilter.gain.value = 11;

  if (lfoRate > 0) {
    const lfo = audioCtx.createOscillator();
    const lfoDepth = audioCtx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(lfoRate, now);
    lfoDepth.gain.setValueAtTime(780 + boostFreq * 0.5, now);
    lfo.connect(lfoDepth);
    lfoDepth.connect(lpFilter.frequency);
    lfoDepth.connect(formantFilter.frequency);
    lfo.start(now);
    lfo.stop(now + duration);
  }

  const bassGain = audioCtx.createGain();
  bassGain.gain.setValueAtTime(0.13, now);
  bassGain.gain.exponentialRampToValueAtTime(0.008, now + duration);

  const subGain = audioCtx.createGain();
  subGain.gain.setValueAtTime(0.17, now);
  subGain.gain.exponentialRampToValueAtTime(0.005, now + duration);

  saw1.connect(lpFilter);
  saw2.connect(lpFilter);
  lpFilter.connect(formantFilter);
  formantFilter.connect(bassGain);
  bassGain.connect(masterBus);

  subOsc.connect(subGain);
  subGain.connect(masterBus);

  saw1.start(now);
  saw2.start(now);
  subOsc.start(now);
  saw1.stop(now + duration);
  saw2.stop(now + duration);
  subOsc.stop(now + duration);
}

function play80sJunoPolysynthChord(freqs, duration) {
  const now = audioCtx.currentTime;
  const chordFilter = audioCtx.createBiquadFilter();
  chordFilter.type = 'lowpass';
  chordFilter.frequency.setValueAtTime(420, now);
  chordFilter.frequency.exponentialRampToValueAtTime(2400, now + 0.08);
  chordFilter.frequency.exponentialRampToValueAtTime(850, now + duration);
  chordFilter.Q.value = 1.8;

  const chordGain = audioCtx.createGain();
  chordGain.gain.setValueAtTime(0.001, now);
  chordGain.gain.linearRampToValueAtTime(0.042, now + 0.025);
  chordGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  chordFilter.connect(chordGain);
  chordGain.connect(masterBus);
  chordGain.connect(delayBus);

  freqs.forEach((f, idx) => {
    const osc = audioCtx.createOscillator();
    osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(f, now);
    osc.detune.value = (idx - 2) * 7;
    osc.connect(chordFilter);
    osc.start(now);
    osc.stop(now + duration);
  });
}

function play80sOutrunLead(freq, duration) {
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const vibOsc = audioCtx.createOscillator();
  const vibGain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  const gain = audioCtx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(freq * 0.97, now);
  osc.frequency.exponentialRampToValueAtTime(freq, now + 0.03);

  vibOsc.frequency.value = 5.8;
  vibGain.gain.value = 4.5;
  vibOsc.connect(vibGain);
  vibGain.connect(osc.frequency);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(3200, now);
  filter.Q.value = 2.4;

  gain.gain.setValueAtTime(0.04, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(masterBus);
  gain.connect(delayBus);

  osc.start(now);
  vibOsc.start(now);
  osc.stop(now + duration);
  vibOsc.stop(now + duration);
}

function playYM2149ChipArp(freq, duration, step16) {
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = 'square';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.setValueAtTime(freq * 1.1892, now + duration * 0.33);
  osc.frequency.setValueAtTime(freq * 1.4983, now + duration * 0.66);

  const accent = step16 % 4 === 0 ? 0.034 : 0.02;
  gain.gain.setValueAtTime(accent, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(masterBus);
  if (step16 % 4 === 0) gain.connect(delayBus);

  osc.start(now);
  osc.stop(now + duration);
}
