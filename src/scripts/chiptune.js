// Procedural 140 BPM Dubstep + 80s Electronic Chiptune Synthesizer
// Uses a hardware-clock Web Audio lookahead scheduler (background-tab safe)
// and disconnects finished voice chains to prevent audio-graph buildup over time.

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

const STEP_DUR = 60 / 140 / 4; // 16th note at 140 BPM (~0.10714s)
const SCHEDULER_INTERVAL_MS = 25;
const LOOKAHEAD_VISIBLE_S = 0.16;
const LOOKAHEAD_BACKGROUND_S = 1.35; // Covers 1Hz background timer throttling cleanly

let audioCtx = null;
let masterBus = null;
let seqBus = null;
let seqDelaySend = null;
let delayBus = null;
let droneOsc = null;
let droneGain = null;
let noiseBuffer = null;

let schedulerTimer = null;
let nextStepTime = 0;
let currentStep64 = 0;
let audioActive = false;
let warpBoost = 0;
let lastAudioTapTime = 0;
let visibilityBound = false;

function isMobile() {
  return window.innerWidth < 820;
}

function safeDisconnect(nodes) {
  for (let i = 0; i < nodes.length; i++) {
    try {
      nodes[i]?.disconnect();
    } catch (_) {}
  }
}

function createFreshSeqBus() {
  if (!audioCtx || !masterBus) return;
  if (seqBus || seqDelaySend) {
    const oldBus = seqBus;
    const oldDelaySend = seqDelaySend;
    const now = audioCtx.currentTime;
    try {
      if (oldBus) {
        oldBus.gain.cancelScheduledValues(now);
        oldBus.gain.setTargetAtTime(0.0, now, 0.015);
      }
      if (oldDelaySend) {
        oldDelaySend.gain.cancelScheduledValues(now);
        oldDelaySend.gain.setTargetAtTime(0.0, now, 0.015);
      }
      setTimeout(() => safeDisconnect([oldBus, oldDelaySend]), 120);
    } catch (_) {}
  }
  seqBus = audioCtx.createGain();
  seqBus.gain.value = 1.0;
  seqBus.connect(masterBus);

  if (delayBus) {
    seqDelaySend = audioCtx.createGain();
    seqDelaySend.gain.value = 1.0;
    seqDelaySend.connect(delayBus);
  }
}

function initAudioEngine() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioCtx = new AudioContextClass();

    const limiter = audioCtx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 12;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    limiter.connect(audioCtx.destination);

    masterBus = audioCtx.createGain();
    masterBus.gain.value = 0.55;
    masterBus.connect(limiter);

    delayBus = audioCtx.createDelay(1.0);
    delayBus.delayTime.value = 0.321;
    const delayFeedback = audioCtx.createGain();
    delayFeedback.gain.value = 0.34;
    const delayFilter = audioCtx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2600;

    delayBus.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayBus);
    delayFilter.connect(masterBus);

    createFreshSeqBus();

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

  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (audioActive) {
        // Immediately top up the lookahead buffer when backgrounding or returning
        runSchedulerTick();
      }
    });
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
  osc.onended = () => safeDisconnect([osc, gain]);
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
  osc.onended = () => safeDisconnect([osc, gain]);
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
    createFreshSeqBus();
    if (droneGain) droneGain.gain.setTargetAtTime(0.032, audioCtx.currentTime, 0.1);
    currentStep64 = 0;
    nextStepTime = audioCtx.currentTime + 0.03;
    if (schedulerTimer) clearInterval(schedulerTimer);
    runSchedulerTick();
    schedulerTimer = setInterval(runSchedulerTick, SCHEDULER_INTERVAL_MS);
  } else {
    if (droneGain) droneGain.gain.setTargetAtTime(0.0, audioCtx.currentTime, 0.04);
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    // Mute and cleanly cut any pre-scheduled lookahead notes immediately
    createFreshSeqBus();
  }

  if (typeof onStateChange === 'function') {
    onStateChange(audioActive);
  }
  return audioActive;
}

function runSchedulerTick() {
  if (!audioActive || !audioCtx || !seqBus) return;
  if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
    audioCtx.resume();
    return;
  }

  const now = audioCtx.currentTime;
  const lookahead = document.hidden ? LOOKAHEAD_BACKGROUND_S : LOOKAHEAD_VISIBLE_S;

  // If the OS slept or throttled beyond our buffer, skip forward cleanly instead of firing a burst
  if (nextStepTime < now - 0.15) {
    nextStepTime = now + 0.04;
  }

  // Cap steps scheduled per tick for safety
  let guard = 0;
  while (nextStepTime < now + lookahead && guard < 16) {
    scheduleStep(currentStep64, nextStepTime, seqBus, seqDelaySend);
    nextStepTime += STEP_DUR;
    currentStep64 = (currentStep64 + 1) % 64;
    guard++;
  }
}

function scheduleStep(step64, time, bus, dly) {
  const step16 = step64 % 16;
  const barIdx = Math.floor(step64 / 16);

  playDubstep80sDrums(step16, barIdx, time, bus);

  const bassFreq = BASS_ROOT_SEQ[step64];
  const lfoRate = WOBBLE_RATES[step16];
  if (bassFreq > 0) {
    playDubstepWobbleBass(bassFreq, STEP_DUR * 1.9, lfoRate, step16 === 0 || step16 === 14, time, bus);
  }

  if (step16 === 0 || step16 === 6 || step16 === 12) {
    const chordVoices = isMobile() ? JUNO_CHORDS[barIdx].slice(0, 3) : JUNO_CHORDS[barIdx];
    play80sJunoPolysynthChord(chordVoices, step16 === 0 ? STEP_DUR * 5.5 : STEP_DUR * 2.8, time, bus, dly);
  }

  const leadFreq = OUTRUN_LEAD_MELODY[step64];
  if (leadFreq > 0) {
    play80sOutrunLead(leadFreq, STEP_DUR * 1.75, time, bus, dly);
  }

  const chordNotes = JUNO_CHORDS[barIdx];
  const arpBase = chordNotes[step64 % chordNotes.length] * 2;
  playYM2149ChipArp(arpBase, STEP_DUR * 0.9, step16, time, bus, dly);

  warpBoost *= 0.85;
}

function playDubstep80sDrums(step16, barIdx, time, bus) {
  if (step16 === 0 || step16 === 10 || (barIdx % 2 === 1 && step16 === 7)) {
    const osc = audioCtx.createOscillator();
    const clickOsc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(175, time);
    osc.frequency.exponentialRampToValueAtTime(36, time + 0.09);
    osc.frequency.exponentialRampToValueAtTime(28, time + 0.24);

    clickOsc.type = 'square';
    clickOsc.frequency.setValueAtTime(820, time);
    clickOsc.frequency.exponentialRampToValueAtTime(95, time + 0.025);

    gain.gain.setValueAtTime(0.30, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);

    osc.connect(gain);
    clickOsc.connect(gain);
    gain.connect(bus);

    osc.onended = () => safeDisconnect([osc, clickOsc, gain]);
    osc.start(time);
    clickOsc.start(time);
    osc.stop(time + 0.26);
    clickOsc.stop(time + 0.03);
  }

  if (step16 === 8) {
    const bodyOsc = audioCtx.createOscillator();
    const bodyGain = audioCtx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(235, time);
    bodyOsc.frequency.exponentialRampToValueAtTime(98, time + 0.11);
    bodyGain.gain.setValueAtTime(0.22, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(bus);
    bodyOsc.onended = () => safeDisconnect([bodyOsc, bodyGain]);
    bodyOsc.start(time);
    bodyOsc.stop(time + 0.15);

    const noiseSrc = audioCtx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    const bandpass = audioCtx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1850;
    bandpass.Q.value = 0.75;

    const nGain = audioCtx.createGain();
    nGain.gain.setValueAtTime(0.20, time);
    nGain.gain.setValueAtTime(0.17, time + 0.14);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

    noiseSrc.connect(bandpass);
    bandpass.connect(nGain);
    nGain.connect(bus);
    noiseSrc.onended = () => safeDisconnect([noiseSrc, bandpass, nGain]);
    noiseSrc.start(time);
    noiseSrc.stop(time + 0.23);
  }

  if (barIdx % 2 === 1 && step16 >= 13) {
    const tomPitches = [220, 175, 130];
    const startPitch = tomPitches[step16 - 13] || 130;
    const tomOsc = audioCtx.createOscillator();
    const tomGain = audioCtx.createGain();
    tomOsc.type = 'triangle';
    tomOsc.frequency.setValueAtTime(startPitch, time);
    tomOsc.frequency.exponentialRampToValueAtTime(startPitch * 0.42, time + 0.14);
    tomGain.gain.setValueAtTime(0.16, time);
    tomGain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    tomOsc.connect(tomGain);
    tomGain.connect(bus);
    tomOsc.onended = () => safeDisconnect([tomOsc, tomGain]);
    tomOsc.start(time);
    tomOsc.stop(time + 0.16);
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
    hatGain.gain.setValueAtTime(isOpen ? 0.07 : 0.04, time);
    hatGain.gain.exponentialRampToValueAtTime(0.001, time + hatDur);

    hatSrc.connect(hp);
    hp.connect(hatGain);
    hatGain.connect(bus);
    hatSrc.onended = () => safeDisconnect([hatSrc, hp, hatGain]);
    hatSrc.start(time);
    hatSrc.stop(time + hatDur + 0.01);
  }
}

function playDubstepWobbleBass(freq, duration, lfoRate, isDropAccent, time, bus) {
  const saw1 = audioCtx.createOscillator();
  const saw2 = audioCtx.createOscillator();
  const subOsc = audioCtx.createOscillator();

  saw1.type = 'sawtooth';
  saw2.type = 'sawtooth';
  subOsc.type = 'sine';

  saw1.frequency.setValueAtTime(freq * 2, time);
  saw2.frequency.setValueAtTime(freq * 2, time);
  saw1.detune.value = -18;
  saw2.detune.value = +18;
  subOsc.frequency.setValueAtTime(freq, time);

  if (isDropAccent) {
    saw1.frequency.setValueAtTime(freq * 3, time);
    saw1.frequency.exponentialRampToValueAtTime(freq * 2, time + 0.08);
    saw2.frequency.setValueAtTime(freq * 3, time);
    saw2.frequency.exponentialRampToValueAtTime(freq * 2, time + 0.08);
  }

  const lpFilter = audioCtx.createBiquadFilter();
  lpFilter.type = 'lowpass';
  const boostFreq = Math.min(1800, warpBoost * 950);
  lpFilter.frequency.setValueAtTime(340 + boostFreq, time);
  lpFilter.Q.value = 6.2;

  const formantFilter = audioCtx.createBiquadFilter();
  formantFilter.type = 'peaking';
  formantFilter.frequency.setValueAtTime(1150, time);
  formantFilter.Q.value = 4.0;
  formantFilter.gain.value = 11;

  const cleanupNodes = [saw1, saw2, subOsc, lpFilter, formantFilter];

  if (lfoRate > 0) {
    const lfo = audioCtx.createOscillator();
    const lfoDepth = audioCtx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(lfoRate, time);
    lfoDepth.gain.setValueAtTime(780 + boostFreq * 0.5, time);
    lfo.connect(lfoDepth);
    lfoDepth.connect(lpFilter.frequency);
    lfoDepth.connect(formantFilter.frequency);
    lfo.start(time);
    lfo.stop(time + duration);
    cleanupNodes.push(lfo, lfoDepth);
  }

  const bassGain = audioCtx.createGain();
  bassGain.gain.setValueAtTime(0.13, time);
  bassGain.gain.exponentialRampToValueAtTime(0.008, time + duration);

  const subGain = audioCtx.createGain();
  subGain.gain.setValueAtTime(0.17, time);
  subGain.gain.exponentialRampToValueAtTime(0.005, time + duration);

  cleanupNodes.push(bassGain, subGain);

  saw1.connect(lpFilter);
  saw2.connect(lpFilter);
  lpFilter.connect(formantFilter);
  formantFilter.connect(bassGain);
  bassGain.connect(bus);

  subOsc.connect(subGain);
  subGain.connect(bus);

  subOsc.onended = () => safeDisconnect(cleanupNodes);

  saw1.start(time);
  saw2.start(time);
  subOsc.start(time);
  saw1.stop(time + duration);
  saw2.stop(time + duration);
  subOsc.stop(time + duration);
}

function play80sJunoPolysynthChord(freqs, duration, time, bus, dly) {
  const chordFilter = audioCtx.createBiquadFilter();
  chordFilter.type = 'lowpass';
  chordFilter.frequency.setValueAtTime(420, time);
  chordFilter.frequency.exponentialRampToValueAtTime(2400, time + 0.08);
  chordFilter.frequency.exponentialRampToValueAtTime(850, time + duration);
  chordFilter.Q.value = 1.8;

  const chordGain = audioCtx.createGain();
  chordGain.gain.setValueAtTime(0.001, time);
  chordGain.gain.linearRampToValueAtTime(0.042, time + 0.025);
  chordGain.gain.exponentialRampToValueAtTime(0.001, time + duration);

  chordFilter.connect(chordGain);
  chordGain.connect(bus);
  if (dly) chordGain.connect(dly);

  const cleanupNodes = [chordFilter, chordGain];

  freqs.forEach((f, idx) => {
    const osc = audioCtx.createOscillator();
    osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(f, time);
    osc.detune.value = (idx - 2) * 7;
    osc.connect(chordFilter);
    cleanupNodes.push(osc);
    if (idx === freqs.length - 1) {
      osc.onended = () => safeDisconnect(cleanupNodes);
    }
    osc.start(time);
    osc.stop(time + duration);
  });
}

function play80sOutrunLead(freq, duration, time, bus, dly) {
  const osc = audioCtx.createOscillator();
  const vibOsc = audioCtx.createOscillator();
  const vibGain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  const gain = audioCtx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(freq * 0.97, time);
  osc.frequency.exponentialRampToValueAtTime(freq, time + 0.03);

  vibOsc.frequency.value = 5.8;
  vibGain.gain.value = 4.5;
  vibOsc.connect(vibGain);
  vibGain.connect(osc.frequency);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(3200, time);
  filter.Q.value = 2.4;

  gain.gain.setValueAtTime(0.04, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(bus);
  if (dly) gain.connect(dly);

  osc.onended = () => safeDisconnect([osc, vibOsc, vibGain, filter, gain]);

  osc.start(time);
  vibOsc.start(time);
  osc.stop(time + duration);
  vibOsc.stop(time + duration);
}

function playYM2149ChipArp(freq, duration, step16, time, bus, dly) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = 'square';
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.setValueAtTime(freq * 1.1892, time + duration * 0.33);
  osc.frequency.setValueAtTime(freq * 1.4983, time + duration * 0.66);

  const accent = step16 % 4 === 0 ? 0.034 : 0.02;
  gain.gain.setValueAtTime(accent, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

  osc.connect(gain);
  gain.connect(bus);
  if (step16 % 4 === 0 && dly) gain.connect(dly);

  osc.onended = () => safeDisconnect([osc, gain]);
  osc.start(time);
  osc.stop(time + duration);
}
