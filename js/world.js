/* Starquill world builder: islands, sea, sky, scenery, things to stand on, things to collect, small animals. */
'use strict';
(() => {
  const T = THREE, M = SQ.M, G = SQ.gfx, N = SQ.noise, P = SQ.P, Kit = SQ.Kit, D = SQ.props, U = G.U, TAU = M.TAU, SP = G.SP;
  const o3 = new T.Object3D(), c3 = new T.Color(), tv = new T.Vector3(), STEP = 1.1;
  const smax = (a, b, w) => { const k = M.clamp(.5 + .5 * (a - b) / w); return M.lerp(b, a, k) + w * k * (1 - k); };

  // A flock of one kind of small animal, drawn in a single call.
  const Flock = SQ.Flock = class {
    constructor(w, kind, max, fly) { this.w = w; this.fly = fly; this.max = max; this.a = []; this.kind = kind; const m = G.ink({ force: true, double: fly, def: fly ? ['FLAP'] : [], flap: kind === 'fish' ? 7 : kind === 'bird' ? 13 : kind === 'brass' ? 26 : 11 }); this.im = new T.InstancedMesh(SQ.critter(kind), m, max); this.im.count = 0; this.im.frustumCulled = false; if (!fly) this.im.layers.enable(2); w.scene.add(this.im); }
    add(x, y, z, pop) { const R = Math.random; if (this.a.length >= this.max) return; this.a.push({ x, y, z, hx: x, hy: y, hz: z, tx: x, ty: y, tz: z, yaw: R() * TAU, t: R() * 2, hop: R(), s: .85 + R() * .4, pop: pop ? 0 : 1, v: .7 + R() * .8, vy: pop ? 5 : 0, up: pop ? .1 : 0 }); }
    update(dt, pl) {
      const W = this.w, R = Math.random; let i = 0;
      for (const c of this.a) {
        c.t -= dt; c.pop = Math.min(1, c.pop + dt * 2.6); const near = pl && Math.hypot(pl.x - c.x, pl.z - c.z) < (this.fly ? 1.8 : 2.2);
        if (this.fly) {
          if (c.t < 0 || near) { c.t = 1.5 + R() * 3; const a = R() * TAU, r = 1.5 + R() * 6; c.tx = c.hx + Math.cos(a) * r; c.tz = c.hz + Math.sin(a) * r; c.ty = c.hy + (R() - .3) * 2.4; }
          const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz) || 1; c.yaw = M.dampAng(c.yaw, Math.atan2(dx, dz), 2.4, dt); const v = Math.min(d, 1.4 * c.v + (near ? 2 : 0)); c.x += Math.sin(c.yaw) * v * dt; c.z += Math.cos(c.yaw) * v * dt; c.y = M.damp(c.y, c.ty, .9, dt) + Math.sin(U.uTime.value * 3 + c.hop * 20) * .006; o3.position.set(c.x, c.y, c.z); o3.rotation.set(0, c.yaw, 0);
        } else {
          if (c.t < 0) { c.t = c.mv ? .8 + R() * 2.4 : .8 + R() * 1.6; c.mv = !c.mv; if (c.mv) { const a = R() * TAU, r = 1 + R() * 4; c.tx = c.hx + Math.cos(a) * r; c.tz = c.hz + Math.sin(a) * r; } } if (near && pl) { c.look = 1; c.mv = false; } else c.look = 0;
          if (c.look) c.yaw = M.dampAng(c.yaw, Math.atan2(pl.x - c.x, pl.z - c.z), 6, dt); const sp = c.mv ? 1.5 * c.v : 0; if (sp) { const dx = c.tx - c.x, dz = c.tz - c.z; if (Math.hypot(dx, dz) < .3) c.mv = false; c.yaw = M.dampAng(c.yaw, Math.atan2(dx, dz), 7, dt); const nx = c.x + Math.sin(c.yaw) * sp * dt, nz = c.z + Math.cos(c.yaw) * sp * dt, h = W.ground(nx, nz); if (h > c.hy - 1.2 && h < c.hy + 1.4) { c.x = nx; c.z = nz; } else c.mv = false; c.hop += dt * 3.4; }
          let g = W.ground(c.x, c.z); if (c.up > 0) { c.vy -= 14 * dt; c.up += c.vy * dt; if (c.up <= 0) c.up = 0; } const hp = sp || c.look ? Math.abs(Math.sin(c.hop * Math.PI)) : 0; if (c.look) c.hop += dt * 2; o3.position.set(c.x, Math.max(g, c.hy - 1.2) + hp * .22 * (c.look ? .6 : 1) + c.up, c.z); o3.rotation.set(sp ? -.25 * Math.cos(c.hop * Math.PI) : 0, c.yaw, 0);
        }
        const s = c.s * (this.fly ? 1.5 : 1.35) * M.easeBack(c.pop); o3.scale.set(s, s, s); o3.updateMatrix(); this.im.setMatrixAt(i++, o3.matrix);
      }
      this.im.count = i; this.im.instanceMatrix.needsUpdate = true;
    }
  };

  SQ.World = class {
    constructor(def) {
      this.def = def; this.scene = new T.Scene(); this.fx = new T.Group(); this.r = SQ.rng(def.seed); this.t = 0;
      for (const k of ['solids', 'pads', 'lifts', 'movers', 'lanterns', 'gates', 'stars', 'letters', 'ticks', 'halo', 'flora', 'clear', 'flocks', 'emit']) this[k] = [];
      this.m = { prop: G.ink(), leaf: G.ink({ def: ['LEAFY'] }), leaf2: G.ink({ def: ['LEAFY'], double: true }), card: G.ink({ def: ['LEAFY', 'CARD'], double: true }), flora: G.ink({ def: ['GROW', 'LEAFY'], double: true }), ground: G.ink({ def: ['TERRAIN'] }), on: G.ink({ force: true }) };
      this.nodes = Object.entries(def.lay).filter(([k]) => k !== 'extra').map(([k, v]) => ({ k, x: v[0], z: v[1], r: v[2], h: v[3], sq: v[4] ?? def.sq })); (def.lay.extra || []).forEach((v, i) => this.nodes.push({ k: 'x' + i, x: v[0], z: v[1], r: v[2], h: v[3], sq: v[4] ?? def.sq, ex: 1 })); this.n = Object.fromEntries(this.nodes.map(n => [n.k, n]));
      this.terrain(); this.seaSky(); this.keep(this.n.A.x, this.n.A.z, 4.2); this.keep(this.n.B.x, this.n.B.z, 4.2); this.keep(this.n.C.x, this.n.C.z, 3.6); this.keep(this.n.D.x, this.n.D.z, 11);
      const { A, B, C, D: Dn } = this.n; this.eAB = this.edge(A, B, 1.2); this.eBA = this.edge(B, A, 1.2); this.eBC = this.edge(B, C, 1.4); this.eCB = this.edge(C, B, 1.2); this.eCD = this.edge(C, Dn, 1.2); this.eDC = this.edge(Dn, C, 1.4);
      for (const e of [this.eAB, this.eBA, this.eBC, this.eCB, this.eCD, this.eDC]) this.keep(e.x, e.z, 3.4); this.start = { x: A.x - (B.x - A.x) * .16, z: A.z + A.r * .55 }; this.keep(this.start.x, this.start.z, 3);
      this.path = [[this.start.x, this.start.z, A.x, A.z], [A.x, A.z, this.eAB.x, this.eAB.z], [this.eBA.x, this.eBA.z, B.x, B.z], [B.x, B.z, this.eBC.x, this.eBC.z], [this.eCB.x, this.eCB.z, C.x, C.z], [C.x, C.z, this.eCD.x, this.eCD.z], [this.eDC.x, this.eDC.z, Dn.x, Dn.z]]; this.paint();
      this.lantern(A.x, A.z); this.lantern(B.x, B.z); this.lantern(C.x, C.z);
      def.dress(this); this.paintDone(); this.stuff();
      if (this.halo.length) this.fx.add(G.halos(this.halo)); this.quality(G.Q); this._q = Q => this.quality(Q); G.onTier.push(this._q);
    }
    dispose() {
      G.onTier.splice(G.onTier.indexOf(this._q), 1); const seen = new Set(); const kill = o => { o.traverse(m => { if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); } const mt = m.material; if (mt && !seen.has(mt) && mt !== G.haloMat) { seen.add(mt); mt.dispose(); } m.dispose?.(); }); }; kill(this.scene); kill(this.fx); this.hTex.dispose(); this.fx.removeFromParent(); G.lights.length = 0; G.circles.length = 0;
    }
    // Nothing tall may stand where a bridge, a climb or a flight of steps begins or ends.
    inView(p) { return [this.eAB, this.eBA, this.eBC, this.eCB, this.eCD, this.eDC].some(e => Math.hypot(p.x - e.x, p.z - e.z) < 8); }
    edge(a, b, inset = 0) { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l; let d = a.r * .4; while (d < a.r * 1.5 && this.ground(a.x + ux * (d + .25), a.z + uz * (d + .25)) > a.h - .95) d += .25; d -= inset; const x = a.x + ux * d, z = a.z + uz * d; return { x, z, y: this.ground(x, z), ux, uz, yaw: Math.atan2(ux, uz) }; }

    /* ----- Land ----- */
    raw(x, z) {
      const f = this.def.floor ?? -14; let h = f + N.fbm(x * .05, z * .05, 3) * 1.6; const sd = this.def.seed * .37;
      for (const n of this.nodes) {
        const dx = x - n.x, dz = z - n.z, rm = n.r * 1.7 + 6; if (dx * dx + dz * dz > rm * rm) continue; let d, R = n.r;
        if (n.sq) { d = Math.pow(Math.abs(dx) ** 7 + Math.abs(dz) ** 7, 1 / 7); } else { d = Math.hypot(dx, dz); R += (N.fbm(x * .085 + sd, z * .085, 3) - .5) * n.r * .62; }
        const t = R - d, u = -t; const hi = t > 0 ? n.h + (N.fbm(x * .11 + sd, z * .11 + 4, 3) - .5) * (this.def.bump ?? 1.5) * M.ss(1, 7, t) * M.ss(2.5, 7, Math.hypot(dx, dz)) - (1 - M.ss(0, 1.5, t)) * (n.sq ? 0 : .3) : n.h - (n.sq ? u * 9 : .3 + u * .7 + Math.pow(u, 1.55) * 1.7); h = n.sq ? Math.max(h, hi) : smax(h, hi, .9);
      }
      return h;
    }
    terrain() {
      const ns = this.nodes, pad = 24, x0 = Math.min(...ns.map(n => n.x - n.r)) - pad, x1 = Math.max(...ns.map(n => n.x + n.r)) + pad, z0 = Math.min(...ns.map(n => n.z - n.r)) - pad, z1 = Math.max(...ns.map(n => n.z + n.r)) + pad;
      const nx = this.nx = Math.ceil((x1 - x0) / STEP) + 1, nz = this.nz = Math.ceil((z1 - z0) / STEP) + 1; this.x0 = x0; this.z0 = z0; const h = this.h = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = this.raw(x0 + i * STEP, z0 + j * STEP);
      const hf = new Uint16Array(nx * nz); for (let i = 0; i < h.length; i++) hf[i] = T.DataUtils.toHalfFloat(h[i]); const t = this.hTex = new T.DataTexture(hf, nx, nz, T.RedFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; this.hRect = new T.Vector4(x0 + (nx - 1) * STEP / 2, z0 + (nz - 1) * STEP / 2, nx * STEP, nz * STEP);
    }
    ground(x, z) {
      const u = (x - this.x0) / STEP, v = (z - this.z0) / STEP, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.nz - 1) return -40; const f = u - i, g = v - j, o = j * this.nx + i, h = this.h, a = h[o], b = h[o + 1], c = h[o + this.nx], d = h[o + this.nx + 1]; return f + g < 1 ? a + f * (b - a) + g * (c - a) : d + (1 - f) * (c - d) + (1 - g) * (b - d);
    }
    normal(x, z) { const e = .8; return tv.set(this.ground(x - e, z) - this.ground(x + e, z), 2 * e, this.ground(x, z - e) - this.ground(x, z + e)).normalize(); }
    paint() { // remember how far each spot is from the trail, for colour and for keeping plants off it
      this.pathD = (x, z) => { let m = 99; for (const [ax, az, bx, bz] of this.path) { const vx = bx - ax, vz = bz - az, l = vx * vx + vz * vz || 1, t = M.clamp(((x - ax) * vx + (z - az) * vz) / l); m = Math.min(m, Math.hypot(x - ax - vx * t, z - az - vz * t)); } return m; };
    }
    paintDone() {
      const { nx, nz, h, x0, z0, def } = this, n = nx * nz, p = new Float32Array(n * 3), no = new Float32Array(n * 3), c = new Float32Array(n * 3), m = new Float32Array(n * 4), ix = [], L = def.land, rg = SQ.rgb, t0 = rg(L.top[0]), t1 = rg(L.top[1]), s0 = rg(L.side[0]), s1 = rg(L.side[1]), pc = rg(L.path), cut = def.floor !== undefined ? -99 : -13.2;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const o = j * nx + i, x = x0 + i * STEP, z = z0 + j * STEP, y = h[o], l = h[o - (i ? 1 : 0)], r = h[o + (i < nx - 1 ? 1 : 0)], a = h[o - (j ? nx : 0)], b = h[o + (j < nz - 1 ? nx : 0)]; tv.set(l - r, 2 * STEP, a - b).normalize(); p.set([x, y, z], o * 3); no.set([tv.x, tv.y, tv.z], o * 3);
        const f1 = N.fbm(x * .07, z * .07, 3), f2 = N.fbm(x * .33 + 7, z * .33, 2), rock = M.ss(.86, .6, tv.y), str = .5 + .5 * Math.sin(y * 1.5 + f2 * 5), pd = this.pathD(x, z), pk = M.ss(2.0, .9, pd + (f2 - .5) * 1.8) * (1 - rock) * (L.pathK ?? .85), q = M.clamp(f1 * 1.5 - .25 + (f2 - .5) * .5);
        for (let k = 0; k < 3; k++) { let v = M.lerp(t0[k], t1[k], q); v = M.lerp(v, pc[k], pk); v = M.lerp(v, M.lerp(s0[k], s1[k], str * .6 + f2 * .4), rock); c[o * 3 + k] = v * (.55 + .45 * M.ss(-9, 1, y)); } m[o * 4 + 2] = L.gl || 0;
      }
      for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; if (Math.max(h[a], h[b], h[d], h[e]) < cut) continue; ix.push(a, d, b, b, d, e); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(no, 3)); g.setAttribute('aCol', new T.BufferAttribute(c, 3)); g.setAttribute('aMat', new T.BufferAttribute(m, 4)); g.setIndex(new T.BufferAttribute(new Uint32Array(ix), 1)); const me = new T.Mesh(g, this.m.ground); me.layers.enable(1); this.scene.add(me);
    }
    seaSky() {
      const d = this.def, S = SQ.glsl, sk = d.sky; this.skyM = new T.ShaderMaterial({ vertexShader: S.skyV, fragmentShader: S.skyF, side: T.BackSide, depthWrite: false, uniforms: { ...U, uSkyF: { value: new T.Vector4(sk.star || 0, sk.aurora || 0, sk.cloud || 0, sk.ceil || 0) }, uSkyR: { value: 0 }, uRk: { value: sk.ridge || 0 }, uRkC: { value: G.col(sk.rc || '#0a1a24') }, uCloudC: { value: G.col(sk.cc || '#8090b0', sk.ck || 1) }, uMoonS: { value: sk.size || 0 } } });
      const s = new T.Mesh(new T.SphereGeometry(1, 40, 24), this.skyM); s.frustumCulled = false; s.renderOrder = 10; this.scene.add(s);
      if (d.sea) { this.seaM = new T.ShaderMaterial({ vertexShader: S.seaV, fragmentShader: S.seaF, uniforms: { ...U, uSea: { value: d.sea.k }, uSeaA: { value: G.col(d.sea.a) }, uSeaB: { value: G.col(d.sea.b) }, tHgt: { value: this.hTex }, uHgt: { value: this.hRect } } }); const g = new T.PlaneGeometry(620, 620, 124, 124); g.rotateX(-Math.PI / 2); const m = new T.Mesh(g, this.seaM); m.position.set(this.n.B.x, d.sea.y, (this.n.A.z + this.n.D.z) / 2); this.scene.add(m); }
    }
    // Set every shared light and fog value for this world.
    env() {
      const d = this.def, c = G.col, sk = d.sky; U.uSkyT.value.copy(c(...sk.t)); U.uSkyM.value.copy(c(...sk.m)); U.uSkyH.value.copy(c(...sk.h)); U.uMoonC.value.copy(c(...sk.moon)); U.uMoonD.value.set(...(sk.md || d.sun.dir)).normalize(); G.setSun(new T.Vector3(...d.sun.dir), c(...d.sun.c), d.cookie[0], d.cookie[1]);
      U.uAmbS.value.copy(c(...d.amb[0])); U.uAmbG.value.copy(c(...d.amb[1])); U.uRim.value.copy(c(...d.rim)); U.uPap.value.copy(c(...d.pap)); U.uEdge.value.copy(c(...d.edge)); U.uGnd.value = d.gnd; U.uFog.value.set(...d.fog); U.uFogC.value.copy(c(...d.fogC)); U.uBlC.value.copy(c(...d.blC)); U.uBl.value.set(...d.bl, 0); U.uWind.value = d.wind ?? 1;
      const a = G.air.material.uniforms, A = d.air; a.uAir.value = A.k; a.uAirC.value.copy(c(...A.c)); a.uAirD.value.copy(c(...A.d)); a.uAirS.value = A.s; a.uAirN.value = A.n ?? 1; const f = G.mats.final.uniforms, g = d.grade; f.uExp.value = g.exp; f.uSat.value = g.sat; f.uBloom.value = g.bloom; f.uVig.value = g.vig ?? .45; f.uGain.value.set(...g.gain); f.uLift.value.set(...g.lift); this.wake = 0; this.wakeTo = 0; G.fxScene.add(this.fx);
    }
    quality(Q) { for (const f of this.flora) f.im.count = Math.min(f.max, Math.round(f.base * Q.grass)); }

    /* ----- Placing things ----- */
    keep(x, z, r) { this.clear.push([x, z, r]); }
    free(x, z, r) { for (const c of this.clear) if (Math.hypot(x - c[0], z - c[1]) < c[2] + r) return false; return true; }
    spots(n, o = {}) { // o.on: island letters, lo and hi: how far out, r: own size, path: distance from the trail
      const r = this.r, out = [], ns = this.nodes.filter(k => o.on ? o.on.includes(k.k) || o.ex && k.ex : !o.no?.includes(k.k)), tot = ns.reduce((s, k) => s + k.r * k.r, 0), lo = o.lo ?? 0, hi = o.hi ?? .95, q = o.r ?? 1;
      for (let tries = n * 14; tries > 0 && out.length < n; tries--) { let pick = r() * tot, k = ns[0]; for (const e of ns) { pick -= e.r * e.r; if (pick <= 0) { k = e; break; } } const a = r() * TAU, d = k.r * Math.sqrt(M.lerp(lo * lo, hi * hi, r())), x = k.sq ? k.x + r.range(-hi, hi) * k.r : k.x + Math.cos(a) * d, z = k.sq ? k.z + r.range(-hi, hi) * k.r : k.z + Math.sin(a) * d; if (k.sq && Math.max(Math.abs(x - k.x), Math.abs(z - k.z)) < lo * k.r) continue; const y = this.ground(x, z); if (y < k.h - 1.1) continue; if (o.path && this.pathD(x, z) < o.path) continue; if (!this.free(x, z, q)) continue; if (o.hold !== false) this.keep(x, z, q * .8); out.push({ x, y, z, n: k }); }
      return out;
    }
    // Draw many copies of one shape. o: s [min, max] size, y lift, hit collision radius, top height to stand on, shadow, tint variety, tilt.
    inst(geo, list, o = {}) {
      if (!list.length) return null; if (list[0].n && !o.one) { const by = new Map(); for (const p of list) { if (!by.has(p.n)) by.set(p.n, []); by.get(p.n).push(p); } if (by.size > 1) { let f = null; for (const l of by.values()) f = this.inst(geo, l, o) || f; return f; } } // one batch per island, so far ones can be skipped
      const r = this.r, v = o.tint ?? .16, im = new T.InstancedMesh(geo, G.twin(o.m || this.m.prop, v ? 'c' : 'i'), list.length);
      list.forEach((p, i) => { const s = p.s ?? r.range(...(o.s || [.85, 1.2])); p.s = s; p.ry = p.ry ?? r() * TAU; o3.position.set(p.x, p.y + (o.y || 0), p.z); o3.rotation.set(p.rx ?? r.range(-1, 1) * (o.tilt || 0), p.ry, p.rz ?? r.range(-1, 1) * (o.tilt || 0)); o3.scale.set(s, s * (o.sy ? r.range(...o.sy) : 1), s); if (o.skip?.(p)) o3.scale.setScalar(1e-4); o3.updateMatrix(); im.setMatrixAt(i, o3.matrix); if (v) { const k = 1 + r.range(-v, v), w = r.range(-v, v) * .6; im.setColorAt(i, c3.setRGB(k + w, k, k - w)); } if (o.hit) this.solid({ x: p.x, z: p.z, r: o.hit * s, y0: p.y - 2, y1: p.y + (o.top ? o.top * s : 20) }); if (o.halo) for (const h of o.halo) this.halo.push([p.x + (h[0] * Math.cos(p.ry) + h[2] * Math.sin(p.ry)) * s, p.y + (o.y || 0) + h[1] * s, p.z + (h[2] * Math.cos(p.ry) - h[0] * Math.sin(p.ry)) * s, h[3] * s, h[4]]); if (o.light && i % (o.every || 1) === 0) G.addLight(new T.Vector3(p.x, p.y + o.light[0] * s, p.z), o.light[1], o.light[2], { gate: 1, fl: o.light[3] ? i + 1 : 0, pri: .5 }); });
      if (o.shadow !== false) im.layers.enable(2); if (list[0].n) (this.cull = this.cull || []).push({ im, n: list[0].n }); this.scene.add(im); return im;
    }
    // Ground cover that grows out of the ground as colour returns. One batch per island, so hidden ones are skipped.
    cover(geo, n, o = {}) {
      const by = new Map(); const big = Math.ceil(n * 1.7); for (const p of this.spots(big, { ...o, r: o.r ?? .1, hold: false })) { if (!by.has(p.n)) by.set(p.n, []); by.get(p.n).push(p); }
      for (const l of by.values()) { const im = this.inst(geo, l, { m: this.m.flora, shadow: false, tint: .28, ...o }); im.computeBoundingSphere(); im.boundingSphere.radius += 2; this.flora.push({ im, max: l.length, base: l.length / 1.7 }); }
    }
    solid(s) { if (s.r) s.k = 'cyl'; else { s.k = 'box'; s.c = Math.cos(s.yaw || 0); s.s = Math.sin(s.yaw || 0); } this.solids.push(s); return s; }
    put(geo, x, y, z, ry = 0, s = 1, m) { const e = new T.Mesh(geo, m || this.m.prop); e.position.set(x, y, z); e.rotation.y = ry; Array.isArray(s) ? e.scale.set(...s) : e.scale.setScalar(s); e.layers.enable(1); this.scene.add(e); return e; }
    lamp(x, y, z, c, r, o = {}) { this.halo.push([x, y, z, o.size ?? r * .22, c.clone().multiplyScalar(o.hk ?? .22), o.on]); return G.addLight(new T.Vector3(x, y, z), c, r, { gate: o.on ? 0 : 1, pri: o.pri ?? .6, fl: o.fl ? this.halo.length : 0 }); }

    /* ----- Things that move ----- */
    // A bouncing thing: mushroom, jellyfish, vent.
    pad(x, y, z, r, v, mesh, o = {}) { const p = { x, y, z, r, v, mesh, sq: 0, col: o.c || G.col('#8fffe0', 2), sp: o.sp ?? SP.spark, ...o }; this.pads.push(p); return p; }
    // A column of rising air or bubbles.
    lift(x, z, r, y0, y1, v, o = {}) { const m = new T.Mesh(P.cyl(1, 1, 20, 1, true), G.fxMat(0, o.c || G.col('#9fe8ff', .7), null, .6)); m.scale.set(r * 2, y1 - y0, r * 2); m.position.set(x, (y0 + y1) / 2, z); this.fx.add(m); const l = { x, z, r, y0, y1, v, col: o.c || G.col('#bff4ff', 1.4), sp: o.sp ?? SP.dot, t: 0, m }; this.lifts.push(l); return l; }
    // A platform that travels. f(t) gives where it is.
    mover(mesh, s, f) { this.solid(s); const m = { mesh, s, f, dx: 0, dy: 0, dz: 0, spin: 0 }; s.mv = m; this.movers.push(m); f(0, m); return m; }

    /* ----- Story lanterns ----- */
    lantern(x, z) {
      const y = this.ground(x, z), g = new T.Group(), m = G.ink(), e = this.def.accent; g.position.set(x, y - .1, z); const b = new T.Mesh(this._lb || (this._lb = D.lanternBase(e)), m); b.layers.enable(1); g.add(b); const r1 = new T.Mesh(this._lr || (this._lr = D.ring('#ffd98a')), m), r2 = new T.Mesh(this._lr, m), gem = new T.Mesh(this._lg || (this._lg = new Kit().add(new T.OctahedronGeometry(.5, 0), { c: e, flat: 1, em: 3.4, gl: .9, s: [.62, .95, .62] }).geo()), G.ink()); r1.position.y = r2.position.y = gem.position.y = 2.65; r1.scale.setScalar(1.5); r2.scale.setScalar(1.2); g.add(r1, r2, gem); this.scene.add(g);
      const beam = new T.Mesh(P.cyl(.5, 1, 20, 1, true), G.fxMat(0, G.col(e, 1.1), null, 0)); beam.scale.set(2.4, 46, 2.4); beam.position.set(x, y + 23, z); this.fx.add(beam); const ring = new T.Mesh(new T.PlaneGeometry(1, 1), G.fxMat(4, G.col(e, 1.5), null, 0)); ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + .22, z); ring.scale.setScalar(8.6); this.fx.add(ring);
      for (const [r, h] of [[1.75, .1], [1.4, .29], [1.02, .48]]) this.solid({ x, z, r, y0: y - 2, y1: y + h }); this.solid({ x, z, r: .5, y0: y, y1: y + 5 }); const L = { x, y, z, p: new T.Vector3(x, y + 2.6, z), g, r1, r2, gem, beam, ring, lit: 0, on: false, call: 0, light: G.addLight(new T.Vector3(x, y + 3.1, z), G.col(this.def.lampC || '#ffd48a', 5.2), 25, { k: 0, pri: 2 }) }; this.lanterns.push(L); return L;
    }
    light(L, r) { L.on = true; L.c = G.addCircle(new T.Vector3(L.x, L.y, L.z), 1, r, 15); this.wakeTo = Math.min(1, this.wakeTo + .34); }
    gate(e, w = 34, h = 13) { const m = new T.Mesh(new T.PlaneGeometry(w, h, 1, 1), G.fxMat(3, G.col('#d9d2ff', .55), G.col('#8f7fe0', .5))); m.position.set(e.x + e.ux * 1.2, e.y + h * .42, e.z + e.uz * 1.2); m.rotation.y = e.yaw; this.fx.add(m); const g = { x: e.x + e.ux * .9, z: e.z + e.uz * .9, ux: e.ux, uz: e.uz, open: false, m, a: 1 }; this.gates.push(g); return g; }

    /* ----- Collectables ----- */
    stuff() {
      const r = this.r, st = []; const row = (a, b, n, lift) => { for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = M.lerp(a.x, b.x, t), z = M.lerp(a.z, b.z, t); st.push([x, Math.max(this.ground(x, z), M.lerp(a.y ?? -50, b.y ?? -50, t)) + .85 + Math.sin(t * Math.PI) * lift, z]); } }; const { A, B, C } = this.n;
      for (const n of [A, B, C]) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .3, d = 5.4; const x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d, y = this.ground(x, z); if (y > n.h - 1.2) st.push([x, y + .85, z]); } row(this.eAB, this.eBA, 5, 1.2); for (const p of this.spots(14, { on: 'ABC', lo: .3, hi: .85, r: .5, hold: false })) st.push([p.x, p.y + .85, p.z]); for (const p of this.extraStars || []) st.push(p);
      this.gemC = G.col('#ffd76a', 2.2); this.starM = new T.InstancedMesh(D.starGem(['#ffb52e', '#fff0a8']), G.twin(this.m.on), st.length); this.starM.frustumCulled = false; this.scene.add(this.starM); st.forEach(([x, y, z], i) => { this.stars.push({ x, y, z, hx: x, hz: z, got: false, k: 1, ph: r() * 6 }); this.halo.push([x, y, z, .85, G.col('#ffc24a', .26), 0]); });
      const spots = this.secret || []; [...this.def.word].forEach((ch, i) => { const s = spots[i] || this.spots(1, { on: 'ABC', lo: .75, r: .5 })[0]; const g = new T.PlaneGeometry(1.5, 1.5), uv = g.attributes.uv, c = G.letter(ch); for (let k = 0; k < 4; k++) uv.setXY(k, (c % 8 + .04 + uv.getX(k) * .92) / 8, 1 - (Math.floor(c / 8) + .96 - uv.getY(k) * .92) / 8); const m = new T.Mesh(g, G.fxMat(5, G.col('#ffd45a', 3.2))); m.position.set(s.x, s.y + 1.3, s.z); this.fx.add(m); this.halo.push([s.x, s.y + 1.3, s.z, 1.9, G.col('#ffb52e', .5), 1]); this.letters.push({ x: s.x, y: s.y + 1.3, z: s.z, ch, i, got: false, m, k: 1 }); });
    }
    flock(kind, max, fly) { const f = new Flock(this, kind, max, fly); this.flocks.push(f); return f; }

    /* ----- Every frame ----- */
    update(dt, pl, cam) {
      this.t += dt; const t = this.t, E = G.parts.emit, R = Math.random; if ((this.ck = (this.ck || 0) + 1) % 8 === 1) { const c = cam.position, far = G.Q.view; for (const q of this.cull || []) q.im.visible = Math.hypot(c.x - q.n.x, c.z - q.n.z) - q.n.r < far; } this.wake = M.damp(this.wake, this.wakeTo, .9, dt); this.skyM.uniforms.uSkyR.value = this.wake; U.uBl.value.w = this.wake;
      const mt = this.mt = (this.mt || 0) + dt * (this.ease || 1); for (const m of this.movers) { const s = m.s, x = s.x, z = s.z, y = s.y1; m.f(mt, m); m.dx = s.x - x; m.dy = s.y1 - y; m.dz = s.z - z; if (m.yaw !== undefined) { m.dyaw = m.yaw - (m.pyaw ?? m.yaw); m.pyaw = m.yaw; } if (s.k === 'box' && m.yaw !== undefined) { s.c = Math.cos(m.yaw); s.s = Math.sin(m.yaw); } }
      for (const L of this.lanterns) {
        L.lit = M.damp(L.lit, L.on ? 1 : 0, 2.2, dt); L.light.k = L.lit * (.92 + .08 * Math.sin(t * 5 + L.x)); L.gem.material.uniforms.uGlow.value = .04 + L.lit * (1 + .15 * Math.sin(t * 4)); const sp = .25 + L.lit * 1.3 + L.call * .8; L.a = (L.a || 0) + dt * sp; L.r1.rotation.set(L.a, L.a * .6, 0); L.r2.rotation.set(L.a * .5, -L.a * .9, 1); L.gem.rotation.y = L.a * .8; L.gem.position.y = 2.65 + Math.sin(t * 1.6) * .07;
        L.beam.material.uniforms.uA.value = M.damp(L.beam.material.uniforms.uA.value, L.on ? .22 : L.call * .4, 3, dt); L.ring.material.uniforms.uA.value = M.damp(L.ring.material.uniforms.uA.value, L.on ? .18 : L.call * .75, 4, dt); if (L.on && R() < dt * 7) { const a = R() * TAU; E(L.x + Math.cos(a) * .8, L.y + 2 + R(), L.z + Math.sin(a) * .8, Math.cos(a) * .4, .8 + R(), Math.sin(a) * .4, 2.2, 2.2, 1.5, .5, R() < .3 ? Math.floor(R() * 26) : SP.dot, .09, .02, .2, .4, 1, 0, .4); }
      }
      for (const g of this.gates) if (g.open && g.a > 0) { g.a = Math.max(0, g.a - dt * .8); g.m.material.uniforms.uA.value = g.a; g.m.scale.y = .3 + .7 * g.a; if (!g.a) g.m.visible = false; }
      for (const p of this.pads) { p.sq = Math.max(0, p.sq - dt * 2.4); if (p.mesh) { const k = Math.sin(p.sq * 14) * p.sq * .35; const s = p.size || 1; p.mesh.scale.set(s * (1 + k * .6), s * (1 - k), s * (1 + k * .6)); } if (p.cool > 0) p.cool -= dt; }
      for (const l of this.lifts) if ((l.t -= dt) < 0 && Math.hypot(l.x - pl.x, l.z - pl.z) < 45) { l.t = .07; const a = R() * TAU, d = l.r * Math.sqrt(R()) * .9; E(l.x + Math.cos(a) * d, l.y0 + R() * (l.y1 - l.y0) * .6, l.z + Math.sin(a) * d, 0, l.v * (.5 + R() * .4), 0, 1.5, l.col.x, l.col.y, l.col.z, l.sp, .12 + R() * .1, .06, 0, 0, 1, 0, .3); }
      for (const e of this.emit) if ((e.t -= dt) < 0 && Math.hypot(e.x - pl.x, e.z - pl.z) < 60) { e.t = e.every; e.f(E, R, e); }
      let i = 0; const sm = this.starM; for (const s of this.stars) { if (s.got) s.k = Math.max(0, s.k - dt * 5); o3.position.set(s.x, s.y + Math.sin(t * 2.2 + s.ph) * .12 + (1 - s.k) * 1.2, s.z); o3.rotation.set(0, t * 1.8 + s.ph + (1 - s.k) * 8, 0); o3.scale.setScalar(Math.max(.0001, .62 * s.k)); o3.updateMatrix(); sm.setMatrixAt(i++, o3.matrix); } sm.instanceMatrix.needsUpdate = true;
      for (const l of this.letters) { if (l.got) l.k = Math.max(0, l.k - dt * 1.4); l.m.visible = l.k > 0; if (l.k > 0) { l.m.position.y = l.y + Math.sin(t * 1.9 + l.i) * .16 + (1 - l.k) * 3; l.m.quaternion.copy(cam.quaternion); l.m.scale.setScalar(l.got ? 1 + (1 - l.k) * 1.5 : 1 + .06 * Math.sin(t * 3 + l.i)); l.m.material.uniforms.uA.value = l.k; if (!l.got && R() < dt * 5) { const a = R() * TAU; E(l.x + Math.cos(a) * .7, l.y + (R() - .5), l.z + Math.sin(a) * .7, 0, .5, 0, 1, 2.6, 1.7, .5, SP.spark, .12, 0); } } }
      for (const f of this.flocks) f.update(dt, pl); for (const f of this.ticks) f(t, dt, pl);
    }
  };
})();
