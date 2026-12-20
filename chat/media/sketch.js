// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sketch on every chat page, as Codex's composer has it: a row "Sketch — Draw a sketch" in the "+" and "@" menus and
 * /sketch in the "/" menu (draw and drawing find it too), which opens an editor to draw in; what is drawn is attached to
 * the message as a picture, Sketch.png, through the page's own way of attaching an image, as Codex attaches a sketch.
 *
 * The rows are offered, as Codex offers them, only where the conversation takes images, while no request or question
 * waits for its answer, and not in a Codex page's goal mode (offered()); they are left out otherwise, not shown off.
 * The sidebar's home page has them too, as Codex's blank page has, and makes this the same way (media/home-attach.js).
 *
 * This file is all a page loads of Sketch until Sketch is first opened: it adds no listener and no timer. The editor's
 * files (chat/src/ui/page-files.js SKETCH) are loaded then, from the addresses this file's own script tag names in
 * data-sketch (chat-panel.js html()); with none there, or when they do not load, the page says "Sketch couldn't be
 * opened. Please try again" and asks for them again the next time.
 *
 * Attaching flies the picture from where it is on the canvas into its card under the message box, along a low arc in
 * 400 ms, the card hidden until it lands, as Codex's does; not where the system asks for reduced motion.
 *
 * A sketch's card opens the editor again, as Codex's does, not the page's image viewer: the page keeps what the editor
 * holds with the picture (its `sketch`, media/sketch-ui.js), and reopen(item) opens it as it was left while the page
 * takes a sketch; a new drawing attached then takes the old picture's place in the same card. Where the page does not
 * take one now, the card opens the viewer as another image's does.
 *
 * ON is the one switch: false leaves every row out, as a build that ships before the editor is done would.
 *
 * chat.js makes it with create({ offered, addImage, attachments, showNote, focusBack, holdDialog }): `offered()` says
 * whether the page takes a sketch now, `addImage(file, { replace, sketch, added })` attaches one (chat.js
 * addImageFile), in place of image `replace` when it is a sketch opened again, keeping `sketch` with it and calling
 * `added()` once it is in, and gives true, or { refused } with the page's words for why it could not (the message has
 * no room for another image), when the editor stays open with the drawing, as Codex's stays open when a sketch cannot
 * be saved; `attachments()` is the row of cards the picture lands in, `focusBack()` gives the message box the focus
 * again and `holdDialog` is a Codex page's way of holding a dialog's keys (codex-chrome.js).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatSketch = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const ON = true;
  const WORDS = Object.freeze({ name: 'Sketch', description: 'Draw a sketch', failed: 'Sketch couldn\u2019t be opened. Please try again', file: 'Sketch.png' });
  /* The other words a menu finds Sketch by, as Codex's search aliases. */
  const ALIASES = Object.freeze(['draw', 'drawing']);
  /* Codex's mark for Sketch, its 16-unit multicolour scribble (ThirdPartyNotices.txt), as an image a menu row shows. */
  const MARK_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><path d="M9.241667 1.883333c0.766666-0.141666 1.533333-0.008333 2.091666 0.583334 0.416667 0.441666 0.491667 0.983333 0.375 1.5-0.1 0.475-0.366666 0.95-0.683333 1.391666-0.625 0.883334-1.6 1.866667-2.491667 2.791667-0.925 0.958333-1.758333 1.85-2.216666 2.608333-0.233334 0.383334-0.325 0.658334-0.333334 0.85 0 0.141667 0.033334 0.258334 0.191667 0.391667 0.108333 0.083333 0.191667 0.1 0.308333 0.083333 0.15-0.016666 0.358334-0.1 0.641667-0.291666 0.566667-0.391667 1.191667-1.05 1.883333-1.775 0.65-0.691667 1.366667-1.466667 2.05-1.925 0.341667-0.233334 0.75-0.433334 1.183334-0.466667 0.483333-0.033333 0.925 0.141667 1.275 0.516667 0.516666 0.558333 0.475 1.216666 0.291666 1.741666-0.175 0.491667-0.516666 0.991667-0.8 1.4-0.308333 0.441667-0.566666 0.8-0.716666 1.125-0.066667 0.15-0.091667 0.25-0.1 0.308334 0 0.05 0.008333 0.058333 0.016666 0.058333 0.033334 0.05 0.05 0.05 0.066667 0.058333 0.05 0.008334 0.15 0 0.325-0.066666 0.35-0.133334 0.766667-0.425 1.116667-0.75 0.275-0.241667 0.7-0.225 0.941666 0.05 0.25 0.275 0.225 0.7-0.05 0.941666-0.4 0.366667-0.958333 0.791667-1.533333 1.008334-0.291667 0.108333-0.641667 0.183333-0.991667 0.133333-0.383333-0.058333-0.725-0.258333-0.975-0.608333-0.416666-0.6-0.233333-1.25-0.025-1.691667 0.208334-0.458333 0.558334-0.933333 0.833334-1.333333 0.3-0.433334 0.533333-0.783334 0.633333-1.075 0.091667-0.258334 0.041667-0.333334-0.008333-0.391667-0.091667-0.091667-0.141667-0.1-0.2-0.091667-0.1 0.008334-0.275 0.066667-0.533334 0.241667-0.533333 0.358333-1.141666 1-1.833333 1.733333-0.65 0.691667-1.383333 1.475-2.1 1.958334-0.358333 0.241666-0.766667 0.458333-1.208333 0.516666-0.466667 0.066667-0.933334-0.05-1.341667-0.383333-0.475-0.391667-0.691667-0.9-0.675-1.466667 0.025-0.516666 0.241667-1.025 0.525-1.483333 0.55-0.916667 1.5-1.925 2.4-2.85 0.933333-0.966667 1.816667-1.858333 2.366667-2.641667 0.275-0.383333 0.425-0.683333 0.466666-0.9 0.041667-0.183333 0-0.25-0.05-0.3-0.158333-0.175-0.408333-0.275-0.875-0.191666-0.491666 0.091666-1.125 0.383333-1.891666 0.9-1.525 1.041666-3.366667 2.883333-5.233334 5.316666-0.225 0.291667-0.641666 0.341667-0.933333 0.116667-0.291667-0.216667-0.35-0.641667-0.125-0.933333 1.908333-2.491667 3.858333-4.45 5.541667-5.6 0.833333-0.566667 1.65-0.975 2.4-1.108334z" fill="#04BB9F"/></svg>';
  const MARK_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(MARK_SVG)}`;
  /* How long the editor's files may take to load, and how long the attached picture's card may take to show. */
  const LOAD_MS = 20000;
  const LAND_MS = 500;
  const FLIGHT_MS = 400;

  /* Whether a page offers Sketch now: it takes images, nothing waits for its answer and it is not in goal mode. */
  function offered({ images = false, waiting = false, goal = false } = {}) {
    return ON && images === true && !waiting && !goal;
  }
  /* Whether the words typed after a Claude Code or OpenCode page's @ find Sketch: none, or the start of its name or of
     an alias, so that a file's first letters do not bring it up. */
  function matches(query) {
    const q = String(query || '').trim().toLowerCase();
    return !q || [WORDS.name.toLowerCase(), ...ALIASES].some((w) => w.startsWith(q));
  }
  /* The rows, by the menu they are in. A Claude Code or OpenCode page's "+" (composer.js addMenu) and "@" (chat.js), a
     Codex page's "+" and "@" (codex-composer.js plusItems), and the "/" command every page lists (chat.js
     pageCommands), whose `run` opens the editor. */
  const addRow = () => ({ id: 'sketch', name: WORDS.name, hint: WORDS.description, title: WORDS.description, icon: 'edit', sketch: true });
  const atRow = () => ({ sketch: true, name: WORDS.name, description: WORDS.description });
  const plusRow = () => ({ kind: 'action', id: 'sketch', group: 'Add', name: WORDS.name, description: WORDS.description, icon: 'edit', iconImage: MARK_URL, keywords: ALIASES.slice() });
  const command = (run) => ({ name: 'sketch', description: WORDS.description, icon: 'edit', aliases: ALIASES.slice(), searchAliases: ALIASES.slice(), sketch: true, run });
  /* The mark a row shows, an image of MARK_URL. */
  function mark(doc = typeof document !== 'undefined' ? document : null) {
    const img = doc.createElement('img');
    img.className = 'sketch-mark';
    img.setAttribute('src', MARK_URL);
    img.setAttribute('alt', '');
    img.setAttribute('aria-hidden', 'true');
    return img;
  }

  /* ---------- the page ---------- */

  const doc = typeof document !== 'undefined' ? document : null;
  const own = doc && doc.currentScript;
  /* The editor's files, in the order they load: the library, the style sheets, the scripts (chat-panel.js html()). */
  const FILES = own && own.dataset ? String(own.dataset.sketch || '').split(/\s+/).filter(Boolean) : [];
  const ready = () => !!root.ChatSketchUi && typeof root.ChatSketchUi.open === 'function';
  let loading = null;
  /* The editor's files, each loaded after the one before it; a file that fails takes those added with it away, so
     that the next try loads them all again. */
  function load() {
    if (ready()) return Promise.resolve(root.ChatSketchUi);
    if (loading) return loading;
    if (!doc || !FILES.length) return Promise.reject(new Error('Sketch has no files to load'));
    const added = [];
    const one = (src) => new Promise((resolve, reject) => {
      const css = /\.css(?:[?#]|$)/.test(src);
      const tag = doc.createElement(css ? 'link' : 'script');
      if (css) { tag.rel = 'stylesheet'; tag.href = src; } else tag.src = src;
      tag.onload = () => resolve();
      tag.onerror = () => reject(new Error(`${src} did not load`));
      added.push(tag);
      doc.head.appendChild(tag);
    });
    let timer = 0;
    loading = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Sketch took too long to load')), LOAD_MS);
      FILES.reduce((p, src) => p.then(() => one(src)), Promise.resolve())
        .then(() => (ready() ? resolve(root.ChatSketchUi) : reject(new Error('Sketch did not start'))), reject);
    }).then((ui) => { clearTimeout(timer); return ui; }, (e) => {
      clearTimeout(timer);
      for (const t of added) t.remove();
      loading = null;
      throw e;
    });
    return loading;
  }

  /* The picture `url` flown from `from` ({ left, top, width, height, background, radius }, on the screen) into its card
     in `row`, once the card shows; the card is hidden while it flies. Nothing flies when no card shows within LAND_MS. */
  function fly(url, from, row, win) {
    if (!from || !row || !doc) return;
    const started = win.performance.now();
    const target = () => [...row.querySelectorAll('.att-image img')].find((i) => i.getAttribute('src') === url);
    const wait = () => {
      const img = target();
      if (img) { go(img.closest('.att-chip') || img); return; }
      if (win.performance.now() - started < LAND_MS) win.requestAnimationFrame(wait);
    };
    function go(card) {
      const to = card.getBoundingClientRect();
      if (!(to.width > 0) || !(to.height > 0)) return;
      const r = parseFloat(win.getComputedStyle(card).borderTopLeftRadius);
      const plane = doc.createElement('div');
      plane.className = 'sketch-flight';
      plane.setAttribute('aria-hidden', 'true');
      Object.assign(plane.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
        borderRadius: `${from.radius}px`, backgroundColor: from.background });
      const pic = doc.createElement('img');
      pic.alt = '';
      pic.src = url;
      plane.append(pic);
      doc.body.append(plane);
      const was = card.style.visibility;
      card.style.visibility = 'hidden';
      /* The arc: 8% of the height it falls, between 10 and 24 pixels, with a tilt of up to 2.5 degrees the way it goes. */
      const arc = Math.min(24, Math.max(10, 0.08 * Math.abs(to.top - from.top)));
      const dir = to.left + to.width / 2 >= from.left + from.width / 2 ? 1 : -1;
      const t0 = win.performance.now();
      plane.getBoundingClientRect();
      plane.classList.add('moving');
      Object.assign(plane.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`,
        borderRadius: `${Number.isFinite(r) && r >= 0 ? r : 6}px` });
      const step = (now) => {
        const t = Math.min(1, (now - t0) / FLIGHT_MS);
        const lift = Math.sin(t * Math.PI);
        plane.style.transform = `translateY(${-lift * arc}px) rotate(${-2.5 * lift * dir}deg)`;
        if (t < 1) { win.requestAnimationFrame(step); return; }
        card.style.visibility = was;
        plane.remove();
      };
      win.requestAnimationFrame(step);
    }
    wait();
  }

  function create(deps) {
    const win = typeof window !== 'undefined' ? window : root;
    let box = null;
    let opening = false;
    const isOffered = () => !!deps && typeof deps.offered === 'function' && deps.offered() === true;
    /* The picture attached: given to the page as Sketch.png, in place of image `replace` when one is named, with what
       the editor keeps (`sketch`) and `added` to call once it is in, and flown into its card. { attached: true }, or
       { refused } when the page could not take it, which nothing flies for. */
    function attach(made, from, { replace = null, sketch = null, added = null } = {}) {
      const file = new File([made.blob], WORDS.file, { type: 'image/png' });
      const got = deps.addImage(file, { replace, sketch, added });
      if (got && typeof got === 'object' && typeof got.refused === 'string' && got.refused) return { refused: got.refused };
      if (from && typeof FileReader === 'function') {
        const reader = new FileReader();
        reader.onload = () => fly(String(reader.result), from, typeof deps.attachments === 'function' ? deps.attachments() : null, win);
        reader.readAsDataURL(file);
      }
      return { attached: true };
    }
    /* The editor, for a new drawing, or for the sketch `item` attached before (an image of the page's that keeps its
       `sketch`), whose new picture goes in its place. */
    function open(item = null) {
      if (box || opening || !isOffered()) return false;
      const again = item && item.sketch ? item : null;
      opening = true;
      load().then((ui) => {
        opening = false;
        if (box || !isOffered()) return;
        box = ui.open({ page: doc, win, offered: isOffered, holdDialog: deps.holdDialog || null, mac: /Mac/.test(win.navigator ? win.navigator.platform || '' : ''),
          again: again ? again.sketch : null, attach: (made, from, kept = {}) => attach(made, from, { ...kept, replace: again ? again.id : null }),
          closed: () => { box = null; if (typeof deps.focusBack === 'function') deps.focusBack(); } });
      }, () => {
        opening = false;
        if (typeof deps.showNote === 'function') deps.showNote(WORDS.failed);
      });
      return true;
    }
    /* A sketch's card picked: true when its editor opens (the page takes a sketch now), else false, for the viewer. */
    const reopen = (item) => !!item && !!item.sketch && open(item);
    return { open: () => open(), reopen, attach, isOpen: () => !!box || opening };
  }

  return { ON, WORDS, ALIASES, MARK_URL, FLIGHT_MS, offered, matches, addRow, atRow, plusRow, command, mark, create };
}));
