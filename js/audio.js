/* Starquill sound: all music and effects are played live by small synthesisers. Each lantern she lights brings another layer of music back. */
'use strict';
(() => {
  const M = SQ.M, A = SQ.audio = { on: false, layer: 0, heat: 0 }; let X, master, mus, sfxB, rev, dly, noise, bus, track = null, next = 0, step = 0, bar = 0, slow = 1; const lite = SQ.isTouch(); // phones get a smaller orchestra and a shorter echo
  // key: root note in Hz. prog: chords as scale steps. arp, lead: which instrument plays them.
  const TRACKS = {
    hub: { bpm: 88, make: () => theme() },
    0: { bpm: 84, root: 146.83, sc: [0, 2, 3, 5, 7, 9, 10], prog: [0, 5, 2, 6, 0, 3, 5, 4], n: 16, arp: 'bell', lead: 'flute', ap: [0, 4, 2, 7, 4, 9, 7, 4], seed: 11, drum: 1 },
    1: { bpm: 72, root: 155.56, sc: [0, 2, 4, 6, 7, 9, 11], prog: [0, 1, 4, 0, 5, 1, 3, 4], n: 16, arp: 'harp', lead: 'glass', ap: [0, 2, 4, 6, 7, 9, 11, 9], seed: 23, drum: 2 },
    2: { bpm: 126, root: 110, sc: [0, 2, 3, 5, 7, 8, 11], prog: [0, 0, 3, 4, 0, 5, 1, 4], n: 12, arp: 'pizz', lead: 'bell', ap: [0, 7, 4, 9, 7, 4], seed: 38, drum: 3 },
    3: { bpm: 80, root: 138.59, sc: [0, 2, 4, 7, 9, 11, 14], prog: [0, 3, 1, 4, 0, 3, 5, 4], n: 16, arp: 'glass', lead: 'flute', ap: [0, 3, 5, 7, 5, 8, 7, 3], seed: 44, drum: 1 },
    4: { bpm: 112, root: 98, sc: [0, 2, 4, 5, 7, 9, 10], prog: [0, 4, 5, 3, 0, 1, 3, 4], n: 16, arp: 'pizz', lead: 'reed', ap: [0, 4, 2, 4, 7, 4, 2, 4], seed: 59, drum: 4 },
    5: { bpm: 100, root: 73.42, sc: [0, 1, 4, 5, 7, 8, 10], prog: [0, 1, 0, 5, 0, 3, 1, 4], n: 16, arp: 'harp', lead: 'reed', ap: [0, 7, 4, 7, 9, 7, 4, 7], seed: 61, drum: 5 }
  };
  const g = (v, to) => { const n = X.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
  // A lane carries a sound together with its echo and its room, so turning it down turns all of it down.
  const lane = (v, to) => { const b = g(v, to || master); b.rv = g(v, to ? to.rv : rev); b.dl = g(v, to ? to.dl : dly); return b; }, each = (b, f) => [b, b.rv, b.dl].forEach(n => f(n.gain));
  // Browsers stay silent until the page is clicked or tapped, so this is called again on every press until sound is running.
  // After another app, a call or a locked screen, an iPhone can say "running" while its sound stands still. So the sound's own clock is watched, and not only the word.
  let clock = -1, moved = 0, woken = 0, back = 0; const still = () => !!X && X.state === 'running' && X.currentTime === clock && performance.now() - moved > 450, wake = () => X.suspend().then(() => X.resume()).catch(() => { });
  const watch = () => { const n = performance.now(); if (X.state !== 'running' || X.currentTime !== clock) { clock = X.currentTime; moved = n; } else if (still() && !document.hidden && n - woken > 2500) { woken = n; wake(); } };
  A.ok = () => !X || X.state === 'running' && !still();
  // Inside another page Safari ignores the wish for "playback" below, and then the silent switch mutes everything. A silent sound file that plays along makes an iPhone treat the game like music.
  const apple = lite && /Apple/.test(navigator.vendor || ''); let helper = null, hums = false, refused = 0;
  const hum = () => {
    if (!apple || !X || refused > 2) return; const d = SQ.save.data, want = d.music + d.sound > 0 && !document.hidden; if (!helper) { if (!want) return; const n = 4000, b = new Uint8Array(44 + n).fill(128, 44), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); w(0, 'RIFF'); w(8, 'WAVEfmt '); w(36, 'data'); for (const [o, x] of [[4, 36 + n], [16, 16], [24, 8000], [28, 8000], [40, n]]) v.setUint32(o, x, true); for (const [o, x] of [[20, 1], [22, 1], [32, 1], [34, 8]]) v.setUint16(o, x, true); helper = new Audio('data:audio/wav;base64,' + btoa(String.fromCharCode(...b))); helper.loop = true; helper.setAttribute('playsinline', ''); helper.onpause = () => { hums = false; }; }
    if (want && !hums) { hums = true; try { helper.play()?.catch?.(() => { hums = false; refused++; }); } catch (e) { hums = false; refused++; } } else if (!want && hums) { hums = false; helper.pause(); }
  };
  A.idle = () => !!helper && !hums && refused < 3 && SQ.save.data.music + SQ.save.data.sound > 0; // something stopped the helper, so the next tap starts it again
  A.start = () => {
    if (X) { hum(); return A.ok() ? null : still() ? wake() : X.resume().catch(() => { }); } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; /* so an iPhone's silent switch does not mute the game */ } catch (e) { } try { X = new C({ latencyHint: lite ? 'balanced' : 'interactive' }); } catch (e) { return; }
    try { build(); } catch (e) { X = null; return; } A.on = true; /* a silent game is better than one that will not open */ A.volume(); setInterval(tick, 40);
  };
  function build() {
    const comp = X.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2; comp.connect(X.destination); master = g(.9, comp);
    const len = Math.floor(X.sampleRate * (lite ? 1.7 : 2.6)), b = X.createBuffer(2, len, X.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < len; i++) { const t = i / len; l = l * .55 + (Math.random() * 2 - 1) * .45; d[i] = l * Math.pow(1 - t, 2.6) * (i < 400 ? i / 400 : 1); } } const cv = X.createConvolver(); cv.buffer = b; rev = g(1, cv); cv.connect(g(1.5, master)); dly = X.createDelay(1); dly.delayTime.value = .36; const fb = g(.34, dly), lp = X.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; dly.connect(lp); lp.connect(fb); lp.connect(g(.5, master)); lp.connect(g(.3, rev));
    noise = X.createBuffer(1, X.sampleRate * 2, X.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; mus = lane(0); sfxB = lane(0); bus = lane(1, mus);
  }
  A.node = () => ({ X, master }); // for testing levels
  A.volume = () => { if (!X) return; const s = SQ.save.data; each(mus, p => p.setTargetAtTime(s.music * 1.5, X.currentTime, .1)); each(sfxB, p => p.setTargetAtTime(s.sound * 1.35, X.currentTime, .05)); hum(); };
  // An iPhone that is asked too soon after waking up may stay silent, so it gets a moment.
  A.pause = p => { if (!X) return; clearTimeout(back); if (p) { X.suspend(); hum(); return; } const go = () => { moved = performance.now(); X.resume().catch(() => { }); hum(); }; if (apple) back = setTimeout(go, 300); else go(); };
  A.slow = k => { slow = k; };
  // Fade out whatever is playing. The next piece starts in a fresh lane.
  A.hush = (k = .3) => { track = null; if (!X) return; const o = bus; each(o, p => p.setTargetAtTime(0, X.currentTime, k)); setTimeout(() => [o, o.rv, o.dl].forEach(n => n.disconnect()), k * 9000); bus = lane(1, mus); };
  const prep = t => { if (!t.make) compose(t); else if (!t.score) Object.assign(t, t.make()); };
  A.music = id => { if (track === TRACKS[id]) return; if (track) A.hush(); track = TRACKS[id]; if (!track) return; prep(track); step = 0; bar = 0; next = X ? X.currentTime + .25 : 0; };
  const deg = (t, d) => { const n = t.sc.length, o = Math.floor(d / n); return t.root * Math.pow(2, (t.sc[((d % n) + n) % n] + 12 * o) / 12); };
  // Write a short tune once per track: chord notes on the strong beats, small steps between.
  function compose(t) { if (t.mel) return; const r = SQ.rng(t.seed), rh = t.n === 12 ? [[1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0], [1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0]] : [[1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0], [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], [1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0]]; const ph = []; let p = 9; for (let b = 0; b < 4; b++) { const R = rh[b % rh.length], row = []; for (let i = 0; i < t.n; i++) { if (!R[i]) { row.push(null); continue; } if (i % (t.n / 4 * 2) === 0) { const c = [0, 2, 4, 7, 9][r.int(5)] + 7; p = Math.abs(c - p) > 5 ? c - 7 * Math.sign(c - p) : c; } else p += r.pick([-1, 1, 1, -2, 2, -1]); p = M.clamp(p, 5, 16); row.push(p); } ph.push(row); } t.mel = [ph[0], ph[1], ph[0], ph[2], ph[0], ph[1], ph[3], ph[2]]; }

  // On the beat, the tune lands on a note of the chord underneath it.
  const chordTone = (m, c) => { let b = m, d = 99; for (const k of [0, 2, 4]) for (let o = -7; o < 22; o += 7) { const q = c + k + o; if (Math.abs(q - m) < d) { d = Math.abs(q - m); b = q; } } return b; };

  /* ---------- Instruments ---------- */
  const env = (n, t, a, peak, d, end = .0001) => { n.gain.setValueAtTime(.0001, t); n.gain.linearRampToValueAtTime(peak, t + a); n.gain.exponentialRampToValueAtTime(end, t + a + d); };
  const osc = (type, f, t, d, to, det = 0) => { const o = X.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(t); o.stop(t + d); return o; };
  const out = (v, b, wet = .3, dl = 0) => { const n = g(0); n.connect(b); if (wet) n.connect(b['w' + wet] || (b['w' + wet] = g(wet, b.rv))); if (dl) n.connect(b['d' + dl] || (b['d' + dl] = g(dl, b.dl))); n.v = v; return n; }; // notes share their way into the echo
  const flt = (type, f, q, to) => { const n = X.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; try { n.frequency.automationRate = 'k-rate'; } catch (e) { } /* moving filters cost far less this way */ n.connect(to); return n; };
  const I = {
    bell(f, t, d, v, b) { const o = out(v, b, .55, .3); env(o, t, .003, v, 1.5); osc('sine', f, t, 1.6, o); const m = g(0, o); env(m, t, .002, .45, .5); osc('sine', f * 2.76, t, .6, m); const k = g(0, o); env(k, t, .001, .3, .12); osc('sine', f * 5.4, t, .2, k); },
    harp(f, t, d, v, b) { const o = out(v, b, .5, .22), l = flt('lowpass', f * 7, .6, o); env(o, t, .004, v * 1.1, 1.1); l.frequency.setTargetAtTime(f * 1.6, t, .16); osc('triangle', f, t, 1.2, l); osc('sawtooth', f, t, .8, g(.22, l), 4); },
    pizz(f, t, d, v, b) { const o = out(v, b, .35, .1), l = flt('lowpass', f * 6, 1.4, o); env(o, t, .003, v * 1.3, .3); l.frequency.setTargetAtTime(f * 1.3, t, .06); osc('triangle', f, t, .4, l); osc('square', f, t, .3, g(.16, l)); },
    glass(f, t, d, v, b) { const o = out(v, b, .8, .35); env(o, t, .03, v * .85, 1.9); osc('sine', f, t, 2, o); osc('sine', f * 2.003, t, 2, g(.32, o)); osc('sine', f * 3.01, t, 1, g(.12, o)); },
    flute(f, t, d, v, b) { const o = out(v, b, .6, .2); o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(v * .8, t + .07); o.gain.setTargetAtTime(v * .55, t + .1, .2); o.gain.setTargetAtTime(.0001, t + d, .12); const a = osc('triangle', f, t, d + .6, o), vb = osc('sine', 5.2, t, d + .6, g(0)); const vg = g(f * .007); vb.disconnect(); vb.connect(vg); vg.connect(a.frequency); osc('sine', f * 2, t, d + .6, g(.18, o)); },
    reed(f, t, d, v, b) { const l = flt('lowpass', f * 4.5, 1, out(v, b, .45, .15)), o = l; const e = g(0, l); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(v * .5, t + .05); e.gain.setTargetAtTime(v * .36, t + .1, .2); e.gain.setTargetAtTime(.0001, t + d, .1); osc('square', f, t, d + .5, e); osc('triangle', f, t, d + .5, g(.8, e), 5); l.gain && 0; const w = g(1); },
    pad(f, t, d, v, b) { const o = out(v, b, .7), l = flt('lowpass', 500 + A.layer * 260, .4, o); o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(v, t + .9); o.gain.setTargetAtTime(.0001, t + d - .3, .5); for (const k of [-7, 0, 7]) osc('sawtooth', f, t, d + 1.8, l, k); },
    bass(f, t, d, v, b) { const o = out(v, b, .1), l = flt('lowpass', 420, .7, o); env(o, t, .012, v, d); osc('triangle', f, t, d + .1, l); osc('sine', f, t, d + .1, g(.7, o)); }
  };
  I.reed = (f, t, d, v, b) => { const o = out(v, b, .45, .15), l = flt('lowpass', f * 4.2, .8, o); o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(v * .42, t + .05); o.gain.setTargetAtTime(v * .3, t + .1, .2); o.gain.setTargetAtTime(.0001, t + d, .1); osc('square', f, t, d + .5, l); osc('triangle', f, t, d + .5, g(.9, l), 5); };
  // The orchestra for the main theme. Slow, round attacks: nothing here should ping.
  const swellIn = (o, t, d, v, a, r) => { o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(v, t + a); o.gain.setTargetAtTime(v * .82, t + a, .5); o.gain.setTargetAtTime(.0001, t + Math.max(a, d - .05), r); };
  Object.assign(I, {
    str(f, t, d, v, b) { if (lite) v *= 1.2; const o = out(v, b, .6), l = flt('lowpass', Math.min(6000, 1000 + f * 3.4), .4, o); swellIn(o, t, d, v, Math.min(.24, d * .3), .17); for (const k of lite ? [-7, 7] : [-8, 0, 9]) osc('sawtooth', f, t, d + .9, l, k); },
    horn(f, t, d, v, b) { const o = out(v, b, .65), l = flt('lowpass', f * 1.6, .7, o); swellIn(o, t, d, v, .075, .14); l.frequency.setValueAtTime(f * 1.6, t); l.frequency.linearRampToValueAtTime(f * 6, t + .13); l.frequency.setTargetAtTime(f * 3.8, t + .13, .35); osc('sawtooth', f, t, d + .7, l, -3); if (!lite) osc('sawtooth', f, t, d + .7, g(.6, l), 5); osc('triangle', f, t, d + .7, g(.8, l)); },
    choir(f, t, d, v, b) { const o = out(v, b, .85), s = g(1); swellIn(o, t, d, v, .5, .4); for (const [q, w, k] of [[620, 3, 4], [1080, 2.2, 6], [2700, 1.3, 8]].slice(0, lite ? 2 : 3)) s.connect(flt('bandpass', q, k, g(w, o))); for (const k of [-9, 8]) osc('sawtooth', f, t, d + 1.8, s, k); },
    box(f, t, d, v, b) { const o = out(v, b, .6, .22); env(o, t, .007, v, 1.6); osc('sine', f, t, 1.7, o); const m = g(0, o), k = g(0, o); env(m, t, .005, .2, .4); osc('sine', f * 4, t, .5, m); env(k, t, .005, .3, .8); osc('triangle', f * 2, t, .9, k); },
    pluck(f, t, d, v, b) { const o = out(v, b, .55, .18), l = flt('lowpass', f * 11, .5, o); env(o, t, .005, v * 1.1, 1.3); l.frequency.setTargetAtTime(f * 3.2, t, .22); osc('triangle', f, t, 1.4, l); osc('sawtooth', f, t, 1.2, g(.32, l), 4); },
    timp(f, t, d, v, b) { const o = out(v, b, .45); env(o, t, .005, v, 1.2); osc('sine', f * 1.35, t, 1.3, o).frequency.exponentialRampToValueAtTime(f, t + .06); osc('sine', f * 1.5, t, .5, g(.25, o)); hiss(t, .09, v * .35, 'lowpass', 420, .5, b, .2); },
    swell(f, t, d, v, b) { const s = X.createBufferSource(), o = out(v, b, .5); s.buffer = noise; s.loop = true; o.gain.setValueAtTime(.0001, t); o.gain.exponentialRampToValueAtTime(v, t + d); o.gain.setTargetAtTime(.0001, t + d, .35); s.connect(flt('highpass', 3200, .4, o)); s.start(t, Math.random()); s.stop(t + d + 2.2); }
  });
  const hiss = (t, d, v, type, f, q, b, wet = .2, f2) => { const s = X.createBufferSource(); s.buffer = noise; s.loop = true; const o = out(v, b, wet), l = flt(type, f, q, o); env(o, t, .004, v, d); if (f2) l.frequency.exponentialRampToValueAtTime(f2, t + d); s.connect(l); s.start(t, Math.random()); s.stop(t + d + .05); };
  const drum = (t, f, v, b, d = .34) => { const o = out(v, b, .25); env(o, t, .003, v, d); const s = osc('sine', f * 2.2, t, d + .05, o); s.frequency.exponentialRampToValueAtTime(f, t + .07); hiss(t, .05, v * .3, 'lowpass', 900, .5, b, .1); };

  /* ---------- Sequencer ---------- */
  function tick() { if (!X) return; watch(); if (track && X.state === 'running') sched(X.currentTime + .16); }
  function sched(until) {
    const mus = bus, t = track, L = A.layer, h = A.heat, sp = 60 / t.bpm / 4 / slow; if (next < X.currentTime - .5) next = X.currentTime + .05;
    const lift = t.score ? 1 : [2, 1.8, 1.35, 1.25][L] || 1.25; if (lift !== bus.lift) { bus.lift = lift; each(bus, p => p.setTargetAtTime(lift, X.currentTime, .8)); } // sparse music needs a lift, or a dark book would sound silent
    while (next < until) {
      if (t.score) { for (const [ins, f, len, v] of t.score[bar][step] || []) I[ins](f, next + Math.random() * .012, len * 60 / t.bpm, v * (.92 + Math.random() * .16), mus); next += sp; if (++step >= 16) { step = 0; if (++bar >= t.score.length) bar = t.loop; } continue; }
      const c = t.prog[bar % 8], v = .055, s = step, half = t.n / 2, beat = t.n === 12 ? 4 : 4;
      if (s === 0) { for (const d of [0, 2, 4]) I.pad(deg(t, c + d), next, t.n * sp, .017 + .004 * L, mus); }
      if (L === 0) { if (s % half === 0 && (bar + s) % 3 !== 1) I[t.arp](deg(t, c + [7, 9, 11, 14][(bar * 2 + s) % 4]), next, .5, v * .8, mus); }
      else { if (s % 2 === 0) { const k = t.ap[(s / 2 + (bar % 2) * 2) % t.ap.length]; I[t.arp](deg(t, c + k + 7), next, .4, v * (s % beat ? .55 : .85), mus); } if (L > 1) { if (s % half === 0 || h > .3 && s % beat === 0 || s === half + 2 && t.n > 12) I.bass(deg(t, c) / (t.root > 120 ? 2 : 1), next, sp * 5, .13, mus); } if (L > 2 || L > 1 && bar % 4 > 1) { const m = t.mel[bar % 8][s]; if (m !== null) { let k = 1; while (s + k < t.n && t.mel[bar % 8][s + k] === null && k < 6) k++; I[t.lead](deg(t, s % 4 === 0 ? chordTone(m, c) : m), next, sp * k * .92, v * 1.15, mus); } } }
      if (L > 1 || h > .2) { const D = t.drum, k = .5 + h * .5; if (D === 1 || D === 2) { if (s === 0 || s === 10 && L > 2) drum(next, 58, .13 * k, mus); if (s % 4 === 2) hiss(next, .04, .018 * k, 'highpass', 6500, .5, mus, .1); } else if (D === 3) { if (s % 12 === 0) drum(next, 62, .13 * k, mus); if (s === 4 || s === 8) hiss(next, .05, .025 * k, 'bandpass', 2400, 1, mus); } else if (D === 4) { hiss(next, .02, s % 4 ? .012 : .035, 'bandpass', s % 8 < 4 ? 2100 : 2900, 6, mus, .1); if (s === 0 || s === 7) drum(next, 64, .12 * k, mus); } else if (D === 5) { if (s === 0 || s === 6 || s === 10 || h > .3 && s === 14) drum(next, 48, .2 * k, mus, .5); if (s % 4 === 2) hiss(next, .03, .016 * k, 'highpass', 5000, .5, mus, .1); } if (h > .3) { if (s % 4 === 0) drum(next, 52, .13 * h, mus, .22); if (s % 2 === 1) hiss(next, .03, .016 * h, 'highpass', 7000, .5, mus, .05); } }
      next += sp; if (++step >= t.n) { step = 0; bar++; }
    }
  }

  /* ---------- The main theme ---------- */
  // A real tune for the library and the menus, written out bar by bar: four beats to a bar, notes in semitones above middle D.
  // It is told twice with different instruments, about three and a half minutes before it comes round again.
  function theme() {
    const bars = [], at = (k, beat, ins, n, len, v) => { const s = Math.round(beat * 4); (bars[k][s] = bars[k][s] || []).push([ins, 293.665 * Math.pow(2, n / 12), len, v]); };
    // Tunes: note, beats, note, beats...
    const open = [[], [19, 2, 16, 2], [], [14, 3.5]];
    const a = [[7, 1.5, 12, .5, 14, 1, 16, 1], [14, 2, 12, 1, 9, 1], [7, 1.5, 12, .5, 14, 1, 16, 1], [19, 2, 17, .5, 16, .5, 14, 1], [16, 1.5, 14, .5, 12, 1, 14, 1], [16, 1, 12, 1, 7, 2], [9, 1.5, 11, .5, 12, 1, 14, 1], [14, 3.5]];
    const home = [...a.slice(0, 6), [17, 1.5, 16, .5, 14, 1, 11, 1], [12, 3.5]];
    const b = [[9, 2, 12, 2], [11, 2, 14, 2], [16, 3, 14, 1], [12, 2, 14, 1, 16, 1], [17, 2, 15, 1, 12, 1], [19, 2, 17, 1, 14, 1], [16, 3, 19, 1], [19, 2, 17, 1, 14, 1]];
    const c = [[16, 2, 19, 2], [20, 1.5, 19, .5, 17, 2], [16, 2, 14, 1, 12, 1], [14, 3, 12, 1], [12, 2, 17, 2], [19, 2, 17, 1, 15, 1], [9, 1, 12, 1, 14, 1, 16, 1], [14, 3.5]];
    const under = [[0, 2, 4, 2], [5, 4], [4, 2, 0, 2], [0, 2, -1, 2], [-3, 2, 0, 2], [-5, 2, 0, 2], [5, 2, 2, 2], [4, 3.5]]; // the horn's own line beneath the last telling
    // Chords: bass, four voices, then the voices and bass for the second half of the bar if they change.
    const D = [-24, [-12, -5, 0, 4]], G = [-19, [-12, -3, 0, 5]], Bm = [-15, [-8, -5, 0, 4]], As = [-17, [-10, -5, 0, 2], [-10, -5, -1, 2]], Gj = [-19, [-7, -3, 0, 4]], DF = [-20, [-12, -5, 0, 4]], Em = [-22, [-7, -3, 0, 2]], A7 = [-17, [-7, -5, 0, 2], [-7, -5, -1, 2]], EA = [-22, [-7, -3, 0, 2], [-7, -5, -1, 2], -17];
    const D9 = [-24, [-12, -5, 2, 4]], GD = [-24, [-12, -7, -3, 0]], Gm = [-24, [-12, -4, 0, 5]], G6 = [-24, [-12, -4, 2, 5]], Bj = [-16, [-9, -4, 0, 7]], F = [-21, [-9, -5, -2, 3]];
    const cA = [D, G, Bm, As, Gj, DF, Em, A7], cH = [D, G, Bm, As, Gj, DF, EA, D], cB = [[-19, [-12, -7, -3, 0]], [-19, [-10, -5, -1, 2]], [-20, [-10, -5, -1, 4]], [-15, [-8, -3, 0, 4]], [-16, [-9, -4, 0, 3]], [-14, [-7, -2, 2, 5]], [-24, [-5, 0, 4, 7]], A7], cC = [D9, Gm, D9, G6, Bj, F, Gj, A7];
    const add = (tune, chords, o) => tune.forEach((row, i) => {
      const k = bars.length, [lo, v, v2 = v, lo2 = lo] = chords[i], last = i === tune.length - 1, line = (r, ins, sh, vol) => { for (let j = 0, x = 0; j < r.length; x += r[j + 1], j += 2) at(k, x, ins, r[j] + sh, r[j + 1], vol); }; bars.push([]);
      for (const [ins, sh, vol] of o.lead) line(row, ins, sh, vol); if (o.under) line(under[i], 'horn', 0, o.under);
      if (o.harp) [0, 1, 2, 3, 5, 3, 2, 1].forEach((n, q) => { const w = q < 4 ? v : v2; if (!(last && o.run && q > 3)) at(k, q / 2, 'pluck', n > 3 ? w[n - 4] + 12 : w[n], .5, o.harp * (q % 4 ? .7 : 1)); });
      if (o.pizz) for (const x of [1, 2.5, 3]) (x < 2 ? v : v2).slice(1).forEach(n => at(k, x, 'pizz', n, .4, o.pizz * (x === 2.5 ? .6 : 1)));
      const hold = (ins, vs, ws, vol) => vs.forEach((n, q) => { if (n === ws[q]) at(k, 0, ins, n, 4, vol); else { at(k, 0, ins, n, 2, vol); at(k, 2, ins, ws[q], 2, vol); } });
      if (o.str) hold('str', v, v2, o.str); if (o.choir) lite ? hold('choir', v.slice(2), v2.slice(2), o.choir * 1.35) : hold('choir', v, v2, o.choir);
      hold('str', [lo], lo2 === lo ? [lo] : [lo2], o.low || .022); // cellos, so the bass line can be heard on a small speaker too
      at(k, 0, 'bass', lo, lo2 === lo && !o.walk ? 3.6 : 1.8, o.bass); if (o.walk || lo2 !== lo) { at(k, 2, 'bass', lo2, 1.4, o.bass * .85); if (o.walk) at(k, 3.5, 'bass', lo2, .5, o.bass * .6); }
      if (o.timp) { at(k, 0, 'timp', lo, 1, o.timp); if (o.walk) { at(k, 2, 'timp', lo2, 1, o.timp * .5); if (i % 2) { at(k, 3.5, 'timp', lo2, 1, o.timp * .45); at(k, 3.75, 'timp', lo2, 1, o.timp * .6); } } }
      if (last && o.run) [-5, -3, -1, 0, 2, 4, 5, 7].forEach((n, q) => at(k, 2 + q / 4, 'pluck', n, .5, o.run * (.5 + q * .07))); if (last && o.swell) at(k, 2, 'swell', 0, 2, o.swell);
    });
    const horns = { lead: [['horn', -12, .1], ['str', 0, .05]], harp: .08, str: .018, choir: .04, bass: .11, low: .032, walk: 1, timp: .2, run: .11, swell: .024 }, all = { lead: [['str', 0, .058], ['horn', -12, .06], ['box', 12, .03]], under: .05, harp: .085, str: .018, choir: .03, bass: .11, low: .032, walk: 1, timp: .19 };
    add(open, [D9, GD, D9, A7], { lead: [['box', 0, .15]], harp: .15, str: .026, bass: .1, low: .034, run: .13, swell: .02 }); const loop = bars.length;
    add(a, cA, { lead: [['box', 0, .19]], harp: .12, str: .025, bass: .1, low: .03 });                                                     // a music box tells it first
    add(home, cH, { lead: [['flute', 0, .15], ['str', 0, .036]], harp: .1, str: .021, bass: .1, low: .028, timp: .12, run: .11, swell: .02 }); // then flute and strings
    add(b, cB, horns); add(home, cH, all);                                                                                                  // horns and voices, then everyone
    add(c, cC, { lead: [['box', 0, .16], ['glass', 0, .08]], harp: .11, str: .022, bass: .1, low: .026, run: .11 });                       // and a hush
    add(a, cA, { lead: [['flute', 0, .16]], pizz: .075, str: .02, bass: .11, low: .026 }); add(home, cH, { lead: [['horn', 0, .08], ['str', 0, .034]], harp: .095, str: .019, bass: .1, low: .028, timp: .13, run: .11, swell: .02 });
    add(b, cB, horns); add(home, cH, all); add(c, cC, { lead: [['flute', 0, .13], ['box', 0, .08]], harp: .1, str: .02, choir: .028, bass: .1, low: .026, run: .11 });
    return { score: bars, loop };
  }
  // For testing: work out a stretch of music without playing it.
  A.bounce = (id, secs, from = 0, layer = 3) => { const k = [X, master, mus, sfxB, rev, dly, noise, bus, track, next, step, bar, A.layer]; X = new OfflineAudioContext(2, secs * 44100, 44100); build(); each(mus, p => { p.value = SQ.save.data.music * 1.5; }); track = TRACKS[id]; prep(track); next = .05; step = 0; bar = from; A.layer = layer; sched(secs); const o = X; [X, master, mus, sfxB, rev, dly, noise, bus, track, next, step, bar, A.layer] = k; return o.startRendering(); };

  /* ---------- Effects ---------- */
  const PENT = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], pf = (i, base = 523.25) => base * Math.pow(2, PENT[M.clamp(i, 0, 10)] / 12); let combo = 0, comboT = 0;
  const F = {
    step: (t, v) => hiss(t, .05, .05 * v, 'bandpass', 500 + Math.random() * 500, .8, sfxB, .08), jump: t => { const o = out(1, sfxB, .15); env(o, t, .01, .12, .22); osc('triangle', 260, t, .25, o).frequency.exponentialRampToValueAtTime(620, t + .18); }, dbl: t => { const o = out(1, sfxB, .3); env(o, t, .01, .12, .3); osc('triangle', 420, t, .32, o).frequency.exponentialRampToValueAtTime(1050, t + .2); I.bell(1568, t + .03, .2, .03, sfxB); }, land: (t, v) => { drum(t, 70, .12 * v, sfxB, .14); hiss(t, .1, .06 * v, 'lowpass', 800, .5, sfxB); },
    dash: t => hiss(t, .28, .16, 'bandpass', 700, .9, sfxB, .3, 3200), bounce: t => { const o = out(1, sfxB, .3); env(o, t, .01, .2, .42); osc('sine', 170, t, .45, o).frequency.exponentialRampToValueAtTime(740, t + .28); I.bell(880, t + .02, .3, .05, sfxB); },
    star: t => { combo = X.currentTime - comboT < 1.6 ? combo + 1 : 0; comboT = X.currentTime; I.bell(pf(combo % 11, 659.25), t, .3, .085, sfxB); }, letter: t => [0, 2, 4, 5, 7].forEach((n, i) => I.bell(pf(n), t + i * .075, .5, .1, sfxB)),
    bolt: t => { const o = out(1, sfxB, .3); env(o, t, .004, .11, .2); osc('sawtooth', 1250, t, .22, flt('lowpass', 3200, 2, o)).frequency.exponentialRampToValueAtTime(320, t + .16); I.bell(1760 + Math.random() * 300, t, .1, .025, sfxB); }, hit: t => { hiss(t, .1, .15, 'bandpass', 1500, .8, sfxB, .15, 380); drum(t, 100, .12, sfxB, .12); }, clink: t => { I.bell(2637, t, .1, .06, sfxB); I.bell(3520, t + .02, .1, .04, sfxB); },
    pop: t => { const o = out(1, sfxB, .3); env(o, t, .004, .2, .15); osc('sine', 330, t, .2, o).frequency.exponentialRampToValueAtTime(1250, t + .1); [0, 3, 5].forEach((n, i) => I.bell(pf(n, 784), t + .06 + i * .06, .3, .06, sfxB)); F.chirp(t + .22); }, popBig: t => { drum(t, 60, .3, sfxB, .4); hiss(t, .4, .2, 'lowpass', 2400, .5, sfxB, .4, 200); [0, 2, 4, 5, 7, 9].forEach((n, i) => I.bell(pf(n), t + .08 + i * .07, .4, .08, sfxB)); }, chirp: t => { for (let i = 0; i < 2; i++) { const o = out(1, sfxB, .25); env(o, t + i * .11, .01, .06, .08); osc('sine', 1700 + Math.random() * 500, t + i * .11, .1, o).frequency.exponentialRampToValueAtTime(2700, t + i * .11 + .07); } },
    hurt: t => { const o = out(1, sfxB, .2); env(o, t, .005, .2, .3); osc('sawtooth', 300, t, .32, flt('lowpass', 900, 1, o)).frequency.exponentialRampToValueAtTime(90, t + .26); hiss(t, .16, .1, 'lowpass', 1200, .5, sfxB); }, fall: t => { const o = out(1, sfxB, .5); env(o, t, .02, .14, .8); osc('sine', 700, t, .85, o).frequency.exponentialRampToValueAtTime(130, t + .7); }, wake: t => [0, 2, 4, 7].forEach((n, i) => I.glass(pf(n, 392), t + i * .1, .6, .08, sfxB)),
    hop: (t, v) => drum(t, 130, .06 * v, sfxB, .08), tell: (t, v = 1) => { const o = out(1, sfxB, .3); env(o, t, .1, .09 * v, .3); osc('sawtooth', 190, t, .42, flt('bandpass', 900, 3, o)).frequency.linearRampToValueAtTime(420, t + .36); }, dart: (t, v = 1) => hiss(t, .2, .11 * v, 'bandpass', 2600, 2, sfxB, .2, 700), slam: t => { drum(t, 42, .5, sfxB, .6); hiss(t, .5, .22, 'lowpass', 700, .5, sfxB, .3, 120); }, boom: (t, v = 1) => { drum(t, 55, .28 * v, sfxB, .35); hiss(t, .25, .14 * v, 'lowpass', 1400, .5, sfxB, .25, 200); }, shield: t => [330, 415, 494, 660].forEach((f, i) => I.glass(f, t + i * .05, 1, .07, sfxB)), crack: t => { hiss(t, .3, .25, 'highpass', 2200, .5, sfxB, .5); [9, 7, 5, 4, 2].forEach((n, i) => I.bell(pf(n, 1046), t + i * .045, .3, .07, sfxB)); }, roar: t => { const o = out(1, sfxB, .5); env(o, t, .15, .3, 1.5); const l = flt('lowpass', 700, 4, o); l.frequency.linearRampToValueAtTime(260, t + 1.4); for (const d of [0, 11, -13]) osc('sawtooth', 74, t, 1.7, l, d).frequency.linearRampToValueAtTime(52, t + 1.4); hiss(t, 1.2, .14, 'bandpass', 420, .8, sfxB, .4, 160); },
    draw: t => { I.glass(880, t, .5, .07, sfxB); I.glass(1318, t + .06, .5, .05, sfxB); hiss(t, .3, .05, 'highpass', 4000, .5, sfxB, .5); }, bad: t => { const o = out(1, sfxB, .3); env(o, t, .01, .1, .25); osc('triangle', 240, t, .3, o).frequency.linearRampToValueAtTime(180, t + .25); },
    lantern: t => { drum(t, 50, .35, sfxB, .7); [0, 2, 4, 5, 7, 9, 10].forEach((n, i) => { I.bell(pf(n, 392), t + i * .09, 1, .1, sfxB); I.glass(pf(n, 196), t + i * .09, 1, .07, sfxB); }); hiss(t, 2.2, .09, 'bandpass', 600, .7, sfxB, .8, 5000); }, plank: (t, i) => { I.harp(pf(i % 11, 329.63), t, .4, .13, sfxB); drum(t, 120, .09, sfxB, .08); }, build: t => hiss(t, 1.4, .1, 'bandpass', 400, .8, sfxB, .7, 3600), gate: t => { hiss(t, 1.6, .1, 'bandpass', 3000, .7, sfxB, .8, 300); [7, 5, 4, 2, 0].forEach((n, i) => I.glass(pf(n), t + i * .1, .8, .05, sfxB)); },
    ui: t => I.bell(1318, t, .1, .04, sfxB), open: t => { hiss(t, .25, .07, 'bandpass', 1800, .8, sfxB, .3, 600); I.harp(659, t, .3, .06, sfxB); }, page: t => { hiss(t, .16, .12, 'bandpass', 2600, .7, sfxB, .2, 900); hiss(t + .13, .2, .09, 'bandpass', 1100, .7, sfxB, .2, 3000); }, type: t => hiss(t, .025, .05, 'bandpass', 2600 + Math.random() * 1400, 3, sfxB, .15), win: t => { [[0, 0], [0, .16], [0, .32], [4, .48], [2, .8], [4, .96], [7, 1.12]].forEach(([n, d]) => { for (const k of [0, 2, 4]) I.reed(pf(n, 392) * [1, 1, 1.26, 1, 1.5][k], t + d, d > 1 ? 1.1 : .15, .07, sfxB); I.bell(pf(n, 784), t + d, .5, .09, sfxB); }); drum(t + .48, 60, .3, sfxB, .5); drum(t + 1.12, 50, .4, sfxB, .9); },
    glow: t => { F.lantern && [0, 4, 7].forEach((n, i) => I.bell(pf(n, 523), t + i * .05, .8, .09, sfxB)); hiss(t, .7, .09, 'bandpass', 800, .7, sfxB, .6, 4200); }, charm: t => [4, 5, 7, 5, 9].forEach((n, i) => I.glass(pf(n, 523), t + i * .09, .7, .09, sfxB)), spark: t => { for (let i = 0; i < 6; i++) hiss(t + i * .045, .06, .2, 'highpass', 1500 + Math.random() * 3000, 1, sfxB, .3); drum(t, 70, .25, sfxB, .3); }, lift: t => { const o = out(1, sfxB, .5); env(o, t, .03, .18, .7); osc('sine', 200, t, .75, o).frequency.exponentialRampToValueAtTime(1300, t + .6); hiss(t, .7, .1, 'bandpass', 500, .8, sfxB, .5, 4000); }, flame: t => { hiss(t, .8, .16, 'bandpass', 420, .7, sfxB, .4, 1700); [0, 2, 5].forEach((n, i) => I.harp(pf(n, 440), t + i * .07, .5, .1, sfxB)); }, whirl: t => { hiss(t, 1.7, .2, 'bandpass', 350, 1.4, sfxB, .5, 1900); I.glass(740, t, 1, .05, sfxB); }, slow: t => { [9, 7, 5, 4, 2, 0].forEach((n, i) => I.bell(pf(n, 392), t + i * .13, .8, .08, sfxB)); }, star: t => { [0, 2, 4, 5, 7, 9, 10].forEach((n, i) => I.bell(pf(n, 659), t + i * .05, .6, .08, sfxB)); hiss(t, 1.2, .12, 'highpass', 3000, .5, sfxB, .7); }, starC: t => { combo = X.currentTime - comboT < 1.6 ? combo + 1 : 0; comboT = X.currentTime; I.bell(pf(combo % 11, 659.25), t, .3, .085, sfxB); }, pet: t => { F.chirp(t); I.glass(1046, t, .4, .05, sfxB); I.glass(1318, t + .1, .4, .05, sfxB); }
  };
  A.sfx = (n, v = 1) => { if (!X || X.state !== 'running' || still() /* or everything would burst out at once when the sound wakes up */ || !F[n]) return; try { F[n](X.currentTime + .002, v); } catch (e) { } };
  // Every button asks for sound before it does its work. Whatever goes wrong with the sound, the button must still work.
  for (const k of ['start', 'music', 'hush', 'volume', 'pause']) { const f = A[k]; A[k] = (...a) => { try { return f(...a); } catch (e) { const L = window.sqErrs; if (L && L.length < 12) L.push('sound, ' + k + ': ' + e.message); } }; }
})();
