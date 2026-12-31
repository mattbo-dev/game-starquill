/* Starquill on claude.ai: keeps progress and stories in the player's own private space, so a phone and a computer share them.
   Everywhere else, or if that space is missing, the game just uses this browser's storage. Also turns a story into a picture page. */
'use strict';
(() => {
  const S = SQ.save, C = SQ.cloud = { on: false, files: null }; let db, base, timer = 0, busy = false, again = false, fails = 0, seenAt = 0; const known = new Map(), MAX = 200;
  const both = (a = [], b = []) => [...new Set([...a, ...b])], copy = v => JSON.parse(JSON.stringify(v)), path = k => base + '/' + k;
  const tidy = v => S.mend ? S.mend(v) : v; // whatever comes in from elsewhere is mended first
  // Text form for comparing, with the fields always in the same order, so a record that comes back shuffled does not look changed.
  const str = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(q => [q, x[q]])) : x);
  // Screen and sound settings belong to one device. Everything else travels.
  const profile = () => { const { stories, gfx, music, sound, shake, lost, ...p } = S.data; return p; };
  // Two places in the same book. In the same playthrough the farther one counts, and once that is finished none of its places come back. Otherwise the newer one.
  const ahead = C.ahead = (a, b) => { if (!a || !b) return a || b; const n = (b.at || 0) >= (a.at || 0) ? b : a, P = S.PLACES, k = m => P.indexOf(m.q), id = m => m.run?.id; if (a.q && b.q) return id(a) !== id(b) || k(a) === k(b) ? n : k(a) > k(b) ? a : b; const end = a.q ? b : a, on = a.q ? a : b; return on.q && end.done && end.done === id(on) ? end : n; };
  const heroAt = v => v.heroAt ?? v.at ?? 0;
  // Join two saves: the newer one decides names and looks, and nothing earned on either is ever lost. at: how new this device's copy is.
  function merge(r, at) {
    const d = S.data, n = heroAt(r) > Math.max(at, d.heroAt || 0) ? r : d, o = n === r ? d : r; for (const k of ['name', 'met', 'look', 'diff', 'pro', 'pal', 'trail', 'seen']) if (n[k] !== undefined) d[k] = k === 'look' || k === 'diff' ? { ...d[k], ...copy(n[k]) } : copy(n[k]); else if (o[k] !== undefined) d[k] = copy(o[k]); if (n === r) d.heroAt = heroAt(r); if (S.heroNow) S.hero = S.heroNow();
    d.runes = both(d.runes, r.runes); d.pals = { ...o.pals, ...n.pals }; d.gone = both(d.gone, r.gone);
    for (const [id, w] of Object.entries(r.worlds || {})) { const m = S.world(id); for (const k of ['done', 'stars', 'freed', 'trail']) if (w[k] || m[k]) m[k] = Math.max(m[k] || 0, w[k] || 0); m.letters = both(m.letters, w.letters); if (w.mark) m.mark = copy(ahead(m.mark, w.mark)); } // her place in a book: the newest one counts, and "finished" counts as a place too
  }
  function stories(list) {
    const gone = new Set(S.data.gone || []), mine = S.data.stories.filter(s => !gone.has(s.sid)); for (const r of list) { if (gone.has(r.sid)) continue; const m = mine.find(x => x.sid === r.sid); if (!m) { mine.push(r); continue; } const pic = m.pic || r.pic; if ((r.at || 0) > (m.at || 0)) Object.assign(m, r); m.pic = pic; } // a full device drops old pictures, and that must never spread
    S.data.stories = mine.sort((a, b) => (a.t || 0) - (b.t || 0)).slice(-MAX);
  }
  // Show what has changed on whatever page she is looking at.
  function show(look) { const g = SQ.game, u = SQ.ui; if (JSON.stringify(S.data.look) !== look) g.look(); u.sub(); u.syncDiff(); g.setDiff(); if (g.state === 'books') u.book(g.sel); else if (g.state === 'tales') u.tales(); else if (g.state === 'hero') u.hero(); }
  C.join = v => { const d = tidy(v), look = JSON.stringify(S.data.look); merge(d, heroAt(S.data)); stories(d.stories || []); show(look); };
  // Read everything back and join it with what is here. Returns false when there was no certain answer.
  async function pull(at) {
    let q = null; for (let i = 0; i < 4; i++) { q = await db.collection(base).get(); if (!q.metadata || !q.metadata.fromCache) break; q = null; await new Promise(r => setTimeout(r, 2500 * (i + 1))); } if (!q) return false;
    let p = null; const st = [], look = JSON.stringify(S.data.look); known.clear(); for (const s of q.docs) { const v = s.data(); if (!v) continue; known.set(s.id, str(v)); if (s.id === 'profile') p = copy(v); else if (s.id.startsWith('story-')) st.push(copy(v)); } if (p) merge(tidy(p), at);
    stories(tidy({ stories: st }).stories); S.keep(); seenAt = Date.now(); show(look); return true;
  }
  C.start = async () => {
    const use = window.claude && window.claude.use; if (!use) { C.files = 'link'; return; } const at = heroAt(S.data); // before she touches anything on this device
    window.claude.use('downloads').then(f => { C.files = f; }, () => { });
    try { const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); if (!d || !u) return; const id = await u.id(); if (!id) return; db = d; base = 'data/users/' + id; } catch (e) { return; }
    for (const w of C.waits) { if (w) await new Promise(r => setTimeout(r, w)); try { if (await pull(at)) { C.on = true; push(); return; } } catch (e) { if (never(e)) return; } } // one failed download is no reason to give up for the whole visit
  };
  C.waits = [0, 5000, 20000, 60000, 180000]; const never = e => /^(revoked|not_granted|capability_\w+)$/.test(e && e.code), refused = e => /^(invalid_argument|transform_error|quota_exceeded)$/.test(e && e.code);
  C.save = () => { if (!C.on) return; clearTimeout(timer); timer = setTimeout(push, 1800); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && C.on && timer) { clearTimeout(timer); push(); } }); // leaving: send what is waiting now
  // Coming back to this tab: she may have played on another device meanwhile.
  document.addEventListener('visibilitychange', async () => { if (document.hidden || !C.on || busy || Date.now() - seenAt < 20000 || SQ.game.state === 'end') return; busy = true; try { await pull(heroAt(S.data)); } catch (e) { } busy = false; push(); });
  async function push() {
    timer = 0; if (busy) { again = true; return; } busy = true;
    try {
      let mine = str(profile());
      if (known.get('profile') !== mine) { // someone else may have saved since: join first, then write
        const now = await db.doc(path('profile')).get(), v = now.exists && !(now.metadata && now.metadata.fromCache) ? now.data() : null; if (v && str(v) !== known.get('profile')) { merge(tidy(copy(v)), heroAt(S.data)); const gone = new Set(S.data.gone || []); S.data.stories = S.data.stories.filter(s => !gone.has(s.sid)); S.keep(); mine = str(profile()); }
        await db.doc(path('profile')).set(JSON.parse(mine)); known.set('profile', mine);
      }
      let bad = null, miss = 0; for (const sid of S.data.gone || []) if (known.has('story-' + sid)) try { await db.doc(path('story-' + sid)).delete(); known.delete('story-' + sid); } catch (e) { if (refused(e)) known.delete('story-' + sid); else bad = e || {}; }
      // One story that cannot go up must not hold back the rest. Too big: try without its picture. Refused for good: leave it for this visit. Anything else: try again later.
      for (const s of S.data.stories.slice()) {
        const k = 'story-' + s.sid, v = str(s); if (!s.sid || known.get(k) === v) continue;
        try { await db.doc(path(k)).set(JSON.parse(v)); known.set(k, v); miss = 0; } catch (e) {
          if (!refused(e)) { bad = e || {}; if (++miss > 1) throw bad; continue; }
          known.set(k, v); if (s.pic) try { await db.doc(path(k)).set({ ...JSON.parse(v), pic: null }); } catch (e2) { }
        }
      }
      if (bad) throw bad; fails = 0;
    } catch (e) { if (++fails < 4 && !/^(quota_exceeded|invalid_argument|revoked|not_granted|capability_\w+)$/.test(e && e.code)) timer = setTimeout(push, 5000 * fails); else C.on = false; }
    busy = false; if (again) { again = false; C.save(); }
  }

  /* ---------- Her progress as a code ---------- */
  // Some browsers forget the game when they close, and a phone and a computer know nothing of each other. A code she can copy works everywhere. Pictures stay behind, they are far too big for it.
  const sum = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36).padStart(7, '0'); };
  const through = async (b, T) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new T('deflate'))).arrayBuffer());
  const encode = async o => {
    let b = new TextEncoder().encode(JSON.stringify(o)), v = 0, t = ''; try { if (window.CompressionStream) { b = await through(b, CompressionStream); v = 1; } } catch (e) { }
    for (let i = 0; i < b.length; i += 3000) t += String.fromCharCode(...b.subarray(i, i + 3000)); t = btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return 'SQ' + v + t.length.toString(36).padStart(4, '0') + sum(t) + t;
  };
  // Spaces, line breaks and other text around the code do not matter.
  const decode = async text => {
    const m = String(text).replace(/\s+/g, '').match(/SQ([01])([0-9a-z]{4})([0-9a-z]{7})([\w-]*)/), n = m ? parseInt(m[2], 36) : 0, t = m ? m[4].slice(0, n) : ''; if (!m) throw new Error('none'); if (t.length < n || sum(t) !== m[3]) throw new Error('half');
    let b = Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); if (m[1] === '1') { if (!window.DecompressionStream) throw new Error('old'); b = await through(b, DecompressionStream); }
    return JSON.parse(new TextDecoder().decode(b));
  };
  C.pack = () => encode({ ...profile(), stories: S.data.stories.map(({ pic, old, ...s }) => s) });
  // Joins what a code holds with what is here, so nothing earned on either side is ever lost.
  C.unpack = async text => { const d = tidy(await decode(text)), look = JSON.stringify(S.data.look); merge(d, S.data.heroAt || 0); stories(d.stories || []); delete S.data.lost; S.store(1); show(look); return d; };

  /* ---------- A spare copy for Safari ---------- */
  // Safari forgets what a framed game has saved as soon as it closes. From iOS 26.2 on it does keep this kind of cookie, for a week after each visit, so her stars, runes and places go there too.
  // A cookie is sent to the website. So nothing she has typed is in it, no name and no story, and it stays small, because a very long one could stop the page from loading.
  const JAR = 'starquill', cookie = v => { document.cookie = `${JAR}=${v}; Max-Age=34560000; Path=/; Secure; SameSite=None; Partitioned`; }; let sp = 0;
  const slim = () => { const { met, heroAt, at, look, diff, runes, trail, pro, pal, pals, worlds: W, stories: T, lost } = S.data, worlds = {}; for (const [id, { mark: m, ...w }] of Object.entries(W)) { const { id: i, freed, falls, faints, stars, t } = m?.run || {}; worlds[id] = m ? { ...w, mark: m.q ? { q: m.q, at: m.at, run: { id: i, freed, falls, faints, stars, t } } : m } : w; } return { met, heroAt, at, look, diff, runes, trail, pro, pal, kinds: Object.keys(pals), worlds, told: Math.max(T.length, lost || 0) }; };
  C.pocket = async () => { clearTimeout(sp); sp = 0; if (!S.brief() || !S.data.met) return; try { const c = await encode(slim()); if (c.length < 3000) cookie(c); } catch (e) { } };
  C.spare = () => { if (S.brief()) { clearTimeout(sp); sp = setTimeout(C.pocket, 1500); } }; document.addEventListener('visibilitychange', () => { if (document.hidden && sp) C.pocket(); });
  // At the start: the normal save is gone, but the spare copy may still be there.
  C.recall = async () => {
    if (S.had || !S.brief()) return; try {
      const m = document.cookie.match(new RegExp('(?:^|; )' + JAR + '=([\\w-]+)')); if (!m) return; const d = await decode(m[1]), names = {}; for (const k of d.kinds || []) { const w = SQ.WORLDS.find(x => x.friend === k); if (w) names[k] = SQ.STORY[w.id].names[0]; }
      merge(tidy({ ...d, pals: names }), 0); S.data.heroAt = Math.max(0, (d.heroAt || 0) - 1); /* her names are not in here, so her code must win later */ if (d.told > S.data.stories.length) S.data.lost = d.told; S.data.at = d.at || 0; C.back = true; S.keep();
    } catch (e) { }
  };

  /* ---------- A story as one tall illustrated page ---------- */
  C.canSave = () => !!C.files;
  C.card = async s => {
    await Promise.all(['72px "Berkshire Swash"', '34px Kalam'].map(f => document.fonts.load(f, s.title).catch(() => { }))); const W = 1200, m = 96, c = document.createElement('canvas'), x = c.getContext('2d'), tf = '400 34px Kalam, "Segoe Print", cursive'; x.font = tf; const lines = []; for (const p of s.text.split(/\n/)) { if (!p.trim()) { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); continue; } let l = ''; for (const w of p.split(/\s+/)) { if (l && x.measureText(l + ' ' + w).width > W - m * 2) { lines.push(l); l = w; } else l = l ? l + ' ' + w : w; } lines.push(l); }
    const pic = s.pic ? await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = s.pic; }) : null, ph = pic ? 640 : 0, lh = 50, H = Math.max(1500, 300 + (pic ? ph + 70 : 0) + lines.reduce((h, l) => h + (l ? lh : lh * .55), 0) + 150); c.width = W; c.height = H;
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fffaee'); g.addColorStop(.6, '#f8eed8'); g.addColorStop(1, '#ecdab6'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.strokeStyle = '#c9a86a'; x.lineWidth = 3; x.strokeRect(34, 34, W - 68, H - 68); x.lineWidth = 1; x.strokeRect(46, 46, W - 92, H - 92);
    x.fillStyle = '#2b1a3f'; x.textAlign = 'center'; x.font = '400 76px "Berkshire Swash", Georgia, serif'; x.fillText(s.title, W / 2, 158); x.font = '400 36px "Berkshire Swash", Georgia, serif'; x.fillStyle = '#6a2a92'; x.fillText('A story by ' + (s.by || S.data.name), W / 2, 216); let y = 262;
    if (pic) { const w = W - m * 2, k = Math.max(w / pic.width, ph / pic.height), sw = w / k, sh = ph / k; x.fillStyle = '#fffdf6'; x.shadowColor = 'rgba(60,30,20,.35)'; x.shadowBlur = 24; x.shadowOffsetY = 8; x.fillRect(m - 14, y - 14, w + 28, ph + 28); x.shadowColor = 'transparent'; x.drawImage(pic, (pic.width - sw) / 2, (pic.height - sh) / 2, sw, sh, m, y, w, ph); y += ph + 70; }
    y += 24; x.textAlign = 'left'; x.fillStyle = '#2b1a3f'; x.font = tf; for (const l of lines) { if (l) { x.fillText(l, m, y); y += lh; } else y += lh * .55; } x.textAlign = 'center'; x.font = '400 28px "Berkshire Swash", Georgia, serif'; x.fillStyle = '#6d5a80'; x.fillText(`Starquill, ${s.date}`, W / 2, H - 76);
    return new Promise(r => c.toBlob(r, 'image/jpeg', .92));
  };
  // Resolves to a short message for her.
  C.download = async s => {
    const blob = await C.card(s), name = `${s.title} by ${s.by || S.data.name}.jpg`.replace(/[\\/:*?"<>|]/g, ''); if (C.files === 'link') {
      // On a phone the share sheet has "Save Image", which puts it with her photos. A plain download is hard to find again there.
      if (SQ.isTouch() && navigator.canShare) try { const f = new File([blob], name, { type: 'image/jpeg' }); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return 'Done. \u201cSave Image\u201d keeps it with your photos.'; } } catch (e) { if (e && e.name === 'AbortError') return 'Not saved this time.'; }
      const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); return 'Saved. Look in your downloads.'; }
    try { await C.files.save({ filename: name, data: blob }); return 'Saved. Look in your downloads or photos.'; } catch (e) { return e && e.code === 'declined' ? 'Not saved this time.' : 'It could not be saved here. Try Copy Story instead.'; }
  };
})();
