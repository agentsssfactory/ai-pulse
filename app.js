/* AI Pulse — daily AI news, tools, lab updates and research. Vanilla JS, no build step. */
(() => {
  'use strict';
  // Set by the downloadable Android app (WebView bridge); undefined in a normal browser
  const NATIVE = window.AIPulseNative || null;
  // True inside the downloaded Android / Windows apps (they add "AIPulseApp" to the user agent)
  const IN_APP = /AIPulseApp/.test(navigator.userAgent);

  const $ = (s) => document.querySelector(s);
  const CAT = { news: 'News', tools: 'AI Tool', labs: 'Lab Update', research: 'Research' };
  const TAB_TITLE = { all: 'Top stories', news: 'AI News', tools: 'New AI Tools', labs: 'Lab Updates', research: 'Research', saved: 'Saved for later' };
  const PAGE = 40;

  // ---------- storage (per device; every access guarded) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('aip.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('aip.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
  };

  const state = {
    items: [], updated: null, tab: 'all', q: '', shown: PAGE,
    saved: store.get('saved', {}),           // id -> { ...item, savedAt }
    read: new Set(store.get('read', [])),
    lastVisit: store.get('lastVisit', 0),
    current: null,
    textSize: store.get('textSize', 18),
  };
  // "New" means published since the visit before this one.
  const visitCutoff = state.lastVisit;
  store.set('lastVisit', Date.now());

  // ---------- helpers ----------
  const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
    return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  function dayGroup(ts) {
    const d = new Date(ts); const t = new Date(); t.setHours(0, 0, 0, 0);
    const diff = (t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5;
    if (diff <= 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return 'This week';
    return 'Earlier';
  }
  const readMins = (it) => Math.max(1, Math.round((it.body || []).join(' ').split(/\s+/).length / 220));
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2200);
  }
  const persistRead = () => store.set('read', [...state.read].slice(-3000));
  const persistSaved = () => { store.set('saved', state.saved); updateSavedCount(); };
  const updateSavedCount = () => { const n = Object.keys(state.saved).length; $('#savedCount').textContent = n || ''; };
  const byId = (id) => state.items.find((i) => i.id === id) || state.saved[id];

  // ---------- data ----------
  async function load(manual) {
    const btn = $('#refreshBtn'); btn.classList.add('spin');
    try {
      const res = await fetch('data/feed.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      state.items = data.items || []; state.updated = data.updated;
      store.set('feedCache', data);
      if (manual) toast('Up to date');
    } catch {
      const cached = store.get('feedCache', null);
      if (cached && !state.items.length) { state.items = cached.items; state.updated = cached.updated; }
      toast(navigator.onLine ? 'Could not refresh right now' : 'You are offline — showing saved copy');
    } finally {
      btn.classList.remove('spin');
      render();
      openFromHash();
    }
  }

  function visibleItems() {
    let list = state.tab === 'saved'
      ? Object.values(state.saved).sort((a, b) => b.savedAt - a.savedAt)
      : state.items.filter((i) => state.tab === 'all' || i.category === state.tab);
    if (state.tab === 'all') list = topMix(list);
    const q = state.q.trim().toLowerCase();
    if (q) list = list.filter((i) => `${i.title} ${i.summary} ${i.source} ${i.author || ''}`.toLowerCase().includes(q));
    return list;
  }
  // "Top": newest first, but don't let one prolific source flood the screen.
  function topMix(list) {
    const per = {}; const extra = new Set();
    for (const i of list) {
      const k = i.source + '|' + dayGroup(i.ts);
      per[k] = (per[k] || 0) + 1;
      if (per[k] > 3 || i.undated) extra.add(i);
    }
    return [...list].sort((a, b) => {
      if (dayGroup(a.ts) !== dayGroup(b.ts)) return b.ts - a.ts;
      return (extra.has(a) - extra.has(b)) || b.ts - a.ts;
    });
  }

  // ---------- render list ----------
  function cardHtml(it, lead) {
    const saved = !!state.saved[it.id];
    const isNew = it.ts > visitCutoff && visitCutoff && !state.read.has(it.id);
    const img = safeUrl(it.image);
    return `<article class="card${lead ? ' lead' : ''}${state.read.has(it.id) ? ' read' : ''}${state.current?.id === it.id ? ' active' : ''}" data-id="${esc(it.id)}" tabindex="0">
      <div class="card-main">
        <div class="card-meta">${isNew ? '<span class="new-dot" title="New since your last visit"></span>' : ''}<span class="badge ${esc(it.category)}">${CAT[it.category] || ''}</span><span class="src">${esc(it.source)}</span><span>·</span><span>${ago(it.ts)}</span></div>
        <h2 class="card-title">${esc(it.title)}</h2>
        ${it.summary ? `<p class="card-sum">${esc(it.summary)}</p>` : ''}
      </div>
      ${img ? `<img class="thumb" src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      <div class="card-actions">
        <button class="icon-btn${saved ? ' on' : ''}" data-act="save" title="${saved ? 'Remove from saved' : 'Save'}"><svg><use href="#i-bookmark${saved ? '-fill' : ''}"/></svg><span>${saved ? 'Saved' : 'Save'}</span></button>
        <button class="icon-btn" data-act="share" title="Share"><svg><use href="#i-share"/></svg><span>Share</span></button>
        <span class="spacer"></span>
        <button class="icon-btn" data-act="open" title="Open original"><svg><use href="#i-external"/></svg></button>
      </div>
    </article>`;
  }

  function render() {
    const list = visibleItems();
    const head = $('#feedHead');
    const today = state.items.filter((i) => dayGroup(i.ts) === 'Today').length;
    const meta = state.tab === 'saved'
      ? `${list.length} saved on this device`
      : state.updated ? `Updated ${ago(Date.parse(state.updated))} · ${today} stories today` : '';
    head.innerHTML = `<div><h1>${TAB_TITLE[state.tab]}</h1><div class="meta">${esc(meta)}</div></div>` +
      (state.tab === 'saved' ? `<div class="tools"><button class="ghost-btn" id="exportBtn">Export</button><button class="ghost-btn" id="importBtn">Import</button></div>` : '');

    const el = $('#list');
    if (!state.items.length && state.tab !== 'saved') { el.innerHTML = '<div class="skeleton"></div>'.repeat(5); return; }
    if (!list.length) {
      el.innerHTML = state.tab === 'saved' && !state.q
        ? '<div class="empty"><strong>Nothing saved yet</strong>Tap the bookmark on any story to keep it here, even offline.</div>'
        : '<div class="empty"><strong>No matches</strong>Try a different word or section.</div>';
      return;
    }
    let html = ''; let group = '';
    // Lead with the newest story that has a picture, from today's top group.
    if (state.tab !== 'saved' && !state.q) {
      const li = list.findIndex((i, n) => n < 12 && safeUrl(i.image) && !i.undated && dayGroup(i.ts) === dayGroup(list[0].ts));
      if (li > 0) list.unshift(list.splice(li, 1)[0]);
    }
    const page = list.slice(0, state.shown);
    page.forEach((it, idx) => {
      if (state.tab !== 'saved' && !state.q) {
        const g = dayGroup(it.ts);
        if (g !== group) { group = g; html += `<div class="group-label">${g}</div>`; }
      }
      html += cardHtml(it, idx === 0 && state.tab !== 'saved' && !state.q && !!safeUrl(it.image));
    });
    if (list.length > state.shown) html += `<button class="ghost-btn more-btn" id="moreBtn">Show more (${list.length - state.shown})</button>`;
    el.innerHTML = html;
  }

  function refreshCard(id) {
    document.querySelectorAll(`.card[data-id="${CSS.escape(id)}"]`).forEach((c) => {
      const it = byId(id); if (!it) return;
      const lead = c.classList.contains('lead');
      c.outerHTML = cardHtml(it, lead);
    });
  }

  // ---------- reader ----------
  function openReader(id, push = true) {
    const it = byId(id); if (!it) return;
    state.current = it;
    state.read.add(id); persistRead();
    const img = safeUrl(it.image);
    const body = (it.body || []).length ? it.body : (it.summary ? [it.summary] : []);
    $('#rBody').innerHTML = `
      <div class="r-meta"><span class="badge ${esc(it.category)}">${CAT[it.category] || ''}</span><span>${esc(it.source)}</span><span>·</span><span>${new Date(it.ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
      <h1>${esc(it.title)}</h1>
      <div class="r-byline">${it.author ? 'By ' + esc(it.author) + ' · ' : ''}${readMins(it)} min read</div>
      ${img ? `<img class="r-hero" src="${esc(img)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      <div class="r-text">${body.map((p) => `<p>${esc(p)}</p>`).join('') || '<p>This source only shares a headline. Open the full article to read it.</p>'}</div>
      <div class="r-actions">
        <a class="primary-btn" href="${esc(safeUrl(it.link))}" target="_blank" rel="noopener">Read full article on ${esc(it.source)} <svg><use href="#i-external"/></svg></a>
        <button class="secondary-btn" data-ract="share"><svg><use href="#i-share"/></svg>Share</button>
        <button class="secondary-btn" data-ract="copy"><svg><use href="#i-link"/></svg>Copy link</button>
      </div>
      <p class="r-note">Preview from ${esc(it.source)}'s public feed. The full story, images and comments are on the original site.</p>`;
    syncReaderSave();
    $('#readerEmpty').hidden = true; $('#readerCard').hidden = false;
    $('#reader').classList.add('open'); document.body.classList.add('reading');
    $('#rScroll').scrollTop = 0;
    document.querySelectorAll('.card.active').forEach((c) => c.classList.remove('active'));
    refreshCard(id);
    if (push) history.pushState({ story: id }, '', '#story=' + encodeURIComponent(id));
  }
  function closeReader(fromPop) {
    $('#reader').classList.remove('open'); document.body.classList.remove('reading');
    if (!fromPop && location.hash.startsWith('#story=')) history.back();
  }
  function syncReaderSave() {
    const it = state.current; if (!it) return;
    const on = !!state.saved[it.id];
    const b = $('#rSave'); b.classList.toggle('on', on); b.title = on ? 'Remove from saved' : 'Save';
    b.innerHTML = `<svg><use href="#i-bookmark${on ? '-fill' : ''}"/></svg>`;
  }
  function openFromHash() {
    const m = location.hash.match(/^#story=(.+)$/);
    if (m && byId(decodeURIComponent(m[1]))) openReader(decodeURIComponent(m[1]), false);
  }

  // ---------- actions ----------
  function toggleSave(id) {
    const it = byId(id); if (!it) return;
    if (state.saved[id]) { delete state.saved[id]; toast('Removed from saved'); }
    else { state.saved[id] = { ...it, savedAt: Date.now() }; toast('Saved — find it under Saved'); }
    persistSaved();
    if (state.tab === 'saved') render(); else refreshCard(id);
    if (state.current?.id === id) syncReaderSave();
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Link copied'); }
    catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Link copied'); } catch { toast('Copy failed'); }
      ta.remove();
    }
  }

  async function share(id) {
    const it = byId(id); if (!it) return;
    const data = { title: it.title, text: `${it.title} — via ${it.source}`, url: it.link };
    // Inside the Android app: hand off to Android's own share menu
    if (NATIVE) { NATIVE.share(data.title, data.text, data.url); return; }
    // Phones (and Windows/Chrome) get the system share sheet: WhatsApp, Telegram, Gmail, etc.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    openShareSheet(it);
  }

  function openShareSheet(it) {
    const u = encodeURIComponent(it.link), t = encodeURIComponent(it.title), tu = encodeURIComponent(`${it.title}\n${it.link}`);
    const opts = [
      ['WhatsApp', '#25D366', 'W', `https://wa.me/?text=${tu}`],
      ['Telegram', '#229ED9', 'T', `https://t.me/share/url?url=${u}&text=${t}`],
      ['LinkedIn', '#0A66C2', 'in', `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
      ['X', '#111111', 'X', `https://x.com/intent/post?text=${t}&url=${u}`],
      ['Facebook', '#1877F2', 'f', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
      ['Reddit', '#FF4500', 'r', `https://www.reddit.com/submit?url=${u}&title=${t}`],
      ['Email', '#5b4ce6', '@', `mailto:?subject=${t}&body=${tu}`],
    ];
    let html = opts.map(([n, c, g, href]) => `<a href="${esc(href)}" target="_blank" rel="noopener"><span class="ico" style="background:${c}">${g}</span>${n}</a>`).join('');
    html += `<button data-sact="copy"><span class="ico" style="background:#4a5263"><svg><use href="#i-link"/></svg></span>Copy link</button>`;
    if (navigator.share) html += `<button data-sact="native"><span class="ico" style="background:#0f9f6e"><svg><use href="#i-share"/></svg></span>More…</button>`;
    $('#shareGrid').innerHTML = html;
    $('#shareSub').textContent = it.title;
    $('#shareSheet').dataset.id = it.id;
    $('#shareSheet').hidden = false; $('#sheetBackdrop').hidden = false;
  }
  function closeShareSheet() { $('#shareSheet').hidden = true; $('#sheetBackdrop').hidden = true; }

  function exportSaved() {
    const json = JSON.stringify({ app: 'ai-pulse', exported: new Date().toISOString(), saved: Object.values(state.saved) }, null, 1);
    // Android app: share the backup (Drive, Gmail, WhatsApp…) because a WebView cannot download files
    if (NATIVE && NATIVE.shareFile) { NATIVE.shareFile(`ai-pulse-saved-${new Date().toISOString().slice(0, 10)}.json`, json); return; }
    const blob = new Blob([JSON.stringify({ app: 'ai-pulse', exported: new Date().toISOString(), saved: Object.values(state.saved) }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `ai-pulse-saved-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importSaved() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      try {
        const data = JSON.parse(await inp.files[0].text());
        let n = 0;
        for (const it of data.saved || []) {
          if (it && it.id && it.title && safeUrl(it.link) && !state.saved[it.id]) {
            state.saved[it.id] = { id: String(it.id), title: String(it.title), link: it.link, summary: String(it.summary || ''), body: Array.isArray(it.body) ? it.body.map(String) : [], author: String(it.author || ''), image: safeUrl(it.image), source: String(it.source || ''), category: CAT[it.category] ? it.category : 'news', ts: Number(it.ts) || Date.now(), savedAt: Number(it.savedAt) || Date.now() };
            n++;
          }
        }
        persistSaved(); render(); toast(`Imported ${n} saved ${n === 1 ? 'story' : 'stories'}`);
      } catch { toast('That file could not be read'); }
    };
    inp.click();
  }

  // ---------- events ----------
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
    state.tab = b.dataset.tab; state.shown = PAGE; store.set('tab', state.tab);
    render(); window.scrollTo({ top: 0 });
  });

  $('#list').addEventListener('click', (e) => {
    if (e.target.id === 'moreBtn') { state.shown += PAGE; render(); return; }
    const card = e.target.closest('.card'); if (!card) return;
    const id = card.dataset.id;
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'save') return toggleSave(id);
    if (act === 'share') return share(id);
    if (act === 'open') { state.read.add(id); persistRead(); refreshCard(id); return window.open(byId(id).link, '_blank', 'noopener'); }
    openReader(id);
  });
  $('#list').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('card')) openReader(e.target.dataset.id);
  });
  $('#feedHead').addEventListener('click', (e) => {
    if (e.target.id === 'exportBtn') exportSaved();
    if (e.target.id === 'importBtn') importSaved();
  });

  $('#rBack').addEventListener('click', () => closeReader());
  $('#rSave').addEventListener('click', () => state.current && toggleSave(state.current.id));
  $('#rShare').addEventListener('click', () => state.current && share(state.current.id));
  $('#rText').addEventListener('click', () => {
    const sizes = [16, 18, 20, 22]; state.textSize = sizes[(sizes.indexOf(state.textSize) + 1) % sizes.length];
    document.documentElement.style.setProperty('--reader-size', state.textSize + 'px'); store.set('textSize', state.textSize);
    toast(`Text size ${state.textSize}`);
  });
  $('#rBody').addEventListener('click', (e) => {
    const a = e.target.closest('[data-ract]')?.dataset.ract; if (!a || !state.current) return;
    if (a === 'share') share(state.current.id);
    if (a === 'copy') copy(state.current.link);
  });
  window.addEventListener('popstate', () => { if (!location.hash.startsWith('#story=')) closeReader(true); else openFromHash(); });

  $('#shareClose').addEventListener('click', closeShareSheet);
  $('#sheetBackdrop').addEventListener('click', closeShareSheet);
  $('#shareGrid').addEventListener('click', async (e) => {
    const it = byId($('#shareSheet').dataset.id); if (!it) return;
    const a = e.target.closest('[data-sact]')?.dataset.sact;
    if (a === 'copy') { await copy(it.link); closeShareSheet(); }
    else if (a === 'native') { closeShareSheet(); if (NATIVE) { NATIVE.share(it.title, it.title, it.link); return; } try { await navigator.share({ title: it.title, text: it.title, url: it.link }); } catch { /* cancelled */ } }
    else if (e.target.closest('a')) setTimeout(closeShareSheet, 150);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#shareSheet').hidden) closeShareSheet();
    else if ($('#reader').classList.contains('open')) closeReader();
  });

  let qTimer;
  $('#q').addEventListener('input', (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value; state.shown = PAGE; render(); }, 120); });
  $('#searchToggle').addEventListener('click', () => {
    const s = $('.search'); s.classList.toggle('open');
    if (s.classList.contains('open')) $('#q').focus();
  });
  $('#q').addEventListener('blur', () => { if (!$('#q').value) $('.search').classList.remove('open'); });

  $('#refreshBtn').addEventListener('click', () => load(true));

  // theme
  function applyTheme(t) {
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    $('#themeBtn').innerHTML = `<svg><use href="#i-${dark ? 'sun' : 'moon'}"/></svg>`;
  }
  $('#themeBtn').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    const t = dark ? 'light' : 'dark'; store.set('theme', t); applyTheme(t);
  });

  // "Get app" download link: hidden inside the downloaded apps themselves
  if (IN_APP) { const g = $('#getAppBtn'); if (g) g.hidden = true; }

  // install (Android Chrome, desktop Chrome/Edge)
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (!IN_APP) $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => {
    if (!installEvt) return; installEvt.prompt();
    await installEvt.userChoice.catch(() => null); installEvt = null; $('#installBtn').hidden = true;
  });
  window.addEventListener('appinstalled', () => { $('#installBtn').hidden = true; toast('AI Pulse installed'); });

  // refresh when the app comes back to the foreground after a while
  let lastLoad = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastLoad > 20 * 60e3) { lastLoad = Date.now(); load(); }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ });
  }

  // ---------- start ----------
  applyTheme(store.get('theme', null));
  document.documentElement.style.setProperty('--reader-size', state.textSize + 'px');
  const startTab = new URLSearchParams(location.search).get('tab') || store.get('tab', 'all');
  const tb = document.querySelector(`#tabs button[data-tab="${CSS.escape(startTab)}"]`);
  if (tb) tb.click();
  updateSavedCount();
  const cached = store.get('feedCache', null);
  if (cached) { state.items = cached.items || []; state.updated = cached.updated; }
  render();
  load();
})();
