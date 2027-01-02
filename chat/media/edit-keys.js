// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys and the right-click menu that edit the words of a box on Agent Tower's pages, as VS Code's own boxes have
 * them: a box is an input that takes text, a textarea, or an element whose text is edited in place.
 *
 * VS Code's webview hands on to the window every key a page lets through, and VS Code runs its command for it. Cut,
 * Copy and Paste (Cmd or Ctrl with X, C, V) come back to the page as the browser's own editing, so they are left to
 * VS Code. The other three do not come back as a box needs them:
 *   Select All   Cmd+A on a Mac, Ctrl+A elsewhere: it comes back a few milliseconds later as a select all of the
 *                page, which takes in a key typed at once
 *   Undo         Cmd+Z, Ctrl+Z
 *   Redo         Cmd+Shift+Z on a Mac (Cmd+Y too on a Codex page, as Codex's composer has it); Ctrl+Y and
 *                Ctrl+Shift+Z elsewhere. Undo and Redo go to the editor in front when it is a custom editor, as a chat
 *                tab is, whose own history holds nothing, and then never reach the page
 * On a Mac none of the six does anything once the page keeps the key from the window: the browser there leaves them to
 * the window's menu, which VS Code turns off while a webview has the keyboard. install() takes Select All, Undo and
 * Redo in every box of a page: Select All selects the box's words only and Undo and Redo go through the browser's
 * editing in the box, and the key goes no further. A box that keeps its other keys from the page lets the six through
 * (goesOn).
 *
 * The right-click menu of a box is VS Code's menu for the webview, whose Cut, Copy and Paste VS Code carries out. As
 * in VS Code's own boxes it also has Undo, Redo and Select All: install() names the box in the menu's context
 * (MENU_KEY, in data-vscode-context, which also brings back VS Code's Cut, Copy and Paste where a page leaves them out
 * elsewhere) and tells the page's extension side that a box's menu opens (MENU_MESSAGE); that side's commands for the
 * three items (src/edit-menu.js) send the item picked back (COMMAND_MESSAGE), and it is carried out in that box.
 *
 * Undo and Redo act in the box that has the focus alone, as in VS Code's own boxes. The browser keeps one history of
 * edits for the whole page, and its Undo takes back the page's last edit wherever that was and moves the focus there:
 * in a box just opened, with no edit of its own yet, that would be the words last typed in the message box. So
 * history() carries them out with every other box read-only meanwhile, where the browser's step leaves the words as
 * they are and the focus where it is, and puts a step of another box taken that way back at once. The browser's own
 * Undo and Redo, from a key a box lets it have, ask first (a beforeinput event), and install() refuses one that would
 * edit another box than the one that has the focus. A box that opens again as the same element, as a name edited in
 * place and a Find bar do, drops the steps it left before with fresh().
 *
 * No DOM of its own, so the tests can require it. The pages load it as window.EditKeys.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root) root.EditKeys = api;
}(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : this, () => {
  /* The menu's context key that names a box, read by the when clauses of package.json's webview/context items. */
  const MENU_KEY = 'agentTowerEditField';
  /* The page's message to its extension side as a box's right-click menu opens, and the extension side's message back
     with the item picked. */
  const MENU_MESSAGE = 'agentTowerEditMenu';
  const COMMAND_MESSAGE = 'agentTowerEditCommand';
  /* What install() carries out in a box, from a key or from the menu. */
  const ACTIONS = Object.freeze(['selectAll', 'undo', 'redo']);
  /* The types of input that take typed text. */
  const TYPED = Object.freeze(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);

  const composing = (e) => !!e && (e.isComposing === true || e.keyCode === 229);
  /* Cmd without Ctrl on a Mac (`mac`), Ctrl without Cmd elsewhere. */
  const mainKey = (e, mac) => (mac ? !!e.metaKey && !e.ctrlKey : !!e.ctrlKey && !e.metaKey);

  /* Whether keydown `e` is the platform's Select All: Cmd+A on a Mac (`mac`), Ctrl+A elsewhere, with no other
     modifier. */
  function selectAllKey(e, mac) {
    if (!e || composing(e) || e.altKey || e.shiftKey) return false;
    if (!mainKey(e, mac)) return false;
    return String(e.key || '').toLowerCase() === 'a';
  }

  /* What keydown `e` does to a box's own history, with VS Code's bindings: 'undo' for Cmd+Z on a Mac (`mac`) and
     Ctrl+Z elsewhere; 'redo' for the same with Shift, and for Ctrl+Y off a Mac. A Codex page (`codex`) also takes Cmd+Y
     on a Mac for redo, as Codex's composer does. '' for any other key, and while an input method composes. */
  function historyKey(e, mac, codex = false) {
    if (!e || composing(e) || e.altKey) return '';
    if (!mainKey(e, mac)) return '';
    const k = e.keyCode === 90 ? 'z' : e.keyCode === 89 ? 'y' : String(e.key || '').toLowerCase();
    if (k === 'z') return e.shiftKey ? 'redo' : 'undo';
    if (k === 'y' && !e.shiftKey && (!mac || codex)) return 'redo';
    return '';
  }

  /* Whether keydown `e` is the platform's Cut, Copy or Paste, VS Code's: Cmd or Ctrl as for Select All with X, C or V,
     and no Shift or Alt; which of them, or ''. By the key code as VS Code's webview reads these keys, else by the key. */
  function clipboardKey(e, mac) {
    if (!e || composing(e) || e.altKey || e.shiftKey || !mainKey(e, mac)) return '';
    const k = e.keyCode === 88 ? 'x' : e.keyCode === 67 ? 'c' : e.keyCode === 86 ? 'v' : String(e.key || '').toLowerCase();
    return k === 'x' ? 'cut' : k === 'c' ? 'copy' : k === 'v' ? 'paste' : '';
  }

  /* The editing command keydown `e` is, on a Mac (`mac`) or not and on a Codex page (`codex`) or not: 'selectAll',
     'undo', 'redo', 'cut', 'copy' or 'paste'; '' for any other key. */
  function editKey(e, mac, codex = false) {
    if (selectAllKey(e, mac)) return 'selectAll';
    return historyKey(e, mac, codex) || clipboardKey(e, mac);
  }

  /* Whether a box that keeps its keys from the page and from VS Code lets keydown `e` go on: the six editing keys, the
     three install() takes on the page and the three VS Code carries out. */
  function goesOn(e, mac, codex = false) {
    return editKey(e, mac, codex) !== '';
  }

  /* The box `el` is in: `el` itself when it is an input that takes text or a textarea and is not disabled; for text
     edited in place, the element the editing is done in (the outermost one edited in place); else null. */
  function fieldOf(el) {
    if (!el || typeof el !== 'object') return null;
    if (el.tagName === 'TEXTAREA') return el.disabled ? null : el;
    if (el.tagName === 'INPUT') return !el.disabled && TYPED.includes(String(el.type || 'text').toLowerCase()) ? el : null;
    if (el.isContentEditable !== true) return null;
    let host = el;
    while (host.parentElement && host.parentElement.isContentEditable === true) host = host.parentElement;
    return host;
  }

  /* Selects the words of box `field` and nothing else on page `doc`. */
  function selectIn(field, doc) {
    if ((field.tagName === 'INPUT' || field.tagName === 'TEXTAREA') && typeof field.select === 'function') { field.select(); return true; }
    const sel = doc && typeof doc.getSelection === 'function' ? doc.getSelection() : null;
    if (!sel || typeof sel.selectAllChildren !== 'function') return false;
    sel.selectAllChildren(field);
    return true;
  }

  /* Each page install() was called for, with { menuBox, held, edited }: the box whose menu opened last, which the menu's
     items are carried out in; the same box while that menu holds the keyboard away from the page; and the boxes edited
     since, which are those with steps in the page's history. */
  const pages = typeof WeakMap === 'function' ? new WeakMap() : null;

  const within = (field, x) => !!x && (x === field || (typeof field.contains === 'function' && field.contains(x)));

  /* The selection in box `field` of page `doc`, to put back with putSelection: an input's or a textarea's own, else the
     page's range when it is in the box. */
  function selectionOf(field, doc) {
    if (field.tagName === 'INPUT' || field.tagName === 'TEXTAREA') return { start: field.selectionStart, end: field.selectionEnd, way: field.selectionDirection };
    const sel = typeof doc.getSelection === 'function' ? doc.getSelection() : null;
    const r = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    return r && within(field, r.startContainer) && within(field, r.endContainer) ? { range: r.cloneRange() } : null;
  }
  function putSelection(field, doc, at) {
    if (!at) return;
    try {
      if (at.range) { const sel = doc.getSelection(); sel.removeAllRanges(); sel.addRange(at.range); }
      else if (typeof field.setSelectionRange === 'function' && at.start !== null) field.setSelectionRange(at.start, at.end, at.way || 'none');
    } catch (_) { /* the box is gone */ }
  }

  /* The boxes of page `doc` other than `field` that may have steps in its history: those edited since install(), else
     every box of the page. */
  function othersOf(field, doc) {
    const st = pages ? pages.get(doc) : null;
    let all = [];
    if (st) {
      for (const el of st.edited) if (!el.isConnected) st.edited.delete(el);
      all = [...st.edited];
    } else if (typeof doc.querySelectorAll === 'function') all = [...doc.querySelectorAll('input, textarea, [contenteditable]')];
    return all.filter((el) => !within(field, el) && !within(el, field));
  }

  /* Makes each of `boxes` read-only: an input or a textarea by its readOnly, text edited in place by its contenteditable.
     Returns what puts them back as they were. */
  function readOnly(boxes) {
    const back = [];
    for (const el of boxes) {
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        if (!el.readOnly) { el.readOnly = true; back.push(() => { el.readOnly = false; }); }
      } else if (el.isContentEditable === true && typeof el.hasAttribute === 'function' && el.hasAttribute('contenteditable')) {
        const was = el.getAttribute('contenteditable');
        el.setAttribute('contenteditable', 'false');
        back.push(() => el.setAttribute('contenteditable', was));
      }
    }
    return () => { for (const f of back) f(); };
  }

  /* The events of another box that history() keeps from the page while it carries out a step, and those of the focus. */
  const HUSHED = Object.freeze(['input', 'focus', 'blur', 'focusin', 'focusout']);

  /*
   * Carries out `action`, 'undo' or 'redo', in box `field` of page `doc` alone: the step the page's history has next is
   * carried out when it is an edit of the box; when it is another box's, nothing changes. Each other box that may have a
   * step there is read-only meanwhile, so that the browser, carrying out a step of one of them, leaves its words and the
   * focus as they are; such a step is then put back (the opposite command), and neither step, nor any move of the focus,
   * is heard of on the page. Whether an edit of the box was taken back or done again.
   */
  function history(field, action, doc) {
    if (!field || !doc || (action !== 'undo' && action !== 'redo')) return false;
    let can = true;
    try { if (typeof doc.queryCommandEnabled === 'function') can = doc.queryCommandEnabled(action) === true; } catch (_) { can = false; }
    if (!can) return false;
    const view = doc.defaultView;
    const win = view && typeof view.addEventListener === 'function' && typeof view.removeEventListener === 'function' ? view : null;
    const focused = doc.activeElement;
    const at = selectionOf(field, doc);
    let mine = false;
    let other = false;
    const hear = (e) => {
      if (e.type === 'input' && within(field, e.target)) { mine = true; return; }
      if (e.type === 'input') other = true;
      e.stopImmediatePropagation();
    };
    if (win) for (const type of HUSHED) win.addEventListener(type, hear, true);
    const putBack = readOnly(othersOf(field, doc));
    try {
      doc.execCommand(action);
      if (other && !mine) doc.execCommand(action === 'undo' ? 'redo' : 'undo');
    } catch (_) {
      /* nothing was carried out */
    } finally {
      putBack();
      if (!mine) {
        if (focused && focused.isConnected && doc.activeElement !== focused && typeof focused.focus === 'function') focused.focus({ preventScroll: true });
        putSelection(field, doc, at);
      }
      if (win) for (const type of HUSHED) win.removeEventListener(type, hear, true);
    }
    return mine;
  }

  /* Drops the steps box `field` left in the page's history, for a box that opens again as the same element (a name
     edited in place, a Find bar): the browser drops the steps of an element taken out of the page, so it is taken out
     and put back where it was, and Undo then takes back only what is typed from now on. For a box without the focus.
     Whether it was done. */
  function fresh(field) {
    const up = field && field.parentNode;
    if (!up || typeof up.insertBefore !== 'function' || typeof field.remove !== 'function') return false;
    const doc = field.ownerDocument;
    if (doc && doc.activeElement === field) return false;
    const next = field.nextSibling;
    field.remove();
    up.insertBefore(field, next);
    return true;
  }

  /* Carries out `action`, one of ACTIONS, in box `field` of page `doc`: `own(field, action)` first, a page's own way for
     a box, which returns true when it did it; else Select All selects the box's words and Undo and Redo go through the
     browser's editing in the box alone (history), as VS Code does in its own boxes. Whether it was carried out. */
  function run(field, action, doc, own = null) {
    if (!field || !doc || !ACTIONS.includes(action)) return false;
    if (typeof own === 'function' && own(field, action) === true) return true;
    if (doc.activeElement !== field && typeof field.focus === 'function') field.focus({ preventScroll: true });
    if (action === 'selectAll') return selectIn(field, doc);
    return history(field, action, doc);
  }

  /* Whether box `field` loses the focus only to its own right-click menu: VS Code draws the menu in the window and gives
     it the keyboard, so the box has a blur as the menu opens, and after an item such as Paste VS Code can take the
     keyboard away once more. A box that ends its editing as it loses the focus keeps it open through these, as VS
     Code's own boxes keep the focus while their menu is open. It holds from the right click on the box until the page
     takes a key or a press; while it holds, the box has the keyboard back whenever the page has it back. */
  function menuHolds(field) {
    const doc = field && field.ownerDocument;
    const st = doc && pages ? pages.get(doc) : null;
    return !!st && !!field && st.held === field;
  }

  /*
   * Gives every box of page `doc` the editing keys and the right-click menu above, once:
   *   mac    whether the page is on a Mac
   *   codex  whether it is a Codex page, or a function that tells
   *   post   the page's way to send a message to its extension side, for the menu
   *   own    a page's own way to carry out an action in one of its boxes (run)
   * A key a box's own keydown has taken (its default prevented) or kept from the page is left alone. Whether it was
   * installed.
   */
  function install(doc, { mac = false, codex = false, post = null, own = null } = {}) {
    if (!doc || typeof doc.addEventListener !== 'function' || !pages || pages.has(doc)) return false;
    const st = { menuBox: null, held: null, edited: new Set() };
    pages.set(doc, st);
    const onCodex = () => (typeof codex === 'function' ? !!codex() : !!codex);
    const letGo = () => { st.held = null; };
    /* The boxes with steps in the page's history (history). */
    doc.addEventListener('input', (e) => { const box = fieldOf(e.target); if (box) st.edited.add(box); }, true);
    /* The browser's own Undo or Redo edits the box that has the focus or none: as in VS Code's own boxes, it takes back
       nothing of another box. */
    doc.addEventListener('beforeinput', (e) => {
      if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return;
      const box = fieldOf(doc.activeElement);
      if (box && !within(box, e.target)) e.preventDefault();
    }, true);
    /* Before the box's own keys: a key that ends its editing with a blur, as Escape does, ends it. */
    doc.addEventListener('keydown', letGo, true);
    doc.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      const field = fieldOf(e.target);
      const action = field ? editKey(e, mac, onCodex()) : '';
      if (!ACTIONS.includes(action)) return;
      e.preventDefault();
      e.stopPropagation();
      run(field, action, doc, own);
    });
    /* A press elsewhere on the page gives the box the keyboard first, so that the press takes it from the box as a press
       does, ending its editing if it ends on a blur. */
    doc.addEventListener('pointerdown', (e) => {
      const box = st.held;
      letGo();
      if (box && box.isConnected && doc.activeElement !== box && !(typeof box.contains === 'function' && box.contains(e.target))) box.focus({ preventScroll: true });
    }, true);
    doc.addEventListener('contextmenu', (e) => {
      const field = e.defaultPrevented ? null : fieldOf(e.target);
      st.menuBox = field;
      st.held = field;
      if (!field) return;
      field.setAttribute('data-vscode-context', JSON.stringify({ [MENU_KEY]: true, preventDefaultContextMenuItems: false }));
      if (typeof post === 'function') { try { post({ type: MENU_MESSAGE }); } catch (_) { /* the menu's other items still work */ } }
    });
    const win = doc.defaultView;
    if (win && typeof win.addEventListener === 'function') {
      /* The page has the keyboard back: the box the menu opened on has it, before the page's own listeners give it to
         another box. */
      win.addEventListener('focus', () => {
        const box = st.held;
        if (box && box.isConnected && doc.activeElement !== box) box.focus({ preventScroll: true });
      });
      win.addEventListener('message', (ev) => {
        const m = ev && ev.data;
        if (!m || m.type !== COMMAND_MESSAGE || !st.menuBox || !st.menuBox.isConnected) return;
        run(st.menuBox, m.command, doc, own);
      });
    }
    return true;
  }

  return { MENU_KEY, MENU_MESSAGE, COMMAND_MESSAGE, ACTIONS, selectAllKey, historyKey, clipboardKey, editKey, goesOn, fieldOf, history, fresh, run, menuHolds, install };
}));
