// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tips of a Claude Code or OpenCode page, drawn by the page rather than by the browser, as the Claude Code panel's
 * new look draws the tip of anything with a title:
 *
 *   taking    the pointer on an element with a title (the nearest ancestor that has one) empties the title into
 *             data-tip, so that the browser raises no tooltip of its own; an element with no name of its own is named
 *             by the words, one named otherwise is described by them; all of it goes back as the pointer leaves. A
 *             title the page puts on it meanwhile is taken in its place, and a tip on screen shows the new words.
 *   when      half a second after the pointer last moved on it, or 60ms for one with no words of its own when another
 *             tip went within the last 300ms; none while a button of the pointer is down, nor after a press until the
 *             pointer comes to another title. It hides on a key, a press, a scroll that moves its element, the focus
 *             leaving, the window losing focus, and, if it appeared while the page had no focus, after ten seconds.
 *   none      where the element's own words already say it and show whole; where it has no place, the element gets its
 *             title back for the browser.
 *   keys      Tab onto a button with no words of its own, or none that show whole, shows its tip the same way, without
 *             the parts of it (between " · ") that tell how to click or drag, for ten seconds or until a key; so does
 *             Up or Down lighting a list's option that keeps its tip for the keys (data-tip-on-keys), the one the
 *             focused element names (aria-activedescendant).
 *   where     (spot) 6px under the element, centred on it, at least 8px inside the page, or over it where the page has
 *             no room under it; an element wider than 120px has it start 8px left of the pointer; a part of a button
 *             has it under the button, from where the part starts; an element in a narrow row as a last resort left of
 *             it, level with its middle; of the places open, the first that covers nothing else to click. It covers no
 *             card waiting for an answer over the message box unless it is about that card. A button in the message
 *             box has it over the box and what stands on it (cards and lines docked on it), within the box's sides,
 *             and none when the button is more than 140px down the box. In a menu, or a list's option, it goes beside
 *             the menu where one side has room. A slider's tip under it ends 44px before the slider's end where that
 *             leaves 100px from the box's side.
 *
 * The tip's look is in claude-page-tip.css. A Codex page keeps the browser's tooltips, and so does a page a screen
 * reader reads. The tests require this file; the page loads it as window.ClaudePageTip and it starts itself.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudePageTip = api;
    if (root.document) api.install(root.document, root);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  const TIP_CLASS = 'cc-page-tip';
  const GAP = 6;
  const EDGE = 8;
  const SLOW = 500;
  const QUICK = 60;
  const WARM = 300;
  const LINGER = 10000;
  const CHECK = 250;
  /* Wider than this, an element's tip starts at the pointer. */
  const WIDE = 120;
  const SLIDER_END = 44;
  const SLIDER_ROOM = 100;
  /* The space a tip needs beside a menu to stand there: this, or the tip's width if that is less. */
  const SIDE_ROOM = 150;
  /* No tip is drawn for a button lower than this in the message box, measured from the box's top. */
  const BOX_REACH = 140;
  /* A card or a line less than this over the message box stands on it. */
  const STACKED = 32;
  const BOX = '#composer';
  const DOCK = '#dock';
  const MENU = '[role="menu"]';
  const OPTION = '[role="listbox"] [role="option"]';
  /* The cards over the message box that wait for an answer. */
  const ASKS = '#dock > .permission, #dock > .question';
  /* Where a card's own tips are, which may cover it. */
  const OWN_PLACE = '#composer, .permission, .question, [role="dialog"]';
  /* What else the pointer could click, which a tip had best not cover. */
  const CLICKABLE = 'button, summary, a[href], input, textarea, select, [contenteditable], [role="option"], [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="tab"]';
  /* Elements reached with the keyboard that show their tip when their words do not say it: a button, or an element
     acting as one. */
  const KEYED = 'button:not([role="tab"]), [role="button"]';
  const CLICKY = /\b(click|drag)\b/i;
  /* Controls whose words are not their name. */
  const WORDLESS = 'select, [role="combobox"], [role="slider"], [role="textbox"], [role="listbox"], [role="img"]';

  const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  /* Where a tip of `size` goes for an element at `e`, under or over `around` (the element, the button it is part of, or
     the message box), in a page `view`: { left, top }, or undefined where it has no place. */
  function spot(e, around, size, view, { pointerX, inButton = false, inBox = false, inMenu = false, isFree = () => true, asked = [] } = {}) {
    const wide = e.right - e.left > WIDE;
    let left = (e.left + e.right - size.width) / 2;
    if (inButton) left = e.left;
    else if (pointerX !== undefined && wide) left = pointerX - EDGE;
    if (inBox) left = Math.max(around.left, Math.min(left, around.right - size.width));
    left = Math.max(EDGE, Math.min(left, view.width - EDGE - size.width));
    const over = around.top - GAP - size.height;
    const under = around.bottom + GAP;
    const clear = (p) => !asked.some((a) => meets(a, { left: p.left, top: p.top, right: p.left + size.width, bottom: p.top + size.height + GAP }));
    const tops = [...(!inBox && under + size.height <= view.height - EDGE ? [under] : []), ...(over >= EDGE ? [over] : [])];
    const places = tops.map((top) => ({ left, top })).filter(clear);
    const side = { left: e.left - GAP - size.width, top: (e.top + e.bottom - size.height) / 2 };
    const all = wide || inMenu || inBox || inButton || Math.min(side.left, side.top) < EDGE || side.top + size.height > view.height - EDGE || !clear(side)
      ? places : [...places, side];
    return (all.length > 1 && all.find(isFree)) || (asked.length > 0 ? all : places)[0];
  }

  /* Which side of a menu at `m` has room for a tip `width` wide: { side, room }, or undefined. */
  function besideMenu(m, width, view) {
    return [{ side: 'right', room: view.width - EDGE - GAP - m.right }, { side: 'left', room: m.left - GAP - EDGE }]
      .find(({ room }) => room >= Math.min(width, SIDE_ROOM));
  }

  /* `words` without the parts, between " · ", that tell how to click or drag, for a tip the keys show. */
  function keyWords(words) {
    return String(words || '').split(' \u00b7 ').filter((part) => !CLICKY.test(part)).join(' \u00b7 ');
  }

  /* Moves `el`'s title to data-tip and names it by those words where it has no name, or describes it by them where its
     name is other words; returns the function that puts back what it changed, including its title when `restore` is
     set. */
  function take(el) {
    const words = el.getAttribute('title') || '';
    const label = el.getAttribute('aria-label');
    const name = label || (!(el.matches && el.matches(WORDLESS)) && String(el.textContent || '').trim()) || '';
    const attr = name ? 'aria-description' : 'aria-label';
    const add = name !== words && !el.hasAttribute(attr);
    const had = el.getAttribute('data-tip');
    el.setAttribute('title', '');
    el.setAttribute('data-tip', words);
    if (add) el.setAttribute(attr, words);
    return (restore) => {
      if (had === null) el.removeAttribute('data-tip');
      else el.setAttribute('data-tip', had);
      if (restore && el.getAttribute('title') === '') el.setAttribute('title', words);
      if (add && el.getAttribute(attr) === words) el.removeAttribute(attr);
    };
  }

  /* Whether every word of `e` shows inside each clipping box around it, up to `stop`'s. */
  function whole(e, stop, doc, win) {
    if (typeof doc.createTreeWalker !== 'function' || typeof doc.createRange !== 'function') return true;
    const walk = doc.createTreeWalker(e, 4);
    const range = doc.createRange();
    while (walk.nextNode()) {
      const n = walk.currentNode;
      if (!String(n.textContent || '').trim()) continue;
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width === 0) return false;
      for (let a = n.parentElement; a && a !== (stop ? stop.parentElement : null); a = a.parentElement) {
        const b = a.getBoundingClientRect();
        if (win.getComputedStyle(a).overflow !== 'visible' && (r.left < b.left - 0.1 || r.right > b.right + 0.1 || r.top < b.top - 4 || r.bottom > b.bottom + 4)) return false;
      }
    }
    return true;
  }

  /* Whether `el`'s own words, or those of a span in it, are `words` and are fully visible, so that a tip would repeat
     them. */
  function repeats(el, words, doc, win) {
    const want = String(words).trim();
    const parts = [el, ...(typeof el.querySelectorAll === 'function' ? el.querySelectorAll('span') : [])];
    const said = parts.find((p) => String(p.innerText == null ? p.textContent || '' : p.innerText).trim() === want);
    return !!said && !el.closest('a') && whole(said, el.closest('[role="dialog"]'), doc, win);
  }

  /* Whether a tip of `size` at `at` covers nothing to click but `el` and what is in or around it. */
  function freeAt(el, at, size, doc) {
    if (typeof doc.elementFromPoint !== 'function') return true;
    const b = el.getBoundingClientRect();
    const mid = Math.min(1, (b.left + (b.right - b.left) / 2 - at.left) / size.width);
    return [0, 0.5, 1, Math.max(0, mid)].every((fx) => [0, 0.5, 1].every((fy) => {
      const hit = doc.elementFromPoint(at.left + fx * size.width, at.top + fy * size.height);
      const c = hit && typeof hit.closest === 'function' ? hit.closest(CLICKABLE) : null;
      return !c || (typeof c.checkVisibility === 'function' && !c.checkVisibility({ opacityProperty: true })) || c.contains(el) || el.contains(c);
    }));
  }

  /* The top of the message box `box` and of what stands on it: the shown cards and lines in the page's flow right
     over it, each less than 32px over the next. */
  function stackTop(box, win) {
    let top = box.getBoundingClientRect().top;
    for (let s = box.previousElementSibling; s; s = s.previousElementSibling) {
      if (s.hidden) continue;
      const r = s.getBoundingClientRect();
      if (!(r.bottom - r.top)) continue;
      const pos = win.getComputedStyle(s).position;
      if (pos === 'absolute' || pos === 'fixed') continue;
      if (r.bottom > top + 1 || top - r.bottom >= STACKED) break;
      top = r.top;
    }
    return top;
  }

  /* An observer for a page that has none: nothing is watched. */
  class Unwatched {
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  }

  function install(doc, win) {
    let tip = null;
    /* The element whose title is taken, and what gives it back. */
    let owner = null;
    let giveBack = null;
    /* The element whose tip is showing, and the one whose tip is about to show. */
    let shown = null;
    let pending = null;
    let timer = 0;
    let linger = 0;
    let check = 0;
    let warmUntil = 0;
    /* Where the tip's element was when the tip was requested; a scroll may move it. */
    let top = 0;
    let pointerX;
    let pressed = false;
    /* The element left its title for the browser, until the pointer leaves it. */
    let kept = null;
    /* The words the tip shows, and the key last pressed, for the focus it moves. */
    let said = '';
    let key = '';
    const page = () => !(doc.body && doc.body.dataset && doc.body.dataset.agent === 'Codex');
    const reader = () => !!(doc.body && doc.body.classList && doc.body.classList.contains('vscode-using-screen-reader'));
    const allowed = (el) => page() && !reader() && !(typeof el.closest === 'function' && el.closest('.monaco-editor'));
    const wordsOf = (el) => (el.getAttribute('data-tip') !== null ? el.getAttribute('data-tip') : el.getAttribute('title')) || '';
    const tipEl = () => {
      if (!tip) {
        tip = doc.createElement('div');
        tip.className = TIP_CLASS;
        tip.setAttribute('aria-hidden', 'true');
        if ('popover' in tip) tip.setAttribute('popover', 'manual');
        tip.hidden = true;
        doc.body.append(tip);
      }
      return tip;
    };
    const open = (on) => {
      const t = tipEl();
      t.hidden = !on;
      if (typeof t.togglePopover === 'function' && t.hasAttribute('popover')) { try { t.togglePopover(on); } catch (_) { /* left as it was */ } }
    };
    /* Cards over the message box waiting for an answer, which the tip of anything else does not cover. */
    const asked = (el) => (el.closest(OWN_PLACE) || typeof doc.querySelectorAll !== 'function' ? [] : [...doc.querySelectorAll(ASKS)]
      .map((c) => c.getBoundingClientRect()).filter((r) => r.bottom - r.top > 0));
    const hide = () => {
      win.clearTimeout(timer);
      win.clearTimeout(linger);
      win.clearInterval(check);
      timer = linger = check = 0;
      if (shown) warmUntil = Date.now() + WARM;
      shown = pending = null;
      if (tip) { open(false); tip.textContent = ''; }
    };
    /* Places the tip of `el`, showing `words`, where it belongs; false when it has no place. */
    const draw = (el, words, byPointer) => {
      const t = tipEl();
      t.textContent = words;
      t.style.left = t.style.top = '0';
      t.style.maxWidth = '';
      t.removeAttribute('data-wide');
      open(true);
      if (t.offsetHeight > win.innerHeight / 3) t.setAttribute('data-wide', '');
      const view = { width: win.innerWidth, height: win.innerHeight };
      const e = el.getBoundingClientRect();
      const option = el.closest(OPTION);
      const menuEl = el.closest(MENU) || (option ? option.offsetParent : null);
      const menu = menuEl ? menuEl.getBoundingClientRect() : null;
      const side = menu && besideMenu(menu, t.offsetWidth, view);
      if (side) {
        t.style.maxWidth = `${Math.min(side.room, t.offsetWidth + 1)}px`;
        const w = t.offsetWidth;
        const h = t.offsetHeight;
        t.style.left = `${side.side === 'right' ? menu.right + GAP : menu.left - GAP - w}px`;
        t.style.top = `${Math.max(EDGE, Math.min((e.top + e.bottom - h) / 2, view.height - EDGE - h))}px`;
        return true;
      }
      const button = el.parentElement && typeof el.parentElement.closest === 'function' ? el.parentElement.closest('button') : null;
      const boxEl = el.closest(BOX) || (el.closest(DOCK) && typeof doc.querySelector === 'function' ? doc.querySelector(BOX) : null);
      const box = boxEl ? boxEl.getBoundingClientRect() : null;
      const inBox = !!box && !menu && e.top >= box.top;
      const size = { width: t.offsetWidth, height: t.offsetHeight };
      const around = inBox ? { left: box.left, right: box.right, bottom: box.bottom, top: stackTop(boxEl, win) } : (button || option || el).getBoundingClientRect();
      const room = box && e.bottom < box.top ? { width: view.width, height: box.top } : view;
      const p = spot(e, around, size, room, { pointerX: byPointer ? pointerX : undefined, inMenu: !!menu, inButton: !!button, inBox,
        asked: asked(el), isFree: (q) => !!button || freeAt(el, q, size, doc) });
      if (!p || (inBox && byPointer && e.top - box.top > BOX_REACH)) return false;
      const end = e.right - SLIDER_END - size.width;
      const slid = el.getAttribute('role') === 'slider' && p.top > e.bottom && !!box && end > (menu || box).left + SLIDER_ROOM;
      t.style.left = `${slid ? end : p.left}px`;
      t.style.top = `${p.top}px`;
      return true;
    };
    /* While a tip stays up with the page out of focus: it goes once its element moves or its words change. */
    const recheck = () => {
      if (shown && (!shown.isConnected || shown.getBoundingClientRect().top !== top || (keyed ? keyWords(wordsOf(shown)) : wordsOf(shown)) !== said)) hide();
    };
    let keyed = false;
    const show = (el, byKeys = false) => {
      timer = 0;
      const words = byKeys ? keyWords(wordsOf(el)) : wordsOf(el);
      if (!words || !el.isConnected || (!byKeys && repeats(el, words, doc, win))) { hide(); return; }
      if (!draw(el, words, !byKeys && el === owner)) {
        hide();
        if (el === owner) { release(); kept = el; }
        return;
      }
      shown = el;
      pending = null;
      said = words;
      keyed = byKeys;
      top = el.getBoundingClientRect().top;
      if ((typeof doc.hasFocus === 'function' && !doc.hasFocus()) || el !== owner) {
        linger = win.setTimeout(hide, LINGER);
        check = win.setInterval(recheck, CHECK);
      }
    };
    const schedule = (el, byKeys = false) => {
      if (shown && shown !== el) hide();
      win.clearTimeout(timer);
      win.clearTimeout(linger);
      pending = el;
      tipEl();
      top = el.getBoundingClientRect().top;
      const quick = Date.now() < warmUntil && !String(el.textContent || '').trim();
      timer = win.setTimeout(() => show(el, byKeys), quick ? QUICK : SLOW);
    };
    const Observer = win.MutationObserver || Unwatched;
    /* A title the page sets on the element meanwhile replaces the one it had, and its tip shows or waits again with the
       new words; one the page takes away goes with the tip. */
    const watch = new Observer((records) => {
      const el = owner;
      if (!el) return;
      if (!el.isConnected) { release(); return; }
      const now = el.getAttribute('title');
      if (now !== null && now !== '' && now === el.getAttribute('data-tip')) { el.setAttribute('title', ''); watch.takeRecords(); return; }
      if (!records.some((r) => r.type === 'attributes')) return;
      const again = shown === el && !keyed ? show : pending === el ? schedule : null;
      release(false);
      if (now) { grab(el); if (again) again(el); }
    });
    function grab(el) {
      owner = el;
      giveBack = take(el);
      tipEl();
      watch.observe(el, { attributes: true, attributeFilter: ['title'] });
      if (el.parentNode) watch.observe(el.parentNode, { childList: true });
    }
    function release(restore = true) {
      if (owner && (pending || shown) === owner) hide();
      watch.disconnect();
      if (giveBack) giveBack(restore);
      owner = giveBack = null;
      pressed = false;
    }
    const point = (e) => {
      if (typeof e.clientX === 'number') pointerX = e.clientX;
      const t = e.target && typeof e.target.closest === 'function' ? e.target.closest('[title]') : null;
      if (t !== kept) kept = null;
      if (t === owner) return;
      release();
      if (!t || !t.getAttribute('title') || t === kept || e.buttons) return;
      if (allowed(t)) grab(t);
      else kept = t;
    };
    doc.addEventListener('pointerover', point);
    doc.addEventListener('pointermove', (e) => {
      if (!owner) pressed = !!e.buttons;
      point(e);
      if (owner && shown !== owner && !pressed) schedule(owner);
    });
    doc.addEventListener('pointerdown', () => { pressed = true; key = ''; hide(); }, true);
    doc.addEventListener('keydown', (e) => { key = (e && e.key) || ''; hide(); }, true);
    /* Tabbing onto a button whose words do not say its tip shows the tip, as the panel does for keyboard users. */
    doc.addEventListener('focusin', (e) => {
      const el = e && e.target;
      const by = key;
      key = '';
      if (by !== 'Tab' || !el || typeof el.getAttribute !== 'function' || !allowed(el) || el.getAttribute('role') === 'switch') return;
      const words = wordsOf(el);
      if (!words || !keyWords(words)) return;
      const text = String(el.innerText == null ? el.textContent || '' : el.innerText);
      const wordless = !String(el.textContent || '').trim();
      if (wordless || (el.matches(KEYED) && (!/\p{L}/u.test(text) || (keyWords(words) === words && !whole(el, el, doc, win))))) schedule(el, true);
    });
    /* Up or Down lighting a list's option that the focused element names (aria-activedescendant), as in the model menu,
       shows the tip that option keeps for the keys (data-tip-on-keys), as the panel shows a model's address then. */
    doc.addEventListener('keyup', (e) => {
      if (!e || e.isComposing || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      const holder = doc.activeElement;
      const id = holder && typeof holder.getAttribute === 'function' ? holder.getAttribute('aria-activedescendant') : null;
      const lit = id && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null;
      if (!lit || lit === holder || typeof lit.matches !== 'function' || !lit.matches('[data-tip-on-keys]') || !allowed(lit)) return;
      if (keyWords(wordsOf(lit))) schedule(lit, true);
    });
    doc.addEventListener('scroll', () => {
      const el = pending || shown;
      if (el && el.getBoundingClientRect().top !== top) {
        if (el === pending && el === owner) schedule(el);
        else hide();
      }
    }, true);
    doc.addEventListener('focusout', hide);
    if (doc.documentElement && typeof doc.documentElement.addEventListener === 'function') doc.documentElement.addEventListener('pointerleave', () => release());
    if (typeof win.addEventListener === 'function') win.addEventListener('blur', () => { hide(); release(); });
    return { release, hide };
  }

  return { TIP_CLASS, GAP, EDGE, SLOW, QUICK, WARM, LINGER, WIDE, SLIDER_END, SLIDER_ROOM, SIDE_ROOM, BOX_REACH, STACKED,
    spot, besideMenu, keyWords, take, whole, repeats, freeAt, stackTop, install };
}));
