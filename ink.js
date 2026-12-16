const root = document.documentElement;
const cover = document.querySelector('#top');
const scenes = [...document.querySelectorAll('.realm')];
const essay = document.querySelector('#essay');
const links = [...document.querySelectorAll('nav a[href^="#"]')];
const theme = document.querySelector('#theme');
const motion = document.querySelector('#motion');
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const tau = Math.PI * 2;

let width, height, sceneCenters, fieldSize, fieldX, fieldY;
let paused = reduced.matches;
let dark = root.classList.contains('dark');
let time = 0;
let lastFrame = 0;
let pending = 0;
let previousPoint, currentPoint;
const flecks = [];

function setTheme(value) {
  dark = value;
  root.classList.toggle('dark', dark);
  theme.setAttribute('aria-pressed', String(dark));
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0e1926' : '#f8f5ee';
  requestDraw();
}

function setPaused(value) {
  paused = value;
  root.classList.toggle('paused', paused);
  motion.title = paused ? '开启动效' : '暂停动效';
  motion.setAttribute('aria-label', motion.title);
  resetWind();
  requestDraw();
}

theme.hidden = motion.hidden = false;
theme.onclick = () => {
  setTheme(!dark);
  try { localStorage.setItem('inkward-theme', dark ? 'dark' : 'light'); } catch {}
};
motion.onclick = () => setPaused(!paused);
reduced.addEventListener('change', () => setPaused(reduced.matches));

function ease(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// Each mote keeps its own depth and orbit as the reader moves between scenes.
function mote() {
  const angle = Math.random() * tau;
  const radius = Math.pow(Math.random(), .71);
  const scatter = Math.random() + Math.random() - 1;
  const spiral = Math.floor(Math.random() * 3) * tau / 3 + scatter * .91 - radius * 5.6;
  const brush = Math.random();
  const turn = brush * Math.PI * 1.58 + .12 + scatter * (.12 + brush * .4);
  const pressure = Math.sin(brush * Math.PI) * (.68 + .35 * Math.sin(turn * 1.6));
  const bristle = Math.sin(Math.round(scatter * 11) * .23);
  const stroke = .47 + .065 * Math.sin(turn * 1.5) + .145 * brush ** 5
    + pressure * (.13 * bristle + .11 * scatter) + .02 * Math.cos(angle * 5);
  const stain = radius * (.65 + .04 * scatter + .033 * Math.sin(angle * 5)
    + .026 * Math.cos(angle * 11) + .019 * Math.sin(angle * 23) + .012 * Math.sin(angle * 51));
  return {
    angle, radius, spiral, scatter,
    offsetX: 0, offsetY: 0, windX: 0, windY: 0,
    dust: Math.sqrt(Math.random()),
    u: Math.random(), v: Math.random(), depth: Math.random(),
    taper: ease(brush * 6) * ease((1 - brush) * 3),
    ringX: stroke * (Math.cos(turn) * 1.16 - Math.sin(turn) * .35) + .035,
    ringY: stroke * Math.sin(turn) * .9,
    inkX: stain * Math.cos(angle), inkY: stain * Math.sin(angle)
  };
}

const motes = Array.from({ length: 6200 }, mote);
function measure() {
  resetWind();
  width = innerWidth;
  height = innerHeight;
  const scale = Math.min(devicePixelRatio, 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  sceneCenters = scenes.map(scene => scene.getBoundingClientRect().top + scrollY + scene.offsetHeight / 2);
  const portrait = matchMedia('(max-aspect-ratio: 4/5)').matches;
  fieldX = width * (portrait ? .5 : .71);
  fieldY = height * (portrait ? .701 : .51);
  fieldSize = portrait ? Math.min(width * .409, height * .213) : Math.min(width * .236, height * .37);
  onScroll();
}

let stage = -1;
let active = -1;
function onScroll() {
  const center = scrollY + height / 2;
  root.classList.toggle('scrolled', scrollY > 32);
  const section = scrollY < cover.offsetHeight - height * .4 ? 0 :
    scrollY < essay.offsetTop - height * .35 ? 1 : 2;
  if (active !== section) {
    active = section;
    links.forEach((link, index) => {
      if (index === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  const next = sceneCenters.findIndex(y => y > center);
  if (next === 0) stage = (center - sceneCenters[0]) / height;
  else if (next === -1) stage = 3 + (center - sceneCenters[3]) / height;
  else stage = next - 1 + (center - sceneCenters[next - 1]) / (sceneCenters[next] - sceneCenters[next - 1]);
  // Dim the artwork while a passage crosses it on narrow screens.
  canvas.style.opacity = width <= height * .8 && stage > -.5 && stage < 3.5
    ? 1 - .91 * ease((Math.abs(stage - Math.round(stage)) - .12) * 3.1) : 1;
  motion.hidden = stage > 3.6;
  requestDraw();
}

function resetWind() {
  currentPoint = previousPoint = null;
  flecks.length = 0;
  for (const p of motes) {
    p.offsetX = p.offsetY = p.windX = p.windY = 0;
  }
}

function follow(event) {
  if (paused || !event.isPrimary || stage > 3.5 || event.target.closest('a,button,header')) {
    currentPoint = null;
    return;
  }
  const point = { x: event.clientX, y: event.clientY, at: event.timeStamp };
  if (!currentPoint || point.at - currentPoint.at > 100 || event.type === 'pointerdown') {
    previousPoint = point;
  }
  currentPoint = point;
}

// Sample the full path between frames, even when the pointer moves quickly.
function sampleWind() {
  if (!currentPoint || previousPoint === currentPoint) return;
  const start = previousPoint;
  const dx = currentPoint.x - start.x;
  const dy = currentPoint.y - start.y;
  previousPoint = currentPoint;
  const length = Math.hypot(dx, dy);
  if (length < .5 || length > 340) return;
  return { x: start.x, y: start.y, ux: dx / length, uy: dy / length, length };
}

// A narrow wake follows the gesture, with softer motion in the distant layers.
function carry(p, x, y, stroke, dt) {
  if (stroke) {
    const dx = x - stroke.x;
    const dy = y - stroke.y;
    const along = dx * stroke.ux + dy * stroke.uy;
    const across = dy * stroke.ux - dx * stroke.uy;
    const end = along - Math.max(0, Math.min(stroke.length, along));
    const width = 12 + p.u * 14;
    const weight = Math.exp(-((across / width) ** 2) - end * end / 1600);
    const push = weight * Math.min(stroke.length, 54) * (.03 + p.depth ** 3 * .43);
    const curl = p.scatter * .68 + Math.sin(p.angle + time) * .22;
    const reverse = p.windX * stroke.ux + p.windY * stroke.uy < 0;
    const retain = reverse ? 1 - weight * .7 : 1;
    p.windX = p.windX * retain + push * (stroke.ux - stroke.uy * curl);
    p.windY = p.windY * retain + push * (stroke.uy + stroke.ux * curl);
  }
  const follow = 1 - Math.exp(-dt * 13);
  const settle = Math.exp(-dt * (2.2 + p.u * 2));
  p.offsetX += (p.windX - p.offsetX) * follow;
  p.offsetY += (p.windY - p.offsetY) * follow;
  p.windX *= settle;
  p.windY *= settle;
}

// Sparse grains catch the light over the lake, then drift apart.
function drawFlecks(stroke, dt) {
  if (stroke && stage < -.85) {
    for (let d = Math.random() * 5; d < stroke.length; d += 5) {
      const side = (Math.random() - .5) * 16;
      const speed = 12 + Math.random() * 35;
      flecks.push({
        x: stroke.x + stroke.ux * d - stroke.uy * side,
        y: stroke.y + stroke.uy * d + stroke.ux * side,
        vx: stroke.ux * speed - stroke.uy * side * 3,
        vy: stroke.uy * speed + stroke.ux * side * 3 - 12,
        start: time, life: .42 + Math.random() * .62, size: .45 + Math.random() * .94
      });
    }
  }
  ctx.fillStyle = dark ? '#ffda9f' : '#59331e';
  for (let i = flecks.length - 1; i >= 0; i--) {
    const f = flecks[i];
    const age = (time - f.start) / f.life;
    if (age >= 1 || stage > -.7) {
      flecks.splice(i, 1);
      continue;
    }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    ctx.globalAlpha = (dark ? .82 : .52) * (1 - age) ** 2;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.size, 0, tau);
    ctx.fill();
  }
}

function requestDraw() {
  if (!pending) pending = requestAnimationFrame(draw);
}

function draw(now) {
  pending = 0;
  if (!paused && now - lastFrame < 15) {
    requestDraw();
    return;
  }
  const dt = Math.min(.06, (now - lastFrame) / 1000);
  lastFrame = now;
  ctx.clearRect(0, 0, width, height);
  if (stage > 3.65 || document.hidden) {
    resetWind();
    return;
  }
  if (!paused) {
    time += dt;
    requestDraw();
  }
  const phase = paused ? Math.round(stage) : stage;
  const enter = ease((phase + .82) * 1.25);
  const spin = ease((phase - .15) * 1.4);
  const circle = ease((phase - 1.15) * 1.4);
  const ink = ease((phase - 2.15) * 1.4);
  const release = ease((phase - 3.06) * 1.8);
  const density = enter * (1 - release);
  const count = Math.round(130 + density * (width < 700 ? 3850 : motes.length - 130));
  const mainColor = dark ? '#f8e9cd' : '#252420';
  const accent = dark ? '#ffa375' : '#a53621';
  const stroke = sampleWind();
  const centerX = fieldX + Math.sin(time * .18) * 4;
  const centerY = fieldY + Math.cos(time * .22) * 5;
  for (let i = 0; i < count; i++) {
    const p = motes[i];
    const light = p.depth;
    const big = light > .975;
    let x = p.u * width + Math.sin(time * .23 + p.angle) * 18;
    let y = ((p.v + 1 - (time * .009 * (.3 + light)) % 1) % 1) * height;
    let size = big ? 3.2 : .6 + light * 1.35;
    if (density > 0) {
      const drift = p.angle + time * .035;
      let a = Math.cos(drift) * p.dust * (1.15 - light * .6);
      let b = Math.sin(drift) * p.dust * (1.2 - light * .35);
      if (spin) {
        const orbit = p.spiral + time * .11;
        const u = Math.cos(orbit) * p.radius * 1.16;
        const v = Math.sin(orbit) * p.radius * .62 + p.scatter * .08;
        a += (u * .9 + v * .44 - a) * spin;
        b += (v * .9 - u * .44 - b) * spin;
      }
      a += (p.ringX - a) * circle;
      b += (p.ringY - b) * circle;
      a += (p.inkX - a) * ink;
      b += (p.inkY - b) * ink;
      x += (centerX + a * fieldSize - x) * density;
      y += (centerY + b * fieldSize - y) * density;
      size *= 1 + density * (.35 * spin + circle * .4 + ink * fieldSize / 57);
    }
    if (stroke || Math.abs(p.offsetX) + Math.abs(p.offsetY) > .01) {
      carry(p, x, y, stroke, dt);
      x += p.offsetX;
      y += p.offsetY;
    }
    ctx.fillStyle = i % 21 === 0 && ink < .5 ? accent : mainColor;
    ctx.globalAlpha = (.09 + .35 * light + ink * .28) * (1 - release) * (1 - (circle - ink) * (1 - p.taper));
    if (big || size > 2.5) {
      ctx.beginPath();
      ctx.arc(x, y, size * .5, 0, tau);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, size, size);
    }
  }
  if (circle > ink) {
    ctx.globalAlpha = circle - ink;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(centerX, centerY, fieldSize * .029, 0, tau);
    ctx.fill();
  }
  drawFlecks(stroke, dt);
  ctx.globalAlpha = 1;
}

addEventListener('resize', measure);
addEventListener('scroll', onScroll, { passive: true });
addEventListener('pointermove', follow);
addEventListener('pointerdown', follow);
document.addEventListener('pointerleave', () => { currentPoint = null; });
addEventListener('pointercancel', () => { currentPoint = null; });
document.addEventListener('visibilitychange', requestDraw);
setPaused(paused);
setTheme(dark);
measure();
document.fonts.ready.then(measure);
