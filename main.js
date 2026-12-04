const { clamp, durations, eternityIndex, durationAt, sample, release, spring, holdEnergy, launchPose } = FlingMath;
const phone = document.querySelector('.phone');
const stack = document.querySelector('.notification-stack');
const status = document.querySelector('[role="status"]');
const trail = document.querySelector('.trail');
const preference = matchMedia('(prefers-reduced-motion: reduce)');

if (navigator.standalone) document.documentElement.classList.add('home-screen');

document.addEventListener('keydown', event => {
  if (event.key === 'Tab') phone.classList.add('keyboard-navigation');
}, true);
document.addEventListener('pointerdown', () => {
  phone.classList.remove('keyboard-navigation');
}, true);

const notifications = [
  ['Photos', 'photos.svg', 'What’s the occasion?', '1m ago', 'Can you bring a big salad? I’m on dessert duty.'],
  ['Gmail', 'gmail.png', 'Pinterest', '3m ago', 'Vivian, you rock. Japanese Cloud Print, Ukiyoe and Zen Wall Art. A few ideas for your next chapter.'],
  ['Netflix', 'netflix.png', 'The Mosquito Bowl kicks…', '11m ago', 'Four college football stars set their dreams aside to serve as Marines during WWII.'],
  ['Settings', 'settings.svg?v=2', 'iOS 15.0.2 is ready to install', '25m ago', 'Would be great to have iOS 15 Figma UI Kit. With AutoLayout :)'],
];

const notificationItems = [];
const confirmationMs = 1700;
const popLeadMs = 90;
const collapseMs = 320;
const durationGlow = [.13, .22, .52, .72, 0.98];
const neutral = { x: 0, y: 0, angle: 0, sx: 1, sy: 1, pressure: 0, light: 0, opacity: 1 };
let motion = null;
let frame = 0;
let previousTime = 0;

for (const [app, icon, title, age, message] of notifications) {
  const slot = document.createElement('div');
  slot.className = 'notification-slot';
  // The values in notifications are fixed prototype content.
  slot.innerHTML = `
    <div class="notification-frame">
      <button type="button" class="notification">
        <span class="glass" aria-hidden="true"></span>
        <span class="hold-glass" aria-hidden="true"></span>
        <canvas class="energy-rim" aria-hidden="true"></canvas>
        <span class="copy">
          <img src="./assets/${icon}" alt="" class="app-icon" draggable="false">
          <span class="copy-text">
            <span class="title-line"><strong>${title}</strong><span class="timestamp">${age}</span></span>
            <span class="message">${message}</span>
          </span>
        </span>
        <span class="hold-face" aria-hidden="true">
          <img src="./assets/${icon}" alt="" class="app-icon" draggable="false">
          <span class="readout">
            <span class="mute-app">Mute ${app}</span>
            <svg class="mute-bell" viewBox="0 0 28 28" fill="none">
              <path d="M8 20H5c2-3 2-5 2-8a7 7 0 0 1 13-3m1 4c0 3 0 5 2 7H12m0 3a3 3 0 0 0 5 0M3 25 25 3"
                stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span class="duration-display">
              <span class="times">${durations.slice(0, eternityIndex).map(({ label }) => `<span class="time">${label}</span>`).join('')}</span>
              <span class="eternity">${durations[eternityIndex].label}</span>
            </span>
          </span>
        </span>
      </button>
      <div class="confirmation" hidden>
        <span class="feedback">Muted. A little more quiet.</span>
        <button type="button" class="undo">Undo</button>
      </div>
    </div>
    <span class="bubble-pop" aria-hidden="true">
      <span class="bubble-film"></span>
      <span class="bubble-drop" style="--left:7%;--top:42%;--dx:-18px;--dy:-10px"></span>
      <span class="bubble-drop" style="--left:24%;--top:6%;--dx:-9px;--dy:-18px"></span>
      <span class="bubble-drop" style="--left:63%;--top:7%;--dx:5px;--dy:-20px"></span>
      <span class="bubble-drop" style="--left:94%;--top:38%;--dx:17px;--dy:-9px"></span>
      <span class="bubble-drop" style="--left:78%;--top:90%;--dx:12px;--dy:16px"></span>
    </span>`;
  stack.append(slot);
  const card = slot.querySelector('.notification');
  card.setAttribute('aria-label', `${app}: ${title} ${message}`);
  card.setAttribute('aria-description', 'Hold and flick in any direction to mute. Keyboard: Enter or Space to charge, Left and Right to select, Up to release, Escape to cancel.');
  const item = {
    app, card, slot,
    rim: slot.querySelector('.energy-rim'),
    times: [...slot.querySelectorAll('.time')],
    confirmation: slot.querySelector('.confirmation'),
    undo: slot.querySelector('.undo'),
    pose: neutral,
    expiry: 0,
    dismissTimer: 0,
  };
  notificationItems.push(item);
  installInput(item);
}

// Sample the same rounded rectangle as the glass, with outward normals for the waves.
function prepareRim(item) {
  const canvas = item.rim;
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) return;
  const width = item.card.offsetWidth;
  const height = item.card.offsetHeight;
  const css = getComputedStyle(item.card);
  const radius = Math.min(parseFloat(css.borderTopLeftRadius) || phone.clientWidth * .0465, width / 2, height / 2);
  if (!radius) return;
  const points = [];
  const side = (x, y, dx, dy, nx, ny) => {
    const count = Math.ceil(Math.hypot(dx, dy) / 4);
    for (let i = 0; i < count; i++) points.push([x + dx * i / count, y + dy * i / count, nx, ny]);
  };
  const corner = (x, y, angle) => {
    for (let i = 0; i < 8; i++) {
      const theta = angle + i * Math.PI / 16;
      const nx = Math.cos(theta), ny = Math.sin(theta);
      points.push([x + nx * radius, y + ny * radius, nx, ny]);
    }
  };
  side(radius, 0, width - 2 * radius, 0, 0, -1);
  corner(width - radius, radius, -Math.PI / 2);
  side(width, radius, 0, height - 2 * radius, 1, 0);
  corner(width - radius, height - radius, 0);
  side(width - radius, height, 2 * radius - width, 0, 0, 1);
  corner(radius, height - radius, Math.PI / 2);
  side(0, height - radius, 0, 2 * radius - height, -1, 0);
  corner(radius, radius, Math.PI);
  const number = (name, fallback) => {
    const value = parseFloat(css.getPropertyValue(name));
    return Number.isFinite(value) ? Math.max(0, value) : fallback;
  };
  const diffusion = number('--glass-wave-softness', 8);
  const opacity = clamp(number('--glass-wave-opacity', .36));
  const colors = ['--glass-blue', '--glass-mist', '--glass-yellow', '--glass-apricot', '--glass-coral'].map(name => {
    const channels = css.getPropertyValue(name).trim();
    return `rgb(${channels})`;
  });
  const pad = Math.ceil(diffusion * 3 + Math.max(...durationGlow) ** 1.34 * 15 + 8);
  const density = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.ceil((width + pad * 2) * density);
  canvas.height = Math.ceil((height + pad * 2) * density);
  canvas.style.left = canvas.style.top = `-${pad}px`;
  canvas.style.width = `${width + pad * 2}px`;
  canvas.style.height = `${height + pad * 2}px`;
  item.material = { ctx, width, height, pad, density, points, colors, opacity, diffusion };
  item.rimStatic = false;
}

// Trace a closed, smooth contour through the displaced sample points.
function traceContour(ctx, points) {
  const last = points.at(-1), first = points[0];
  ctx.beginPath();
  ctx.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2);
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    const [nextX, nextY] = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  }
  ctx.closePath();
}

function paintGlassEdge(canvas, material, light, phase, reduced) {
  const { ctx, width, height, pad, density, points, colors, opacity, diffusion } = material;
  const strength = reduced ? 0 : light ** 1.34;
  const outline = points.map(([x, y, nx, ny], i) => {
    const around = i / points.length * 2 * Math.PI;
    const swell = Math.sin(around * 4 - phase * 2.9);
    const ripple = Math.sin(around * 13 + phase * 4 + .7 * Math.sin(around * 5 - phase * 2));
    const crest = Math.pow(.5 + .5 * Math.sin(around * 9 - phase * 4.4), 3);
    const reach = strength * (3 + 1.8 * swell + 2.1 * ripple + 8 * crest);
    return [x + nx * reach, y + ny * reach];
  });

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(density, 0, 0, density, pad * density, pad * density);

  // Paint a feathered silhouette as one coverage mask. Draw the source offscreen
  // so only its soft shadow falls onto the canvas.
  ctx.save();
  const offset = canvas.width + pad * density;
  ctx.translate(offset / density, 0);
  ctx.shadowOffsetX = -offset;
  ctx.shadowBlur = (diffusion + light * 4) * density;
  ctx.shadowColor = '#ffffffb8';
  ctx.fillStyle = '#fff';
  traceContour(ctx, outline);
  ctx.fill();
  ctx.restore();

  // Give the diffused silhouette a translucent body with no outline stroke.
  ctx.fillStyle = '#fff';
  ctx.globalAlpha = .22 + clamp(light) * .18;
  traceContour(ctx, outline);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Keep the face matte and paint the soft color only on the outer wave.
  ctx.globalCompositeOperation = 'destination-out';
  traceContour(ctx, points);
  ctx.fill();

  // Carry the same swatches around the outer wave.
  const azimuth = -Math.PI / 2 + (reduced ? 0 : phase * .62);
  const cx = width / 2;
  const cy = height / 2;
  const spectrum = ctx.createConicGradient
    ? ctx.createConicGradient(azimuth, cx, cy)
    : ctx.createLinearGradient(
      cx - Math.cos(azimuth) * cx, cy - Math.sin(azimuth) * cy,
      cx + Math.cos(azimuth) * cx, cy + Math.sin(azimuth) * cy,
    );
  colors.forEach((color, i) => spectrum.addColorStop(i / colors.length, color));
  spectrum.addColorStop(1, colors[0]);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = spectrum;
  ctx.globalAlpha = opacity;
  ctx.fillRect(-pad, -pad, width + pad * 2, height + pad * 2);

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

function paintEnergy(item, light, pressure, phase) {
  if (light < .005) return;
  const style = item.card.style;
  const reduced = preference.matches;
  if (reduced && item.rimStatic) return;
  item.rimStatic = reduced;
  const orbit = reduced ? 0 : phase * .46;
  const radiusY = 20 + pressure * 11;
  // Move all four color pools around the frosted face on the same loop.
  const spots = [['blue', 3.8], ['apricot', 5.25], ['coral', .45], ['yellow', 2]];
  for (const [name, offset] of spots) {
    const angle = orbit + offset;
    const x = 50 + Math.cos(angle) * 32;
    const y = 50 + Math.sin(angle) * radiusY;
    style.setProperty(`--${name}-spot`, `${x.toFixed(1)}% ${y.toFixed(1)}%`);
  }
  if (item.material) paintGlassEdge(item.rim, item.material, light, phase, reduced);
}

function render(item, pose) {
  item.pose = pose;
  const { x, y, angle, sx, sy, pressure, light, opacity } = pose;
  const style = item.card.style;
  style.transform = pose === neutral ? 'none' : `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${angle.toFixed(4)}rad) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
  style.opacity = opacity;
  style.setProperty('--pigment', clamp(Math.pow(clamp(pressure), .55) * .76 + light * .20).toFixed(3));
  style.setProperty('--energy', Math.max(0, light).toFixed(3));
  paintEnergy(item, light, clamp(pressure), pose.phase ?? 0);
}

function select(state, index, now) {
  state.vibrationAt ??= now;
  state.index = index;
  state.impactAt = now;
  const { item } = state;
  item.card.classList.add('choosing');
  item.card.classList.toggle('final-stage', index === eternityIndex);
  item.times.forEach((time, i) => {
    const offset = i - Math.min(index, eternityIndex - 1);
    time.style.setProperty('--offset', `${offset * 17.8}cqw`);
    time.classList.toggle('selected', i === index);
    time.classList.toggle('distant', Math.abs(offset) > 1);
  });
  status.textContent = `${item.app}, ${durations[index].label}.`;
  if (!preference.matches) navigator.vibrate?.(index === eternityIndex ? [14, 25, 8] : 8);
}

function wake() {
  if (frame) return;
  previousTime = performance.now();
  frame = requestAnimationFrame(tick);
}

function updateDuration(state, now) {
  const held = now - state.started;
  if (held >= durations[eternityIndex].at && !state.eternityUnlocked) {
    state.eternityUnlocked = true;
    select(state, eternityIndex, now);
  } else if (!state.manual && held >= durations[0].at) {
    const next = durationAt(held);
    if (next !== state.index) select(state, next, now);
  }
}

function updateHold(state, now, dt) {
  const held = now - state.started;
  updateDuration(state, now);
  const energyTime = state.manual ? Math.max(held, durations[state.index].at) : held;
  const age = now - state.impactAt;
  const energy = holdEnergy(energyTime, state.index, age);
  const reduced = preference.matches;
  const pressure = reduced ? energy.pressure : spring(state.pressure, energy.pressure, dt, 230, 27);
  const targetLight = state.index < 0 ? pressure * .35 : durationGlow[state.index];
  const light = reduced ? targetLight : spring(state.light, targetLight, dt, 350, 25);
  state.phase += dt * (3.3 + 1.4 * pressure + .5 * Math.max(0, state.index));
  const compression = reduced ? 0 : energy.squash + pressure * .028;
  // Two continuous oscillations give the card tension without stopping between hits.
  const chargedMs = state.vibrationAt === undefined ? 0 : now - state.vibrationAt;
  const elapsed = chargedMs / 1000;
  const onset = 1 - Math.exp(-chargedMs / 100);
  const amplitude = reduced ? 0 : onset * (.4 + 1.5 * (1 - Math.exp(-chargedMs / 4300)));
  const phase = elapsed * 2 * Math.PI;
  const tremorX = amplitude * (.83 * Math.sin(phase * 8.3) + .17 * Math.sin(phase * 11.1));
  const tremorY = amplitude * .42 * Math.sin(phase * 9.7 + .8);
  const x = spring(state.x, reduced ? 0 : state.targetX, dt, 270, 25);
  const y = spring(state.y, reduced ? 0 : state.targetY, dt, 270, 25);
  render(state.item, {
    x: x + tremorX,
    y: y + tremorY - pressure * (reduced ? 0 : 2.5),
    angle: reduced ? 0 : x * .0019 + tremorX * .0018,
    sx: 1 + compression * .48,
    sy: 1 - compression,
    pressure,
    light,
    phase: state.phase,
    opacity: 1,
  });
}

function showTrail(state, pose, elapsed) {
  const previous = launchPose(state.startPose, state.charge, elapsed - .22, state.flight);
  const dx = pose.x - previous.x;
  const dy = pose.y - previous.y;
  const span = Math.hypot(dx, dy);
  if (span < 4 || pose.trail < .01) {
    trail.hidden = true;
    return;
  }
  const width = span + state.item.card.offsetWidth * .52;
  const backward = (width - span) / span;
  trail.hidden = false;
  trail.style.width = `${width}px`;
  trail.style.left = `${state.centerX + previous.x - dx * backward}px`;
  trail.style.top = `${state.centerY + previous.y - dy * backward}px`;
  trail.style.opacity = clamp(pose.trail * elapsed * 3);
  trail.style.transform = `translateY(-50%) rotate(${Math.atan2(dy, dx)}rad)`;
}

function tick(now) {
  frame = 0;
  const dt = clamp((now - previousTime) / 1000, .001, .05);
  previousTime = now;
  const state = motion;
  if (!state) return;

  if (state.kind === 'hold') {
    updateHold(state, now, dt);
  } else if (state.kind === 'settle') {
    const pose = { ...neutral };
    for (const [key, axis] of Object.entries(state.axes)) {
      pose[key] = spring(axis, neutral[key], dt, 255, 21);
    }
    render(state.item, { ...pose, phase: state.phase + (now - state.started) * .005 });
    if (now - state.started > 550 || preference.matches) finishSettle(state);
  } else if (state.kind === 'launch') {
    const reduced = preference.matches;
    const elapsed = clamp((now - state.started) / (reduced ? 130 : state.flightMs));
    const pose = launchPose(state.startPose, state.charge, elapsed, state.flight, reduced);
    const center = reduced ? state : slotCenter(state.item);
    render(state.item, {
      ...pose,
      // Keep the flight anchored if an earlier notification collapses underneath it.
      x: pose.x + state.centerX - center.centerX,
      y: pose.y + state.centerY - center.centerY,
      pressure: pose.charge,
      light: state.startPose.light * (1 - elapsed * .42),
      phase: (state.startPose.phase ?? 0) + elapsed * 4,
    });
    if (!reduced && elapsed < 1) showTrail(state, pose, elapsed);
    else trail.hidden = true;
    if (elapsed === 1) completeMute(state);
  }
  if (motion && !frame) frame = requestAnimationFrame(tick);
}

function start(item, event) {
  if (motion?.kind === 'settle') finishSettle(motion);
  if (motion || item.card.disabled) return false;
  const now = performance.now();
  prepareRim(item);
  const origin = { x: event?.clientX ?? 0, y: event?.clientY ?? 0 };
  motion = {
    kind: 'hold', item, started: now, pointer: event?.pointerId, origin,
    index: -1, impactAt: now, samples: [], manual: false,
    x: { x: 0, v: 0 }, y: { x: 0, v: 0 },
    pressure: { x: 0, v: 0 }, light: { x: 0, v: 0 },
    phase: 0, targetX: 0, targetY: 0,
  };
  sample(motion.samples, origin.x, origin.y, now);
  item.card.classList.add('active');
  wake();
  return true;
}

function detach(state) {
  const { card } = state.item;
  if (state.pointer !== undefined && card.hasPointerCapture(state.pointer)) {
    card.releasePointerCapture(state.pointer);
  }
}

function clearReadout(item) {
  item.card.classList.remove('active', 'choosing', 'final-stage', 'launching', 'settling');
}

function settle(state) {
  const { item } = state;
  clearReadout(item);
  item.card.classList.add('settling');
  status.textContent = '';
  const axes = Object.fromEntries(Object.keys(neutral).map(key => [key, { x: item.pose[key], v: 0 }]));
  motion = { kind: 'settle', item, axes, phase: item.pose.phase ?? 0, started: performance.now() };
  detach(state);
  wake();
}

function finishSettle(state) {
  render(state.item, neutral);
  state.item.card.classList.remove('settling');
  motion = null;
}

function slotCenter({ slot }) {
  return {
    centerX: stack.offsetLeft + slot.offsetLeft + slot.offsetWidth / 2,
    centerY: stack.offsetTop + slot.offsetTop + slot.offsetHeight / 2,
  };
}

function launch(state, direction = { x: 0, y: -1 }) {
  const { item } = state;
  const now = performance.now();
  updateDuration(state, now);
  const minHold = durations[0].at;
  const fullHold = durations.at(-1).at;
  // Build launch speed continuously between the first usable hold and full charge.
  const pull = clamp((now - state.started - minHold) / (fullHold - minHold));
  const flightMs = 720 - pull * 390;
  const { centerX, centerY } = slotCenter(item);
  // Extend the swipe ray past the first screen edge far enough to clear the full card.
  const originX = centerX + item.pose.x;
  const originY = centerY + item.pose.y;
  const clearance = Math.hypot(item.card.offsetWidth, item.card.offsetHeight) * .6 + 24;
  const exitDistance = (position, limit, component) => {
    if (component === 0) return Infinity;
    const remaining = component > 0 ? limit - position : position;
    return Math.max(0, remaining + clearance) / Math.abs(component);
  };
  const distance = Math.min(
    exitDistance(originX, phone.clientWidth, direction.x),
    exitDistance(originY, phone.clientHeight, direction.y),
  );
  const flight = { direction, x: direction.x * distance, y: direction.y * distance };
  item.card.classList.replace('active', 'launching');
  item.card.disabled = true;
  motion = {
    kind: 'launch', item, index: state.index, centerX, centerY, flight, flightMs,
    started: now, startPose: item.pose, charge: Math.max(.3, item.pose.pressure),
  };
  detach(state);
  wake();
}

function completeMute(state) {
  const { item } = state;
  const { ms } = durations[state.index];
  clearReadout(item);
  item.card.classList.add('muted');
  item.confirmation.hidden = false;
  trail.hidden = true;
  motion = null;
  status.textContent = ms === 0 ? `${item.app} notification dismissed.` : `${item.app} muted. A little more quiet.`;
  if (document.activeElement === document.body || document.activeElement === item.card) {
    item.undo.focus({ preventScroll: true, focusVisible: false });
  }
  item.dismissTimer = setTimeout(() => dismiss(item), confirmationMs);
  if (ms > 0) item.expiry = setTimeout(() => restore(item), ms);
}

function dismiss(item) {
  const { slot, undo } = item;
  if (document.activeElement === undo) {
    const index = notificationItems.indexOf(item);
    const next = notificationItems.slice(index + 1).find(entry => !entry.card.disabled)
      ?? notificationItems.slice(0, index).findLast(entry => !entry.card.disabled);
    next?.card.focus({ preventScroll: true });
  }
  undo.disabled = true;
  const finish = () => {
    slot.hidden = true;
    item.confirmation.hidden = true;
    item.dismissTimer = 0;
  };
  if (preference.matches) {
    finish();
    return;
  }
  slot.style.setProperty('--pop-height', `${slot.offsetHeight}px`);
  slot.style.setProperty('--pop-lead', `${popLeadMs}ms`);
  slot.style.setProperty('--collapse-duration', `${collapseMs}ms`);
  slot.classList.add('dismissing');
  item.dismissTimer = setTimeout(finish, popLeadMs + collapseMs);
}

function restore(item, focus = false) {
  clearTimeout(item.expiry);
  clearTimeout(item.dismissTimer);
  item.dismissTimer = 0;
  item.slot.classList.remove('dismissing');
  item.slot.hidden = false;
  item.undo.disabled = false;
  item.card.classList.remove('muted');
  item.card.disabled = false;
  item.confirmation.hidden = true;
  render(item, neutral);
  status.textContent = `${item.app} notifications restored.`;
  if (focus) item.card.focus({ preventScroll: true });
}

function installInput(item) {
  const { card } = item;
  const pointerState = event => motion?.kind === 'hold' && motion.item === item && motion.pointer === event.pointerId;
  card.addEventListener('contextmenu', event => event.preventDefault());
  card.addEventListener('pointerdown', event => {
    if (event.isPrimary === false || event.button !== 0) return;
    event.preventDefault();
    if (!start(item, event)) return;
    card.focus({ preventScroll: true });
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener('pointermove', event => {
    if (!pointerState(event)) return;
    const state = motion;
    for (const point of event.getCoalescedEvents?.() ?? []) {
      sample(state.samples, point.clientX, point.clientY, point.timeStamp);
    }
    sample(state.samples, event.clientX, event.clientY, event.timeStamp);
    const dx = event.clientX - state.origin.x;
    const dy = event.clientY - state.origin.y;
    state.targetX = Math.tanh(dx / 70) * 22;
    state.targetY = dy < 0 ? -Math.min(105, -dy * .56) : Math.min(24, dy * .22);
  });
  card.addEventListener('pointerup', event => {
    if (!pointerState(event)) return;
    const state = motion;
    const direction = release(state.samples, state.origin,
      { x: event.clientX, y: event.clientY, time: event.timeStamp },
      performance.now() - state.started, phone.clientWidth / 402);
    if (direction) launch(state, direction);
    else settle(state);
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    card.addEventListener(name, event => { if (pointerState(event)) settle(motion); });
  }
  card.addEventListener('keydown', event => {
    const { key } = event;
    if (!['Enter', ' ', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Escape'].includes(key)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (!motion || motion.kind === 'settle') {
      if (key === 'Enter' || key === ' ') start(item);
      return;
    }
    if (motion.kind !== 'hold' || motion.item !== item) return;
    if (key === 'Escape') { settle(motion); return; }
    if (motion.pointer !== undefined) return;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      motion.manual = true;
      const maxIndex = motion.eternityUnlocked ? eternityIndex : eternityIndex - 1;
      const index = clamp(motion.index + (key === 'ArrowRight' ? 1 : -1), 0, maxIndex);
      if (motion.index !== index) select(motion, index, performance.now());
    } else if (motion.index >= 0) launch(motion);
  });
  card.addEventListener('blur', () => {
    if (motion?.kind === 'hold' && motion.item === item && motion.pointer === undefined) settle(motion);
  });
  item.undo.addEventListener('click', () => restore(item, true));
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (motion?.kind === 'hold') settle(motion);
  if (motion?.kind === 'settle') finishSettle(motion);
  else if (motion?.kind === 'launch') completeMute(motion);
  cancelAnimationFrame(frame);
  frame = 0;
});
