'use strict';
const $ = id => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d');
const PW = 220, PH = 180, CYAN = '#2ee6ff', VIOLET = '#9b6bff', RED = '#ff5d7a', AMBER = '#ffc457';
const NAMES = ['Atlas', 'Borealis', 'Cirrus', 'Drift', 'Ember', 'Flux'];

/* ---------- Level data ---------- */
// server: [u, v, capacity, services, mode, drain per second]
const LEVELS = [{
  title: 'Basic Cloud Rescue', time: 90,
  servers: [
    [.17, .5, 8, [['Auth', 2], ['Shop', 3], ['Mail', 2]], 'fail', 1.3],
    [.55, .24, 8, [['Logs', 2]], 'ok', 0],
    [.8, .72, 6, [['DNS', 1]], 'ok', 0]],
  nets: [[[0, 1], [0, 2], [1, 2]]]
}, {
  title: 'Advanced Cloud Rescue', time: 75, shift: 10,
  servers: [
    [.16, .24, 8, [['Pay', 4], ['Auth', 2]], 'fail', 2.2],
    [.5, .24, 8, [['Chat', 3], ['Maps', 2]], 'unstable', 2],
    [.84, .24, 9, [['Logs', 3]], 'ok', 0],
    [.16, .76, 8, [['Data', 3], ['API', 2]], 'fail', 1.8],
    [.5, .76, 8, [['CDN', 2], ['DNS', 2]], 'ok', 0],
    [.84, .76, 10, [['Mail', 2]], 'ok', 0]],
  nets: [
    [[0, 4], [3, 4], [1, 2], [2, 5], [4, 5]],
    [[0, 2], [1, 5], [3, 5], [2, 4]],
    [[0, 5], [1, 4], [2, 3], [4, 5]]]
}];

/* ---------- State, sound, storage ---------- */
let state = 'menu', level = 0, score = 0, startScore = 0, muted = false, unlocked = 0;
let servers = [], transfers = [], timeLeft = 0, elapsed = 0, net = 0, total = 0;
let selected = null, drag = null, message = '', messageT = 0, moves = 0;
let W = 1000, H = 600, portrait = false, audio;
try { unlocked = Number(localStorage.getItem('g0474')) || 0; } catch (e) {}

function beep(freq, dur = .12, type = 'sine') {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
  } catch (e) {}
}

/* ---------- Server management ---------- */
function loadLevel(i) {
  level = i;
  const L = LEVELS[i];
  let id = 0;
  servers = L.servers.map(([u, v, cap, svc, mode, drain], n) => ({
    n, u, v, cap, mode, drain, health: 100, name: NAMES[n],
    services: svc.map(([name, size]) => ({ id: id++, name, size, atRisk: mode !== 'ok' }))
  }));
  total = servers.flatMap(s => s.services).filter(s => s.atRisk).length;
  transfers = []; selected = drag = null;
  timeLeft = L.time; elapsed = 0; net = 0; moves = 0; score = startScore; message = '';
  state = 'play';
  $('overlay').className = 'hidden';
  resize(); updateHud();
}
const used = s => s.services.reduce((a, c) => a + c.size, 0) +
  transfers.filter(t => t.to === s).reduce((a, t) => a + t.svc.size, 0);
const linked = (a, b) => LEVELS[level].nets[net].some(([x, y]) => (x === a.n && y === b.n) || (y === a.n && x === b.n));
const rescued = () => total - servers.filter(s => s.mode !== 'ok').reduce((a, s) => a + s.services.length, 0)
  - transfers.filter(t => t.svc.atRisk).length;

/* ---------- Service transfers and scoring ---------- */
function say(text) { message = text; messageT = 3; }

function transfer(from, svc, to) {
  if (to === from) return;
  const why = to.mode !== 'ok' ? `${to.name} is ${to.mode === 'fail' ? 'failing' : 'unstable'}. Pick a healthy server.`
    : !linked(from, to) ? `No live link from ${from.name} to ${to.name}.`
    : to.cap - used(to) < svc.size ? `${to.name} has ${to.cap - used(to)} free. ${svc.name} needs ${svc.size}.` : '';
  if (why) { say(why); score = Math.max(0, score - 25); beep(130, .25, 'square'); return; }
  from.services.splice(from.services.indexOf(svc), 1);
  transfers.push({ from, to, svc, t: 0, dur: .4 + svc.size * .4 });
  moves++; selected = null; beep(440);
}

function update(dt) {
  const L = LEVELS[level];
  elapsed += dt; timeLeft -= dt; messageT -= dt;
  if (L.shift) {
    const next = Math.floor(elapsed / L.shift) % L.nets.length;
    if (next !== net) { net = next; say('Network rerouted. Check the live links.'); beep(280, .3, 'triangle'); }
  }
  for (const s of servers) {
    if (s.mode === 'unstable' && elapsed >= 20) { s.mode = 'fail'; say(`Surge: ${s.name} is now failing.`); beep(180, .4, 'sawtooth'); }
    if (s.mode === 'fail') s.health = Math.max(0, s.health - s.drain * dt);
  }
  for (const t of [...transfers]) {
    t.t += dt / t.dur;
    if (t.t < 1) continue;
    transfers.splice(transfers.indexOf(t), 1);
    t.to.services.push(t.svc);
    if (t.svc.atRisk) { score += 100 * t.svc.size; t.svc.atRisk = false; }
    say(`${t.svc.name} is safe on ${t.to.name}.`); beep(660); setTimeout(() => beep(880), 90);
  }
  if (rescued() === total && !transfers.length) return finish(true);
  const lost = servers.find(s => s.health <= 0 && s.services.length);
  if (lost) return finish(false, `${lost.name} went offline with services still on it.`);
  if (timeLeft <= 0) { timeLeft = 0; finish(false, 'The outage window closed.'); }
  updateHud();
}

function finish(won, reason) {
  drag = selected = null;
  if (!won) { beep(110, .7, 'sawtooth'); updateHud(); return show('over', reason); }
  const time = Math.ceil(timeLeft) * 10, lean = Math.max(0, 500 - Math.max(0, moves - total) * 100);
  score += time + lean;
  if (level === 0) { unlocked = 1; try { localStorage.setItem('g0474', 1); } catch (e) {} }
  updateHud(); beep(523, .2); setTimeout(() => beep(784, .4), 160);
  show(level ? 'victory' : 'complete', `Time bonus ${time}, efficiency bonus ${lean}.`);
}

function updateHud() {
  const done = rescued(), alert = servers.some(s => s.mode === 'fail' && s.services.length);
  $('hLevel').textContent = level + 1;
  $('hScore').textContent = score;
  $('hTime').textContent = Math.ceil(timeLeft) + 's';
  $('hSaved').textContent = `${done}/${total}`;
  $('hBar').style.width = (total ? done / total * 100 : 0) + '%';
  $('hStatus').textContent = alert ? (level ? 'Critical outage' : 'Outage active') : 'Stable';
  $('hStatus').className = alert ? 'alert' : '';
  const tips = level ? 'Links shift every 10s; dashed lines show what is next. You may move healthy services to make room.'
    : moves === 0 ? 'Drag a service off the red server onto a blue one (or tap the service, then the server).'
    : moves === 1 ? 'The number on a service is its size. The blocks show each server’s used capacity.'
    : 'Evacuate the red server before its health reaches zero.';
  $('hHint').textContent = messageT > 0 ? message : tips;
}

/* ---------- Geometry and collision detection ---------- */
function center(s) {
  return portrait ? { x: s.v * W, y: s.u * H } : { x: s.u * W, y: s.v * H };
}
function box(s) { const c = center(s); return { x: c.x - PW / 2, y: c.y - PH / 2, w: PW, h: PH }; }
function chip(s, i) { const b = box(s); return { x: b.x + 8 + (i % 2) * 104, y: b.y + 74 + Math.floor(i / 2) * 34, w: 100, h: 30 }; }
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
function chipAt(p) {
  for (const s of servers) for (let i = 0; i < s.services.length; i++)
    if (inside(p, chip(s, i))) return { server: s, svc: s.services[i] };
  return null;
}
const serverAt = p => servers.find(s => inside(p, box(s)));
function curve(a, b, t) {
  const A = center(a), B = center(b), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
  const C = { x: mx + (W / 2 - mx) * 1.2, y: my + (H / 2 - my) * 1.2 };
  const q = k => (1 - t) * (1 - t) * A[k] + 2 * (1 - t) * t * C[k] + t * t * B[k];
  return { x: q('x'), y: q('y'), A, B, C };
}

/* ---------- Input handling ---------- */
function point(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('pointerdown', e => {
  if (state !== 'play' || drag) return;
  const p = point(e), hit = chipAt(p), target = serverAt(p);
  if (selected && target && target !== selected.server) return transfer(selected.server, selected.svc, target);
  selected = hit;
  if (hit) { drag = { ...hit, start: p, p }; canvas.setPointerCapture(e.pointerId); beep(330, .06); }
});
canvas.addEventListener('pointermove', e => { if (drag) drag.p = point(e); });
canvas.addEventListener('pointerup', e => {
  if (!drag) return;
  const p = point(e), d = drag;
  drag = null;
  if (state !== 'play' || Math.hypot(p.x - d.start.x, p.y - d.start.y) < 12) return;
  const ghost = { x: p.x - 50, y: p.y - 15, w: 100, h: 30 };
  const best = servers.reduce((a, s) => overlap(ghost, box(s)) > (a ? overlap(ghost, box(a)) : 0) ? s : a, null);
  if (best) transfer(d.server, d.svc, best);
  selected = null;
});
canvas.addEventListener('pointercancel', () => { drag = selected = null; });

/* ---------- Rendering ---------- */
function resize() {
  const st = $('stage'), cw = st.clientWidth, ch = st.clientHeight;
  portrait = ch > cw;
  W = portrait ? 600 : 1000; H = portrait ? 820 : 600;
  const k = Math.min(cw / W, ch / H), dpr = window.devicePixelRatio || 1;
  canvas.style.width = W * k + 'px'; canvas.style.height = H * k + 'px';
  canvas.width = W * k * dpr; canvas.height = H * k * dpr;
  ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
}
function rect(r, fill, stroke, width = 1.5) {
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}
function text(str, x, y, size = 14, color = '#eaf4ff', align = 'left') {
  ctx.font = `600 ${size}px Bahnschrift, "Segoe UI", sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y);
}
function drawLinks(now) {
  const L = LEVELS[level], line = (a, b, color, dash, offset) => {
    const { A, B, C } = curve(servers[a], servers[b], 0);
    ctx.setLineDash(dash); ctx.lineDashOffset = offset; ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.quadraticCurveTo(C.x, C.y, B.x, B.y); ctx.stroke();
  };
  if (L.shift && L.shift - elapsed % L.shift < 3)
    L.nets[(net + 1) % L.nets.length].forEach(([a, b]) => line(a, b, '#ffc45788', [4, 10], 0));
  L.nets[net].forEach(([a, b]) => line(a, b, '#9b6bffaa', [14, 8], -now / 40));
  ctx.setLineDash([]);
}
function drawChip(r, svc, lit) {
  rect(r, svc.atRisk ? '#4a1d3b' : '#17305a', lit ? '#fff' : svc.atRisk ? RED : CYAN, lit ? 3 : 1);
  text(svc.name, r.x + 8, r.y + 20);
  text(svc.size, r.x + r.w - 8, r.y + 20, 16, CYAN, 'right');
}
function drawServer(s, now) {
  const b = box(s), dead = s.health <= 0;
  const color = dead ? '#667' : s.mode === 'fail' ? RED : s.mode === 'unstable' ? AMBER : CYAN;
  const src = drag || selected;
  const valid = src && s !== src.server && s.mode === 'ok' && linked(src.server, s) && s.cap - used(s) >= src.svc.size;
  ctx.shadowColor = valid ? '#fff' : color;
  ctx.shadowBlur = s.mode === 'fail' ? 14 + 8 * Math.sin(now / 160) : valid ? 24 : 8;
  rect(b, '#0d1630f2', valid ? '#fff' : color, valid ? 4 : 1.5);
  ctx.shadowBlur = 0;
  text(s.name, b.x + 10, b.y + 22, 18);
  text(dead ? 'Offline' : s.mode === 'fail' ? 'Failing' : s.mode === 'unstable' ? `Unstable ${Math.ceil(20 - elapsed)}s` : 'Healthy', b.x + PW - 10, b.y + 22, 13, color, 'right');
  rect({ x: b.x + 10, y: b.y + 34, w: 150, h: 8 }, '#202b4c');
  rect({ x: b.x + 10, y: b.y + 34, w: 1.5 * s.health, h: 8 }, color);
  text(Math.ceil(s.health) + '%', b.x + PW - 10, b.y + 43, 13, color, 'right');
  const u = used(s), seg = 150 / s.cap;
  for (let i = 0; i < s.cap; i++) rect({ x: b.x + 10 + i * seg, y: b.y + 53, w: seg - 3, h: 12 }, i < u ? VIOLET : '#202b4c');
  text(`${u}/${s.cap}`, b.x + PW - 10, b.y + 64, 13, '#eaf4ff', 'right');
  s.services.forEach((v, i) => {
    if (!drag || drag.svc !== v) drawChip(chip(s, i), v, selected && selected.svc === v);
  });
}
function render(now) {
  ctx.clearRect(0, 0, W, H);
  drawLinks(now);
  servers.forEach(s => drawServer(s, now));
  for (const t of transfers) {
    for (let i = 4; i >= 0; i--) {
      const p = curve(t.from, t.to, Math.max(0, t.t - i * .045));
      ctx.globalAlpha = 1 - i * .2;
      rect({ x: p.x - 7, y: p.y - 7, w: 14, h: 14 }, i ? VIOLET : CYAN);
    }
    ctx.globalAlpha = 1;
    const p = curve(t.from, t.to, t.t);
    text(t.svc.name, p.x, p.y - 14, 15, '#fff', 'center');
  }
  if (drag) drawChip({ x: drag.p.x - 50, y: drag.p.y - 15, w: 100, h: 30 }, drag.svc, true);
}

/* ---------- Screens and level management ---------- */
const btn = (action, label, off) => `<button data-a="${action}" ${off ? 'disabled' : ''}>${label}</button>`;
function show(name, note = '') {
  state = name;
  const home = btn('menu', 'Main menu');
  const screens = {
    menu: ['<h1>CLOUD<span>RESCUE</span></h1><div class="link"></div><p>The data center is going dark. Move every service to safety.</p>',
      btn('levels', 'Play') + btn('how', 'How to play')],
    how: ['<h2>How to play</h2><ul><li>Drag a service to a healthy server, or tap the service and then the server.</li><li>A move needs a live link and enough free capacity.</li><li>Red servers lose health. If one dies with services on it, you lose.</li><li>Clear all failing and unstable servers before time runs out.</li><li>Invalid moves cost 25 points.</li></ul>', home],
    levels: ['<h2>Select level</h2>', btn('l0', '1. Basic Cloud Rescue (90s)') +
      btn('l1', `2. Advanced Cloud Rescue (75s)${unlocked ? '' : ', finish level 1 to unlock'}`, !unlocked) + home],
    pause: ['<h2>Paused</h2><p>The outage clock is stopped.</p>', btn('resume', 'Resume') + btn('restart', 'Restart level') + home],
    complete: [`<h2>Level complete</h2><p>Every service is safe. ${note}</p><p>Score: ${score}</p>`, btn('next', 'Start level 2') + btn('restart', 'Replay level 1') + home],
    victory: [`<h1>CLOUD<span>SAVED</span></h1><div class="link"></div><p>Victory. You beat the full outage. ${note}</p><p>Final score: ${score}</p>`, btn('new', 'Play again') + home],
    over: [`<h2>Game over</h2><p>${note}</p><p>Score: ${score}</p>`, btn('restart', 'Retry level') + home]
  };
  $('panel').innerHTML = screens[name][0] + `<div class="actions">${screens[name][1]}</div>`;
  $('overlay').className = '';
  const first = $('panel').querySelector('button'); if (first) first.focus();
}
function pause() {
  if (state === 'play') { drag = null; show('pause'); }
}
const actions = {
  menu: () => show('menu'), how: () => show('how'), levels: () => show('levels'),
  l0: () => { startScore = 0; loadLevel(0); },
  l1: () => { startScore = 0; loadLevel(1); },
  next: () => { startScore = score; loadLevel(1); },
  new: () => { startScore = 0; loadLevel(0); },
  restart: () => loadLevel(level),
  pause,
  resume: () => { state = 'play'; $('overlay').className = 'hidden'; },
  mute: () => { muted = !muted; document.querySelector('.mute').textContent = muted ? 'Sound off' : 'Sound on'; }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b) { actions[b.dataset.a](); beep(520, .05); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') state === 'pause' ? actions.resume() : pause();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
new ResizeObserver(resize).observe($('stage'));

/* ---------- Game loop ---------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (state === 'play') update(dt);
  render(now);
  requestAnimationFrame(loop);
}
loadLevel(0);
show('menu');
requestAnimationFrame(loop);
