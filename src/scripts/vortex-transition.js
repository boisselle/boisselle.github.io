// Character Whirlpool Page Transition Engine
// On internal link navigation:
// 1. Captures all visible characters on the current page at their exact DOM rects.
// 2. Swirls them chaotically into a central demoscene whirlpool (~440ms) while Astro fetches the next route.
// 3. Swaps seamlessly to the new page with text hidden (no div deformation).
// 4. Reassembles the new page's characters out of the whirlpool into their exact resting positions (~560ms).
// 5. Clears and hides the canvas so the page rests in complete stability.

import { playVortexSwoosh, setChiptuneWarpBoost } from './chiptune.js';

const ACCENT_COLORS = ['#FF1E7A', '#2563EB', '#FF6B00', '#18181B'];
const CORE_GLYPHS = ['0', '1', '#', '@', '%', '&', '*', '+', '=', '~', '^', '░', '▒', '▓', '█'];

const SWIRL_OUT_MS = 440;
const SWIRL_IN_MS = 560;
const MAX_CHARS = 2400;

let canvas = null;
let ctx = null;
let dpr = 1;
let vw = 0;
let vh = 0;

let activeRaf = 0;
let transitionActive = false;
let safetyTimer = 0;
let vortexDir = 1; // 1 = clockwise (into post/about), -1 = counter-clockwise (returning to main page)

function normalizePath(url) {
  const path = url?.pathname || '/';
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

// Ambient core sparks only drawn while a transition is active
const coreSparks = Array.from({ length: 34 }, (_, i) => ({
  char: CORE_GLYPHS[i % CORE_GLYPHS.length],
  angle: (i / 34) * Math.PI * 2 + Math.random() * 0.4,
  radiusNorm: 0.08 + Math.random() * 0.92,
  speed: 2.8 + Math.random() * 4.2,
  size: 11 + Math.random() * 9,
  color: ACCENT_COLORS[i % ACCENT_COLORS.length],
  spin: (Math.random() - 0.5) * 10
}));

function syncCanvasSize() {
  if (!canvas) return;
  vw = window.innerWidth;
  vh = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(vw * dpr);
  canvas.height = Math.floor(vh * dpr);
  canvas.style.width = `${vw}px`;
  canvas.style.height = `${vh}px`;
}

function showCanvas() {
  if (!canvas) return;
  syncCanvasSize();
  canvas.style.display = 'block';
}

function hideCanvas() {
  if (!canvas) return;
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  canvas.style.display = 'none';
}

function cancelActiveAnimation() {
  if (activeRaf) {
    cancelAnimationFrame(activeRaf);
    activeRaf = 0;
  }
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = 0;
  }
}

function cleanupToStable() {
  cancelActiveAnimation();
  transitionActive = false;
  document.documentElement.classList.remove('vortex-swirling');
  hideCanvas();
  setChiptuneWarpBoost(0);
}

function isElementVisible(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  if (el.closest('.overlay:not(.show)')) return false;
  const tag = el.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CANVAS' || tag === 'SVG') {
    return false;
  }
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
    return false;
  }
  return true;
}

function extractVisibleCharacters() {
  const root = document.querySelector('.vortex-page-shell') || document.body;
  const viewH = window.innerHeight;
  const viewW = window.innerWidth;
  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const maxR = Math.hypot(cx, cy) || 1;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const rawParticles = [];

  let node;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue;
    if (!text || !text.trim()) continue;

    const parent = node.parentElement;
    if (!isElementVisible(parent)) continue;

    const parentRect = parent.getBoundingClientRect();
    if (
      parentRect.width === 0 ||
      parentRect.height === 0 ||
      parentRect.bottom < -24 ||
      parentRect.top > viewH + 24
    ) {
      continue;
    }

    const cs = window.getComputedStyle(parent);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const color = cs.color || '#18181B';
    const len = text.length;

    for (let i = 0; i < len; i++) {
      const code = text.charCodeAt(i);
      const step = code >= 0xd800 && code <= 0xdbff && i + 1 < len ? 2 : 1;
      const ch = text.slice(i, i + step);
      if (step === 1 && (ch <= ' ' || ch === '\u00a0')) continue;

      range.setStart(node, i);
      range.setEnd(node, i + step);
      i += step - 1;
      const rect = range.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        rect.bottom < -12 ||
        rect.top > viewH + 12 ||
        rect.right < -12 ||
        rect.left > viewW + 12
      ) {
        continue;
      }

      const x = rect.left + rect.width * 0.5;
      const y = rect.top + rect.height * 0.5;
      const dx = x - cx;
      const dy = y - cy;
      const r0 = Math.hypot(dx, dy);
      const theta0 = Math.atan2(dy, dx);
      const distNorm = Math.min(1, r0 / maxR);

      rawParticles.push({
        char: ch,
        x0: x,
        y0: y,
        r0,
        theta0,
        distNorm,
        font,
        color,
        accent: ACCENT_COLORS[rawParticles.length % 3],
        // Slightly inner-first bias + chaotic randomness
        delayOut: distNorm * 0.08 + Math.random() * 0.12,
        delayIn: (1 - distNorm) * 0.07 + Math.random() * 0.13,
        swirlTurns: 2.3 + Math.random() * 2.2,
        dir: vortexDir, // Reverses direction when returning to the main page
        chaosFreq: 5.5 + Math.random() * 8.0,
        chaosPhase: Math.random() * Math.PI * 2,
        chaosAmp: 14 + Math.random() * 34,
        spin: (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * 2.6)
      });
    }
  }

  range.detach?.();

  // Graceful cap on ultra-dense screens while preserving visual coverage
  if (rawParticles.length > MAX_CHARS) {
    const stride = rawParticles.length / MAX_CHARS;
    const sampled = [];
    for (let i = 0; i < MAX_CHARS; i++) {
      sampled.push(rawParticles[Math.floor(i * stride)]);
    }
    return sampled;
  }

  return rawParticles;
}

function drawVortexCore(cx, cy, power, elapsedSec) {
  if (power <= 0.01) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const maxArmRadius = Math.min(vw, vh) * (0.22 + power * 0.24);

  // Subtle logarithmic spiral arms (only visible during transition!)
  const arms = 4;
  ctx.lineWidth = 1.6;
  for (let arm = 0; arm < arms; arm++) {
    ctx.beginPath();
    const baseAngle = (arm * Math.PI * 2) / arms + vortexDir * elapsedSec * 5.2;
    for (let step = 0; step <= 28; step++) {
      const f = step / 28;
      const r = 6 + Math.pow(f, 1.35) * maxArmRadius;
      const theta = baseAngle + vortexDir * f * 3.8;
      const px = cx + Math.cos(theta) * r;
      const py = cy + Math.sin(theta) * r;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.globalAlpha = power * 0.26;
    ctx.strokeStyle = ACCENT_COLORS[arm % ACCENT_COLORS.length];
    ctx.stroke();
  }

  // Rotating dashed singularity reticle
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-vortexDir * elapsedSec * 3.6);
  ctx.beginPath();
  ctx.setLineDash([6, 6]);
  ctx.arc(0, 0, 22 + power * 28, 0, Math.PI * 2);
  ctx.globalAlpha = power * 0.42;
  ctx.strokeStyle = '#FF1E7A';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Orbiting ASCII core sparks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < coreSparks.length; i++) {
    const s = coreSparks[i];
    const orbitR = (10 + s.radiusNorm * maxArmRadius * 0.72) * (0.45 + 0.55 * power);
    const ang = s.angle + vortexDir * (elapsedSec * s.speed + (2.4 / (s.radiusNorm + 0.25)));
    const sx = cx + Math.cos(ang) * orbitR;
    const sy = cy + Math.sin(ang) * orbitR;
    const rot = ang + vortexDir * elapsedSec * s.spin;
    const sc = 0.55 + power * 0.65;
    const cos = Math.cos(rot) * sc * dpr;
    const sin = Math.sin(rot) * sc * dpr;

    ctx.setTransform(cos, sin, -sin, cos, sx * dpr, sy * dpr);
    ctx.font = `700 ${s.size.toFixed(0)}px "Fira Code", monospace`;
    ctx.fillStyle = s.color;
    ctx.globalAlpha = power * (0.35 + (1 - s.radiusNorm) * 0.55);
    ctx.fillText(s.char, 0, 0);
  }

  ctx.globalAlpha = 1;
}

function drawParticles(particles, mode, progress, elapsedSec) {
  const cx = vw * 0.5;
  const cy = vh * 0.5;
  const maxR = Math.hypot(cx, cy) || 1;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Ramp vortex core power: 0 -> 1 on out, 1 -> 0 on in
  const vortexPower = mode === 'out'
    ? Math.pow(progress, 0.7)
    : Math.pow(Math.max(0, 1 - progress), 1.35);

  drawVortexCore(cx, cy, vortexPower, elapsedSec);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let lastFont = '';
  let lastFill = '';

  // Fade canvas characters softly during the final 10% of swirl-in after DOM text reveals
  const globalFinishFade = mode === 'in' && progress > 0.90
    ? Math.max(0, (1 - progress) / 0.10)
    : 1;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];

    let x, y, rot, scale, alpha, useAccent;

    if (mode === 'out') {
      const u = Math.max(0, Math.min(1, (progress - p.delayOut) / (1 - p.delayOut)));
      // Fast accelerating chaotic suction into the whirlpool center
      const ease = u * u * (0.35 + 0.65 * u);
      const rCollapse = Math.pow(1 - ease, 1.55);
      const chaos = Math.sin(u * p.chaosFreq + p.chaosPhase) * p.chaosAmp * (1 - u) * Math.min(1, u * 5);
      const r = Math.max(0, p.r0 * rCollapse + chaos);
      const swirlVel = (ease * ease * 4.4) / (r / maxR + 0.22);
      const theta = p.theta0 + p.dir * (ease * p.swirlTurns + swirlVel);

      x = cx + Math.cos(theta) * r;
      y = cy + Math.sin(theta) * r;
      rot = p.spin * ease * Math.PI * 2;
      scale = Math.max(0.12, 1 - ease * 0.85 + Math.sin(u * 12 + p.chaosPhase) * 0.12 * (1 - u));
      alpha = u > 0.88 ? Math.max(0, (1 - u) / 0.12) : 1;
      useAccent = ease > 0.28;
    } else {
      const u = Math.max(0, Math.min(1, (progress - p.delayIn) / (1 - p.delayIn)));
      // Explosive exit from singularity, smooth chaotic unwinding into exact resting coords
      const easeOut = 1 - Math.pow(1 - u, 3.15);
      const inv = 1 - easeOut;
      const chaos = Math.sin(inv * p.chaosFreq + p.chaosPhase) * p.chaosAmp * inv * inv;
      const r = Math.max(0, p.r0 * easeOut + chaos);
      const swirlVel = (inv * inv * 3.8) / (easeOut + 0.24);
      const theta = p.theta0 - p.dir * (inv * p.swirlTurns + swirlVel);

      x = cx + Math.cos(theta) * r;
      y = cy + Math.sin(theta) * r;
      rot = p.spin * inv * inv * Math.PI * 2;
      scale = 0.18 + 0.82 * Math.min(1, u * 1.45);
      alpha = Math.min(1, u * 3.5) * globalFinishFade;
      useAccent = u < 0.62;
    }

    if (alpha <= 0.02) continue;

    const fill = useAccent ? p.accent : p.color;
    if (lastFont !== p.font) {
      ctx.font = p.font;
      lastFont = p.font;
    }
    if (lastFill !== fill) {
      ctx.fillStyle = fill;
      lastFill = fill;
    }

    const cos = Math.cos(rot) * scale * dpr;
    const sin = Math.sin(rot) * scale * dpr;
    ctx.globalAlpha = alpha;
    ctx.setTransform(cos, sin, -sin, cos, x * dpr, y * dpr);
    ctx.fillText(p.char, 0, 0);
  }

  ctx.globalAlpha = 1;
}

function runHoldSingularityLoop() {
  cancelActiveAnimation();
  const start = performance.now();

  function tick(now) {
    if (!transitionActive) return;
    const elapsedSec = now * 0.001;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawVortexCore(vw * 0.5, vh * 0.5, 1.0, elapsedSec);

    // Safety bailout if navigation somehow never swaps
    if (now - start > 4000) {
      cleanupToStable();
      return;
    }
    activeRaf = requestAnimationFrame(tick);
  }
  activeRaf = requestAnimationFrame(tick);
}

function startSwirlOut(signal) {
  return new Promise((resolve) => {
    cancelActiveAnimation();
    transitionActive = true;

    const particles = extractVisibleCharacters();
    showCanvas();
    document.documentElement.classList.add('vortex-swirling');
    setChiptuneWarpBoost(1.6);
    playVortexSwoosh('in');

    if (particles.length === 0) {
      resolve();
      return;
    }

    const startTime = performance.now();

    function step(now) {
      if (signal?.aborted) {
        cleanupToStable();
        resolve();
        return;
      }

      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / SWIRL_OUT_MS);

      drawParticles(particles, 'out', progress, now * 0.001);

      if (progress < 1) {
        activeRaf = requestAnimationFrame(step);
      } else {
        activeRaf = 0;
        // Keep the singularity spinning while waiting for the DOM swap if needed
        runHoldSingularityLoop();
        resolve();
      }
    }

    activeRaf = requestAnimationFrame(step);
  });
}

function startSwirlIn() {
  cancelActiveAnimation();

  // Ensure layout and fonts are ready on the newly swapped DOM
  requestAnimationFrame(() => {
    const particles = extractVisibleCharacters();
    showCanvas();
    playVortexSwoosh('out');
    setChiptuneWarpBoost(1.0);

    if (particles.length === 0) {
      cleanupToStable();
      return;
    }

    const startTime = performance.now();
    let domRevealed = false;

    // Hard safety net so page can never remain hidden
    safetyTimer = setTimeout(() => {
      cleanupToStable();
    }, SWIRL_IN_MS + 600);

    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / SWIRL_IN_MS);

      // Reveal crisp native DOM text right as characters land at 90% so handoff is seamless
      if (!domRevealed && progress >= 0.90) {
        domRevealed = true;
        document.documentElement.classList.remove('vortex-swirling');
      }

      drawParticles(particles, 'in', progress, now * 0.001);

      if (progress < 1) {
        activeRaf = requestAnimationFrame(step);
      } else {
        cleanupToStable();
      }
    }

    activeRaf = requestAnimationFrame(step);
  });
}

export function isVortexTransitionActive() {
  return transitionActive;
}

export function initVortexTransitions(canvasEl) {
  if (window.__vortexTransitionsInit) return;
  window.__vortexTransitionsInit = true;

  canvas = canvasEl;
  ctx = canvas.getContext('2d');
  syncCanvasSize();

  window.addEventListener('resize', () => {
    if (transitionActive) syncCanvasSize();
  });

  // 1. Intercept Astro's route preparation: swirl characters IN while fetching next page in parallel
  document.addEventListener('astro:before-preparation', (ev) => {
    const fromPath = normalizePath(ev.from);
    const toPath = normalizePath(ev.to);
    vortexDir = fromPath !== '/' && toPath === '/' ? -1 : 1;

    const origLoader = ev.loader;
    ev.loader = async () => {
      const swirlPromise = startSwirlOut(ev.signal);
      try {
        await Promise.all([origLoader(), swirlPromise]);
      } catch (err) {
        cleanupToStable();
        throw err;
      }
      if (ev.defaultPrevented || ev.signal.aborted) {
        cleanupToStable();
      }
    };
  });

  // 2. Keep the new document's text hidden on mount so there's zero flash before reassembly
  document.addEventListener('astro:before-swap', (ev) => {
    if (transitionActive) {
      ev.newDocument.documentElement.classList.add('vortex-swirling');
    }
  });

  // 3. Reassemble the new page's characters out of the whirlpool into stable positions
  document.addEventListener('astro:after-swap', () => {
    if (transitionActive) {
      startSwirlIn();
    } else {
      document.documentElement.classList.remove('vortex-swirling');
    }
  });
}
