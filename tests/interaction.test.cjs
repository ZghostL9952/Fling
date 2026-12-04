const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const math = require('../gesture-core.js');

function setup(reduced = false) {
  let now = 0;
  let id = 0;
  const jobs = new Map();
  const schedule = (callback, delay) => {
    jobs.set(++id, { callback, due: now + delay });
    return id;
  };
  const document = { activeElement: null, body: {}, events: {},
    addEventListener(name, fn) { this.events[name] = fn; },
  };
  function element() {
    const classes = new Set();
    return {
      events: {}, style: { setProperty(key, value) { this[key] = value; } },
      offsetLeft: 0, offsetTop: 0, offsetWidth: 375, offsetHeight: 84, clientWidth: 402, clientHeight: 874,
      classList: {
        add(...names) { for (const name of names) classes.add(name); },
        remove(...names) { for (const name of names) classes.delete(name); },
        contains(name) { return classes.has(name); },
        toggle(name, on) { on ? classes.add(name) : classes.delete(name); },
        replace(from, to) { if (classes.delete(from)) classes.add(to); },
      },
      addEventListener(name, fn) { this.events[name] = fn; },
      attrs: {},
      setAttribute(key, value) { this.attrs[key] = value; },
      focus() { document.activeElement = this; },
      setPointerCapture(pointer) { this.pointer = pointer; },
      hasPointerCapture(pointer) { return this.pointer === pointer; },
      releasePointerCapture() { this.pointer = undefined; },
    };
  }
  const selectors = new Map(['.phone', '.notification-stack', '[role="status"]', '.trail'].map(key => [key, element()]));
  const slots = [];
  const stack = selectors.get('.notification-stack');
  stack.offsetLeft = 11;
  stack.offsetTop = 315;
  stack.append = slot => { slot.offsetTop = slots.length * 94; slots.push(slot); };
  document.querySelector = key => selectors.get(key);
  document.createElement = () => {
    const slot = element();
    slot.hidden = false;
    const children = new Map(['.notification', '.confirmation', '.undo', '.energy-rim'].map(key => [key, element()]));
    children.get('.confirmation').hidden = true;
    let path = [];
    const rim = children.get('.energy-rim');
    const ctx = {
      setTransform() {}, clearRect() { rim.fills = []; }, save() {}, restore() {}, translate() {},
      beginPath() { path = []; }, moveTo() {}, closePath() {},
      quadraticCurveTo(...point) { path.push(point); },
      fill() { rim.fills.push(JSON.stringify(path)); },
      fillRect() { rim.faceGradient = this.fillStyle; },
      createConicGradient(angle) {
        const stops = [];
        return { angle, stops, addColorStop(offset, color) { stops.push([offset, color]); } };
      },
    };
    rim.getContext = () => ctx;
    slot.querySelector = key => children.get(key);
    slot.querySelectorAll = () => math.durations.slice(0, -1).map(element);
    return slot;
  };
  document.activeElement = document.body;
  runInNewContext(readFileSync(require.resolve('../main.js'), 'utf8'), {
    FlingMath: math, document, performance: { now: () => now },
    matchMedia: () => ({ matches: reduced }), navigator: {}, devicePixelRatio: 2,
    getComputedStyle: () => ({ borderTopLeftRadius: '19px', getPropertyValue: name => ({
      '--glass-blue': '119 166 236', '--glass-mist': '230 240 249',
      '--glass-yellow': '246 213 113', '--glass-apricot': '246 167 113', '--glass-coral': '254 146 127',
    })[name] ?? '' }),
    requestAnimationFrame: fn => schedule(() => fn(now), 16),
    cancelAnimationFrame: key => jobs.delete(key),
    setTimeout: schedule, clearTimeout: key => jobs.delete(key),
  });
  function advance(ms) {
    const end = now + ms;
    while (true) {
      const next = [...jobs].sort((a, b) => a[1].due - b[1].due)[0];
      if (!next || next[1].due > end) break;
      jobs.delete(next[0]);
      now = next[1].due;
      next[1].callback();
    }
    now = end;
  }
  function card(index) { return slots[index].querySelector('.notification'); }
  function pointer(index, name, x = 195, y = 400, pointerType = 'touch') {
    card(index).events[name]({
      clientX: x, clientY: y, isPrimary: true, button: 0, pointerId: 1,
      timeStamp: now, pointerType, preventDefault() {},
    });
  }
  function flick(index, pointerType, dx = 75, dy = -121) {
    pointer(index, 'pointermove', 195, 400, pointerType);
    advance(40);
    pointer(index, 'pointermove', 195 + dx * .4, 400 + dy * .4, pointerType);
    advance(40);
    pointer(index, 'pointerup', 195 + dx, 400 + dy, pointerType);
  }
  const key = (index, key) => card(index).events.keydown({ key, preventDefault() {} });
  return { card, slots, advance, pointer, flick, key, trail: selectors.get('.trail'), status: selectors.get('[role="status"]') };
}

for (const [index, type, held, label] of [
  [0, 'touch', 950, 'Now'], [1, 'mouse', 1650, '2 hr'], [2, 'touch', 2480, '8 hr'],
  [3, 'mouse', 4230, '1 day'], [0, 'touch', 6200, 'Eternity'],
]) {
  test(`${type} hold on card ${index + 1} selects ${label} and launches it up-right`, () => {
    const app = setup();
    app.pointer(index, 'pointerdown', 195, 400, type);
    app.advance(held);
    assert.equal(app.card(index).classList.contains('final-stage'), label === 'Eternity');
    assert(app.status.textContent.endsWith(`, ${label}.`));
    app.flick(index, type);
    app.advance(270);
    const [, x, y] = app.card(index).style.transform.match(/translate3d\(([-\d.]+)px,([-\d.]+)px/);
    assert(Number(x) > 50 && Number(y) < -50);
    assert.equal(app.trail.hidden, false);
    app.advance(650);
    assert.equal(app.slots[index].querySelector('.confirmation').hidden, false);
    for (const other of [0, 1, 2, 3].filter(i => i !== index)) {
      assert(!app.card(other).disabled);
      assert(app.slots[other].querySelector('.confirmation').hidden);
    }
  });
}

test('a short flick, stationary release, slow downward drag and interrupted touch all settle', () => {
  for (const type of ['short', 'stationary', 'down', 'cancel']) {
    const app = setup();
    app.pointer(0, 'pointerdown');
    app.advance(type === 'short' ? 125 : 2500);
    if (type === 'short') app.flick(0);
    else if (type === 'cancel') app.pointer(0, 'pointercancel');
    else if (type === 'down') {
      app.pointer(0, 'pointermove', 200, 480);
      app.advance(250);
      app.pointer(0, 'pointerup', 200, 540);
    } else app.pointer(0, 'pointerup');
    app.advance(800);
    assert(!app.card(0).disabled);
    assert.equal(app.card(0).style.transform, 'none');
    assert.equal(app.card(0).style['--energy'], '0.000');
  }
});

test('paused upward drag fails the velocity check', () => {
  const app = setup();
  app.pointer(0, 'pointerdown');
  app.advance(1900);
  app.pointer(0, 'pointermove', 195, 285);
  app.advance(150);
  app.pointer(0, 'pointerup', 195, 285);
  assert(!app.card(0).disabled);
});

test('Undo and expiry restore cards independently', () => {
  const app = setup();
  for (const index of [0, 1]) {
    app.pointer(index, 'pointerdown');
    app.advance(index ? 2400 : 1720);
    app.flick(index);
    app.advance(800);
  }
  app.slots[1].querySelector('.undo').events.click();
  assert(app.card(0).disabled);
  assert(!app.card(1).disabled);
  app.advance(2000);
  assert(app.slots[0].hidden);
  assert(!app.slots[1].hidden, 'Undo must cancel the pending dismissal');
  app.advance(7200000);
  assert(!app.card(0).disabled);
  assert(!app.slots[0].hidden, 'An expired mute returns the row to the stack');
});

test('reduced motion preserves Eternity selection with no travel or trail', () => {
  const app = setup(true);
  app.key(2, 'Enter');
  app.advance(6200);
  assert(app.card(2).classList.contains('final-stage'));
  assert.equal(app.card(2).style.transform, 'translate3d(0.00px,0.00px,0) rotate(0.0000rad) scale(1.0000,1.0000)');
  app.key(2, 'ArrowLeft');
  app.advance(50);
  assert(!app.card(2).classList.contains('final-stage'));
  assert.equal(app.status.textContent, 'Netflix, 1 day.');
  app.key(2, 'ArrowUp');
  app.advance(70);
  assert.equal(app.trail.hidden, true);
  assert.match(app.card(2).style.transform, /translate3d\(0.00px,0.00px/);
  app.advance(100);
  assert.equal(app.slots[2].querySelector('.confirmation').hidden, false);
});

test('duration impacts preload, overshoot and build toward a heavier final hit', () => {
  const early = math.holdEnergy(700, 0, 0);
  const windup = math.holdEnergy(2150, 1, 700);
  const hit = math.holdEnergy(2200, 2, 0);
  const rebound = math.holdEnergy(2280, 2, 80);
  const final = math.holdEnergy(5800, math.eternityIndex, 0);
  assert(windup.squash > .02 && hit.squash > windup.squash);
  assert(rebound.squash < 0);
  assert(final.squash > hit.squash && hit.squash > early.squash);
  assert(final.pressure > hit.pressure && hit.pressure > early.pressure);
  assert.equal(math.holdEnergy(6200, math.eternityIndex, 400).final, 1);
});

test('Eternity stays hidden until enough time passes, even with keyboard selection', () => {
  const app = setup();
  app.key(0, 'Enter');
  for (let i = 0; i < 5; i++) app.key(0, 'ArrowRight');
  app.advance(5700);
  assert(!app.card(0).classList.contains('final-stage'));
  app.advance(150);
  assert(app.card(0).classList.contains('final-stage'));
});

test('the rim grows with each duration and its palette orbits with the wave', () => {
  const app = setup();
  app.key(0, 'Enter');
  const levels = [];
  for (const interval of [1100, 650, 900, 1700, 1900]) {
    app.advance(interval);
    levels.push(Number(app.card(0).style['--energy']));
  }
  for (let i = 1; i < levels.length; i++) assert(levels[i] > levels[i - 1]);
  const rim = app.slots[0].querySelector('.energy-rim');
  const before = rim.fills[0];
  const pigment = app.card(0).style['--blue-spot'];
  const firstAngle = rim.faceGradient.angle;
  app.advance(650);
  assert(before);
  assert.notEqual(rim.fills[0], before);
  const { angle, stops } = rim.faceGradient;
  assert(angle - firstAngle > 1.5);
  assert.equal(stops[0][1], stops.at(-1)[1]);
  assert.notEqual(app.card(0).style['--blue-spot'], pigment);
  app.advance(1350);
  assert(rim.faceGradient.angle - firstAngle > 2 * Math.PI);
});

test('reduced motion keeps the colored rim still while the charge levels rise', () => {
  const app = setup(true);
  app.key(0, 'Enter');
  app.advance(1100);
  const rim = app.slots[0].querySelector('.energy-rim');
  const before = rim.fills[0];
  const pigment = app.card(0).style['--blue-spot'];
  const energy = Number(app.card(0).style['--energy']);
  const spectrum = rim.faceGradient;
  app.advance(5200);
  assert(before);
  assert.equal(rim.fills[0], before);
  assert.equal(rim.faceGradient, spectrum);
  assert.equal(app.card(0).style['--blue-spot'], pigment);
  assert(Number(app.card(0).style['--energy']) > energy);
});

test('the same flick travels farther and finishes sooner after a longer hold', () => {
  let previousX = 0;
  for (const held of [900, 1750, 2750, 4350, 6200]) {
    const app = setup();
    app.pointer(0, 'pointerdown');
    app.advance(held);
    app.flick(0);
    app.advance(160);
    const [, x] = app.card(0).style.transform.match(/translate3d\(([-\d.]+)px/);
    assert(Number(x) > previousX);
    previousX = Number(x);
    app.advance(210);
    assert.equal(app.slots[0].querySelector('.confirmation').hidden, held < 5800);
  }
});

test('card displacement and its trail follow the swipe in all eight directions', () => {
  for (const [dx, dy] of [[1,0], [1,1], [0,1], [-1,1], [-1,0], [-1,-1], [0,-1], [1,-1]]) {
    const app = setup();
    app.pointer(0, 'pointerdown');
    app.advance(1800);
    app.flick(0, 'touch', dx * 96, dy * 96);
    const position = () => app.card(0).style.transform
      .match(/translate3d\(([-\d.]+)px,([-\d.]+)px/).slice(1).map(Number);
    app.advance(100);
    const [x1, y1] = position();
    app.advance(96);
    const [x2, y2] = position();
    const x = x2 - x1, y = y2 - y1;
    assert(x * dx + y * dy > 20);
    assert(Math.abs(x * dy - y * dx) < .05);
    assert.equal(app.trail.hidden, false);
    const angle = Number(app.trail.style.transform.match(/rotate\(([-\d.]+)rad/)[1]);
    assert(Math.abs(angle - Math.atan2(dy, dx)) < 1e-6);
    app.advance(650);
    assert.equal(app.slots[0].querySelector('.confirmation').hidden, false);
  }
});

test('confirmation stays briefly, then removes only the muted row', () => {
  const app = setup();
  app.pointer(0, 'pointerdown');
  app.advance(900);
  app.flick(0);
  app.advance(950);
  const [first, second] = app.slots;
  assert(!first.hidden && !first.querySelector('.confirmation').hidden);
  assert(!first.querySelector('.undo').disabled);
  app.advance(1500);
  assert(first.classList.contains('dismissing'));
  assert(first.querySelector('.undo').disabled);
  app.advance(410);
  assert(first.hidden && first.querySelector('.confirmation').hidden);
  assert(!second.hidden && !app.card(1).disabled);
  app.advance(7200000);
  assert(first.hidden, 'Now dismisses this notification instead of scheduling it to return');
});
