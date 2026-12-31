/* Starquill core: maths, random numbers, noise, saving. Everything hangs off one global, SQ. */
'use strict';
const SQ = { version: '1.0' };
(() => {
  const TAU = Math.PI * 2;
  const M = SQ.M = {
    TAU,
    clamp: (x, a = 0, b = 1) => x < a ? a : x > b ? b : x,
    lerp: (a, b, t) => a + (b - a) * t,
    inv: (a, b, x) => M.clamp((x - a) / (b - a)),
    ss: (a, b, x) => { const t = M.clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); },
    damp: (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)),
    wrap: a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; },
    dampAng: (a, b, k, dt) => a + M.wrap(b - a) * (1 - Math.exp(-k * dt)),

    easeOut: t => 1 - Math.pow(1 - M.clamp(t), 3),
    easeBack: t => { t = M.clamp(t) - 1; return 1 + 2.70158 * t * t * t + 1.70158 * t * t; },
    easeIO: t => { t = M.clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    pulse: (t, w) => M.clamp(1 - Math.abs(t) / w)
  };

  // Seeded random numbers, so every world is built the same way each time.
  SQ.rng = seed => {
    let a = seed >>> 0;
    const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    r.range = (lo, hi) => lo + (hi - lo) * r();
    r.int = n => Math.floor(r() * n);
    r.pick = list => list[Math.floor(r() * list.length)];
    r.sign = () => r() < .5 ? -1 : 1;
    return r;
  };
  SQ.hash = str => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };

  // Value noise with smooth interpolation. period > 0 makes it tile.
  const perm = new Uint8Array(512); { const r = SQ.rng(90210), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r.int(i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10), wrapI = (i, p) => p ? ((i % p) + p) % p : i & 255;
  const N = SQ.noise = {
    n2(x, y, p = 0) {
      const xi = Math.floor(x), yi = Math.floor(y), u = fade(x - xi), v = fade(y - yi);
      const a = wrapI(xi, p), b = wrapI(xi + 1, p), c = wrapI(yi, p), d = wrapI(yi + 1, p);
      const h = (i, j) => perm[perm[i & 255] + (j & 255)] / 255;
      return M.lerp(M.lerp(h(a, c), h(b, c), u), M.lerp(h(a, d), h(b, d), u), v);
    },
    n3(x, y, z, p = 0) {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
      const a = wrapI(xi, p) & 255, b = wrapI(xi + 1, p) & 255, c = wrapI(yi, p) & 255, d = wrapI(yi + 1, p) & 255, e = wrapI(zi, p) & 255, f = wrapI(zi + 1, p) & 255;
      const h = (i, j, k) => perm[perm[perm[i] + j] + k] / 255;
      const l = M.lerp;
      return l(l(l(h(a, c, e), h(b, c, e), u), l(h(a, d, e), h(b, d, e), u), v), l(l(h(a, c, f), h(b, c, f), u), l(h(a, d, f), h(b, d, f), u), v), w);
    },
    fbm(x, y, oct = 4, p = 0) { let s = 0, a = .5, t = 0; for (let i = 0; i < oct; i++) { s += a * N.n2(x, y, p); t += a; x = x * 2 + (p ? 0 : 17.3); y = y * 2 + (p ? 0 : 9.1); p *= 2; a *= .5; } return s / t; }
  };

  // Saving. Some browsers refuse storage, so the game must be fine without it.
  const KEY = 'starquill.save.1', TICK = 'starquill.tick'; // the tick changes with every save, so a copy of the game can tell that another one has saved
  const fresh = () => ({
    name: 'Sophie', met: false,
    look: { hair: 1, style: 0, skin: 1, cape: 0, glow: 0 },
    diff: { foes: 1, runes: 1, fog: 1 },
    gfx: 'AUTO', music: .7, sound: .85, shake: true,
    runes: ['glow', 'charm'], pal: null, pals: {}, trail: 0,
    worlds: {}, stories: []
  });
  // The steps of a book that can be picked up again later, in order.
  const PLACES = ['deskA', 'cross', 'learn', 'wave', 'lampB', 'climb', 'friend', 'lampC', 'deskC', 'cross2', 'boss', 'finale'], TOP = { hair: 7, style: 4, skin: 5, cape: 7, glow: 5 };
  // A save can be damaged, or come from another version. Keep every part that makes sense and leave out the rest, so it can never lock her out.
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : null, num = (v, a, b) => typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : undefined, int = (v, a, b) => { const n = num(v, a, b); return n === undefined ? n : Math.round(n); }, txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : undefined, list = v => Array.isArray(v) ? v : [];
  const place = v => { const m = obj(v); if (!m) return; const at = num(m.at, 0, 1e15) || 0, r = obj(m.run) || {}, run = {}; if (!PLACES.includes(m.q)) return at ? txt(m.done, 40) ? { at, done: txt(m.done, 40) } : { at } : undefined; for (const k of ['freed', 'falls', 'faints', 'stars', 't']) run[k] = num(r[k], 0, 1e7) || 0; for (const k of ['id', 'w1', 'w2', 'pet', 'who']) if (txt(r[k], 40)) run[k] = txt(r[k], 40); return { q: m.q, at, tries: int(m.tries, 0, 99) || 0, run }; };
  function mend(raw) {
    const d = obj(raw) || {}, o = { ...d }, set = (k, v) => { if (v === undefined) delete o[k]; else o[k] = v; }, kinds = SQ.WORLDS && SQ.WORLDS.map(w => w.friend), pick = (v, tops) => { const s = obj(v), r = {}; if (!s) return; for (const k in tops) { const n = int(s[k], 0, tops[k]); if (n !== undefined) r[k] = n; } return r; }, some = (v, l) => l.includes(v) ? v : undefined, flag = v => typeof v === 'boolean' ? v : undefined;
    set('name', (txt(d.name, 16) || '').trim() || undefined); set('met', flag(d.met)); set('look', pick(d.look, TOP)); set('diff', pick(d.diff, { foes: 4, runes: 4, fog: 4 })); set('gfx', some(d.gfx, ['AUTO', 'LOW', 'MED', 'HIGH', 'ULTRA'])); set('music', num(d.music, 0, 1)); set('sound', num(d.sound, 0, 1)); set('shake', flag(d.shake)); set('trail', int(d.trail, 0, 6)); set('at', num(d.at, 0, 1e15)); set('heroAt', num(d.heroAt, 0, 1e15)); set('pro', some(d.pro, ['she', 'he', 'they'])); set('seen', obj(d.seen) || undefined);
    set('runes', Array.isArray(d.runes) ? [...new Set(['glow', 'charm', ...d.runes.filter(r => typeof r === 'string' && (!SQ.RUNES || SQ.RUNES[r]))])] : undefined); set('gone', Array.isArray(d.gone) ? d.gone.filter(x => typeof x === 'string') : undefined);
    const pals = obj(d.pals); set('pals', pals ? Object.fromEntries(Object.entries(pals).filter(([k, v]) => (!kinds || kinds.includes(k)) && txt(v, 16)?.trim()).map(([k, v]) => [k, txt(v, 16)])) : undefined); if (d.pal !== undefined) o.pal = o.pals && o.pals[d.pal] ? d.pal : null;
    const worlds = obj(d.worlds); if (!worlds) delete o.worlds; else { o.worlds = {}; for (const [id, v] of Object.entries(worlds)) { const w = obj(v); if (!w || SQ.WORLDS && !SQ.WORLDS.some(x => x.id === id)) continue; const r = o.worlds[id] = { ...w, done: int(w.done, 0, 1e6) || 0, stars: int(w.stars, 0, 3) || 0, freed: int(w.freed, 0, 1e6) || 0, letters: [...new Set(list(w.letters).filter(n => Number.isInteger(n) && n >= 0 && n < 5))] }, m = place(w.mark); if (m) r.mark = m; else delete r.mark; } }
    set('stories', Array.isArray(d.stories) ? d.stories.filter(s => obj(s) && typeof s.text === 'string').map((s, i) => ({ ...s, sid: /^[\w.~:@+-]{1,60}$/.test(s.sid) ? s.sid : `mended${num(s.t, 0, 1e15) || 0}-${i}`, t: num(s.t, 0, 1e15) || 0, at: num(s.at, 0, 1e15) || 0, title: txt(s.title, 80) || 'My Story', by: txt(s.by, 40) || '', date: txt(s.date, 60) || '', stars: int(s.stars, 0, 3) || 0, pic: typeof s.pic === 'string' && s.pic.startsWith('data:image/') ? s.pic : null, stats: list(s.stats).filter(x => typeof x === 'string'), old: txt(s.old, 2e5) })) : undefined); return o;
  }
  // The same object is kept for good, because the menus hold on to it.
  const fill = d => { for (const k in S.data) delete S.data[k]; const f = fresh(); Object.assign(S.data, f, d, { look: { ...f.look, ...d.look }, diff: { ...f.diff, ...d.diff } }); S.hero = S.heroNow(); return S.data; };
  const S = SQ.save = {
    ok: true, data: fresh(), mend, PLACES, thin: 0,
    load() {
      let t = null; try { t = localStorage.getItem(KEY); S.tick = localStorage.getItem(TICK); } catch (e) { S.ok = false; } S.had = !!t; if (!t) return fill({});
      try { return fill(mend(JSON.parse(t))); } catch (e) { try { localStorage.setItem(KEY + '.damaged', t); } catch (e2) { } return fill({}); } // unreadable: start afresh, but keep the old text in case it can be rescued by hand
    },
    // Small changes are gathered up and written together a moment later. now: write at once, for things that must not be lost.
    // heroAt: when her name, look and choices last changed. Only that decides whose hero is the newer one, not a lantern lit or a graphics setting.
    heroNow: () => { const d = S.data; return JSON.stringify([d.name, d.look, d.diff, d.pro, d.pal, d.trail]); },
    store(now) { const h = S.heroNow(); if (h !== S.hero) { S.hero = h; S.data.heroAt = Date.now(); } S.data.at = Date.now(); clearTimeout(S.wait); if (now) S.keep(); else S.wait = setTimeout(S.keep, 400); S.due = !now; SQ.cloud?.save(); },
    flush() { if (S.due) S.keep(); },
    // Take in what another copy of the game has saved.
    look() { S.tick = localStorage.getItem(TICK); const t = localStorage.getItem(KEY); if (t && SQ.cloud?.join) SQ.cloud.join(JSON.parse(t)); },
    keep() {
      clearTimeout(S.wait); S.due = false; try { if (localStorage.getItem(TICK) !== S.tick) S.look(); } catch (e) { } // a page that was asleep hears nothing, and must not write its old save over a newer one
      // When storage is full, pictures are the bulky part, so save a copy without the oldest ones. The stories on screen keep theirs. thin: how many had to go last time.
      const pics = S.data.stories.reduce((n, s) => n + (s.pic ? 1 : 0), 0); let n = Math.min(S.thin, pics);
      for (; ;) {
        let k = n; try { localStorage.setItem(KEY, JSON.stringify(n ? { ...S.data, stories: S.data.stories.map(s => s.pic && k-- > 0 ? { ...s, pic: null } : s) } : S.data)); S.thin = n; S.ok = true; S.tick = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); try { localStorage.setItem(TICK, S.tick); } catch (e) { } SQ.cloud?.spare?.(); return; }
        catch (e) { S.ok = false; if (!/quota/i.test(e.name + e.message) || n >= pics) return; n = Math.min(pics, n + Math.max(1, Math.ceil((pics - n) / 4))); } // storage switched off, or nothing left to leave out
      }
    },
    reset() { fill({}); S.thin = 0; S.store(1); },
    // Done with this book, or starting it over. The time is kept, so an older place from another tab or device cannot come back.
    // done: which playthrough was finished, so none of its places can come back either.
    unmark(id, done) { S.world(id).mark = { at: Math.max(Date.now(), (S.world(id).mark?.at || 0) + 1), ...(done ? { done } : {}) }; },
    world(id) { return S.data.worlds[id] || (S.data.worlds[id] = { done: 0, stars: 0, letters: [], freed: 0 }); }
  };

  addEventListener('pagehide', S.flush); document.addEventListener('visibilitychange', () => { if (document.hidden) S.flush(); });
  // Notice when the game was cut off while on screen: a crash, or the graphics taken away. The next start is then a gentle one, so it cannot crash the same way for ever.
  // rough: how many times in a row that has happened. The more there were, the lower the graphics stay this time.
  const note = (k, v) => { try { v ? sessionStorage.setItem(k, String(+v)) : sessionStorage.removeItem(k); } catch (e) { } }, noted = k => { try { return +sessionStorage.getItem(k) || 0; } catch (e) { return 0; } }, here = () => note('starquill.open', !document.hidden);
  S.rough = noted('starquill.open') || noted('starquill.gentle') ? Math.min(3, noted('starquill.rough') + 1) : 0; note('starquill.rough', S.rough); note('starquill.gentle', 0); here(); S.gentle = () => { note('starquill.gentle', 1); S.lost = true; };
  addEventListener('pagehide', () => note('starquill.open', 0)); addEventListener('pageshow', here); document.addEventListener('visibilitychange', here);
  // Which step of the graphics was being tried when the game was cut off. This note outlives the tab, because on a phone a crash often takes the tab with it. It is gone once the step has held for a while, and whenever she looks away.
  // After such a crash Auto stays below that level for a day, then a week, then a month if it happens again, and after that may try once more. lid: the highest step it may use.
  { const TRY = 'starquill.trying', LID = 'starquill.lid', DAY = 864e5, get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };
    S.trying = s => put(TRY, s === undefined ? null : String(s)); let o = null; try { o = JSON.parse(get(LID)); } catch (e) { } if (!o || !(o.n > 0) || !(o.s >= 0) || !(o.till < Date.now() + 100 * DAY)) o = null;
    const t = get(TRY); if (/^[0-8]$/.test(t)) { S.trying(); const n = Math.min(3, (o ? o.n : 0) + 1); o = { s: t > 6 ? 6 : t > 4 ? 4 : t > 2 ? 2 : 0, n, till: Date.now() + [1, 7, 30][n - 1] * DAY }; put(LID, JSON.stringify(o)); if (!S.rough) note('starquill.rough', S.rough = 1); } S.lid = o && o.till > Date.now() ? o.s : 8;
    const away = () => { if (!S.lost) S.trying(); }; addEventListener('pagehide', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); }); } // lost: the graphics were taken away while she was looking, and that counts as a crash too
  // Safari forgets what a page inside another page has saved as soon as Safari is closed. The game cannot change that, but it can be honest about it.
  S.brief = () => !SQ.cloud?.on && window.top !== window && /Apple/.test(navigator.vendor || '');
  // At its own web address the game can live on the Home Screen. There Safari never tidies its saves away, and in Safari itself it does after seven days without a visit.
  // Started from its icon already, or shown inside another page: nothing to offer.
  S.icon = () => navigator.standalone === true || matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches; S.homely = () => window.top === window && /^https:/.test(location.protocol) && !S.icon() && (/Apple/.test(navigator.vendor || '') && SQ.isTouch() ? 'apple' : SQ.isTouch() && /Android/.test(navigator.userAgent) ? 'android' : '');
  if (window.top === window && /Apple|Google/.test(navigator.vendor || '')) try { navigator.storage?.persist?.()?.catch?.(() => { }); } catch (e) { } // please keep what is saved here. Firefox would ask her about it, so not there
  // The game is open in another tab and that one just saved: join its progress with ours, so neither wipes out the other.
  addEventListener('storage', e => { if (e.key === KEY && e.newValue) try { SQ.cloud.join(JSON.parse(e.newValue)); S.tick = localStorage.getItem(TICK); } catch (e2) { } }); addEventListener('pageshow', e => { if (e.persisted) try { S.look(); } catch (e2) { } }); // the Back button can wake up an old copy of the page

  // Fingers first? An iPad with a keyboard case calls itself a Mac with a mouse, and a laptop with a touchscreen is still a laptop.
  SQ.isTouch = () => matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1 && (/Apple/.test(navigator.vendor || '') || /Android/.test(navigator.userAgent) || !matchMedia('(any-pointer:fine)').matches);
  SQ.framed = () => window.top !== window; // shown inside another page, like the one at claude.ai
  SQ.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  SQ.cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
})();
