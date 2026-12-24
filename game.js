/* Bus Escape — playable browser demo (same level data & rule engine as the ad).
   Pure canvas 2D + WebAudio, no dependencies. Works from file:// (no fetch). */
(() => {
'use strict';

// ------------------------------------------------------------------ constants
const W = 1080, H = 1920;
const ROWS = 9, COLS = 9, CELL = 96, X0 = 108, Y0 = 574;
const DIRV = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };        // pixel dx,dy
const CELLV = { U: [-1, 0], D: [1, 0], L: [0, -1], R: [0, 1] };        // grid dr,dc
const DIRS = ['U', 'D', 'L', 'R'];
const COLORS = ['pink', 'mint', 'lavender'];
const STATES = ['anxious', 'smile', 'cry', 'happy'];
const LEVEL = window.LEVEL_DATA;
const PLUM = '#4A2545';
const ROSE = '#E196AC';
const PINK = '#FF6F9F';
const GOLD = '#FFE082';
const AVATAR_C = [232, 1664];
const RIBBON = { x0: 66, x1: 1014, y0: 152, y1: 304 };
const SPEECH = { x0: 430, x1: 998, y0: 1562, y1: 1664 };
const BTN_RESTART = { x: 842, y: 1684, w: 156, h: 56 };
const BTN_SOUND = { x: 668, y: 1684, w: 160, h: 56 };
const BTN_PLAY_AGAIN = { x: 290, y: 962, w: 500, h: 124 };
const POP_POS = [[760, 786], [352, 506], [704, 1412], [600, 560]];

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const IMG = Object.create(null);
let FONT_READY = false;

// ------------------------------------------------------------------ math helpers
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeInCubic = u => { u = clamp(u); return u * u * u; };
const easeOutCubic = u => { u = clamp(u); return 1 - Math.pow(1 - u, 3); };
const easeInOutCubic = u => { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
function springPop(u, damp = 5.0, freq = 8.0) {
  if (u <= 0) return 0;
  return 1 - Math.exp(-damp * u) * Math.cos(freq * u);
}
const easeInPow = (u, p = 1.6) => Math.pow(clamp(u), p);
const cellX = c => X0 + CELL * c + CELL / 2;
const cellY = r => Y0 + CELL * r + CELL / 2;

function rr(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function vgrad(c, y0, y1, top, bottom) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  return g;
}
function heartPath(c, x, y, s) {
  c.beginPath();
  for (let i = 0; i <= 44; i++) {
    const t = (i / 44) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    const px = x + hx * s / 22, py = y + hy * s / 22;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath();
}
function drawHeart(c, x, y, s, fill, outline) {
  if (outline) { heartPath(c, x, y, s * 1.14); c.fillStyle = outline; c.fill(); }
  heartPath(c, x, y, s); c.fillStyle = fill; c.fill();
  c.beginPath(); c.ellipse(x - s * 0.34, y - s * 0.3, s * 0.18, s * 0.12, -0.6, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
}
function drawStarShape(c, x, y, r, points, inner, fill, outline) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / points;
    const rad = i % 2 === 0 ? r : r * inner;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath();
  if (outline) { c.lineWidth = 3; c.strokeStyle = outline; c.stroke(); }
  c.fillStyle = fill; c.fill();
}
function drawSparkle(c, x, y, r, color, alpha = 1) {
  c.save(); c.globalAlpha = alpha; c.translate(x, y); c.rotate(Math.PI / 4);
  drawStarShape(c, 0, 0, r, 4, 0.3, color, 'rgba(206,132,44,0.8)');
  c.restore();
}

// ------------------------------------------------------------------ audio (tiny WebAudio synth)
let actx = null, soundOn = true;
function ensureAudio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
  }
  if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
  if (soundOn) startBGM();
}
function tone(freq, dur, type = 'sine', gain = 0.07, slideTo = null, delay = 0) {
  if (!soundOn || !actx) return;
  try {
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(t0); o.stop(t0 + dur + 0.04);
  } catch (e) {}
}
const sfx = {
  tap() { tone(1250, 0.055, 'triangle', 0.075, 700); },
  whoosh() { tone(300, 0.28, 'sawtooth', 0.028, 820); tone(520, 0.22, 'triangle', 0.03, 1300, 0.03); },
  ding(kind) {
    const notes = kind === 1 ? [1318.5, 1760] : [1046.5, 1318.5, 1568];
    notes.forEach((f, i) => tone(f, 0.36, 'sine', 0.07, null, 0.05 + i * 0.055));
  },
  bump() { tone(160, 0.28, 'sine', 0.17, 62); tone(95, 0.32, 'square', 0.055, 55); tone(300, 0.18, 'triangle', 0.05, 190, 0.06); },
  busBlocked() { tone(130, 0.32, 'sine', 0.16, 55); tone(230, 0.22, 'triangle', 0.055, 150, 0.06); },
  win() { [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(f, 0.55, 'sine', 0.075, null, i * 0.085)); },
  boop() { tone(360, 0.18, 'triangle', 0.055, 520); },
};

// Background music: bright C-major loop, synthesized (no audio files).
// 112 BPM, 4 bars of eighth notes (~8.6s loop): melody + soft bass/arpeggio,
// kept well under the SFX level. Starts only from ensureAudio() (first tap),
// follows the Sound on/off toggle, and startBGM() is idempotent so
// Restart / Play Again never stack a second copy.
const BGM_STEP = 60 / 112 / 2;               // one eighth note, seconds
const BGM_MELODY = [                          // Hz, 0 = rest; 32 steps = 4 bars
  659.25, 783.99, 1046.50, 783.99, 880.00, 783.99, 659.25, 587.33,   // C
  698.46, 880.00, 1046.50, 880.00, 783.99, 698.46, 659.25, 698.46,   // F
  659.25, 783.99, 1046.50, 783.99, 880.00, 783.99, 659.25, 587.33,   // C
  587.33, 783.99, 987.77, 1174.66, 1046.50, 987.77, 880.00, 783.99,  // G
];
const BGM_CHORDS = [                          // per bar: [bass root, fifth, arp tones]
  [130.81, 196.00, [523.25, 659.25, 783.99]],
  [174.61, 261.63, [523.25, 698.46, 880.00]],
  [130.81, 196.00, [523.25, 659.25, 783.99]],
  [98.00, 146.83, [587.33, 783.99, 987.77]],
];
let bgmGain = null, bgmTimer = null, bgmStep = 0, bgmNextAt = 0;
function bgmNote(freq, at, dur, type, gain) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(bgmGain);
  o.start(at); o.stop(at + dur + 0.04);
}
function bgmSchedule() {
  while (bgmNextAt < actx.currentTime + 0.3) {
    const step = bgmStep % 32, bar = Math.floor(step / 8), beat = step % 8;
    const [root, fifth, arp] = BGM_CHORDS[bar];
    if (BGM_MELODY[step]) bgmNote(BGM_MELODY[step], bgmNextAt, BGM_STEP * 0.92, 'triangle', 0.022);
    if (beat === 0 || beat === 4) bgmNote(root, bgmNextAt, BGM_STEP * 1.8, 'sine', 0.02);
    if (beat === 2 || beat === 6) bgmNote(fifth, bgmNextAt, BGM_STEP * 1.8, 'sine', 0.014);
    if (beat % 2 === 0) bgmNote(arp[(beat / 2) % arp.length], bgmNextAt, BGM_STEP * 0.9, 'sine', 0.007);
    bgmStep++; bgmNextAt += BGM_STEP;
  }
}
function startBGM() {
  if (!actx || !soundOn || bgmTimer) return;
  try {
    bgmGain = actx.createGain();
    bgmGain.gain.setValueAtTime(0.0001, actx.currentTime);
    bgmGain.gain.exponentialRampToValueAtTime(1, actx.currentTime + 0.6);
    bgmGain.connect(actx.destination);
    bgmStep = 0; bgmNextAt = actx.currentTime + 0.06;
    bgmSchedule();
    bgmTimer = setInterval(bgmSchedule, 100);
  } catch (e) { bgmTimer = null; }
}
function stopBGM() {
  if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
  if (bgmGain && actx) {
    try {
      const g = bgmGain, t = actx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 250);
    } catch (e) {}
  }
  bgmGain = null;
}

// ------------------------------------------------------------------ game state
const CARS = LEVEL.cars;
let now = performance.now() / 1000;
let startNow = now;
let G = null;

function resetGame() {
  const t = performance.now() / 1000;
  now = t; startNow = t;
  G = {
    cars: CARS.map(c => ({
      id: c.id, r: c.r, c: c.c, dir: c.dir, color: c.color,
      x0: cellX(c.c), y0: cellY(c.r), dv: DIRV[c.dir],
      status: 'idle', t0: 0, dur: 0, D: 0,
      bump: null, jolt: null,
    })),
    bus: { row: LEVEL.bus.row, cols: LEVEL.bus.cols, x0: 540, y0: cellY(LEVEL.bus.row), bump: null, status: 'idle', t0: 0, dur: 0.95, D: 760 },
    phase: 'playing',            // playing | busLeaving | won
    avatar: 'anxious',           // anxious | smile | cry | happy
    avatarCryUntil: 0,
    avatarShakeT: -10,
    boardShakeT: -10,
    hintUntil: 0,
    hintMode: 'auto',            // auto | carBlocked | busBlocked
    blockHighlight: null,        // {r,c,until}
    moves: 0,
    clearCount: 0,
    popups: [],
    particles: [],
    confetti: [],
    wonAt: 0,
    busLeaveStart: 0,
    lastTapAt: -10,
    error: null,
  };
}

// ------------------------------------------------------------------ rules (same as the ad's level engine)
function idleCarAt(r, c) {
  for (const car of G.cars) if (car.status === 'idle' && car.r === r && car.c === c) return car;
  return null;
}
function busPresent() { return G.bus.status === 'idle'; }
function busCovers(r, c) { return busPresent() && r === G.bus.row && G.bus.cols.includes(c); }

function firstBlocker(r, c, dir) {
  const [dr, dc] = CELLV[dir];
  let rr = r + dr, cc = c + dc;
  while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) {
    if (busCovers(rr, cc)) return { type: 'bus', r: rr, c: cc, car: null };
    const other = idleCarAt(rr, cc);
    if (other) return { type: 'car', r: rr, c: cc, car: other };
    rr += dr; cc += dc;
  }
  return null;
}
function busFirstBlocker() {
  if (!busPresent()) return null;
  for (let cc = Math.max(...G.bus.cols) + 1; cc < COLS; cc++) {
    const other = idleCarAt(G.bus.row, cc);
    if (other) return { type: 'car', r: G.bus.row, c: cc, car: other };
  }
  return null;
}
function canBusLeave() { return G.phase === 'playing' && busPresent() && busFirstBlocker() === null; }
function legalCars() { return G.cars.filter(c => c.status === 'idle' && firstBlocker(c.r, c.c, c.dir) === null); }
function exitDistance(x, y, dir) {
  if (dir === 'U') return y + 80;
  if (dir === 'D') return H + 80 - y;
  if (dir === 'L') return x + 80;
  return W + 80 - x;
}
function halfAlong(dir) { return (dir === 'L' || dir === 'R') ? 42 * 1.045 : 36 * 1.045; } // along travel axis
function halfAcross(dir) { return (dir === 'L' || dir === 'R') ? 36 * 1.045 : 42 * 1.045; }

function bumpScalar(tb, lunge) {
  if (tb <= 0) return 0;
  const L = 0.085, R = 0.20, reb = 9.0;
  if (tb <= L) return -lunge * easeInCubic(tb / L);
  if (tb <= R) return -lunge + (lunge + reb) * easeInOutCubic((tb - L) / (R - L));
  const tau = tb - R;
  return reb * Math.exp(-9 * tau) * Math.cos(2 * Math.PI * 3 * tau);
}

// ------------------------------------------------------------------ actions
function setAvatar(a) { G.avatar = a; if (a !== 'cry') G.avatarCryUntil = 0; }
function addPopup(text, x, y, fill, size = 78, tilt = -6, dur = 1.05) {
  x = clamp(x, 190, 890); y = clamp(y, 420, 1430);
  G.popups.push({ text, x, y, fill, size, tilt, dur, t0: now });
}
function spawnPetals(car, n = 6) {
  const cols = ['#FF96B8', '#FFCEDE', '#FFFAF0', '#FFD68C', '#CAB0FF'];
  for (let k = 0; k < n; k++) {
    const ang = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 110;
    G.particles.push({
      type: Math.random() < 0.3 ? 'spark' : 'petal',
      x: car.x0, y: car.y0,
      vx: -car.dv[0] * (30 + Math.random() * 120) + Math.cos(ang) * sp,
      vy: -car.dv[1] * (30 + Math.random() * 120) + Math.sin(ang) * sp - 25,
      grav: 80, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 9,
      life: 0.45 + Math.random() * 0.3, t0: now, size: 0.7 + Math.random() * 0.55,
      color: cols[(Math.random() * cols.length) | 0],
    });
  }
}
function spawnStars(x, y, n = 9) {
  for (let k = 0; k < n; k++) {
    const ang = -Math.PI * 0.85 + (Math.random() - 0.5) * Math.PI * 1.25;
    const sp = 150 + Math.random() * 240;
    G.particles.push({
      type: 'star', x, y,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 50,
      grav: 520, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12,
      life: 0.36 + Math.random() * 0.2, t0: now, size: 0.38 + Math.random() * 0.34,
      color: k % 2 ? '#FFE078' : '#FFFFFF',
    });
  }
}
function spawnConfetti() {
  G.confetti = [];
  const cols = ['#FF6F9F', '#FFC0D4', '#FFD35C', '#9FE7D0', '#B49BFF', '#FFFFFF', '#7FE3C5'];
  for (let k = 0; k < 95; k++) {
    G.confetti.push({
      x: Math.random() * W, y: -80 - Math.random() * 1250,
      vx: (Math.random() - 0.5) * 120, vy: 240 + Math.random() * 330,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 7,
      w: 14 + Math.random() * 16, h: 8 + Math.random() * 12,
      color: cols[(Math.random() * cols.length) | 0], heart: Math.random() < 0.22,
      sway: Math.random() * 6.28, delay: 0,
    });
  }
}

function tryTapCar(car) {
  if (G.phase !== 'playing' || car.status !== 'idle') return false;
  now = performance.now() / 1000;
  G.lastTapAt = now;
  ensureAudio();
  const blk = firstBlocker(car.r, car.c, car.dir);
  if (!blk) {
    // legal: car drives straight out along its arrow
    const D = exitDistance(car.x0, car.y0, car.dir);
    car.status = 'exiting';
    car.t0 = now;
    car.D = D;
    car.dur = Math.max(0.42, Math.min(0.74, D / 1700 + 0.14));
    car.bump = null; car.jolt = null;
    G.moves++; G.clearCount++;
    setAvatar('smile');
    const texts = [['Great!', '#B06CFF'], ['Sweet!', '#FF68A0'], ['Nice!', '#3FC6A5'], ['Great!', '#B06CFF']];
    const [txt, fill] = texts[(G.clearCount - 1) % texts.length];
    let px = car.x0 + 16, py = car.y0 - 108;
    if (py > 1380) py = car.y0 - 120;
    addPopup(txt, px, py, fill, 78, G.clearCount % 2 ? 5 : -6, 0.95);
    spawnPetals(car, 6);
    sfx.tap(); sfx.whoosh(); sfx.ding(G.clearCount % 2);
    G.hintMode = 'auto'; G.blockHighlight = null;
    return true;
  }
  // blocked: lunge, bump, bounce back, angry face
  const dx = cellX(blk.c) - car.x0, dy = cellY(blk.r) - car.y0;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist, uy = dy / dist;
  let lunge;
  if (blk.type === 'bus') {
    const halfB = Math.abs(ux) > 0.5 ? 144 : 47 * 1.09;
    lunge = Math.max(4, dist - halfAlong(car.dir) - halfB - 0.5);
  } else {
    lunge = Math.max(4, dist - halfAlong(car.dir) - halfAlong(blk.car.dir) - 0.5);
  }
  car.bump = { t0: now, lunge: Math.min(lunge, 110), ux, uy };
  if (blk.type === 'car') {
    blk.car.jolt = { t0: now + 0.085, ux, uy };
  }
  G.boardShakeT = now;
  G.avatarShakeT = now;
  setAvatar('cry'); G.avatarCryUntil = now + 1.45;
  G.hintMode = 'carBlocked'; G.hintUntil = now + 1.7;
  G.blockHighlight = { r: blk.r, c: blk.c, until: now + 1.6 };
  addPopup('Oops! Blocked!', 560, 520, '#FF545C', 80, -4, 1.45);
  const cx0 = car.x0 + ux * halfAlong(car.dir), cy0 = car.y0 + uy * halfAlong(car.dir);
  spawnStars(cx0, cy0, 9);
  sfx.tap(); sfx.bump();
  return false;
}

function tryTapBus() {
  if (G.phase !== 'playing' || !busPresent()) return false;
  now = performance.now() / 1000;
  G.lastTapAt = now;
  ensureAudio();
  const blk = busFirstBlocker();
  if (!blk) {
    // road is clear: the bridal bus drives off to the right
    G.phase = 'busLeaving';
    G.bus.status = 'leaving';
    G.bus.t0 = now;
    G.busLeaveStart = now;
    G.bus.bump = null;
    setAvatar('happy');
    G.popups = [];
    G.hintMode = 'auto'; G.blockHighlight = null;
    spawnConfetti();
    addPopup('Hooray!', 600, 760, '#FF68A0', 92, -5, 1.2);
    sfx.tap(); sfx.whoosh(); sfx.win();
    return true;
  }
  // bus is blocked by a car in front of it
  const c = blk.car;
  const carLeft = c.x0 - halfAcross(c.dir);
  const lunge = Math.max(4, Math.min(90, carLeft - (G.bus.x0 + 144) - 0.5));
  G.bus.bump = { t0: now, lunge };
  c.jolt = { t0: now + 0.085, ux: 1, uy: 0 };
  G.boardShakeT = now;
  G.avatarShakeT = now;
  setAvatar('cry'); G.avatarCryUntil = now + 1.45;
  G.hintMode = 'busBlocked'; G.hintUntil = now + 1.9;
  G.blockHighlight = { r: blk.r, c: blk.c, until: now + 1.8 };
  addPopup('Oops! Blocked!', 560, 520, '#FF545C', 80, -4, 1.45);
  spawnStars(G.bus.x0 + 140, G.bus.y0, 9);
  sfx.tap(); sfx.busBlocked();
  return false;
}

function tapAt(x, y) {
  now = performance.now() / 1000;
  ensureAudio();
  if (inRect(x, y, BTN_RESTART, 6)) { sfx.tap(); resetGame(); return; }
  if (inRect(x, y, BTN_SOUND, 6)) {
    soundOn = !soundOn; if (soundOn) { ensureAudio(); sfx.tap(); } else { stopBGM(); }
    return;
  }
  if (G.phase === 'won') {
    if (inRect(x, y, BTN_PLAY_AGAIN, 14)) { sfx.tap(); resetGame(); }
    return;
  }
  if (G.phase === 'busLeaving') return;
  // bus hit box
  const b = G.bus;
  const busHit = Math.abs(x - b.x0) <= 152 && Math.abs(y - b.y0) <= 66;
  if (busHit) { tryTapBus(); return; }
  const c = Math.floor((x - X0) / CELL), r = Math.floor((y - Y0) / CELL);
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
  // allow a slightly generous hit area inside the cell
  const localX = x - (X0 + c * CELL), localY = y - (Y0 + r * CELL);
  if (localX < 2 || localX > CELL - 2 || localY < 2 || localY > CELL - 2) return;
  const car = idleCarAt(r, c);
  if (car) tryTapCar(car);
}
function inRect(x, y, rc, pad = 0) {
  return x >= rc.x - pad && x <= rc.x + rc.w + pad && y >= rc.y - pad && y <= rc.y + rc.h + pad;
}

// ------------------------------------------------------------------ updates
function update(dt) {
  now = performance.now() / 1000;
  // exiting cars
  for (const car of G.cars) {
    if (car.status === 'exiting') {
      const u = (now - car.t0) / car.dur;
      if (u >= 1) car.status = 'gone';
    }
    if (car.bump && now - car.bump.t0 > 1.05) car.bump = null;
    if (car.jolt && now - car.jolt.t0 > 0.8) car.jolt = null;
  }
  if (G.bus.bump && now - G.bus.bump.t0 > 1.05) G.bus.bump = null;
  // cry -> back to previous mood
  if (G.phase === 'playing' && G.avatar === 'cry' && now > G.avatarCryUntil) {
    setAvatar(canBusLeave() ? 'smile' : (G.moves > 0 ? 'smile' : 'anxious'));
  }
  // hint auto expiry
  if (G.hintMode !== 'auto' && now > G.hintUntil) { G.hintMode = 'auto'; G.blockHighlight = null; }
  // popups
  G.popups = G.popups.filter(p => now - p.t0 < p.dur);
  // particles
  G.particles = G.particles.filter(p => now - p.t0 < p.life);
  // bus leaving -> won
  if (G.phase === 'busLeaving') {
    const u = (now - G.bus.t0) / G.bus.dur;
    if (u >= 1) {
      G.phase = 'won'; G.wonAt = now; G.bus.status = 'gone';
    }
  }
}

function currentHintLines() {
  const t = now;
  if (G.phase !== 'playing') return ['Off to the church!', 'Hooray!'];
  if (G.hintMode === 'busBlocked' && t < G.hintUntil) return ['Clear the cars in', 'front of the bus!'];
  if (G.hintMode === 'carBlocked' && t < G.hintUntil) return ['That car is blocked!', 'Try another one!'];
  if (canBusLeave()) return ['The road is clear!', 'Tap the bridal bus!'];
  if (G.moves === 0) return ['Tap a car with a', 'clear path!'];
  const remaining = G.cars.filter(c => c.status === 'idle').length;
  if (remaining <= 4) return ['Almost there!', 'Keep going!'];
  return ['Keep clearing the', 'road for the bus!'];
}

// ------------------------------------------------------------------ drawing: primitives & UI
function setFont(size, weight = 700) { ctx.font = `${weight} ${size}px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`; }

function drawText(text, x, y, size, fill, opts = {}) {
  ctx.save();
  setFont(size, opts.weight || 700);
  ctx.textAlign = opts.align || 'center';
  ctx.textBaseline = opts.baseline || 'middle';
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
  if (opts.shadow) { ctx.shadowColor = opts.shadow; ctx.shadowOffsetY = opts.shadowY || 5; ctx.shadowBlur = opts.shadowBlur || 0; }
  if (opts.stroke) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = opts.stroke; ctx.lineWidth = opts.strokeW || 8;
    ctx.strokeText(text, x, y);
    if (opts.shadow) { ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0; ctx.shadowBlur = 0; }
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawTwoTone(textA, fillA, textB, fillB, x, y, size, stroke, strokeW, alpha = 1) {
  ctx.save();
  setFont(size, 700); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const wa = ctx.measureText(textA).width, wb = ctx.measureText(textB).width;
  const total = wa + wb, sx = x - total / 2;
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(52,22,50,0.42)'; ctx.shadowOffsetY = 6; ctx.shadowBlur = 3;
  ctx.strokeStyle = stroke; ctx.lineWidth = strokeW;
  ctx.strokeText(textA, sx, y); ctx.strokeText(textB, sx + wa, y);
  ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0; ctx.shadowBlur = 0;
  ctx.fillStyle = fillA; ctx.fillText(textA, sx, y);
  ctx.fillStyle = fillB; ctx.fillText(textB, sx + wa, y);
  ctx.restore();
}

function drawSticker(text, cx, cy, size, fill, scale = 1, rot = 0, alpha = 1, dark = '#3E2258') {
  if (scale <= 0.02 || alpha <= 0.01) return;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(scale, scale);
  setFont(size, 700); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const isOops = text.startsWith('Oops');
  ctx.shadowColor = 'rgba(44,20,54,0.42)'; ctx.shadowOffsetY = 7 * size / 80; ctx.shadowBlur = 4;
  ctx.strokeStyle = isOops ? '#54203A' : dark; ctx.lineWidth = 15 * size / 82;
  ctx.strokeText(text, 0, 0);
  ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0; ctx.shadowBlur = 0;
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 9 * size / 82;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill; ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawRing(cx, cy, r, color, lw, alpha = 1) {
  if (alpha <= 0.01 || r <= 0) return;
  ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}

function drawRibbon() {
  const { x0, x1, y0, y1 } = RIBBON;
  // soft shadow
  ctx.save();
  ctx.shadowColor = 'rgba(54,24,44,0.32)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 10;
  // tails
  for (const side of [0, 1]) {
    const X = x => side === 0 ? x : W - x;
    ctx.beginPath();
    ctx.moveTo(X(88), 182); ctx.lineTo(X(42), 190); ctx.lineTo(X(56), 232); ctx.lineTo(X(42), 274); ctx.lineTo(X(88), 280);
    ctx.closePath(); ctx.fillStyle = '#F27EA0'; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#BC486E'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(88), 182); ctx.lineTo(X(68), 186); ctx.lineTo(X(78), 232); ctx.lineTo(X(68), 274); ctx.lineTo(X(88), 280);
    ctx.closePath(); ctx.fillStyle = '#FFB2C8'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(X(88), 258); ctx.lineTo(X(108), 268); ctx.lineTo(X(88), 280); ctx.closePath();
    ctx.fillStyle = '#BE5676'; ctx.fill();
    ctx.shadowColor = 'rgba(54,24,44,0.32)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 10;
  }
  // main banner
  rr(ctx, x0, y0, x1 - x0, y1 - y0, 40);
  ctx.fillStyle = vgrad(ctx, y0, y1, '#FFFDF7', '#FFEBD0'); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineWidth = 5.5; ctx.strokeStyle = ROSE; ctx.stroke();
  rr(ctx, x0 + 10, y0 + 9, x1 - x0 - 20, y1 - y0 - 18, 32); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.72)'; ctx.stroke();
  ctx.restore();

  // side hearts & sparkles
  drawHeart(ctx, 112, 226, 30, '#FF6F9F', '#D94A7E');
  drawHeart(ctx, 968, 226, 30, '#FF6F9F', '#D94A7E');
  for (const [sx, sy, sr] of [[134, 178, 9], [946, 178, 9], [134, 282, 7], [946, 280, 7]]) drawSparkle(ctx, sx, sy, sr, '#FFD678', 0.95);

  // title + subtitle
  drawTwoTone('Bus ', '#FFFFFF', 'Escape', '#FFE078', 540, 204, 70, PLUM, 9.5);
  drawText('Get the Bride to the Church', 540, 266, 29, '#6B3A62', { weight: 600 });
}

function drawSpeechCard() {
  const { x0, x1, y0, y1 } = SPEECH;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(54,28,44,0.32)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
  rr(ctx, x0, y0, x1 - x0, y1 - y0, 32);
  ctx.fillStyle = vgrad(ctx, y0, y1, '#FFFDF7', '#FFECD4'); ctx.fill();
  // tail pointing at the avatar
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.beginPath(); ctx.moveTo(x0 + 4, cy - 18); ctx.lineTo(x0 - 26, cy); ctx.lineTo(x0 + 4, cy + 18); ctx.closePath();
  ctx.fillStyle = '#FFF4E4'; ctx.fill();
  ctx.lineWidth = 4.5; ctx.strokeStyle = ROSE; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x0 + 4, cy - 18); ctx.lineTo(x0 - 26, cy); ctx.lineTo(x0 + 4, cy + 18); ctx.stroke();
  rr(ctx, x0, y0, x1 - x0, y1 - y0, 32);
  ctx.lineWidth = 5; ctx.strokeStyle = ROSE; ctx.stroke();
  rr(ctx, x0 + 10, y0 + 7, x1 - x0 - 20, 10, 5); ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fill();
  ctx.restore();
  // text lines
  const lines = currentHintLines();
  const lh = 44;
  drawText(lines[0], cx + 2, cy - lh / 2, 36, PLUM, { weight: 700 });
  drawText(lines[1], cx + 2, cy + lh / 2, 36, PLUM, { weight: 700 });
  drawHeart(ctx, x0 + 38, cy - 24, 20, '#FF6F9F', '#D94A7E');
  drawHeart(ctx, x1 - 38, cy + 24, 20, '#FF6F9F', '#D94A7E');
}

function drawPillButton(rc, label, opts = {}) {
  const { x, y, w, h } = rc;
  ctx.save();
  ctx.shadowColor = 'rgba(54,28,44,0.30)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = vgrad(ctx, y, y + h, opts.top || '#FFFDF7', opts.bottom || '#FFE9D0'); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineWidth = opts.bw || 4.5; ctx.strokeStyle = opts.border || ROSE; ctx.stroke();
  rr(ctx, x + 10, y + 6, w - 20, 8, 4); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
  ctx.restore();
  drawText(label, x + w / 2, y + h / 2 - (opts.dy || 1), opts.size || 26, opts.color || PLUM, { weight: 700 });
}

function drawPlayAgainButton(center, scale = 1) {
  const w = BTN_PLAY_AGAIN.w, h = BTN_PLAY_AGAIN.h;
  ctx.save();
  ctx.translate(center.x, center.y); ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(70,22,50,0.50)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 12;
  rr(ctx, -w / 2, -h / 2 + 9, w, h, h / 2);
  ctx.fillStyle = vgrad(ctx, -h / 2, h / 2 + 9, '#D64274', '#A02456'); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineWidth = 6; ctx.strokeStyle = '#70163E'; ctx.stroke();
  rr(ctx, -w / 2, -h / 2, w, h, h / 2);
  ctx.fillStyle = vgrad(ctx, -h / 2, h / 2, '#FF9CBE', '#F04E86'); ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#70163E'; ctx.stroke();
  rr(ctx, -w / 2 + 16, -h / 2 + 9, w - 32, 16, 8); ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(center.x, center.y); ctx.scale(scale, scale);
  drawText('Play Again', 0, -3, 60, '#FFFFFF', { stroke: '#761C46', strokeW: 8.5, shadow: 'rgba(108,26,64,0.45)', shadowY: 4, shadowBlur: 2 });
  ctx.restore();
}

// ------------------------------------------------------------------ drawing: board
function drawBackground(shakeX, shakeY) {
  const bg = IMG.bg;
  // slight overscan so board shake never exposes edges
  const s = 14;
  ctx.drawImage(bg, -s + shakeX * 0.6, -s + shakeY * 0.6, W + 2 * s, H + 2 * s);
}

function drawBus(shakeX, shakeY) {
  const b = G.bus;
  if (G.phase === 'won' || b.status === 'gone') return;
  let bx = b.x0;
  if (G.phase === 'busLeaving') {
    const u = clamp((now - b.t0) / b.dur);
    bx = b.x0 + b.D * easeInPow(u, 1.5);
  } else if (b.bump) {
    const tb = now - b.bump.t0;
    bx = b.x0 + bumpScalar(tb, b.bump.lunge);
    if (tb > 1.05) b.bump = null;
  }
  if (G.phase === 'busLeaving' && bx - 144 > W + 10) return;
  const img = IMG['bus_' + G.avatar] || IMG.bus_smile;
  ctx.drawImage(img, bx - img.width / 2 + shakeX, b.y0 - img.height / 2 + shakeY);
}

function drawCar(car, shakeX, shakeY) {
  if (car.status === 'gone') return;
  const img = IMG[`car_${car.color}_${car.dir}`];
  let x = car.x0, y = car.y0, scale = 1.0, ang = 0;
  if (car.status === 'exiting') {
    const u = clamp((now - car.t0) / car.dur);
    const s = car.D * easeInPow(u, 1.6);
    x += car.dv[0] * s; y += car.dv[1] * s;
    if (u < 0.55) {
      // speed streaks behind the car
      const a = (1 - u / 0.55) * 0.8;
      ctx.save(); ctx.globalAlpha = a;
      const back = 62 + 40 * u;
      const angDir = Math.atan2(car.dv[1], car.dv[0]);
      ctx.translate(x + shakeX - car.dv[0] * back, y + shakeY - car.dv[1] * back); ctx.rotate(angDir);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      rr(ctx, -78, -12, 112, 7, 3.5); ctx.fill();
      rr(ctx, -56, 3, 86, 6, 3); ctx.globalAlpha = a * 0.7; ctx.fill();
      rr(ctx, -64, -26, 70, 5, 2.5); ctx.globalAlpha = a * 0.55; ctx.fill();
      ctx.restore();
    }
    if (x < -110 || x > W + 110 || y < -110 || y > H + 110) return;
  } else {
    if (car.bump) {
      const tb = now - car.bump.t0;
      const val = bumpScalar(tb, car.bump.lunge);
      x += car.bump.ux * val; y += car.bump.uy * val;
      const imp = tb - 0.085;
      if (imp > 0 && imp < 0.25) scale *= 1 + 0.035 * Math.exp(-9 * imp) * Math.sin(2 * Math.PI * 7 * imp);
      if (tb > 1.05) car.bump = null;
    }
    if (car.jolt) {
      const tj = now - car.jolt.t0;
      if (tj >= 0) {
        const j = 4.0 * Math.exp(-11 * tj) * Math.cos(2 * Math.PI * 4 * tj);
        x -= car.jolt.ux * j; y -= car.jolt.uy * j;
      }
      if (tj > 0.8) car.jolt = null;
    }
  }
  if (Math.abs(scale - 1) < 0.002) {
    ctx.drawImage(img, x - img.width / 2 + shakeX, y - img.height / 2 + shakeY);
  } else {
    ctx.save(); ctx.translate(x + shakeX, y + shakeY); ctx.scale(scale, scale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2); ctx.restore();
  }
}

function drawParticles(shakeX, shakeY, confettiOnly = false) {
  for (const p of G.particles) {
    const tau = now - p.t0;
    if (tau < 0 || tau >= p.life) continue;
    const u = tau / p.life;
    const x = p.x + p.vx * tau, y = p.y + p.vy * tau + 0.5 * p.grav * tau * tau;
    const a = Math.pow(1 - u, 0.8);
    ctx.save(); ctx.globalAlpha = a;
    ctx.translate(x + shakeX, y + shakeY); ctx.rotate(p.rot + p.vr * tau);
    if (p.type === 'star') {
      drawStarShape(ctx, 0, 0, 26 * p.size * (0.75 + 0.35 * Math.sin(Math.PI * Math.min(1, u * 1.4))), 5, 0.48, p.color, 'rgba(190,120,40,0.7)');
    } else if (p.type === 'spark') {
      drawSparkle(ctx, 0, 0, 18 * p.size, p.color, 1);
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.ellipse(0, 0, 11 * p.size, 6.5 * p.size, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(-3, -2, 5 * p.size, 2.6 * p.size, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawConfetti() {
  if (!(G.phase === 'busLeaving' || G.phase === 'won')) return;
  const elapsed = G.phase === 'won' ? (now - G.wonAt) + 0.95 : (now - G.busLeaveStart);
  for (const c of G.confetti) {
    const tau = elapsed;
    const x = c.x + c.vx * tau + 26 * Math.sin(tau * 2.2 + c.sway);
    const y = c.y + c.vy * tau;
    if (y > H + 60 || y < -140) continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate(c.rot + c.vr * tau); ctx.globalAlpha = 0.95;
    if (c.heart) {
      drawHeart(ctx, 0, 0, c.w * 0.9, c.color, 'rgba(120,60,90,0.35)');
    } else {
      ctx.fillStyle = c.color; rr(ctx, -c.w / 2, -c.h / 2, c.w, c.h, 3); ctx.fill();
    }
    ctx.restore();
  }
}

function drawAngryAndShake(shakeX, shakeY) {
  // angry emoji over each currently bumping car / bus
  let best = null;
  for (const car of G.cars) {
    if (car.bump) {
      const tb = now - car.bump.t0;
      if (tb >= 0 && tb < 1.65) {
        const xs = car.x0 + car.bump.ux * (car.bump.lunge + 4);
        const ys = car.y0 + car.bump.uy * (car.bump.lunge + 4);
        if (!best || tb < best.tb) best = { x: xs, y: ys, tb, key: car.id };
      }
    }
  }
  if (best) {
    const img = IMG.angry;
    const sc = Math.max(0.03, springPop(clamp(best.tb / 0.32), 5.2, 8.5)) * 0.95;
    let a = 1; if (best.tb > 1.42) a = clamp(1 - (best.tb - 1.42) / 0.22);
    const bob = 3.5 * Math.sin(2 * Math.PI * 2.4 * best.tb);
    const rot = 0.12 * Math.sin(2 * Math.PI * 3.6 * best.tb) * Math.exp(-1.4 * best.tb);
    // place near upper side of the blocked car, nudged toward board centre
    let ex = best.x + (best.x < 540 ? 20 : -20), ey = best.y - 52 + bob;
    ex = clamp(ex, 190, 890); ey = clamp(ey, 400, 1400);
    ctx.save(); ctx.translate(ex + shakeX, ey + shakeY); ctx.rotate(rot); ctx.scale(sc, sc); ctx.globalAlpha = a;
    ctx.drawImage(img, -img.width / 2, -img.height / 2); ctx.restore();
  }
}

function drawHighlightRings() {
  if (G.phase !== 'playing') return;
  const t = now;
  // start-of-game hints: gently pulse the three clearest starter cars
  if (G.moves === 0) {
    for (const cid of ['r3c8', 'r0c1', 'r8c4']) {
      const car = G.cars.find(c => c.id === cid);
      if (car && car.status === 'idle' && !firstBlocker(car.r, car.c, car.dir)) {
        const r = 52 + 5 * Math.sin(t * 4.2 + car.c);
        drawRing(car.x0, car.y0, r, GOLD, 6, 0.55 + 0.35 * Math.sin(t * 4.2 + car.c));
        drawRing(car.x0, car.y0, r + 9, '#FFFFFF', 3.5, 0.35 + 0.25 * Math.sin(t * 4.2 + car.c + 0.6));
      }
    }
  }
  if (G.blockHighlight && t < G.blockHighlight.until) {
    const { r, c, until } = G.blockHighlight;
    const a = clamp((until - t) / 0.3) * (0.65 + 0.35 * Math.sin(t * 11));
    const rad = 50 + 4 * Math.sin(t * 11);
    drawRing(cellX(c), cellY(r), rad, '#FF5A5A', 6.5, a);
    drawRing(cellX(c), cellY(r), rad + 9, '#FFFFFF', 3.5, a * 0.8);
  }
}

function drawPopups() {
  for (const p of G.popups) {
    const tau = now - p.t0;
    if (tau < 0 || tau >= p.dur) continue;
    const u = clamp(tau / 0.32);
    let sc = springPop(u, 5.4, 8.0);
    if (sc < 0.03) continue;
    let alpha = clamp(tau / 0.06);
    if (tau > p.dur - 0.22) {
      const k = clamp((p.dur - tau) / 0.22);
      alpha *= k; sc *= 0.86 + 0.14 * k;
    }
    const wobble = (5.5 * Math.sin(2 * Math.PI * 2.0 * tau) * Math.exp(-3.6 * tau));
    const bob = 3.5 * Math.sin(2 * Math.PI * 1.1 * tau);
    const tilt = p.tilt * Math.PI / 180 + wobble * Math.PI / 180;
    drawSticker(p.text, p.x, p.y + bob, p.size, p.fill, sc, tilt, alpha);
  }
}

function drawAvatar() {
  // avatar state already tracked in G.avatar
  let cx = AVATAR_C[0], cy = AVATAR_C[1], sc = 1.0, ang = 0;
  // low attention pop when state changes? skip; add shake while crying starts
  if (G.avatar === 'cry') {
    const tau = now - G.avatarShakeT;
    if (tau >= 0 && tau < 0.5) {
      const k = Math.exp(-6.5 * tau);
      cx += 8.0 * k * Math.sin(2 * Math.PI * 5.6 * tau);
      ang = 0.055 * k * Math.sin(2 * Math.PI * 5.6 * tau + 0.7);
    }
    // little wobble while still crying
    const w = now - G.avatarCryUntil + 1.45;
    if (w < 1.2) { ang += 0.018 * Math.sin(2 * Math.PI * 2.2 * w); }
  }
  if (G.avatar === 'happy') {
    const t0 = G.busLeaveStart || G.wonAt || now;
    const tau = Math.max(0, now - t0);
    sc = 1.0 + 0.15 * springPop(clamp(tau / 0.55), 5.0, 7.4);
    if (tau > 0.55) sc *= 1.0 + 0.006 * Math.sin(2 * Math.PI * 1.25 * (tau - 0.55));
    ang += 0.03 * Math.sin(2 * Math.PI * 1.35 * tau) * clamp(tau / 0.35);
  }
  const img = IMG['avatar_' + G.avatar] || IMG.avatar_smile;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(ang); ctx.scale(sc, sc);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();
  // happy sparkle burst around the enlarged bubble
  if (G.avatar === 'happy') {
    const t0 = G.busLeaveStart || G.wonAt || now;
    const tau = now - t0;
    if (tau >= 0 && tau < 0.6) {
      drawRing(AVATAR_C[0], AVATAR_C[1], 168 + 115 * easeOutCubic(tau / 0.6), '#FFF0B4', 7, Math.pow(1 - tau / 0.6, 1.4));
    }
    for (let k = 0; k < 4; k++) {
      const ox = [-150, 168, 160, -165][k], oy = [-112, -78, 96, 88][k];
      const ph = tau * 2.3 + k * 1.1;
      const a = clamp((tau - 0.1) / 0.25) * (0.55 + 0.45 * Math.sin(ph));
      if (a > 0.05) drawSparkle(ctx, AVATAR_C[0] + ox, AVATAR_C[1] + oy, 16 + 6 * Math.sin(ph * 1.3), '#FFE888', a);
    }
  }
}

function drawWinOverlay() {
  if (G.phase !== 'won') return;
  const tau = now - G.wonAt;
  // warm translucent veil
  const a = clamp(tau / 0.28);
  ctx.save();
  ctx.fillStyle = `rgba(255,247,236,${0.78 * a})`;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(255,226,170,${0.35 * a})`); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,190,210,${0.28 * a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // sparkles
  for (const [ox, oy, ph] of [[-300, -95, 0], [300, -78, 1.2], [-285, 70, 2.1], [310, 56, 3.3], [0, -150, 4.0]]) {
    const tw = clamp(tau / 0.35) * (0.55 + 0.45 * Math.sin(tau * 3.1 + ph));
    if (tw > 0.04) drawSparkle(ctx, 540 + ox, 716 + oy, 17 + 6 * Math.sin(tau * 3.3 + ph), '#FFE078', tw);
  }
  // title + subtitle
  const sc = Math.max(0.02, springPop(clamp(tau / 0.5), 5.0, 7.2));
  ctx.save(); ctx.translate(540, 706); ctx.scale(sc, sc);
  ctx.save(); ctx.rotate((2.0 * Math.PI / 180) * Math.sin(2 * Math.PI * 2.2 * tau) * Math.exp(-3.0 * tau));
  setFont(86, 700); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const a1 = 'The bride ', a2 = 'made it!';
  const w1 = ctx.measureText(a1).width, w2 = ctx.measureText(a2).width, total = w1 + w2, sx = -total / 2;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(50,22,48,0.45)'; ctx.shadowOffsetY = 9; ctx.shadowBlur = 5;
  ctx.strokeStyle = PLUM; ctx.lineWidth = 12; ctx.strokeText(a1, sx, 0); ctx.strokeText(a2, sx + w1, 0);
  ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0; ctx.shadowBlur = 0;
  ctx.fillStyle = '#FFFFFF'; ctx.fillText(a1, sx, 0);
  ctx.fillStyle = '#FFE078'; ctx.fillText(a2, sx + w1, 0);
  ctx.restore(); ctx.restore();
  drawText('You cleared the road to the church!', 540, 812, 40, '#6B3A62', { weight: 600, alpha: clamp(tau / 0.3) });
  // Play Again button pops + tiny bounce
  const bsc = Math.max(0.02, 0.55 + 0.45 * springPop(clamp(tau / 0.48), 5.2, 8.0));
  const hopP = ((Math.max(0, tau - 0.48)) % 1.0) / 1.0;
  const hop = tau > 0.9 ? -10 * Math.abs(Math.sin(Math.PI * hopP)) : 0;
  drawPlayAgainButton({ x: 540, y: 1020 + hop }, bsc);
}

// ------------------------------------------------------------------ main draw
function draw() {
  const shake = shakeOffset();
  const sx = shake.x, sy = shake.y;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);

  // board group (shakes on impact)
  ctx.save();
  ctx.translate(sx, sy);
  drawBackground(0, 0);
  // bus halo while the bus is on the lot
  if (G.phase === 'playing') {
    ctx.globalAlpha = 0.95; ctx.drawImage(IMG.halo, 0, 0); ctx.globalAlpha = 1;
  }
  for (const car of G.cars) drawCar(car, 0, 0);
  drawBus(0, 0);
  // contact flash & stars already particles; contact ring
  drawHighlightRings();
  drawParticles(0, 0, false);
  drawAngryAndShake(0, 0);
  ctx.restore();

  // HUD (does not shake)
  drawRibbon();
  drawSpeechCard();
  drawPillButton(BTN_SOUND, soundOn ? 'Sound: On' : 'Sound: Off', { size: 24 });
  drawPillButton(BTN_RESTART, 'Restart', { size: 26 });
  drawPopups();
  drawWinOverlay();
  drawConfetti();   // confetti falls above the win veil
  drawAvatar();     // the bride stays crisp and bright on top of everything
}

function shakeOffset() {
  const tau = now - G.boardShakeT;
  if (tau < 0 || tau > 0.46) return { x: 0, y: 0 };
  return {
    x: 7.5 * Math.exp(-7 * tau) * Math.sin(2 * Math.PI * 9 * tau),
    y: 4.2 * Math.exp(-8 * tau) * Math.sin(2 * Math.PI * 11 * tau + 0.7),
  };
}

// ------------------------------------------------------------------ loop
let lastT = 0;
function frame(ts) {
  const t = performance.now() / 1000;
  // update & draw; cap dt not needed (we use absolute time)
  update(0);
  draw();
  if (window.__game) window.__game.ready = true;
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ input
function canvasPoint(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height };
}
canvas.addEventListener('pointerdown', ev => {
  ev.preventDefault();
  ensureAudio();
  const p = canvasPoint(ev);
  tapAt(p.x, p.y);
}, { passive: false });
canvas.addEventListener('contextmenu', ev => ev.preventDefault());
window.addEventListener('keydown', ev => { if (ev.key === 'r' || ev.key === 'R') { resetGame(); } });

// ------------------------------------------------------------------ assets + boot
const toLoad = [];
for (const c of COLORS) for (const d of DIRS) toLoad.push([`car_${c}_${d}`, `assets/car_${c}_${d}.png`]);
for (const s of STATES) { toLoad.push([`bus_${s}`, `assets/bus_${s}.png`]); toLoad.push([`avatar_${s}`, `assets/avatar_${s}.png`]); }
toLoad.push(['bg', 'assets/bg.png'], ['halo', 'assets/halo.png'], ['angry', 'assets/angry.png']);

function loadImage(key, src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => { IMG[key] = im; resolve(); };
    im.onerror = () => reject(new Error('Failed to load ' + src));
    im.src = src;
  });
}

async function boot() {
  try {
    if (document.fonts && document.fonts.load) {
      await Promise.all([document.fonts.load('700 90px Fredoka'), document.fonts.load('600 36px Fredoka')]);
    }
  } catch (e) {}
  try {
    await Promise.all(toLoad.map(([k, s]) => loadImage(k, s)));
  } catch (e) {
    G = { error: String(e) };
    draw();
    return;
  }
  resetGame();
  window.__game = {
    ready: false,
    tapCell(r, c) {
      if (r === LEVEL.bus.row && LEVEL.bus.cols.includes(c)) return tryTapBus();
      const car = idleCarAt(r, c);
      return car ? tryTapCar(car) : false;
    },
    tapBus() { return tryTapBus(); },
    tapPoint(x, y) { tapAt(x, y); },
    state() {
      return {
        phase: G.phase, avatar: G.avatar, moves: G.moves,
        idle: G.cars.filter(c => c.status === 'idle').map(c => c.id),
        remaining: G.cars.filter(c => c.status === 'idle').length,
        legal: legalCars().map(c => c.id),
        canBusLeave: canBusLeave(),
        hint: currentHintLines(), soundOn, carCount: G.cars.length,
      };
    },
    reset() { resetGame(); },
    busCenter() { return { x: G.bus.x0, y: G.bus.y0 }; },
  };
  requestAnimationFrame(frame);
}

boot();
})();
