/* Starquill model kit: builds every shape in the game from simple parts, with colour and glow stored per corner. */
'use strict';
(() => {
  const T = THREE, M = SQ.M, N = SQ.noise;
  const cache = new Map(), memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const weld = g => { // join corners that share a place, so shading is smooth
    g = g.index ? g : g; const p = g.attributes.position, map = new Map(), out = [], ix = [], n = g.index ? g.index.count : p.count;
    for (let i = 0; i < n; i++) { const a = g.index ? g.index.getX(i) : i, k = [p.getX(a), p.getY(a), p.getZ(a)].map(v => Math.round(v * 2e4)).join(); let j = map.get(k); if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(p.getX(a), p.getY(a), p.getZ(a)); } ix.push(j); }
    const t = []; for (let i = 0; i < ix.length; i += 3) if (ix[i] !== ix[i + 1] && ix[i + 1] !== ix[i + 2] && ix[i] !== ix[i + 2]) t.push(ix[i], ix[i + 1], ix[i + 2]);
    const r = new T.BufferGeometry(); r.setAttribute('position', new T.Float32BufferAttribute(out, 3)); r.setIndex(t); r.computeVertexNormals(); return r;
  };
  // Every basic shape is one unit across, centred on zero.
  const P = SQ.P = {
    sph: (w = 14, h = 10) => memo('s' + w + h, () => weld(new T.SphereGeometry(.5, w, h))),
    hemi: (w = 16, h = 6) => memo('h' + w + h, () => { const g = new T.SphereGeometry(.5, w, h, 0, M.TAU, 0, Math.PI / 2); g.userData.fit = 1; return g; }),
    ico: (d = 1) => memo('i' + d, () => weld(new T.IcosahedronGeometry(.5, d))),
    cyl: (a = 1, b = 1, seg = 12, hs = 1, open = false) => memo(['c', a, b, seg, hs, open].join(), () => new T.CylinderGeometry(a * .5, b * .5, 1, seg, hs, open)),
    cone: (seg = 10, hs = 1) => P.cyl(0, 1, seg, hs),
    box: () => memo('b', () => new T.BoxGeometry(1, 1, 1)),
    rbox: (r = .12, s = 2) => memo('r' + r + s, () => { const g = new T.BoxGeometry(1, 1, 1, s * 2, s * 2, s * 2), p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(), c = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.copy(v).clampScalar(-.5 + r, .5 - r); v.sub(c); if (v.lengthSq() > 1e-9) v.normalize(); n.setXYZ(i, v.x || n.getX(i), v.y || n.getY(i), v.z || n.getZ(i)); v.multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z); } return g; }),
    tor: (r = .12, a = 8, b = 20, arc = M.TAU) => memo(['t', r, a, b, arc].join(), () => new T.TorusGeometry(.5, r, a, b, arc)),
    disc: (n = 20) => memo('d' + n, () => new T.CircleGeometry(.5, n)),
    lathe: (pts, seg = 16) => memo('l' + JSON.stringify(pts) + seg, () => { const g = new T.LatheGeometry(pts.map(p => new T.Vector2(Math.max(p[0], .0001), p[1])), seg); const r = weld(g); r.userData.fit = 1; return r; }),
    // A tapering, bending strip: grass, fronds, petals, feathers.
    blade: (n = 4, w = .1, bend = .3, tip = 0, cup = 0) => memo(['bl', n, w, bend, tip, cup].join(), () => { const p = [], ix = [], c = cup ? 3 : 2; for (let i = 0; i <= n; i++) { const t = i / n, k = w * .5 * (tip ? Math.sin(Math.PI * Math.min(1, t * .86 + .08)) * (1 - t * tip * .3) : 1 - t * .96); for (let j = 0; j < c; j++) { const u = j / (c - 1) * 2 - 1; p.push(u * k, t, bend * t * t + (1 - u * u) * cup * k); } } for (let i = 0; i < n; i++) for (let j = 0; j < c - 1; j++) { const a = i * c + j; ix.push(a, a + 1, a + c, a + c, a + 1, a + c + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); g.userData.fit = 1; return g; }),
    // A flat outline pushed out to a thickness: gear teeth, stars, wings.
    slab: (key, pts, d = .1, bev = .02) => memo('x' + key + d + bev, () => { const s = new T.Shape(pts.map(p => new T.Vector2(p[0], p[1]))); const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 1, curveSegments: 6 }); g.translate(0, 0, -d / 2); return g; })
  };
  P.gear = (teeth = 12, hole = .22, d = .16, spokes = 5) => memo(['gr', teeth, hole, d, spokes].join(), () => {
    const s = new T.Shape(), n = teeth * 4; for (let i = 0; i <= n; i++) { const a = i / n * M.TAU, r = i % 4 < 2 ? .5 : .425; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const cut = (r0, r1, a0, a1) => { const h = new T.Path(); h.absarc(0, 0, r1, a0, a1, false); h.absarc(0, 0, r0, a1, a0, true); h.closePath(); s.holes.push(h); };
    if (hole) { const h = new T.Path(); h.absarc(0, 0, hole * .4, 0, M.TAU, true); s.holes.push(h); } if (spokes) for (let i = 0; i < spokes; i++) { const a = i / spokes * M.TAU; cut(.17, .34, a + .2, a + M.TAU / spokes - .2); }
    const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 1, curveSegments: 10 }); g.translate(0, 0, -d / 2); g.rotateX(-Math.PI / 2); return g;
  });

  const m4 = new T.Matrix4(), q4 = new T.Quaternion(), eu = new T.Euler(), va = new T.Vector3(), vb = new T.Vector3(), n3 = new T.Matrix3(), vc = new T.Vector3(), lin = new Map();
  const rgb = h => { if (typeof h !== 'string') return h; let c = lin.get(h); if (!c) { const k = new T.Color(h); lin.set(h, c = [k.r, k.g, k.b]); } return c; };
  SQ.rgb = rgb;
  SQ.Kit = class {
    constructor() { this.P = []; this.N = []; this.C = []; this.X = []; this.I = []; this.st = []; this.m = new T.Matrix4(); }
    at(x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) { this.st.push(this.m.clone()); this.m.multiply(m4.compose(va.set(x, y, z), q4.setFromEuler(eu.set(rx, ry, rz, 'YXZ')), Array.isArray(s) ? vb.set(...s) : vb.set(s, s, s))); return this; }
    up() { this.m = this.st.pop(); return this; }
    // o: p place, r turn, s size, c colour or [low, high], em glow, sw sway [low, high], gl gloss, me metal, ao darker foot, flat facets, rough [amount, scale]
    add(g, o = {}) {
      const s = o.s ?? 1, L = new T.Matrix4().compose(va.set(...(o.p || [0, 0, 0])), q4.setFromEuler(eu.set(...(o.r || [0, 0, 0]), o.ord || 'YXZ')), Array.isArray(s) ? vb.set(...s) : vb.set(s, s, s)).premultiply(this.m);
      let pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
      if (o.rough || o.flat) {
        const q = new Float32Array(pos.array.length), [am, fr] = o.rough || [0, 1], sd = o.seed || 0;
        for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = am * (N.n3(x * fr + 9 + sd, y * fr + 5 + sd, z * fr + 7) - .5) * 2; q[i * 3] = x + nor.getX(i) * k; q[i * 3 + 1] = y + nor.getY(i) * k; q[i * 3 + 2] = z + nor.getZ(i) * k; }
        let h = new T.BufferGeometry(); h.setAttribute('position', new T.BufferAttribute(q, 3)); if (idx) h.setIndex(idx); if (o.flat && h.index) h = h.toNonIndexed(); h.computeVertexNormals(); pos = h.attributes.position; nor = h.attributes.normal; idx = h.index;
      }
      n3.getNormalMatrix(L); const base = this.P.length / 3, c = o.c ?? '#ffffff', grad = Array.isArray(c) && typeof c[0] === 'string', c0 = rgb(grad ? c[0] : c), c1 = rgb(grad ? c[1] : c), ao = o.ao ?? 0, sw = Array.isArray(o.sw) ? o.sw : [o.sw || 0, o.sw || 0], em = Array.isArray(o.em) ? o.em : [o.em || 0, o.em || 0], flip = L.determinant() < 0;
      let lo = -.5, hi = .5; if (o.fit || g.userData.fit) { lo = 1e9; hi = -1e9; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); lo = Math.min(lo, y); hi = Math.max(hi, y); } }
      for (let i = 0; i < pos.count; i++) {
        const t = M.clamp((pos.getY(i) - lo) / (hi - lo)); va.fromBufferAttribute(pos, i).applyMatrix4(L); vb.fromBufferAttribute(nor, i).applyMatrix3(n3).normalize(); this.P.push(va.x, va.y, va.z); this.N.push(vb.x, vb.y, vb.z);
        const k = 1 - ao * (1 - t), u = o.gp ? Math.pow(t, o.gp) : t; this.C.push(M.lerp(c0[0], c1[0], u) * k, M.lerp(c0[1], c1[1], u) * k, M.lerp(c0[2], c1[2], u) * k); this.X.push(M.lerp(em[0], em[1], u), M.lerp(sw[0], sw[1], t), o.gl || 0, o.me || 0);
      }
      const n = idx ? idx.count : pos.count; for (let i = 0; i < n; i += 3) { const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, d = idx ? idx.getX(i + 2) : i + 2; flip ? this.I.push(base + a, base + d, base + b) : this.I.push(base + a, base + b, base + d); }
      return this;
    }
    // A cloud of little leaves around a centre, shaded as one soft round shape.
    leaves(x, y, z, r, n, size, c, o = {}) {
      const c0 = rgb(c[0]), c1 = rgb(c[1]), rn = o.r || Math.random, ys = o.ys ?? .8, sw = o.sw ?? .5; n3.getNormalMatrix(this.m);
      for (let i = 0; i < n; i++) {
        const u = 1 - 2 * (i + .5) / n, a = i * 2.39996 + rn() * .6, q = Math.sqrt(1 - u * u), dx = Math.cos(a) * q, dy = u, dz = Math.sin(a) * q, k = r * (.86 + rn() * .3), s = size * (.7 + rn() * .7); let tx = dx * .5 + rn() * 1.4 - .7, ty = dy * .4 + rn() * 1.2 - .75, tz = dz * .5 + rn() * 1.4 - .7; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl; let sx = ty * dz - tz * dy, sy = tz * dx - tx * dz, sz = tx * dy - ty * dx; const sl = Math.hypot(sx, sy, sz) || 1; sx *= .34 / sl; sy *= .34 / sl; sz *= .34 / sl; const px = x + dx * k, py = y + dy * k * ys, pz = z + dz * k, b = this.P.length / 3, h = M.clamp(.5 + dy * .5 + (rn() - .5) * .35), e = 1 - (o.ao ?? .35) * (1 - (dy * .5 + .5));
        for (const [t, w] of [[0, 0], [.5, 1], [.5, -1], [1, 0]]) { va.set(px + (tx * t + sx * w) * s, py + (ty * t + sy * w) * s, pz + (tz * t + sz * w) * s).applyMatrix4(this.m); vb.set(dx, dy, dz).applyMatrix3(n3).normalize(); this.P.push(va.x, va.y, va.z); this.N.push(vb.x, vb.y, vb.z); for (let j = 0; j < 3; j++) this.C.push(M.lerp(c0[j], c1[j], h) * e); this.X.push(o.em || 0, sw * (.6 + t), 0, 0); }
        this.I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
      } return this;
    }
    // A bent tube through points; r is a number or a function of 0..1 along it.
    tube(pts, r, o = {}) {
      const cv = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), !!o.loop), n = o.n || pts.length * 3, rs = o.seg || 8, fr = cv.computeFrenetFrames(n, !!o.loop), p = [], nn = [], ix = [], rf = typeof r === 'function' ? r : () => r, tv = [];
      for (let i = 0; i <= n; i++) { const t = i / n, c = cv.getPoint(t), k = rf(t); for (let j = 0; j < rs; j++) { const a = j / rs * M.TAU, x = Math.cos(a), y = Math.sin(a); vc.set(0, 0, 0).addScaledVector(fr.normals[i], x).addScaledVector(fr.binormals[i], y); const w = 1 + (o.lump || 0) * (N.n3(c.x * 2 + vc.x * 2, c.y * 2, c.z * 2 + vc.z * 2) - .5) * 2; p.push(c.x + vc.x * k * w, c.y + vc.y * k * w, c.z + vc.z * k * w); nn.push(vc.x, vc.y, vc.z); tv.push(t); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < rs; j++) { const a = i * rs + j, b = i * rs + (j + 1) % rs; ix.push(a, a + rs, b, b, a + rs, b + rs); }
      const base = this.P.length / 3, c = o.c ?? '#fff', gr = Array.isArray(c) && typeof c[0] === 'string', c0 = rgb(gr ? c[0] : c), c1 = rgb(gr ? c[1] : c), sw = Array.isArray(o.sw) ? o.sw : [o.sw || 0, o.sw || 0], em = Array.isArray(o.em) ? o.em : [o.em || 0, o.em || 0]; n3.getNormalMatrix(this.m); const flip = this.m.determinant() < 0;
      for (let i = 0; i < tv.length; i++) { va.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(this.m); vb.set(nn[i * 3], nn[i * 3 + 1], nn[i * 3 + 2]).applyMatrix3(n3).normalize(); this.P.push(va.x, va.y, va.z); this.N.push(vb.x, vb.y, vb.z); const t = tv[i], k = 1 - (o.ao || 0) * (1 - t); this.C.push(M.lerp(c0[0], c1[0], t) * k, M.lerp(c0[1], c1[1], t) * k, M.lerp(c0[2], c1[2], t) * k); this.X.push(M.lerp(em[0], em[1], t), M.lerp(sw[0], sw[1], t), o.gl || 0, o.me || 0); }
      for (let i = 0; i < ix.length; i += 3) flip ? this.I.push(base + ix[i], base + ix[i + 2], base + ix[i + 1]) : this.I.push(base + ix[i], base + ix[i + 1], base + ix[i + 2]);
      return this;
    }
    // Merge a finished shape in, with its own colours.
    put(g) {
      const base = this.P.length / 3, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.aCol, x = g.attributes.aMat, k = this._tint; n3.getNormalMatrix(this.m); const flip = this.m.determinant() < 0;
      for (let i = 0; i < p.count; i++) { va.fromBufferAttribute(p, i).applyMatrix4(this.m); vb.fromBufferAttribute(n, i).applyMatrix3(n3).normalize(); this.P.push(va.x, va.y, va.z); this.N.push(vb.x, vb.y, vb.z); this.C.push(c.getX(i) * (k ? k[0] : 1), c.getY(i) * (k ? k[1] : 1), c.getZ(i) * (k ? k[2] : 1)); this.X.push(x.getX(i), x.getY(i), x.getZ(i), x.getW(i)); }
      const q = g.index; for (let i = 0; i < q.count; i += 3) flip ? this.I.push(base + q.getX(i), base + q.getX(i + 2), base + q.getX(i + 1)) : this.I.push(base + q.getX(i), base + q.getX(i + 1), base + q.getX(i + 2)); return this;
    }
    geo() {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.N, 3)); g.setAttribute('aCol', new T.Float32BufferAttribute(this.C, 3)); g.setAttribute('aMat', new T.Float32BufferAttribute(this.X, 4)); g.setIndex(this.P.length / 3 > 65535 ? new T.Uint32BufferAttribute(this.I, 1) : new T.Uint16BufferAttribute(this.I, 1)); return g;
    }
    mesh(mat, shadow = true) { const m = new T.Mesh(this.geo(), mat); if (shadow) m.layers.enable(1); return m; }
  };

  // A hanging chain with weight and swing: hair, scarves, tails.
  SQ.Chain = class {
    constructor(n, len, o = {}) { this.n = n; this.len = len; this.p = Array.from({ length: n }, (_, i) => new T.Vector3(0, -i * len, 0)); this.q = this.p.map(p => p.clone()); this.g = o.g ?? 9; this.d = o.d ?? .9; this.fresh = true; }
    step(root, dt, wind, body, br = .3) {
      const p = this.p, q = this.q, k = Math.min(1, dt * 60); if (this.fresh || p[0].distanceToSquared(root) > 9) { p.forEach((v, i) => { v.copy(root); v.y -= i * this.len; q[i].copy(v); }); this.fresh = false; }
      p[0].copy(root); for (let i = 1; i < this.n; i++) { va.copy(p[i]).sub(q[i]).multiplyScalar(Math.pow(this.d, k)); if (va.lengthSq() > .25) va.setLength(.5); q[i].copy(p[i]); p[i].add(va); p[i].y -= this.g * dt * dt; p[i].addScaledVector(wind, dt * dt); }
      for (let it = 0; it < 3; it++) for (let i = 1; i < this.n; i++) { va.copy(p[i]).sub(p[i - 1]); const l = va.length() || 1e-4; p[i].copy(p[i - 1]).addScaledVector(va, this.len / l); if (body) { va.copy(p[i]).sub(body); const h = va.length(); if (h < br && h > 1e-4) p[i].copy(body).addScaledVector(va, br / h); } }
    }
  };
})();
