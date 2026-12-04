/* Shared gesture math. No DOM, so velocity and spring behavior can be tested directly. */
(function (root) {
  const durations = [
    { label: 'Now', ms: 0, at: 700 },
    { label: '2 hr', ms: 7200000, at: 1450 },
    { label: '8 hr', ms: 28800000, at: 2200 },
    { label: '1 day', ms: 86400000, at: 3900 },
    { label: 'Eternity', ms: null, at: 5800 },
  ];
  const eternityIndex = durations.length - 1;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  function durationAt(ms) { return durations.reduce((n, d, i) => ms >= d.at ? i : n, 0); }
  function sample(samples, x, y, time) {
    samples.push({ x, y, time });
    // Keep a short, recent trail; long holds must not dilute flick velocity.
    while (samples.length > 2 && samples[1].time < time - 100) samples.shift();
  }
  function release(samples, start, end, held, scale = 1) {
    const recent = samples.filter(p => end.time - p.time >= 12 && end.time - p.time <= 110);
    // Favor the end of the motion so a swipe can change direction before letting go.
    const first = recent.find(p => end.time - p.time <= 72) ?? recent[0];
    if (!first || held < durations[0].at) return null;
    const dx = end.x - first.x;
    const dy = end.y - first.y;
    const travel = Math.hypot(dx, dy);
    const speed = travel / (end.time - first.time) / scale;
    const distance = Math.hypot(end.x - start.x, end.y - start.y) / scale;
    if (distance < 38 || travel / scale < 17 || speed < .38) return null;
    return { x: dx / travel, y: dy / travel };
  }

  function spring(state, target, dt, stiffness = 210, damping = 24) {
    // Substeps keep the same feel at 30, 60, and 120 Hz.
    const steps = Math.max(1, Math.ceil(dt / .008));
    const h = Math.min(dt, .064) / steps;
    for (let i = 0; i < steps; i++) {
      state.v += ((target - state.x) * stiffness - state.v * damping) * h;
      state.x += state.v * h;
    }
    if (Math.abs(state.x - target) < .0001 && Math.abs(state.v) < .001) { state.x = target; state.v = 0; }
    return state.x;
  }
  const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

  function holdEnergy(held, index, impactAge) {
    const pressure = .18 * (1 - Math.exp(-held / 280)) + .82 * smooth(held / durations[eternityIndex].at);
    const final = index === eternityIndex ? smooth(impactAge / 270) : 0;
    // Preload before the detent, then let the compressed card overshoot and recoil.
    const next = index < 0 ? durations[0] : durations[index + 1];
    const preload = next ? smooth(1 - (next.at - held) / 104) : 0;
    const weight = index === eternityIndex ? 1.65 : .84 + Math.max(0, index) * .18;
    const recoil = index < 0 ? 0 : Math.cos(impactAge / 1000 * 34) * Math.exp(-impactAge / 95);
    const impact = index < 0 ? 0 : Math.exp(-impactAge / 115);
    const press = .027 * Math.exp(-held / 136);
    const squash = press + preload * .059 + recoil * .057 * weight;
    return { pressure, final, impact, squash };
  }

  function launchPose(pose, charge, progress, flight, reduced = false) {
    const p = clamp(progress);
    if (reduced) return { ...pose, x: 0, y: 0, sx: 1, sy: 1, angle: 0, charge, opacity: 1 - p, trail: 0 };

    const distance = p ** 1.37;
    const elastic = Math.sin(Math.min(p / .24, 1) * Math.PI);
    const elongation = Math.sin(p * Math.PI);
    const stretch = elastic * (.075 + charge * .06) + elongation * .15;
    const compression = elastic * .035 + elongation * .1;
    const horizontal = Math.abs(flight.direction.x);
    const vertical = Math.abs(flight.direction.y);
    return {
      ...pose,
      x: pose.x + distance * flight.x,
      y: pose.y + distance * flight.y,
      sx: pose.sx + stretch * horizontal - compression * vertical - distance * .22,
      sy: pose.sy + stretch * vertical - compression * horizontal - distance * .13,
      angle: pose.angle + .72 * flight.direction.x * flight.direction.y * (1 - Math.exp(-p * 5)),
      charge: charge * (1 - .12 * p),
      opacity: 1 - clamp((p - .8) / .2),
      trail: p >= 1 ? 0 : Math.sin(clamp((p - .1) / .9) * Math.PI) * (.65 + charge * .55),
    };
  }
  const api = { durations, eternityIndex, clamp, durationAt, sample, release, spring, holdEnergy, launchPose };
  if (typeof module !== 'undefined') module.exports = api;
  else root.FlingMath = api;
})(typeof window !== 'undefined' ? window : globalThis);
