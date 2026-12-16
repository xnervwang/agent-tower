// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The history list: the conversations of this window's session list, of every agent, in a box the page opens over
 * itself, as Codex's Recent chats and Claude Code's session history open in their panels. The chat page opens it from
 * the history button under its message box and from /history, above the message box; the sidebar's page also from the
 * history button in the view's title bar and from Session History, at its top, and the host closes it for that button's
 * Hide Session History. The sidebar's page without a conversation has it too. The rows come from the host
 * (src/host/history-list.js) while the box is open.
 *
 * The box has a search field at its top, which has the focus while the box is open and narrows the rows to those whose
 * title and agent hold every word typed; a line saying how many conversations run and how many wait for the user; and
 * the rows, most recently active first, each drawn as the Conversations view draws it (src/page/session-row.js), with
 * a label on those that wait for the user or run. Up and Down move along the rows, Enter opens the one marked, Esc and
 * a click outside the box close it. Hovering a row shows its Archive button in place of its time.
 *
 * A Codex page's header opens it as Codex's Recent chats: across the page under the header, "Search recent chats" in
 * its field with Clear search once something is typed, the typing matched against the titles alone, and only Codex's
 * conversations, each row its title and its time, with Needs approval or Needs input on one that waits for the user.
 * Its Archive button asks once more, as Confirm, before it archives; No chats yet or No chats found when it lists none.
 *
 * The logic that needs no DOM is exported for the tests (require) and is window.ChatHistoryLogic in the page; the box
 * is window.ChatHistory. The script needs src/page/session-row.js loaded before it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatHistoryLogic = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The words of a query, lower case. */
  const wordsOf = (q) => String(q || '').toLowerCase().split(/\s+/).filter(Boolean);

  /* Whether `row` matches every word of `query` in its title or its agent's name, or in its title alone with
     `titleOnly`; `labels` maps a source id to that name. An empty query matches every row. */
  function matches(row, query, labels, titleOnly = false) {
    const words = wordsOf(query);
    if (!words.length) return true;
    const label = titleOnly ? '' : (labels && labels[row.s]) || row.s || '';
    const text = `${row.title || ''} ${label}`.toLowerCase();
    return words.every((w) => text.includes(w));
  }

  /* The rows of `list` (the host's historyRows) that `query` keeps, in their order. With `own`, only those of the page's
     own agent (the source of list.self's row), as a Codex page's Recent chats lists Codex's chats, matched by their
     titles alone, every row there being Codex's. */
  function shown(list, query, own = false) {
    const labels = {};
    for (const s of (list && list.sources) || []) labels[s.id] = s.label;
    const rows = ((list && list.rows) || []).filter((r) => r && matches(r, query, labels, own));
    const self = own && list && list.self ? ((list && list.rows) || []).find((r) => r && r.id === list.self) : null;
    return self ? rows.filter((r) => r.s === self.s) : rows;
  }

  /* The line under the search field: how many conversations run, and how many wait for the user when any do. */
  function countWords(list) {
    const run = Number(list && list.running) || 0, wait = Number(list && list.waiting) || 0;
    const parts = [`${run} in progress`];
    if (wait) parts.push(`${wait} need${wait === 1 ? 's' : ''} you`);
    return parts.join(' · ');
  }

  /* The label on a row: what it waits for when it waits for the user, Running while a turn or background work runs.
     Codex's Recent chats (`recent`) labels only what waits. */
  function labelOf(row, recent = false) {
    if (!row) return { text: '', kind: '' };
    if (row.needs && row.wait) return { text: row.wait, kind: 'wait' };
    if (row.runs && !recent) return { text: 'Running', kind: 'run' };
    return { text: '', kind: '' };
  }

  /* The words of the empty list: while the rows have not come, when there are none, when none match. Codex's Recent
     chats (`recent`) says it in Codex's words. */
  function emptyWords(list, rows, recent = false) {
    if (!list) return 'Loading conversations…';
    const any = recent ? shown(list, '', true).length > 0 : ((list.rows || []).length > 0);
    if (!any) return recent ? 'No chats yet' : 'No conversations yet';
    if (!rows.length) return recent ? 'No chats found' : 'No conversations match';
    return '';
  }

  /* The row marked after a press of Up (-1) or Down (+1) from `at` among `n` rows: -1 for none. Down from none marks
     the first row, Up from none the last; the marks stop at either end. */
  function step(at, delta, n) {
    if (!(n > 0)) return -1;
    if (at < 0 || at >= n) return delta > 0 ? 0 : n - 1;
    return Math.max(0, Math.min(n - 1, at + delta));
  }

  return { matches, shown, countWords, labelOf, emptyWords, step, wordsOf };
}));

(function () {
  if (typeof window !== 'object' || !window || typeof document !== 'object' || typeof module === 'object') return;
  const L = window.ChatHistoryLogic;
  const Row = window.agentTowerSessionRow;
  if (!L || !Row) return;
  /* The page's inline script may already hold the VS Code API, which a page can acquire only once. */
  const shared = typeof window.ChatVsCodeApi === 'function' ? window.ChatVsCodeApi : null;
  if (!shared && typeof acquireVsCodeApi !== 'function') return;
  const api = shared ? shared() : acquireVsCodeApi();
  const send = (msg) => { try { api.postMessage(msg); } catch (_) { /* the host is gone */ } };

  const { el, icon, button, setText } = Row.kit(document);
  const SVG = 'http://www.w3.org/2000/svg';
  const searchIcon = () => {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    /* Its size is written on it too, so that it stays small while the stylesheet is not applied. */
    s.setAttribute('width', '16');
    s.setAttribute('height', '16');
    s.setAttribute('class', 'sl-icon');
    s.setAttribute('aria-hidden', 'true');
    for (const d of ['M7 3a4 4 0 1 1 0 8a4 4 0 0 1 0-8z', 'M10 10l3.5 3.5']) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.appendChild(p); }
    return s;
  };

  const box = el('div', 'hl-root');
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Conversation history');
  const search = el('div', 'hl-search');
  const input = el('input', 'hl-input');
  input.type = 'text';
  input.placeholder = 'Search conversations';
  input.setAttribute('aria-label', 'Search conversations by title or agent');
  input.spellcheck = false;
  /* Codex's Recent chats clears what is typed with a button at the field's end, while something is. */
  const clear = el('button', 'hl-clear');
  clear.type = 'button';
  clear.setAttribute('aria-label', 'Clear search');
  clear.title = '';
  clear.hidden = true;
  {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', '14'); s.setAttribute('height', '14'); s.setAttribute('class', 'sl-icon'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', 'M4.5 4.5l7 7M11.5 4.5l-7 7'); s.appendChild(p);
    clear.appendChild(s);
  }
  search.append(searchIcon(), input, clear);
  const head = el('div', 'hl-head');
  const headTitle = el('span', 'hl-title', 'Recent conversations');
  const headCount = el('span', 'hl-count', '');
  head.append(headTitle, headCount);
  const listEl = el('div', 'hl-list');
  listEl.setAttribute('role', 'listbox');
  listEl.setAttribute('aria-label', 'Conversations');
  const empty = el('div', 'hl-empty', '');
  box.append(search, head, listEl, empty);
  (document.body || document.documentElement).appendChild(box);

  let list = null;
  let at = -1;
  let opened = false;
  /* Open as a Codex page's Recent chats (open's `recent`). */
  let recent = false;
  const light = () => /\bvscode-(light|high-contrast-light)\b/.test(document.body.className);
  const labels = () => { const out = {}; for (const s of (list && list.sources) || []) out[s.id] = s.label; return out; };
  const logoOf = (sourceId) => { const l = list && list.logos && list.logos[sourceId]; return l ? (light() ? l.light : l.dark) || '' : ''; };
  const painter = Row.createRowPainter({
    el, icon, button, setText,
    themeColor: (id) => (id ? `var(--vscode-${String(id).replace(/\./g, '-')})` : ''),
    setLogo: (img, sourceId) => { const src = logoOf(sourceId) || Row.letterLogo(labels()[sourceId] || sourceId); if (img.getAttribute('src') !== src) img.setAttribute('src', src); img.alt = labels()[sourceId] || sourceId; },
    term: () => input.value.trim(),
    restricted: () => !!(list && list.restricted),
    sig: () => [input.value.trim(), light(), !!(list && list.restricted), list ? list.self : '', JSON.stringify((list && list.logos) || {}).length],
    filled: (r, row) => {
      r.setAttribute('role', 'option');
      r.title = row.hover || row.title || '';
      r.classList.toggle('sl-current', !!list && !!list.self && row.id === list.self);
      const tag = L.labelOf(row, recent);
      if (!r._tag) { r._tag = el('span', 'hl-tag'); r._p.time.before(r._tag); }
      r._tag.className = `hl-tag${tag.kind ? ` hl-${tag.kind}` : ''}`;
      setText(r._tag, tag.text);
      r._tag.hidden = !tag.text;
    },
    acts: ['archive'],
    draggable: false,
  });
  const cache = new Map();

  const rowsShown = () => [...listEl.children];
  function mark(i, scroll = true) {
    const rows = rowsShown();
    at = i;
    rows.forEach((r, k) => { r.classList.toggle('sl-hl', k === i); r.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    if (scroll && rows[i] && typeof rows[i].scrollIntoView === 'function') rows[i].scrollIntoView({ block: 'nearest' });
  }

  function draw() {
    const rows = list ? L.shown(list, input.value, recent) : [];
    const seen = new Set();
    let i = 0;
    for (const row of rows) {
      seen.add(row.key);
      let r = cache.get(row.key);
      if (!r) { r = painter.makeRow(); cache.set(row.key, r); }
      /* Codex's Recent chats says "just now" of a conversation active this minute. */
      painter.fillRow(r, recent && row.time === 'now' ? { ...row, time: 'just now' } : row, 'history');
      const there = listEl.children[i];
      if (there !== r) listEl.insertBefore(r, there || null);
      i++;
    }
    for (const [k, r] of cache) if (!seen.has(k)) { r.remove(); cache.delete(k); }
    setText(headCount, list ? L.countWords(list) : '');
    const none = L.emptyWords(list, rows, recent);
    clear.hidden = !recent || !input.value;
    setText(empty, none);
    empty.hidden = !none;
    if (at >= rows.length) at = rows.length - 1;
    mark(input.value.trim() && at < 0 && rows.length ? 0 : at, false);
  }

  /* `where` 'top' puts the box at the page's top right, as under the sidebar's title bar, or `top` and edgeAt (open()'s
     `opts.right`) from the page's top and right, as under a page's header; 'bottom' just above the message box, whose
     history button opened it, its right edge at the box's. */
  let edgeAt = 0;
  function place(where, top) {
    box.classList.toggle('hl-recent', recent);
    box.style.top = top > 0 && (recent || where !== 'bottom') ? `${top}px` : '';
    if (recent) {
      box.classList.remove('hl-bottom');
      box.style.bottom = '';
      box.style.right = '';
      box.style.maxHeight = `${Math.max(160, Math.min(480, window.innerHeight - 16 - (top > 0 ? top : 8)))}px`;
      return;
    }
    const dock = document.getElementById('bottom');
    const above = where === 'bottom' && dock ? Math.max(8, Math.round(window.innerHeight - dock.getBoundingClientRect().top + 8)) : 0;
    const form = above ? document.getElementById('composer') : null;
    const right = form ? Math.max(8, Math.round(window.innerWidth - form.getBoundingClientRect().right)) : where !== 'bottom' ? edgeAt : 0;
    box.classList.toggle('hl-bottom', !!above);
    box.style.bottom = above ? `${above}px` : '';
    box.style.right = right ? `${right}px` : '';
    box.style.maxHeight = `${Math.max(160, Math.min(480, window.innerHeight - 16 - (above || (top > 0 ? top - 8 : 0))))}px`;
  }

  /* `opts.recent` opens it as a Codex page's Recent chats, its top at `opts.top`; at the 'top' otherwise `opts.top` and
     `opts.right` place it under a page's header. */
  function open(where, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    if (!opened) recent = o.recent === true;
    edgeAt = Number(o.right) > 0 ? Number(o.right) : 0;
    input.placeholder = recent ? 'Search recent chats' : 'Search conversations';
    input.setAttribute('aria-label', recent ? 'Search recent chats' : 'Search conversations by title or agent');
    box.setAttribute('aria-label', recent ? 'Recent chats' : 'Conversation history');
    place(where, Number(o.top) || 0);
    if (!opened) {
      opened = true;
      box.hidden = false;
      at = -1;
      input.value = '';
      draw();
      send({ type: 'historyOpen' });
    }
    input.focus();
    input.select();
  }
  function close() {
    if (!opened) return;
    opened = false;
    box.hidden = true;
    send({ type: 'historyClose' });
  }
  function pick(r) {
    if (!r || !r._row) return;
    send({ type: 'historyPick', key: r._row.key });
    close();
  }

  input.addEventListener('input', () => { at = -1; draw(); });
  clear.addEventListener('click', () => { input.value = ''; at = -1; draw(); input.focus(); });
  box.addEventListener('keydown', (e) => {
    /* The page's own keys (Esc stops a turn, 1 to 9 answer a request) are not the box's. */
    e.stopPropagation();
    if (e.isComposing) return;
    const n = rowsShown().length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(L.step(at, e.key === 'ArrowDown' ? 1 : -1, n)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(rowsShown()[at >= 0 ? at : 0]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  /* Esc closes the box wherever the focus is, before the page takes it to stop a turn. */
  document.addEventListener('keydown', (e) => {
    if (opened && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
  listEl.addEventListener('click', (e) => {
    const r = e.target.closest('.sl-row');
    if (!r) return;
    const act = e.target.closest('.sl-act');
    if (act && act.dataset.act === 'archive') {
      e.stopPropagation();
      /* Codex's Recent chats asks once more: the button says Confirm, and a second click archives. */
      if (recent && !act.classList.contains('hl-confirm')) { confirmArchive(act, true); return; }
      confirmArchive(act, false);
      send({ type: 'historyArchive', key: r._row.key });
      return;
    }
    pick(r);
  });
  /* The Archive button of a row in Codex's Recent chats, turned into its Confirm (`on`) or back to its icon. */
  function confirmArchive(b, on) {
    if (on === b.classList.contains('hl-confirm')) return;
    if (on) { b._icon = [...b.childNodes]; b.replaceChildren(document.createTextNode('Confirm')); }
    else b.replaceChildren(...(b._icon || []));
    b.classList.toggle('hl-confirm', on);
    b.setAttribute('aria-label', on ? 'Confirm' : 'Archive');
  }
  /* A Confirm not taken goes back to the icon once the pointer leaves its row. */
  listEl.addEventListener('mouseout', (e) => {
    const r = e.target.closest && e.target.closest('.sl-row');
    if (!r || (e.relatedTarget && r.contains(e.relatedTarget))) return;
    const b = r.querySelector('.sl-act.hl-confirm');
    if (b) confirmArchive(b, false);
  });
  listEl.addEventListener('mousemove', (e) => {
    const r = e.target.closest('.sl-row');
    const i = r ? rowsShown().indexOf(r) : -1;
    if (i >= 0 && i !== at) mark(i, false);
  });
  /* A click outside the box closes it, except on a history button, which opens and closes it itself. */
  document.addEventListener('pointerdown', (e) => {
    if (!opened || box.contains(e.target) || (e.target.closest && e.target.closest('#historyBtn, #headHistory'))) return;
    close();
  }, true);
  window.addEventListener('resize', () => { if (opened) place(box.classList.contains('hl-bottom') ? 'bottom' : 'top', parseInt(box.style.top, 10) || 0); });

  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'historyShow') {
      if (m.toggle === true && opened) close();
      else { if (!opened) recent = false; open(m.at === 'bottom' ? 'bottom' : 'top'); }
    } else if (m.type === 'historyHide') close();
    else if (m.type === 'historyRows' && m.list && typeof m.list === 'object') {
      list = m.list;
      if (opened) draw();
    }
  });

  window.ChatHistory = { open, close, isOpen: () => opened };
  send({ type: 'historyReady' });
}());
