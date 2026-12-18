// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Bookmarks panel of a chat page in a tab, as the Claude Code panel's: the header's Bookmarks opens it to the right
 * of the conversation, or under it in a page 500px wide or less. It lists the bookmarked replies in the order they were
 * written, each with its first line and how long ago it was written; a click on one shows that reply under the list,
 * with Show in session, which goes to it in the conversation, and Remove bookmark. Its × or Esc closes it. Its edge can
 * be dragged, moved with the arrow keys, or double-clicked to give it back its default size; the size the user gave it
 * is kept in the page's saved state as `panelSize`, one size for every conversation the page shows, as the Claude Code
 * panel keeps its own.
 *
 * chat.js loads this file as window.BookmarksPanel and makes one with create(); rowsOf(), firstLine(), ago(),
 * savedSize(), dragged() and extent() are the logic, for the tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BookmarksPanel = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The Claude Code panel's words. */
  const TITLE = 'Bookmarks';
  const RESIZE = 'Resize bookmarks panel';
  const LIST = 'Bookmarked responses';
  const EMPTY = 'Bookmark a response with the bookmark button under it to keep it here.';
  const PICK = 'Click a bookmark to show it here.';
  const SHOW = 'Show in session';
  const GONE = 'No longer shown in the session';
  const REMOVE = 'Remove bookmark';
  const CLOSE = 'Close';
  /* The Claude Code panel's sizes: the least width and height the edge goes to, the share of the page the panel takes
     at most, the largest size kept, an arrow key's step, the page width at which it goes under the conversation, and
     its size before the user gives it one: [least, share of the page, most]. */
  const MIN_WIDTH = 200;
  const MIN_HEIGHT = 140;
  const MAX_SHARE = 0.7;
  const MAX_KEPT = 4000;
  const KEY_STEP = 16;
  const STACKED = '(max-width: 500px)';
  const DEFAULT_WIDTH = [240, 0.3, 420];
  const DEFAULT_HEIGHT = [180, 0.45, 360];
  /* A press on the edge resizes once it has moved this far; a double click this soon after a drag is part of it. */
  const MOVED_PX = 4;
  const RESET_MS = 500;
  /* How often the times in the list are written again. */
  const TICK_MS = 60000;

  /* A line with its links as the page draws them: an image by its description, a link by its words, an address in
     angle brackets by the address; inside code ticks a link is written as it is. */
  const LINKS = /(`[^`]*`)|!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+(?:"[^"]*"|'[^']*'))?\)|<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^<>\s]*|[^<>\s@]+@[^<>\s@]+)>/g;
  const plainLinks = (line) => line.replace(LINKS, (all, code, words, address) => (code !== undefined ? code : words !== undefined ? words : address));
  /* The words a row shows for a reply, as the Claude Code panel picks them: the first line with words outside a code
     block, without its heading, list or quote mark, bold, italics or code ticks, at most 300 characters; else the first
     line inside a code block; else the whole text on one line. A link in it shows its words, as the reply under the
     list shows it. */
  function firstLine(text) {
    const all = String(text || '');
    let fenced = false;
    let code = null;
    for (const raw of all.split('\n')) {
      const line = raw.trim();
      if (line.startsWith('```')) { fenced = !fenced; continue; }
      if (!line) continue;
      if (fenced) { if (code === null) code = line; continue; }
      const words = plainLinks(line).slice(0, 300).replace(/^#+\s+|^[-*>]\s+|^\d+\.\s+/, '').replace(/(\*\*|\*)(\S(?:.*?\S)?)\1/g, '$2')
        .replace(/`([^`]*)`/g, '$1').trim();
      if (words && !/^[-*_=\s]+$/.test(words)) return words;
    }
    return code !== null ? code : all.trim().replace(/\s+/g, ' ');
  }
  /* How long before `now` the time `at` was, in the Claude Code panel's words. */
  function ago(at, now) {
    const s = Math.floor((now - at) / 1000);
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  }
  /* The rows of the list: of `items` ({ id, kind, text, at, hidden, turnError }) in their order, the replies whose ids
     are in `marks` (a Set or an array), the error a turn ended with among them, as the Claude Code panel lists a failed
     reply it has bookmarked, each { id, label, at } with `at` 0 when the reply has no time. */
  const markable = (it) => it.kind === 'text' || (it.kind === 'notice' && it.turnError === true);
  function rowsOf(items, marks) {
    const set = marks instanceof Set ? marks : new Set(Array.isArray(marks) ? marks : []);
    return (Array.isArray(items) ? items : []).filter((it) => it && markable(it) && it.hidden !== true && set.has(it.id))
      .map((it) => ({ id: it.id, label: firstLine(it.text), at: Number.isFinite(it.at) && it.at > 0 ? it.at : 0 }));
  }
  /* The size kept in the saved state, as the panel reads it back: a width and a height, each only when it is a number,
     rounded and kept between the least size and MAX_KEPT. */
  function savedSize(saved) {
    const out = {};
    const s = saved && typeof saved === 'object' ? saved : {};
    if (typeof s.width === 'number' && Number.isFinite(s.width)) out.width = Math.round(Math.min(MAX_KEPT, Math.max(MIN_WIDTH, s.width)));
    if (typeof s.height === 'number' && Number.isFinite(s.height)) out.height = Math.round(Math.min(MAX_KEPT, Math.max(MIN_HEIGHT, s.height)));
    return out;
  }
  /* The size a drag or an arrow key gives the panel: `size` kept between `least` and MAX_SHARE of `room`, the width or
     height of the part of the page the panel and the conversation share, and never under `least`. */
  function dragged(size, least, room) {
    const most = Math.max(least, Math.floor(room * MAX_SHARE));
    return Math.round(Math.min(most, Math.max(least, size)));
  }
  /* The panel's width (or under the conversation, its height) in a part of the page `room` wide (or high): the size the
     user gave it, between the least size and MAX_SHARE of `room`, or else its default share of `room` between that
     default's least and most. */
  function extent(stacked, size, room) {
    const given = stacked ? size && size.height : size && size.width;
    if (typeof given === 'number') return Math.round(Math.max(stacked ? MIN_HEIGHT : MIN_WIDTH, Math.min(given, room * MAX_SHARE)));
    const [least, share, most] = stacked ? DEFAULT_HEIGHT : DEFAULT_WIDTH;
    return Math.round(Math.max(least, Math.min(room * share, most)));
  }

  /* deps: { api, el, icon, button (the header's Bookmarks), middle and bottom (the page's #middle and #bottom, which make
     room for the panel), render(target, markdown), items(), marks(), now(), shown(id), jump(id), unmark(id) }. */
  function create({ api, el, icon, button, middle, bottom, render, items, marks, now, shown, jump, unmark }) {
    const panel = el('aside', 'marks-panel');
    panel.id = 'marksPanel';
    panel.hidden = true;
    panel.setAttribute('aria-labelledby', 'marksTitle');
    const handle = el('div', 'marks-resize');
    handle.tabIndex = 0;
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-label', RESIZE);
    const head = el('div', 'marks-head');
    const mark = icon('bookmark');
    mark.classList.add('marks-icon');
    const title = el('span', 'marks-title', TITLE);
    title.id = 'marksTitle';
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    const close = el('button', 'marks-close');
    close.type = 'button';
    close.title = CLOSE;
    close.setAttribute('aria-label', CLOSE);
    close.setAttribute('aria-describedby', 'marksTitle');
    close.append(icon('close'));
    head.append(mark, title, close);
    const body = el('div', 'marks-body');
    const list = el('ul', 'marks-list');
    list.setAttribute('aria-label', LIST);
    const reprint = el('div', 'marks-reprint');
    panel.append(handle, head, body);
    document.body.appendChild(panel);

    const media = typeof window.matchMedia === 'function' ? window.matchMedia(STACKED) : null;
    const stacked = () => !!(media && media.matches);
    let size = savedSize((api.getState() || {}).panelSize);
    let open = false;
    let selected = null;
    let listKey = null;
    let reprintKey = null;
    let tick = 0;

    function save() {
      api.setState({ ...(api.getState() || {}), panelSize: size });
    }
    /* The part of the page the panel shares with the conversation: the page's width, or its height under the header. */
    const roomOf = (st) => (st ? Math.max(0, window.innerHeight - (middle ? middle.offsetTop : 0))
      : document.documentElement.clientWidth || window.innerWidth);
    /* The panel takes the right of the page from the header down, or the bottom under the conversation, and the
       conversation and the message box move out from under it. */
    function layout() {
      document.body.classList.toggle('marks-open', open);
      const st = stacked();
      panel.classList.toggle('stacked', st);
      const px = open ? extent(st, size, roomOf(st)) : 0;
      const put = (e, prop, v) => { if (e && e.style[prop] !== v) e.style[prop] = v; };
      put(panel, 'top', open && !st ? `${middle ? middle.offsetTop : 0}px` : '');
      put(panel, 'width', open && !st ? `${px}px` : '');
      put(panel, 'height', open && st ? `${px}px` : '');
      put(middle, 'marginRight', open && !st ? `${px}px` : '');
      put(middle, 'marginBottom', open && st ? `${px}px` : '');
      put(bottom, 'right', open && !st ? `${px}px` : '');
      put(bottom, 'bottom', open && st ? `${px}px` : '');
      if (!open) return;
      const least = st ? MIN_HEIGHT : MIN_WIDTH;
      handle.setAttribute('aria-orientation', st ? 'horizontal' : 'vertical');
      handle.setAttribute('aria-valuemin', String(least));
      handle.setAttribute('aria-valuenow', String(px));
      handle.setAttribute('aria-valuemax', String(Math.max(least, Math.floor(roomOf(st) * MAX_SHARE))));
    }
    function resize(st, px) {
      size = savedSize({ ...size, [st ? 'height' : 'width']: px });
      layout();
    }

    /* The list is written again only when its rows, their times or the reply picked changed, and the reply under it
       only when the reply picked, its words or whether the conversation shows it changed; a row that had the focus
       keeps it. */
    function paint() {
      if (button) {
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
        button.setAttribute('aria-pressed', open ? 'true' : 'false');
      }
      if (!open) return;
      const all = typeof items === 'function' ? items() : [];
      const rows = rowsOf(all, marks());
      if (selected !== null && !rows.some((r) => r.id === selected)) selected = null;
      const t = now();
      const shownRows = rows.map((r) => ({ ...r, when: r.at ? ago(r.at, t) : '' }));
      const key = JSON.stringify([selected, shownRows.map((r) => [r.id, r.label, r.when])]);
      if (key !== listKey) {
        listKey = key;
        const had = panel.contains(document.activeElement) && document.activeElement.classList.contains('marks-row')
          ? document.activeElement.dataset.id : null;
        const top = list.scrollTop;
        list.replaceChildren(...shownRows.map((r) => {
          const li = el('li');
          const row = el('button', `marks-row${r.id === selected ? ' selected' : ''}`);
          row.type = 'button';
          row.dataset.id = r.id;
          row.setAttribute('aria-current', r.id === selected ? 'true' : 'false');
          row.append(el('span', 'marks-text', r.label));
          if (r.when) row.append(el('span', 'marks-time', r.when));
          li.append(row);
          return li;
        }));
        list.scrollTop = top;
        if (had !== null) {
          const again = [...list.querySelectorAll('.marks-row')].find((b) => b.dataset.id === had);
          if (again) again.focus({ preventScroll: true });
        }
      }
      const pick = selected !== null ? all.find((it) => it && it.id === selected) : null;
      const isShown = !!pick && shown(pick.id);
      const rkey = !rows.length ? 'empty' : pick ? JSON.stringify([pick.id, pick.text || '', isShown]) : 'pick';
      if (rkey !== reprintKey) {
        reprintKey = rkey;
        if (rows.length && pick) {
          const acts = el('div', 'marks-reprint-acts');
          if (isShown) {
            const go = el('button', 'marks-link', SHOW);
            go.type = 'button';
            acts.append(go);
          } else acts.append(el('span', 'marks-gone', GONE));
          const remove = el('button', 'marks-remove');
          remove.type = 'button';
          remove.title = REMOVE;
          remove.setAttribute('aria-label', REMOVE);
          remove.append(icon('bookmark'));
          acts.append(remove);
          const text = el('div', 'marks-reprint-text md');
          render(text, pick.text || '');
          reprint.replaceChildren(acts, text);
        }
        body.replaceChildren(...(!rows.length ? [el('p', 'marks-msg', EMPTY)] : [list, pick ? reprint : el('p', 'marks-msg marks-pick', PICK)]));
      }
    }

    /* Opened with the keyboard, the focus goes to the reply picked, or the first one. */
    function show(byKey) {
      if (open) return;
      open = true;
      panel.hidden = false;
      listKey = null;
      reprintKey = null;
      layout();
      paint();
      clearInterval(tick);
      tick = setInterval(() => { listKey = null; paint(); }, TICK_MS);
      if (byKey) {
        const to = list.querySelector('.marks-row.selected') || list.querySelector('.marks-row');
        if (to) to.focus();
      }
    }
    /* Closing it with the focus in it gives the focus to the header's Bookmarks. */
    function hide() {
      if (!open) return;
      const had = panel.contains(document.activeElement);
      open = false;
      panel.hidden = true;
      clearInterval(tick);
      tick = 0;
      layout();
      paint();
      if (had && button) button.focus();
    }
    const toggle = (byKey) => (open ? hide() : show(byKey));
    const plainEsc = (e) => e.key === 'Escape' && !e.isComposing && e.keyCode !== 229 && !e.repeat && !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey);

    if (button) {
      button.title = TITLE;
      button.setAttribute('aria-label', TITLE);
      button.disabled = false;
      /* A click from the keyboard (Enter or Space) has no click count. */
      button.addEventListener('click', (e) => toggle(e.detail === 0));
      button.addEventListener('keydown', (e) => {
        if (open && plainEsc(e)) { e.preventDefault(); hide(); } else if (e.repeat && e.key === 'Enter') e.preventDefault();
      });
    }
    close.addEventListener('click', hide);
    /* Esc in the panel closes it, and so does not reach the page's own Esc, which would stop the turn. */
    panel.addEventListener('keydown', (e) => { if (plainEsc(e)) { e.preventDefault(); hide(); } });
    body.addEventListener('click', (e) => {
      const row = e.target.closest('.marks-row');
      if (row) {
        selected = row.dataset.id;
        paint();
        const again = [...list.querySelectorAll('.marks-row')].find((b) => b.dataset.id === selected);
        if (again) again.focus({ preventScroll: true });
        return;
      }
      if (e.target.closest('.marks-link')) { if (selected !== null) jump(selected); return; }
      if (e.target.closest('.marks-remove') && selected !== null) {
        const id = selected;
        selected = null;
        unmark(id);
        paint();
        const next = list.querySelector('.marks-row');
        (next && next.isConnected ? next : close).focus();
      }
    });

    /* The edge: a drag from it, the arrow keys on it, or a double click on it, which gives back the default size. */
    let drag = null;
    let dragEnd = 0;
    const measure = (st) => ({ size: st ? panel.offsetHeight : panel.offsetWidth, room: roomOf(st) });
    handle.addEventListener('pointerdown', (e) => {
      if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const st = stacked();
      const m = measure(st);
      e.preventDefault();
      /* A pointer that is no longer down cannot be captured; the drag then follows it while it stays on the edge. */
      try { if (handle.setPointerCapture) handle.setPointerCapture(e.pointerId); } catch (_) { /* not captured */ }
      drag = { id: e.pointerId, st, least: st ? MIN_HEIGHT : MIN_WIDTH, from: st ? e.clientY : e.clientX, size: m.size, room: m.room, moved: false };
      handle.classList.add('resizing');
    });
    handle.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const at = drag.st ? e.clientY : e.clientX;
      if (Math.abs(drag.from - at) > MOVED_PX) drag.moved = true;
      if (drag.moved) resize(drag.st, dragged(drag.size + (drag.from - at), drag.least, drag.room));
    });
    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      handle.classList.remove('resizing');
      if (moved) { dragEnd = Date.now(); save(); }
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, endDrag);
    handle.addEventListener('dblclick', () => {
      if (Date.now() - dragEnd < RESET_MS) return;
      const next = { ...size };
      delete next[stacked() ? 'height' : 'width'];
      size = next;
      layout();
      save();
    });
    handle.addEventListener('keydown', (e) => {
      const st = stacked();
      const grow = st ? 'ArrowUp' : 'ArrowLeft';
      const shrink = st ? 'ArrowDown' : 'ArrowRight';
      if (e.key !== grow && e.key !== shrink) return;
      e.preventDefault();
      const m = measure(st);
      resize(st, dragged(m.size + (e.key === grow ? KEY_STEP : -KEY_STEP), st ? MIN_HEIGHT : MIN_WIDTH, m.room));
      save();
    });
    /* The header, a bar over the log or the page changing size moves the panel and its share of the page with them. */
    window.addEventListener('resize', () => { if (open) layout(); });
    if (media && typeof media.addEventListener === 'function') media.addEventListener('change', () => { if (open) layout(); });
    if (middle && typeof ResizeObserver === 'function') new ResizeObserver(() => { if (open) layout(); }).observe(middle);

    return { el: panel, show, hide, toggle, paint, isOpen: () => open };
  }

  return { create, rowsOf, firstLine, ago, savedSize, dragged, extent, TITLE, EMPTY, PICK, RESIZE, MIN_WIDTH, MIN_HEIGHT, MAX_SHARE, KEY_STEP, STACKED };
}));
