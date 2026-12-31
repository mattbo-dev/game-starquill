/* Starquill renderer: one frame is  shadows > scene > ray-marched mist > effects > bloom > final picture.
   The quality system at the bottom changes how much of that is done, and Auto does it while you play. */
'use strict';
(() => {
  const T = THREE, M = SQ.M, S = SQ.glsl, G = SQ.gfx = { tier: 2, scale: 1, auto: true, fps: 60, ms: 16, gpu: 0, lights: [], frame: 0, onTier: [] };
  const NR = 8, NL = 12; let HF = T.HalfFloatType, plain = 0, phone = false, crawl = 0, noMist = false, fast = 0;
  const v3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  // Colours are given as normal web colours and turned into linear light. k > 1 makes them glow.
  G.col = (hex, k = 1) => { const c = new T.Color(hex); return v3(c.r * k, c.g * k, c.b * k); };

  const U = G.U = {
    uTime: { value: 0 }, uQ: { value: 2 },
    uRs: { value: Array.from({ length: NR }, () => new T.Vector4(0, -999, 0, 0)) }, uRe: { value: new Array(NR).fill(0) }, uRn: { value: 0 }, uEdge: { value: v3(1.6, 1.1, .4) },
    tNoise: { value: null }, tAtlas: { value: null }, tN3: { value: null },
    uSunDir: { value: v3(.35, .8, .45).normalize() }, uSunCol: { value: v3(1, 1, 1) }, uAmbS: { value: v3(.2, .3, .4) }, uAmbG: { value: v3(.1, .1, .1) }, uRim: { value: v3(.2, .3, .5) }, uPap: { value: v3(.6, .6, .68) },
    uSkyT: { value: v3() }, uSkyM: { value: v3() }, uSkyH: { value: v3() }, uMoonC: { value: v3() }, uMoonD: { value: v3(0, .5, -1).normalize() },
    uCk: { value: 0 }, uCkU: { value: v3(1, 0, 0) }, uCkV: { value: v3(0, 0, 1) }, uCkS: { value: .05 },
    tShadow: { value: null }, uShM: { value: new T.Matrix4() }, uShB: { value: 1 / 2048 }, uShS: { value: 1.6 },
    uLP: { value: Array.from({ length: NL }, () => new T.Vector4(0, -999, 0, 1)) }, uLC: { value: Array.from({ length: NL }, () => v3()) }, uLn: { value: 0 },
    uPl: { value: v3(0, -999, 0) }, uWind: { value: 1 }, uGnd: { value: 0 }, uLetC: { value: v3(1, 1, 1) },
    // Used by the full-screen passes
    tDepth: { value: null }, uIVP: { value: new T.Matrix4() }, uNF: { value: new T.Vector2(.1, 400) }, uCam: { value: v3() }, uRes: { value: new T.Vector2(1, 1) }, uAsp: { value: 1 },
    uFr: { value: 0 }, uFar: { value: 75 }, uFog: { value: new T.Vector4(.02, 0, .12, .8) }, uFogC: { value: v3(.1, .15, .2) }, uBlC: { value: v3(.6, .6, .68) }, uBl: { value: new T.Vector4(.05, 6, .1, 0) }, uWindV: { value: v3(.006, .002, .004) }
  };
  const uni = extra => ({ ...U, ...extra });

  /* ---------- Textures made in code ---------- */
  function makeNoise() {
    const n = 256, d = new Uint8Array(n * n * 4), N = SQ.noise, r = SQ.rng(7), cells = 14, pts = [];
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + r()) / cells, (j + r()) / cells]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n, k = (y * n + x) * 4;
      const a = N.fbm(u * 6, v * 6, 5, 6), b = N.fbm(u * 11 + .5, v * 11 + .5, 4, 11);
      let best = 9; const ci = Math.floor(u * cells), cj = Math.floor(v * cells);
      for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const P = pts[((cj + q + cells) % cells) * cells + (ci + p + cells) % cells]; let dx = Math.abs(P[0] - u), dy = Math.abs(P[1] - v); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); best = Math.min(best, Math.hypot(dx, dy)); }
      d[k] = 255 * M.clamp((a - .5) * 1.9 + .5); d[k + 1] = 255 * M.clamp(best * cells * .95); d[k + 2] = 255 * M.clamp((b - .5) * 1.9 + .5); d[k + 3] = 255 * r();
    }
    const t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  function makeNoise3() {
    const n = 32, d = new Uint8Array(n * n * n), N = SQ.noise; let k = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, w = z / n; const a = N.n3(u * 4, v * 4, w * 4, 4) * .55 + N.n3(u * 8, v * 8, w * 8, 8) * .3 + N.n3(u * 16, v * 16, w * 16, 16) * .15; d[k++] = 255 * M.clamp((a - .5) * 1.8 + .5); }
    const t = new T.Data3DTexture(d, n, n, n); t.format = T.RedFormat; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  }
  // One sheet holding the alphabet and the small shapes that particles use.
  const SP = G.SP = { dot: 26, star: 27, spark: 28, heart: 29, ring: 30, feather: 31, leaf: 32, snow: 33, gear: 34, flame: 35, moth: 36, bubble: 37, puff: 38, gem: 39, note: 40, paw: 41, q: 42, bang: 43 };
  G.letter = ch => { const c = ch.normalize('NFD').replace(/[^A-Za-z0-9?!]/g, '').toUpperCase(); if (!c) return SP.star; const i = c.charCodeAt(0) - 65; if (i >= 0 && i < 26) return i; if (c[0] === '?') return SP.q; if (c[0] === '!') return SP.bang; return 44 + (c.charCodeAt(0) - 48) % 10; };
  function drawAtlas(cv) {
    const c = cv.getContext('2d'), Z = 128; c.clearRect(0, 0, 1024, 1024); c.fillStyle = c.strokeStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const at = (i, f) => { c.save(); c.translate((i % 8) * Z + 64, Math.floor(i / 8) * Z + 64); c.beginPath(); f(); c.restore(); };
    const txt = (i, s, z = 100) => at(i, () => { c.font = `700 ${z}px "Berkshire Swash", Georgia, serif`; const m = c.measureText(s), k = Math.min(1, 108 / m.width); c.scale(k, 1); c.fillText(s, 0, 6); });
    for (let i = 0; i < 26; i++) txt(i, String.fromCharCode(65 + i)); txt(SP.q, '?'); txt(SP.bang, '!'); for (let i = 0; i < 10; i++) txt(44 + i, String(i));
    const grad = (r, stops) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([o, a]) => g.addColorStop(o, `rgba(255,255,255,${a})`)); return g; };
    at(SP.dot, () => { c.fillStyle = grad(60, [[0, 1], [.25, .75], [.6, .18], [1, 0]]); c.arc(0, 0, 60, 0, 7); c.fill(); });
    at(SP.puff, () => { for (let i = 0; i < 9; i++) { c.save(); const a = i * .7; c.translate(Math.cos(a) * 20, Math.sin(a) * 20); c.fillStyle = grad(36, [[0, .22], [.5, .13], [1, 0]]); c.beginPath(); c.arc(0, 0, 36, 0, 7); c.fill(); c.restore(); } });
    const star = (n, r1, r2) => { for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, r = i % 2 ? r2 : r1; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); };
    at(SP.star, () => { star(5, 54, 25); c.lineJoin = 'round'; c.lineWidth = 8; c.fill(); c.stroke(); });
    at(SP.spark, () => { c.fillStyle = grad(60, [[0, 1], [.3, .9], [1, .15]]); star(4, 60, 9); c.fill(); });
    at(SP.heart, () => { c.moveTo(0, 44); c.bezierCurveTo(-70, -6, -44, -56, 0, -22); c.bezierCurveTo(44, -56, 70, -6, 0, 44); c.fill(); });
    at(SP.ring, () => { c.lineWidth = 9; c.arc(0, 0, 46, 0, 7); c.stroke(); });
    at(SP.bubble, () => { c.lineWidth = 5; c.arc(0, 0, 48, 0, 7); c.stroke(); c.beginPath(); c.arc(-17, -18, 10, 0, 7); c.fill(); c.globalAlpha = .14; c.beginPath(); c.arc(0, 0, 46, 0, 7); c.fill(); });
    at(SP.feather, () => { c.rotate(.5); c.moveTo(0, 56); c.quadraticCurveTo(-34, 4, 0, -56); c.quadraticCurveTo(30, 0, 0, 56); c.fill(); });
    at(SP.leaf, () => { c.rotate(.6); c.moveTo(0, 52); c.quadraticCurveTo(-44, 6, 0, -52); c.quadraticCurveTo(44, 6, 0, 52); c.fill(); });
    at(SP.snow, () => { c.lineWidth = 7; c.lineCap = 'round'; for (let i = 0; i < 6; i++) { c.save(); c.rotate(i * Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -52); c.moveTo(0, -32); c.lineTo(-14, -45); c.moveTo(0, -32); c.lineTo(14, -45); c.stroke(); c.restore(); } });
    at(SP.gear, () => { for (let i = 0; i < 32; i++) { const a = i * Math.PI / 16, r = i % 4 < 2 ? 54 : 42; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.moveTo(18, 0); c.arc(0, 0, 18, 0, 7, true); c.fill('evenodd'); });
    at(SP.flame, () => { c.moveTo(0, 54); c.bezierCurveTo(-52, 34, -30, -8, -4, -56); c.bezierCurveTo(4, -22, 46, 0, 28, 34); c.quadraticCurveTo(20, 50, 0, 54); c.fill(); });
    at(SP.moth, () => { for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(s * 20, -64, s * 74, -46, s * 44, -4); c.bezierCurveTo(s * 64, 26, s * 30, 58, 0, 8); c.fill(); } });
    at(SP.gem, () => { c.moveTo(0, -54); c.lineTo(36, 0); c.lineTo(0, 54); c.lineTo(-36, 0); c.fill(); });
    at(SP.note, () => { c.ellipse(-16, 34, 20, 15, -.4, 0, 7); c.fill(); c.fillRect(-1, -48, 7, 82); c.beginPath(); c.moveTo(6, -48); c.quadraticCurveTo(40, -26, 24, 6); c.quadraticCurveTo(26, -20, 6, -26); c.fill(); });
    at(SP.paw, () => { c.ellipse(0, 20, 27, 23, 0, 0, 7); c.fill(); for (const [x, y] of [[-34, -8], [-13, -30], [13, -30], [34, -8]]) { c.beginPath(); c.ellipse(x, y, 11, 15, 0, 0, 7); c.fill(); } });
  }
  G.redrawAtlas = () => { drawAtlas(U.tAtlas.value.image); U.tAtlas.value.needsUpdate = true; };

  /* ---------- Materials ---------- */
  G.ink = (o = {}) => {
    const defines = {}; for (const k of o.def || []) defines[k] = '';
    if (o.double) defines.DOUBLE = '';
    const m = new T.ShaderMaterial({
      defines, vertexShader: S.inkV, fragmentShader: S.inkF, side: o.double ? T.DoubleSide : T.FrontSide,
      uniforms: uni({ uForce: { value: o.force ? 1 : 0 }, uInk: { value: o.ink || 0 }, uGlow: { value: o.glow ?? 1 }, uFlash: { value: 0 }, uFade: { value: 1 }, uTint: { value: o.tint || v3(1, 1, 1) }, uBuild: { value: 0 }, uFlap: { value: o.flap || 10 }, ...(o.letC ? { uLetC: { value: o.letC } } : {}) })
    });
    return m;
  };
  // A copy for drawing many at once. It shares every setting with the original.
  G.twin = (m, kind = 'i') => m['_' + kind] || (m['_' + kind] = new T.ShaderMaterial({ defines: { ...m.defines }, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, side: m.side, uniforms: m.uniforms }));
  const fxBase = (vs, fs, extra) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: uni(extra), transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
  // Kinds: 0 beam, 1 ring, 2 shell, 3 curtain, 4 magic circle, 5 icon, 6 whirl
  // Take one effect out of the world for good and give back its memory. Several effects may share a shape, so that goes only when asked.
  G.drop = (m, shape) => { if (!m) return; m.removeFromParent(); m.material.dispose(); if (shape) m.geometry.dispose(); };
  G.fxMat = (kind, c, c2, a = 1) => fxBase(S.fxV, S.fxF, { uKind: { value: kind }, uCol: { value: c }, uCol2: { value: c2 || c }, uA: { value: a }, uT: { value: 1 } });

  /* ---------- Particles ---------- */
  const quad = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); return g; };
  const MAXP = 7000, STR = 20;
  function makeParts() {
    const g = quad(), arr = new Float32Array(MAXP * STR), b = new T.InstancedInterleavedBuffer(arr, STR, 1); b.setUsage(T.DynamicDrawUsage);
    ['iA', 'iB', 'iC', 'iD', 'iE'].forEach((n, i) => g.setAttribute(n, new T.InterleavedBufferAttribute(b, 4, i * 4)));
    for (let i = 0; i < MAXP; i++) arr[i * STR + 3] = -99;
    g.instanceCount = MAXP; const m = new T.Mesh(g, fxBase(S.partV, S.partF, {})); m.frustumCulled = false; m.renderOrder = 5;
    let head = 0, dirty = 0;
    G.parts = {
      mesh: m,
      emit(x, y, z, vx, vy, vz, life, r, gg, bb, sp, s0, s1, grav = 0, drag = 0, rot = 0, stretch = 0, swirl = 0, a0 = Math.random()) {
        const o = head * STR; arr[o] = x; arr[o + 1] = y; arr[o + 2] = z; arr[o + 3] = U.uTime.value; arr[o + 4] = vx; arr[o + 5] = vy; arr[o + 6] = vz; arr[o + 7] = life; arr[o + 8] = r; arr[o + 9] = gg; arr[o + 10] = bb; arr[o + 11] = sp; arr[o + 12] = s0; arr[o + 13] = s1; arr[o + 14] = grav; arr[o + 15] = drag; arr[o + 16] = rot; arr[o + 17] = stretch; arr[o + 18] = swirl; arr[o + 19] = a0;
        head = (head + 1) % MAXP; dirty = Math.min(dirty + 1, MAXP);
      },
      flush() {
        if (!dirty) return; const s = (head - dirty + MAXP) % MAXP;
        if (dirty >= MAXP) b.addUpdateRange(0, MAXP * STR); else if (s + dirty <= MAXP) b.addUpdateRange(s * STR, dirty * STR); else { b.addUpdateRange(s * STR, (MAXP - s) * STR); b.addUpdateRange(0, (s + dirty - MAXP) * STR); }
        b.needsUpdate = true; dirty = 0;
      }
    };
    return m;
  }
  // A puff of particles. c and c2 are glowing colours; sp is a sprite number or a list of them.
  G.burst = (p, o) => {
    const n = Math.max(1, Math.round((o.n || 12) * G.Q.parts)), R = Math.random, E = G.parts.emit, sp = o.sp ?? SP.dot, up = o.up || 0, sd = o.spread ?? 1, jit = o.jit || 0;
    for (let i = 0; i < n; i++) {
      const a = R() * M.TAU, z = R() * 2 - 1, q = Math.sqrt(1 - z * z), v = (o.v || 3) * (.35 + .65 * R()), k = R(), c = o.c, d = o.c2 || o.c, f = o.flat ? .12 : 1;
      E(p.x + (R() - .5) * jit, p.y + (R() - .5) * jit * (o.jy ?? 1), p.z + (R() - .5) * jit, Math.cos(a) * q * v * sd + (o.vx || 0), z * v * f + up, Math.sin(a) * q * v * sd + (o.vz || 0), (o.life || 1) * (.6 + .6 * R()),
        M.lerp(c.x, d.x, k), M.lerp(c.y, d.y, k), M.lerp(c.z, d.z, k), Array.isArray(sp) ? sp[Math.floor(R() * sp.length)] : sp, (o.s || .16) * (.6 + .8 * R()), (o.s1 ?? 0) * (.6 + .8 * R()), o.g || 0, o.drag ?? 1.4, (R() - .5) * (o.rot || 0), o.stretch || 0, o.swirl || 0, o.upright ? 0 : R());
    }
  };

  /* ---------- Things in the air, halos, ribbons ---------- */
  function makeAir() {
    const g = quad(), n = 1500, a = new Float32Array(n * 4), r = SQ.rng(3); for (let i = 0; i < a.length; i++) a[i] = r();
    g.setAttribute('iR', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const m = new T.Mesh(g, fxBase(S.airV, S.airF, { uAir: { value: 1 }, uBox: { value: v3(46, 18, 46) }, uAirC: { value: v3(1, 1, .4) }, uAirD: { value: v3(1, .6, .2) }, uAirS: { value: .1 }, uAirN: { value: 1 } })); m.frustumCulled = false; m.renderOrder = 4; G.air = m; return m;
  }
  G.halos = list => { // [x,y,z,size, colour, always]
    const g = quad(), p = new Float32Array(list.length * 4), q = new Float32Array(list.length * 4);
    list.forEach((h, i) => { p.set([h[0], h[1], h[2], h[3]], i * 4); const c = h[4]; q.set([c.x, c.y, c.z, (h[5] ? -1 : 1) * (.05 + .9 * ((i * .618) % 1))], i * 4); });
    g.setAttribute('iP', new T.InstancedBufferAttribute(p, 4)); g.setAttribute('iQ', new T.InstancedBufferAttribute(q, 4)); g.instanceCount = list.length;
    const m = new T.Mesh(g, G.haloMat || (G.haloMat = fxBase(S.haloV, S.haloF, {}))); m.frustumCulled = false; m.renderOrder = 3; return m;
  };
  G.Ribbon = class {
    constructor(n, w, c, c2, flat) {
      this.n = n; this.pts = []; const g = this.g = new T.BufferGeometry(); this.P = new Float32Array(n * 6); this.D = new Float32Array(n * 6); this.S = new Float32Array(n * 8);
      g.setAttribute('position', new T.BufferAttribute(this.P, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aDir', new T.BufferAttribute(this.D, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aSide', new T.BufferAttribute(this.S, 4).setUsage(T.DynamicDrawUsage));
      const ix = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(ix); g.setDrawRange(0, 0);
      this.mesh = new T.Mesh(g, fxBase(S.ribV, S.ribF, { uCol: { value: c }, uCol2: { value: c2 || c }, uA: { value: 1 }, uFlat: { value: flat ? 1 : 0 }, uW: { value: w } })); this.mesh.frustumCulled = false; this.mesh.renderOrder = flat ? 9 : 4; this.taper = !flat; this.flat = !!flat;
    }
    add(x, y, z) { this.pts.push(x, y, z); if (this.pts.length > this.n * 3) this.pts.splice(0, 3); }
    clear() { this.pts.length = 0; this.g.setDrawRange(0, 0); }
    draw() {
      const k = this.pts.length / 3, p = this.pts; if (k < 2) { this.g.setDrawRange(0, 0); return; }
      for (let i = 0; i < k; i++) {
        const a = Math.max(0, i - 1) * 3, b = Math.min(k - 1, i + 1) * 3, dx = (p[b] - p[a]) * (this.flat ? U.uAsp.value : 1), dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], t = this.taper ? i / (k - 1) : 1, w = this.taper ? t : Math.min(1, i / 4 + .4);
        for (let s = 0; s < 2; s++) { const o = i * 2 + s; const u = o * 3, v = o * 4, P = this.P, D = this.D, S = this.S; P[u] = p[i * 3]; P[u + 1] = p[i * 3 + 1]; P[u + 2] = p[i * 3 + 2]; D[u] = dx; D[u + 1] = dy; D[u + 2] = dz; S[v] = s ? 1 : -1; S[v + 1] = S[v + 2] = t; S[v + 3] = w; }
      }
      this.g.attributes.position.needsUpdate = this.g.attributes.aDir.needsUpdate = this.g.attributes.aSide.needsUpdate = true; this.g.setDrawRange(0, (k - 1) * 6);
    }
  };

  /* ---------- Lights ---------- */
  G.addLight = (p, c, r, o = {}) => { const l = { p, c, r, k: 1, v: 0, ...o }; G.lights.push(l); return l; };
  G.dropLight = l => { const i = G.lights.indexOf(l); if (i >= 0) G.lights.splice(i, 1); };
  G.flash = (p, c, r = 12, t = .5) => G.addLight(p.clone(), c, r, { t, t0: t, v: 1, flash: 1 });
  function pickLights(cam, dt) {
    const L = G.lights, c = cam.position; let e = { v: 0 };
    for (let i = L.length - 1; i >= 0; i--) { const l = L[i]; if (l.flash) { l.t -= dt; if (l.t <= 0) { L.splice(i, 1); continue; } l.k = (l.t / l.t0) ** 2; } const d = Math.hypot(l.p.x - c.x, l.p.y - c.y, l.p.z - c.z); l.s = l.k <= .01 || d > 70 + l.r ? 0 : l.k * l.r * (l.pri || 1) / (d + 4) * M.clamp((75 - d) / 20); if (l.gate && l.s) { G.mask(l.p, e); l.s *= e.v; l.gk = e.v; } else l.gk = 1; }
    const top = L.filter(l => l.s > 0).sort((a, b) => b.s - a.s).slice(0, G.Q.lights); const P = U.uLP.value, C = U.uLC.value; U.uLn.value = top.length;
    for (const l of L) l.v = top.includes(l) ? Math.min(1, l.v + dt * 5) : 0;
    top.forEach((l, i) => { const f = l.k * l.v * l.gk * (l.fl ? .86 + .14 * Math.sin(U.uTime.value * 9 + l.fl * 7) : 1); P[i].set(l.p.x, l.p.y, l.p.z, l.r); C[i].copy(l.c).multiplyScalar(f); });
  }

  /* ---------- Restored circles ---------- */
  G.circles = [];
  G.addCircle = (p, r = 0, target = 30, speed = 14, o = {}) => { const c = { p: p.clone(), r, target, speed, e: 1, ...o }; G.circles.push(c); return c; };
  G.mask = (p, out) => { let m = 0; for (const c of G.circles) { const d = Math.hypot(p.x - c.p.x, p.y - c.p.y, p.z - c.p.z) - c.r; m = Math.max(m, M.ss(.7, -1.7, d)); } if (out) out.v = m; return m; };
  function circles(dt) {
    const L = G.circles; for (let i = L.length - 1; i >= 0; i--) { const c = L[i]; const go = c.target - c.r; c.r += M.clamp(go, -c.speed * dt, c.speed * dt); c.e = M.damp(c.e, Math.abs(go) > .2 ? 1 : c.rest ?? .16, 2.5, dt); if (c.life !== undefined && (c.life -= dt) < 0) { c.target = 0; if (c.r < .1) L.splice(i, 1); } }
    const by = L.slice().sort((a, b) => b.r - a.r).slice(0, NR); U.uRn.value = by.length; by.forEach((c, i) => { U.uRs.value[i].set(c.p.x, c.p.y, c.p.z, c.r); U.uRe.value[i] = c.e * (c.r > .2 ? 1 : 0); });
  }

  /* ---------- Frame ---------- */
  let R, rt = {}, tri, fsScene, fsCam, mats, W = 1, H = 1, shCam, shMat, shMatI, shRT, timer, tExt;
  const fs = (m, target) => { tri.material = m; R.setRenderTarget(target); R.render(fsScene, fsCam); };
  G.init = canvas => {
    R = G.R = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    R.debug.onShaderError = (gl, p, v, f) => { const s = gl.getShaderSource(f) || ''; if (/uSteps|uDir|uProj/.test(s)) noMist = true; console.error('A shader was refused: ' + (gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p))); };
    R.autoClear = false; R.outputColorSpace = T.LinearSRGBColorSpace; R.toneMapping = T.NoToneMapping; R.info.autoReset = false;
    const gl = R.getContext(); tExt = SQ.isTouch() ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2'); // on phones this clock is often wrong, so there only the frames she sees count
    const dbg = gl.getExtension('WEBGL_debug_renderer_info'); G.card = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    U.tNoise.value = makeNoise(); U.tN3.value = makeNoise3();
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const at = new T.CanvasTexture(cv); at.anisotropy = 4; at.generateMipmaps = true; at.minFilter = T.LinearMipmapLinearFilter; U.tAtlas.value = at; G.redrawAtlas();
    tri = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); tri.frustumCulled = false; fsScene = new T.Scene(); fsScene.add(tri); fsCam = new T.Camera(); fsScene.matrixWorldAutoUpdate = false;
    const pass = (f, extra, common) => new T.ShaderMaterial({ vertexShader: S.fsV, fragmentShader: f, uniforms: common === 0 ? extra : uni(extra), depthTest: false, depthWrite: false });
    mats = G.mats = {
      fog: pass(S.fogF, { uSteps: { value: 20 }, uLv: { value: 4 } }), blur: pass(S.blurF, { tSrc: { value: null }, uDir: { value: new T.Vector2() } }), ao: pass(S.aoF, { uPx: { value: new T.Vector2() }, uProj: { value: 1 } }),
      comb: pass(S.combF, { tScene: { value: null }, tFog: { value: null }, tAO: { value: null }, uFpx: { value: new T.Vector2() }, uAOk: { value: 0 }, uVol: { value: 1 } }),
      down: pass(S.downF, { tSrc: { value: null }, uPx: { value: new T.Vector2() }, uFirst: { value: 0 } }, 0), up: pass(S.upF, { tSrc: { value: null }, uPx: { value: new T.Vector2() }, uK: { value: 1 } }, 0),
      deep: pass(S.depth + ' varying vec2 vUv; void main(){ gl_FragColor=vec4(vec3(clamp(lin(texture2D(tDepth,vUv).r)/60.,0.,1.)),1.); }', {}),
      final: pass(S.finalF, { tHdr: { value: null }, tBloom: { value: null }, uPx: { value: new T.Vector2() }, uBloom: { value: .9 }, uExp: { value: 1 }, uSat: { value: 1.05 }, uVig: { value: .45 }, uFocus: { value: 0 }, uPage: { value: 0 }, uHurt: { value: 0 }, uCA: { value: 0 }, uSharp: { value: .2 }, uFx: { value: 0 }, uLift: { value: v3() }, uGain: { value: v3(1, 1, 1) }, uPageC: { value: v3(.90, .84, .70) } })
    };
    mats.up.blending = T.AdditiveBlending; mats.up.transparent = true; mats.final.uniforms.uTime = U.uTime;
    shCam = new T.OrthographicCamera(-40, 40, 40, -40, 1, 190); shCam.layers.set(1); shMat = new T.ShaderMaterial({ vertexShader: S.depthV, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 3 }); shMatI = shMat.clone();
    G.fxScene = new T.Scene(); G.fxScene.add(makeParts(), makeAir());
  };
  const RT = (w, h, o = {}) => new T.WebGLRenderTarget(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), { type: HF, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });
  G.warm = () => { for (const m of Object.values(mats)) { tri.material = m; R.compile(fsScene, fsCam); } };
  G.resize = () => {
    if (!R) return; G.cw = innerWidth; G.ch = innerHeight; const Q = G.Q, cw = Math.max(1, innerWidth), ch = Math.max(1, innerHeight), dpr = Math.min(devicePixelRatio || 1, G.tier ? 2 : 1.5); R.setPixelRatio(dpr); R.setSize(cw, ch, false);
    const full = cw * ch * dpr * dpr, k = Math.min(1, Math.sqrt(Q.mp * 1e6 / full)) * G.scale; W = Math.round(cw * dpr * k); H = Math.round(ch * dpr * k); G.w = W; G.h = H;
    for (const t of Object.values(rt)) (Array.isArray(t) ? t : [t]).forEach(x => { x.depthTexture?.dispose(); x.dispose(); }); rt = {}; if (mats) mats.comb.uniforms.tFog.value = mats.comb.uniforms.tAO.value = null;
    const dt = new T.DepthTexture(W, H, T.UnsignedIntType); dt.minFilter = dt.magFilter = T.NearestFilter; rt.scene = RT(W, H, { samples: Q.msaa, depthBuffer: true, depthTexture: dt }); rt.hdr = RT(W, H); U.tDepth.value = dt; U.uRes.value.set(W, H); U.uAsp.value = cw / ch;
    if (Q.vol) { const fw = W / Q.vol, fh = H / Q.vol; rt.fogA = RT(fw, fh); rt.fogB = RT(fw, fh); if (Q.ao) rt.ao = RT(fw, fh, { type: T.UnsignedByteType }); }
    rt.mip = []; let mw = W / 2, mh = H / 2; for (let i = 0; i < Q.mips && (!i || mw > 4 && mh > 4); i++) { rt.mip.push(RT(mw, mh)); mw /= 2; mh /= 2; }
  };
  function shadowMap() {
    const n = G.Q.shadow; if (shRT && shRT.width === n) return; if (shRT) { shRT.depthTexture.dispose(); shRT.dispose(); }
    const d = new T.DepthTexture(n, n, T.UnsignedIntType); d.minFilter = d.magFilter = T.LinearFilter; d.compareFunction = T.LessEqualCompare; shRT = new T.WebGLRenderTarget(n, n, { depthTexture: d, depthBuffer: true, generateMipmaps: false }); U.tShadow.value = d; U.uShB.value = 1 / n; U.uShS.value = G.Q.soft; G.shDirty = true;
  }
  const bias = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), tv = v3();
  function drawShadow(scene, focus, R0) {
    const d = U.uSunDir.value, n = G.Q.shadow, tx = 2 * R0 / n; shCam.left = shCam.bottom = -R0; shCam.right = shCam.top = R0; shCam.updateProjectionMatrix();
    const u = U.uCkU.value, v = U.uCkV.value, a = Math.round(focus.dot(u) / tx) * tx, b = Math.round(focus.dot(v) / tx) * tx, c = focus.dot(d); // snap to texels so edges do not shimmer
    tv.copy(u).multiplyScalar(a).addScaledVector(v, b).addScaledVector(d, c); shCam.position.copy(tv).addScaledVector(d, 95); shCam.up.copy(v); shCam.lookAt(tv); shCam.updateMatrixWorld(); shCam.matrixWorldInverse.copy(shCam.matrixWorld).invert();
    U.uShM.value.copy(bias).multiply(shCam.projectionMatrix).multiply(shCam.matrixWorldInverse);
    const keep = U.tShadow.value; U.tShadow.value = null; R.setRenderTarget(shRT); R.clear(); scene.overrideMaterial = shMat; shCam.layers.set(1); R.render(scene, shCam); scene.overrideMaterial = shMatI; shCam.layers.set(2); R.render(scene, shCam); scene.overrideMaterial = null; U.tShadow.value = keep;
  }
  G.setSun = (dir, col, ck, cks) => { const d = U.uSunDir.value.copy(dir).normalize(); U.uSunCol.value.copy(col); const u = U.uCkU.value.set(0, 1, 0).cross(d); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize(); U.uCkV.value.copy(d).cross(u).normalize(); U.uCk.value = ck; U.uCkS.value = cks; };

  const PV = new T.Matrix4();
  G.render = (scene, cam, dt, focus, shR = 44) => {
    if (noMist && G.Q.vol) { plain = Math.max(plain, 2); G.Q = fit(G.tier); G.resize(); } // the mist was only asked for now, and this chip refused it
    const Q = G.Q, gl = R.getContext(); G.frame++; R.info.reset(); circles(dt); pickLights(cam, dt); G.parts.flush();
    let q = null; if (tExt && !timer && G.frame % 4 === 0) { q = timer = gl.createQuery(); gl.beginQuery(tExt.TIME_ELAPSED_EXT, q); }
    shadowMap(); if (G.shDirty || G.frame % Q.shEvery === 0) { drawShadow(scene, focus || cam.position, shR); G.shDirty = false; }
    R.setRenderTarget(rt.scene); R.setClearColor(0, 1); R.clear(); R.render(scene, cam);
    PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); U.uIVP.value.copy(PV); U.uCam.value.copy(cam.position); U.uNF.value.set(cam.near, cam.far); U.uFr.value = G.frame % 64;
    const mt = mats, cb = mt.comb.uniforms;
    if (Q.vol) {
      mt.fog.uniforms.uSteps.value = Q.steps; mt.fog.uniforms.uLv.value = Math.min(Q.lv, U.uLn.value); fs(mt.fog, rt.fogA); const b = mt.blur.uniforms, k = Q.blur;
      b.tSrc.value = rt.fogA.texture; b.uDir.value.set(k / rt.fogA.width, 0); fs(mt.blur, rt.fogB); b.tSrc.value = rt.fogB.texture; b.uDir.value.set(0, k / rt.fogA.height); fs(mt.blur, rt.fogA);
      if (Q.ao) { mt.ao.uniforms.uPx.value.set(1 / rt.ao.width, 1 / rt.ao.height); mt.ao.uniforms.uProj.value = cam.projectionMatrix.elements[5] * .5; fs(mt.ao, rt.ao); }
      cb.tFog.value = rt.fogA.texture; cb.uFpx.value.set(1 / rt.fogA.width, 1 / rt.fogA.height); cb.tAO.value = rt.ao?.texture || null;
    }
    cb.uVol.value = Q.vol ? 1 : 0; cb.uAOk.value = Q.ao; cb.tScene.value = rt.scene.texture; fs(mt.comb, rt.hdr);
    R.setRenderTarget(rt.hdr); R.render(G.fxScene, cam);
    const d = mt.down.uniforms, up = mt.up.uniforms, L = rt.mip; let src = rt.hdr; for (let i = 0; i < L.length; i++) { d.tSrc.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; fs(mt.down, L[i]); src = L[i]; }
    for (let i = L.length - 1; i > 0; i--) { up.tSrc.value = L[i].texture; up.uPx.value.set(1 / L[i].width, 1 / L[i].height); up.uK.value = .86; fs(mt.up, L[i - 1]); }
    const f = mt.final.uniforms; f.tHdr.value = rt.hdr.texture; f.tBloom.value = L[0].texture; f.uPx.value.set(1 / W, 1 / H); f.uCA.value = Q.ca; f.uSharp.value = Q.sharp; f.uFx.value = Q.msaa ? 0 : 1; fs(mt.final, null);
    if (probe && !--probe && Q.msaa && Q.vol) plumb();
    if (q) gl.endQuery(tExt.TIME_ELAPSED_EXT);
    if (timer && !q) { if (gl.getQueryParameter(timer, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(tExt.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(timer, gl.QUERY_RESULT) / 1e6; if (ms > 0 && ms < 500) G.gpu = G.gpu ? M.lerp(G.gpu, ms, .25) : ms; } gl.deleteQuery(timer); timer = null; } }
  };
  // A small picture of what is on screen, for the story page.
  G.snap = (w = 680, h = 425) => { const s = R.domElement, c = document.createElement('canvas'); c.width = w; c.height = h; const k = Math.max(w / s.width, h / s.height), sw = w / k, sh = h / k; c.getContext('2d').drawImage(s, (s.width - sw) / 2, (s.height - sh) / 2, sw, sh, 0, 0, w, h); return c.toDataURL('image/jpeg', .8); };

  // The game checks its own first picture: every surface it draws on is complete, the mist was accepted, and the world really arrived in it.
  // A phone that cannot do it the proper way is given plainer ways until it works, instead of a black or an empty screen.
  let eye, proved = false; const fits = t => { const gl = R.getContext(); R.setRenderTarget(t); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; R.setRenderTarget(null); return ok || gl.isContextLost(); };
  const whole = () => {
    if (!fits(rt.scene) || !fits(rt.hdr) || G.Q.vol && noMist) return false; eye = eye || RT(16, 16, { type: T.UnsignedByteType }); const d = mats.down.uniforms, px = new Uint8Array(1024); d.tSrc.value = rt.scene.texture; d.uPx.value.set(1 / W, 1 / H); d.uFirst.value = 0; fs(mats.down, eye); R.readRenderTargetPixels(eye, 0, 0, 16, 16, px); R.setRenderTarget(null);
    let n = 0; for (let i = 0; i < 1024; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 4) n++; return n > 100 && (!G.Q.vol || deep()) || R.getContext().isContextLost();
  };
  // Does the picture still know how far away everything is? The mist needs that, and a chip may lose it while it smooths the edges. Then everything would drown in fog.
  let sure = false, probe = 0, flat = 0; const deep = () => { eye = eye || RT(16, 16, { type: T.UnsignedByteType }); const px = new Uint8Array(1024); fs(mats.deep, eye); R.readRenderTargetPixels(eye, 0, 0, 16, 16, px); R.setRenderTarget(null); let lo = 255, hi = 0; for (let i = 0; i < 1024; i += 4) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); } return hi - lo > 4 || R.getContext().isContextLost(); };
  const plumb = () => { if (deep()) { sure = true; flat = 0; } else if (++flat < 3) probe = 15; else { plain = Math.max(plain, 1); G.Q = fit(G.tier); G.resize(); } }; // three looks, because one empty view proves nothing
  G.prove = draw => { const set = n => { plain = n; HF = n > 2 ? T.UnsignedByteType : T.HalfFloatType; G.Q = fit(G.tier); G.resize(); draw(); }; proved = true; draw(); if (whole()) { sure = G.Q.msaa > 0; return; } for (const n of [1, 2, 3]) { set(n); if (whole()) return; } set(0); }; // nothing helped, so the checking itself must have gone wrong
  G.plain = () => plain;

  /* ---------- Quality ---------- */
  // plain: what has to be left out on this device. 1: smoothed edges. 2: the drifting mist too. 3: colours brighter than white too.
  const fit = t => plain ? { ...G.TIERS[t], msaa: 0, ...(plain > 1 ? { vol: 0, ao: 0 } : {}) } : G.TIERS[t];
  G.TIERS = [
    { name: 'LOW', mp: .62, msaa: 0, shadow: 1024, soft: 0, shEvery: 2, vol: 0, steps: 0, lv: 0, blur: 1, lights: 5, mips: 4, grass: .3, parts: .45, ao: 0, ca: 0, sharp: .3, view: 62 },
    { name: 'MED', mp: 1.25, msaa: 2, shadow: 1536, soft: 1.4, shEvery: 1, vol: 4, steps: 12, lv: 3, blur: 1.1, lights: 7, mips: 5, grass: .6, parts: .75, ao: 0, ca: 0, sharp: .22, view: 95 },
    { name: 'HIGH', mp: 2.4, msaa: 4, shadow: 2048, soft: 1.8, shEvery: 1, vol: 2, steps: 20, lv: 5, blur: 1.25, lights: 10, mips: 6, grass: 1, parts: 1, ao: .8, ca: 0, sharp: .15, view: 150 },
    { name: 'ULTRA', mp: 5.5, msaa: 4, shadow: 4096, soft: 2.4, shEvery: 1, vol: 2, steps: 38, lv: 8, blur: 1, lights: 12, mips: 6, grass: 1.7, parts: 1.5, ao: 1, ca: .006, sharp: .1, view: 260 }
  ];
  G.Q = G.TIERS[2];
  const LADDER = [[0, .68], [0, .84], [0, 1], [1, .8], [1, 1], [2, .78], [2, 1], [3, .8], [3, 1]];
  // From each step, the next one down that really draws less, by about a quarter to a third. LESS is for a computer whose graphics card has time to spare: there only a whole level can make a difference, never the size of the picture.
  const DOWN = [0, 0, 1, 1, 3, 3, 5, 5, 7], LESS = [0, 1, 2, 2, 2, 4, 4, 6, 6], mean = L => L.reduce((a, b) => a + b, 0) / L.length, COST = LADDER.map(([t, k]) => .4 + [1.6, 2.6, 4.6, 7.2][t] * k * k); // COST: how much work the graphics card has at each step, as measured
  let step = 6, wait = 2, good = 0, bad = 0, top = 8, since = 0, climbed = false, from = 6, fell = false, shut = [], tries = []; // since: whole seconds at this step. from: where the last way down began. shut: until when a step is left alone. tries: how often in a row it failed as soon as it was tried
  let mem = [], last = [], slow = [], floor = 99, clock = 0, sumT = 0, sumN = 0; // mem: how long a frame took at a step she was taken down from. slow: only the slow seconds, because the good ones just before them would hide how bad it is. floor: the fastest she has ever been
  let hold = 0, vain = null, testT = 0, testW = 60, look = null, lookT = 0, lookW = 20, kept = 0; // hold: the pace she is kept at because going down does not help. vain: when that was last seen. look: a step tried out for a few seconds
  const keep = m => { if (m < 21) { hold = 0; vain = null; return; } if (Math.abs(m / kept - 1) > .12) testW = 60; hold = kept = m; vain = { m, t: clock }; testT = clock + testW; };
  let held = -1, tryT = 0; const trying = s => { if (s > held) { tryT = 12; SQ.save.trying(s); } else if (tryT > 0) { tryT = 0; SQ.save.trying(); } };
  G.trial = () => { held = -1; trying(G.auto ? step : [2, 4, 6, 8][G.tier]); }; // a new book asks more of the device, so its first seconds count as a trial too
  document.addEventListener('visibilitychange', () => { if (!document.hidden && tryT > 0) SQ.save.trying(G.auto ? step : [2, 4, 6, 8][G.tier]); });
  G.setTier = (t, scale = 1) => { const ch = t !== G.tier || !rt.scene; if (!ch && Math.abs(scale - G.scale) < .01) return; G.tier = t; G.scale = scale; G.Q = fit(t); U.uQ.value = t; U.uShS.value = G.Q.soft; G.resize(); if (proved && G.Q.msaa && !fits(rt.scene)) { plain = 1; G.Q = fit(t); G.resize(); } else if (proved && ch && G.Q.msaa && G.Q.vol && !sure) { probe = 3; flat = 0; } if (ch) for (const f of G.onTier) f(G.Q); };
  G.setMode = m => {
    G.auto = m === 'AUTO'; G.mode = m; held = -1; if (!G.auto) { const t = G.TIERS.findIndex(t => t.name === m); trying([2, 4, 6, 8][t]); return G.setTier(t, 1); }
    const c = G.card.toLowerCase(), rough = SQ.save.rough; phone = SQ.isTouch(); top = Math.min(SQ.save.lid, rough > 1 ? 2 : phone ? rough ? 4 : 6 : rough ? 6 : LADDER.length - 1); /* phones stop at High: Ultra needs more memory than some of them have. After a crash, stop lower still */ step = Math.min(top, rough > 1 ? 0 : rough ? 1 : phone ? 3 : /nvidia|geforce|radeon rx|radeon\(tm\) rx|apple m[1-9]|arc\(tm\) [ab]\d/.test(c) ? 6 : /swiftshader|llvmpipe|basic render/.test(c) ? 0 : 4); wait = 2.5; good = bad = fast = since = hold = kept = clock = sumT = sumN = testT = lookT = 0; shut = []; tries = []; climbed = fell = false; vain = look = null; lookW = 20; testW = 60; mem = []; last = []; slow = []; floor = 99; trying(step); G.setTier(...LADDER[step]);
  };
  const go = s => { step = M.clamp(s, 0, LADDER.length - 1); trying(step); G.setTier(...LADDER[step]); wait = 1.6; good = bad = since = 0; last = []; slow = []; };
  // Called once per real frame. Whole seconds are judged by their average, never single frames, because on a fast screen those always wobble.
  G.adapt = dt => {
    if (document.hidden) return; if (tryT > 0 && (tryT -= dt) <= 0) { held = G.auto ? step : 8; SQ.save.trying(); }
    if (dt > .4) { sumT = sumN = 0; if (++crawl > 3 && G.auto && step) { go(0); crawl = 0; for (let s = 3; s < 9; s++) shut[s] = clock + 45; } return; } crawl = 0; /* one long pause means nothing, but several in a row is a device that cannot keep up at all */ G.ms = M.lerp(G.ms, dt * 1000, .06); G.fps = 1000 / G.ms; if (!G.auto) return;
    clock += dt; if ((wait -= dt) > 0) return; // the moment after a change says nothing
    if (dt < .011 || dt < .045 && Math.abs(dt * 60 - Math.round(dt * 60)) > .25) fast = Math.min(200, fast + 1); /* only a fast screen shows frames that are not a multiple of a sixtieth */ sumT += dt; sumN++; if (sumT >= 1) { const a = sumT / sumN * 1000; sumT = sumN = 0; judge(a); }
  };
  // a: how long a frame took in the last second, in milliseconds. Medium looks so much better than Low that 47 frames a second is good enough for it. High and Ultra have to stay above 51, or as fast as this screen has ever been.
  function judge(a) {
    const gpu = phone ? 0 : G.gpu, idle = gpu > 0 && gpu < 7; since++; last.push(a); if (last.length > 5) last.shift(); const m = mean(last);
    if (look) { // four seconds at most, and less when the answer is clear
      const p = look, up = step > p.s; if (since < 2 || since < 4 && (up ? a < p.m * 1.3 : a > p.m * .7)) return; look = null;
      if (up && m < p.m * 1.13) { lookW = 20; keep(m); } else if (up) { go(p.s); lookW = Math.min(900, lookW * 4); lookT = clock + lookW; } /* the nicer picture costs too much: back at once */ else { testW = Math.min(900, testW * 2); if (m > p.m * .86) { go(p.s); keep(p.m); } else { hold = 0; vain = null; } } return;
    }
    if (last.length > 2) { floor = Math.min(floor, mean(last.slice(-3))); if (hold && (m < 21 || m < vain.m * .88)) { hold = 0; vain = null; } /* faster than what she was kept at: something has changed, so everything is judged afresh */ if (since > 30) { tries[step] = 0; if (step > 2) lookW = 20; } }
    // She has been taken down. Did that help at all? If not, something else sets the pace: a battery saver, a busy computer, a slow processor. Then the nicer picture costs nothing, so she gets it back.
    if (fell && since > 3 && (!step || idle && LADDER[step][0] < LADDER[from][0])) { fell = false; if (!(gpu > 12)) for (let s = 8; s > step; s--) if (mem[s] && clock - mem[s].t < 60 && m > mem[s].m * .88) { go(Math.min(s, idle ? 6 : 4)); keep(Math.max(m, mem[s].m)); return; } }
    if (hold && clock > testT && since > 5) { look = { s: step, m }; return go(idle ? LESS[step] : DOWN[DOWN[step]]); } // is that still so? Asked again now and then, less and less often
    const lim = hold ? hold * 1.18 : step > 4 ? Math.max(19.5, Math.min(22.5, floor * 1.08)) : 21.5; if (a > lim) { bad += a > lim * 1.5 ? 2 : 1; slow.push(a); } else if (!(bad = Math.max(0, bad - 1))) slow = []; if (bad >= (climbed && since < 15 ? 3 : idle ? 8 : 4)) return slower(mean(slow), lim, idle);
    // room: how sure it is that one step up would do no harm. A screen of 48 or 50, or a processor that never gets past 50, must not keep her on Low, so there a step up is tried more slowly.
    const calm = a <= 17.6, even = a <= 21.5; let room = 0; if (hold) room = step < 4 && a < hold * 1.06 ? .6 : 0; else if (gpu) room = gpu * COST[step + 1] / COST[step] > (step < 4 ? 20.5 : 12.8) ? 0 : calm ? 1 : even && a < floor * 1.08 ? .6 : even && step < 4 ? .35 : 0; else if (step > 3) room = (phone && fast > 99 ? a < 13.5 : calm || !phone && even && a < floor * 1.04) ? 1 : 0; /* a fast phone screen shows how much room there really is, so High is only tried with plenty of it */ else room = calm ? 1 : even ? .35 : 0;
    good = room ? good + room : Math.max(0, good - 2); if (good >= (gpu ? 4 : 7) && step < top && clock > (shut[step + 1] || 0) && !(hold && step > 3)) { go(step + 1); climbed = true; fell = false; return; }
    // On a low step and still slow. The nicer steps may have been timed in the middle of a slow patch, so have a short look at Medium now and then, less and less often.
    const s = Math.min(top, idle ? 4 : 3); if (step < Math.min(s, 3) && !even && !hold && since > 5 && clock > lookT && !(gpu > 12)) { look = { s: step, m }; go(s); }
  }
  function slower(m, lim, idle) {
    if (climbed && since < 15) { tries[step] = (tries[step] || 0) + 1; shut[step] = clock + 45 * 2 ** Math.min(4, tries[step]); climbed = false; return go(step - 1); } /* a step that fails as soon as it is tried is left alone longer and longer, and it was fine one step down */ climbed = false;
    if (vain && clock - vain.t < 600 && Math.abs(m / vain.m - 1) < .1) { const s = Math.min(step, idle ? 6 : 4); if (s < step) go(s); keep(m); bad = 0; return; } // the same pace as when going down did not help
    hold = 0; mem[step] = { m, t: clock }; let s = step; if (idle) s = LESS[s]; else for (let n = m > lim * 2 ? 3 : m > lim * 1.5 ? 2 : 1; n--;) s = DOWN[s]; if (s === step) { bad = 0; return; } if (!fell) from = step; fell = true; shut[step] = clock + 45; lookT = clock + lookW; go(s);
  }
  G.label = () => G.auto ? `Auto is on ${G.TIERS[G.tier].name}` : '';

  // Development only: save a picture through the local server.
  G.shot = name => new Promise(ok => R.domElement.toBlob(b => fetch('__shot/' + name + '.jpg', { method: 'POST', body: b }).then(r => ok(r.status), () => ok(0)), 'image/jpeg', .9));
})();
