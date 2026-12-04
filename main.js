const card = document.querySelector('#notification');
const feedback = document.querySelector('#feedback');
const resetButton = document.querySelector('#reset');
const wallpaper = document.querySelector('.wallpaper');

// The exact supplied image can be added without changing the interaction code.
const background = new Image();
background.onload = () => wallpaper.classList.add('has-image');
background.src = './assets/iphone-background.png';

const CHARGE_MS = 1100;
const MIN_HOLD_MS = 550;
const FLICK_DISTANCE = 72;
let gesture = null;
let frame = 0;
let muted = false;
let feedbackTimer = 0;

function message(text, persistent = false) {
  clearTimeout(feedbackTimer);
  feedback.textContent = text;
  feedback.classList.toggle('visible', Boolean(text));
  if (!persistent && text) feedbackTimer = setTimeout(() => feedback.classList.remove('visible'), 2000);
}

function clearCharge() {
  cancelAnimationFrame(frame);
  card.classList.remove('charging', 'ready');
  card.style.setProperty('--charge', 0);
  card.style.setProperty('--drag', '0px');
}

function animateCharge() {
  if (!gesture) return;
  const amount = Math.min((performance.now() - gesture.startTime) / CHARGE_MS, 1);
  card.style.setProperty('--charge', amount.toFixed(3));
  card.classList.toggle('ready', amount >= 1);
  if (amount >= 1 && !gesture.readyAnnounced) {
    gesture.readyAnnounced = true;
    message('Ready. Flick up to mute.', true);
    if (navigator.vibrate) navigator.vibrate(18);
  }
  frame = requestAnimationFrame(animateCharge);
}

function start(event) {
  if (muted || gesture || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  card.setPointerCapture(event.pointerId);
  gesture = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, startTime: performance.now(), readyAnnounced: false };
  card.classList.add('charging');
  message('Hold to gather the noise…', true);
  frame = requestAnimationFrame(animateCharge);
}

function move(event) {
  if (!gesture || event.pointerId !== gesture.id) return;
  gesture.lastY = event.clientY;
  const distance = Math.min(0, event.clientY - gesture.startY);
  card.style.setProperty('--drag', `${Math.max(-95, distance * .42)}px`);
}

function fling() {
  muted = true;
  card.classList.add('flinging');
  message('Muted. A little more quiet.', true);
  if (navigator.vibrate) navigator.vibrate([12, 30, 22]);
  setTimeout(() => card.classList.add('muted'), 520);
}

function finish(event, cancelled = false) {
  if (!gesture || event.pointerId !== gesture.id) return;
  const held = performance.now() - gesture.startTime;
  const distance = gesture.startY - (event.clientY ?? gesture.lastY);
  gesture = null;
  clearCharge();
  if (cancelled) { message('Hold, then flick up.'); return; }
  if (held >= MIN_HOLD_MS && distance >= FLICK_DISTANCE) fling();
  else if (held < MIN_HOLD_MS) message('Hold a little longer, then flick up.');
  else message('Now flick upward to mute.');
}

card.addEventListener('pointerdown', start);
card.addEventListener('pointermove', move);
card.addEventListener('pointerup', finish);
card.addEventListener('pointercancel', event => finish(event, true));
card.addEventListener('lostpointercapture', event => finish(event, true));
card.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  if (!muted) {
    card.classList.add('charging');
    card.style.setProperty('--charge', 1);
    setTimeout(() => { clearCharge(); fling(); }, 320);
  }
});

resetButton.addEventListener('click', () => {
  gesture = null;
  clearCharge();
  muted = false;
  card.classList.remove('flinging', 'muted');
  message('Try holding the notification, then flicking it up.');
  card.focus();
});
