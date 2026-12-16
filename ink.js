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
let dark = false;
let time = 0;
let lastFrame = 0;
let pending = 0;
const pointer = { x: -1000, y: -1000, strength: 0 };

function setTheme(value) {
  dark = value;
  root.classList.toggle('dark', dark);
  theme.setAttribute('aria-pressed', String(dark));
  document.querySelector('meta[name="theme-color"]').content = dark ? '#171b21' : '#f8f5ee';
  requestDraw();
}

function setPaused(value) {
  paused = value;
  root.classList.toggle('paused', paused);
  motion.title = paused ? '开启动效' : '暂停动效';
  motion.setAttribute('aria-label', motion.title);
  pointer.strength = 0;
  requestDraw();
}

try { dark = localStorage.getItem('inkward-theme') === 'dark'; } catch {}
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
  const turn = brush * Math.PI * 1.94 - 1.3;
  const stroke = .78 + scatter * (.03 + .23 * brush) + .021 * Math.sin(turn * 4);
  const stain = radius * (.65 + .04 * scatter + .033 * Math.sin(angle * 5)
    + .026 * Math.cos(angle * 11) + .019 * Math.sin(angle * 23) + .012 * Math.sin(angle * 51));
  return {
    angle, radius, spiral, scatter,
    dust: Math.sqrt(Math.random()),
    u: Math.random(), v: Math.random(), depth: Math.random(),
    ringX: stroke * Math.cos(turn), ringY: stroke * Math.sin(turn),
    inkX: stain * Math.cos(angle), inkY: stain * Math.sin(angle)
  };
}

const motes = Array.from({ length: 6200 }, mote);
function measure() {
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

function disturb(event) {
  if (paused) return;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.strength = 1;
  requestDraw();
}

function requestDraw() {
  if (!pending) pending = requestAnimationFrame(draw);
}

function draw(now) {
  pending = 0;
  if (!paused && now - lastFrame < 30) {
    requestDraw();
    return;
  }
  const dt = Math.min(.06, (now - lastFrame) / 1000);
  lastFrame = now;
  ctx.clearRect(0, 0, width, height);
  if (stage > 3.65 || document.hidden) return;
  if (!paused) {
    time += dt;
    pointer.strength *= Math.exp(-dt * 1.6);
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
  const radius = Math.min(width, height) * .21;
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
    if (pointer.strength > .01) {
      const dx = x - pointer.x;
      const dy = y - pointer.y;
      const distance = Math.hypot(dx, dy);
      if (distance < radius) {
        const force = (1 - distance / radius) ** 2 * pointer.strength * (1 + light);
        x += (dx - dy * .37) * force;
        y += (dy + dx * .37) * force;
      }
    }
    ctx.fillStyle = i % 21 === 0 && ink < .5 ? accent : mainColor;
    ctx.globalAlpha = (.09 + .35 * light + ink * .28) * (1 - release);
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
    ctx.arc(centerX, centerY, fieldSize * .049, 0, tau);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

addEventListener('resize', measure);
addEventListener('scroll', onScroll, { passive: true });
addEventListener('pointermove', disturb);
addEventListener('pointerdown', disturb);
document.addEventListener('visibilitychange', requestDraw);
setPaused(paused);
setTheme(dark);
measure();
document.fonts.ready.then(measure);
