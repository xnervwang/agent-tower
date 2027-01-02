// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode and the model a conversation started from the chat sidebar's home page begins with, on the home page of an
 * agent other than Codex (chat/src/host/chat-sidebar.js embeds this file): two buttons in its message box where that
 * agent's new conversation page has them, the model after the "+" at the box's bottom left and the mode before the
 * send button, each with the name of what is picked. Each opens a menu over the box, as the "+" does
 * (media/home-attach.js): its title, then a row for each choice, its name and the line under it, the one picked ticked;
 * the arrow keys move through the rows, Enter picks one and Escape closes the menu.
 *
 * The host says what a new conversation of the agent can begin with and does begin with ('homeStarts' { mode, model },
 * each { value, entries } or null, chat/src/host/home-starts.js); a button with nothing to offer stays hidden, and both
 * do on Codex's home page ('homeCodex' { on: true }). picks() gives what the message that starts the conversation goes
 * with ('start' { mode, model }): what was picked, or the starting value where nothing was, or where the host no longer
 * offers the pick.
 *
 * label(part, told, pick), rows(told, pick) and picked(told, picks) are the words and the choice, for tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomeStarts = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({ mode: 'Mode', model: 'Model' });
  const PARTS = Object.freeze(['model', 'mode']);
  const has = (told, v) => !!told && Array.isArray(told.entries) && told.entries.some((e) => e && e.value === v);
  /* The value in use of one part: the pick while the host offers it, else the starting value. */
  const inUse = (told, pick) => (typeof pick === 'string' && has(told, pick) ? pick : told ? told.value : '');
  function label(part, told, pick) {
    const v = inUse(told, pick);
    const e = told && Array.isArray(told.entries) ? told.entries.find((x) => x && x.value === v) : null;
    return e ? String(e.name || '') : '';
  }
  function rows(told, pick) {
    const v = inUse(told, pick);
    return (told && Array.isArray(told.entries) ? told.entries : []).filter(Boolean)
      .map((e) => ({ value: e.value, name: String(e.name || ''), description: String(e.description || ''), current: e.value === v }));
  }
  function picked(told, picks) {
    const out = {};
    for (const part of PARTS) if (told && told[part]) out[part] = inUse(told[part], picks ? picks[part] : null);
    return out;
  }

  /* `doc`, `win`, `api` (acquireVsCodeApi()), `box` the message box, `buttons` { mode, model } and `pop` the menu's
     element. */
  function create({ doc, win, api, box, buttons, pop }) {
    let told = { mode: null, model: null };
    const picks = { mode: null, model: null };
    let codexOn = false;
    let menu = null;
    const node = (tag, cls, words) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = words; return e; };
    function paint() {
      for (const part of PARTS) {
        const b = buttons[part];
        if (!b) continue;
        const shows = !codexOn && !!told[part] && told[part].entries.length > 0;
        b.hidden = !shows;
        if (!shows) continue;
        const words = label(part, told[part], picks[part]);
        if (b.textContent !== words) b.textContent = words;
        b.title = `${WORDS[part]}: ${words}`;
        b.setAttribute('aria-label', `${WORDS[part]}: ${words}`);
      }
      const form = box && box.form;
      if (form) form.classList.toggle('home-starting', !codexOn && PARTS.some((p) => buttons[p] && !buttons[p].hidden));
      if (codexOn || (menu && !told[menu.part])) closeMenu(false);
    }
    function drawMenu() {
      if (!menu || !pop) return;
      const head = node('div', 'home-pop-title', WORDS[menu.part]);
      pop.replaceChildren(head, ...menu.items.map((it, i) => {
        const b = node('button', `home-item${i === menu.index ? ' active' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', it.current ? 'true' : 'false');
        const words = node('span', 'home-words');
        words.append(node('span', 'home-name', it.name));
        if (it.description) words.append(node('span', 'home-desc', it.description));
        b.append(words, node('span', 'home-check', it.current ? '\u2713' : ''));
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => pick(it));
        return b;
      }));
    }
    function menuKey(e) {
      if (!menu) return;
      const n = menu.items.length;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        menu.index = (menu.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        drawMenu();
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.stopPropagation(); pick(menu.items[menu.index]); }
    }
    function pressOutside(e) {
      if (!menu || !pop || pop.contains(e.target)) return;
      if (buttons[menu.part] && buttons[menu.part].contains(e.target)) return;
      closeMenu(false);
    }
    function closeMenu(refocus) {
      if (!menu) return;
      const b = buttons[menu.part];
      menu = null;
      doc.removeEventListener('keydown', menuKey, true);
      doc.removeEventListener('mousedown', pressOutside, true);
      if (pop) { pop.hidden = true; pop.replaceChildren(); }
      if (b) b.setAttribute('aria-expanded', 'false');
      if (refocus && box) box.focus();
    }
    function openMenu(part) {
      const b = buttons[part];
      if (!pop || !b || !told[part]) return;
      const items = rows(told[part], picks[part]);
      menu = { part, items, index: Math.max(0, items.findIndex((r) => r.current)) };
      doc.addEventListener('keydown', menuKey, true);
      doc.addEventListener('mousedown', pressOutside, true);
      drawMenu();
      pop.hidden = false;
      b.setAttribute('aria-expanded', 'true');
      /* Over the box, from its button's edge: the model's left edge at its button's, the mode's right edge at its. */
      const r = b.getBoundingClientRect();
      const width = (win && win.innerWidth) || 0;
      if (part === 'mode') { pop.style.left = ''; pop.style.right = `${Math.max(8, Math.round(width - r.right))}px`; } else { pop.style.right = ''; pop.style.left = `${Math.max(8, Math.round(r.left))}px`; }
      pop.style.top = '';
      pop.style.bottom = `${Math.max(0, Math.round(((win && win.innerHeight) || 0) - r.top + 4))}px`;
    }
    function pick(it) {
      const part = menu ? menu.part : '';
      closeMenu(false);
      if (part && it) { picks[part] = it.value; paint(); }
      if (box) box.focus();
    }
    for (const part of PARTS) {
      const b = buttons[part];
      if (!b) continue;
      b.setAttribute('aria-expanded', 'false');
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => { const was = menu && menu.part; closeMenu(false); if (was !== part) openMenu(part); });
    }
    paint();
    return {
      onMessage(m) {
        if (!m || typeof m.type !== 'string') return;
        if (m.type === 'homeCodex') { codexOn = m.on === true; paint(); return; }
        if (m.type !== 'homeStarts') return;
        const ok = (p) => (p && Array.isArray(p.entries) && p.entries.length ? { value: typeof p.value === 'string' ? p.value : '', entries: p.entries } : null);
        told = { mode: ok(m.mode), model: ok(m.model) };
        paint();
      },
      /* What the message that starts the conversation goes with. */
      picks: () => (codexOn ? {} : picked(told, picks)),
      menuOpen: () => !!menu,
      close: () => closeMenu(false),
    };
  }

  return { WORDS, label, rows, picked, create };
}));
