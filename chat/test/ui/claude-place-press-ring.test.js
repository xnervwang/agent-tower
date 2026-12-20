// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which row of the menu of places of Claude Code's request card is lit once a mouse button is pressed on the menu, as
 * the Claude Code panel's new look draws it (media/claude-request-card.js openPlaceMenu and rovePlaceMenu,
 * media/claude-look.css). A press moves no focus, but the pointer has moved over the menu to make it, and from then on
 * the row under the pointer is the one on the faint fill: the row with the focus gives up its fill and its ring of the
 * page's accent, and keeps the focus. A press on the menu's own edge, under which no row is, leaves no row lit.
 *
 * The events run on a fake page (codex-fake-page); what each row is drawn with is worked out from the rules of the
 * page's own style sheets that are written for the menu's rows, in the order the page loads them (src/ui/page-files.js),
 * the more specific rule over the less and the later over the earlier.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { STYLES } = require('../../src/ui/page-files');
const { fakeEl, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];
const FILL = 'var(--at-fill)';
const RING = 'inset 0 0 0 1px var(--at-accent)';

/* ---------- the page's rules for the menu's rows ---------- */

/* The parts of `text` between `sep` outside brackets and quotes. */
function splitTop(text, sep) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of text) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === '\'') quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === sep && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/* Every rule outside an at-rule of the page's own style sheets, in the order the page loads them, one entry per
   selector: { selector, decls, order }, `decls` property to { value, important, at }, `at` its place in the rule. */
function pageRules() {
  const out = [];
  let order = 0;
  for (const [folder, file] of STYLES) {
    if (folder !== 'media') continue;
    const css = fs.readFileSync(path.join(ROOT, 'media', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const open = [];
    let text = '';
    for (const c of css) {
      if (c === '{') { open.push(text.slice(text.lastIndexOf(';') + 1).trim()); text = ''; continue; }
      if (c !== '}') { text += c; continue; }
      const prelude = open.pop();
      if (prelude !== undefined && !open.length && !prelude.startsWith('@')) {
        const decls = {};
        let at = 0;
        for (const d of text.split(';')) {
          const i = d.indexOf(':');
          if (i < 0) continue;
          const value = d.slice(i + 1).trim().replace(/\s+/g, ' ');
          decls[d.slice(0, i).trim()] = { value: value.replace(/\s*!important$/, ''), important: /!important$/.test(value), at: at++ };
        }
        order++;
        for (const selector of splitTop(prelude.replace(/\s+/g, ' '), ',')) out.push({ selector, decls, order });
      }
      text = '';
    }
  }
  return out;
}
/* Only the rules whose last part names a row of the menu: the rest are for other parts of the page. */
const ROWS = pageRules().filter((r) => /\.cc-place-item(?![\w-])[^ >]*$/.test(r.selector));

/* A selector cut into its compounds from right to left, each with the combinator to its left (' ', '>' or ''). */
function compounds(sel) {
  const parts = [];
  let depth = 0, quote = '', cur = '';
  const flush = (comb) => { if (cur.trim()) parts.push({ compound: cur.trim(), comb }); cur = ''; };
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === '\'') { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && (ch === ' ' || ch === '>')) {
      let j = i;
      let comb = ' ';
      while (j < sel.length && (sel[j] === ' ' || sel[j] === '>')) { if (sel[j] === '>') comb = '>'; j++; }
      flush(comb);
      i = j - 1;
      continue;
    }
    cur += ch;
  }
  flush('');
  /* Each compound's combinator is the one between it and the compound to its left. */
  const out = parts.map((p, k) => ({ compound: p.compound, comb: k > 0 ? parts[k - 1].comb : '' }));
  return out.reverse();
}

/* The simple selectors of one compound: { kind, name, value, arg }. */
function simples(compound) {
  const out = [];
  let i = 0;
  const word = () => { let w = ''; while (i < compound.length && /[\w-]/.test(compound[i])) w += compound[i++]; return w; };
  while (i < compound.length) {
    const ch = compound[i];
    if (ch === '.') { i++; out.push({ kind: 'class', name: word() }); } else if (ch === '#') { i++; out.push({ kind: 'id', name: word() }); } else if (ch === '[') {
      const end = compound.indexOf(']', i);
      const m = compound.slice(i + 1, end).match(/^\s*([\w-]+)\s*(?:=\s*["']?([^"']*)["']?)?\s*$/);
      out.push({ kind: 'attr', name: m ? m[1] : '?', value: m && m[2] !== undefined ? m[2] : null });
      i = end + 1;
    } else if (ch === ':') {
      if (compound[i + 1] === ':') { i += 2; out.push({ kind: 'element', name: word() }); continue; }
      i++;
      const name = word();
      if (compound[i] !== '(') { out.push({ kind: 'state', name }); continue; }
      let depth = 1, j = i + 1;
      while (depth) { if (compound[j] === '(') depth++; else if (compound[j] === ')') depth--; j++; }
      out.push({ kind: 'func', name, arg: compound.slice(i + 1, j - 1) });
      i = j;
    } else if (ch === '*') { i++; } else if (/[a-z]/i.test(ch)) out.push({ kind: 'tag', name: word() });
    else i++;
  }
  return out;
}

/* Whether node { tag, classes, attrs, states, parent } matches one compound. A state or a function the model does not
   know matches nothing, so a rule hanging on one is left out rather than guessed at. */
function matchCompound(node, compound) {
  return simples(compound).every((s) => {
    if (s.kind === 'tag') return node.tag === s.name.toLowerCase();
    if (s.kind === 'class') return node.classes.includes(s.name);
    if (s.kind === 'id') return node.id === s.name;
    if (s.kind === 'attr') return Object.prototype.hasOwnProperty.call(node.attrs, s.name) && (s.value === null || node.attrs[s.name] === s.value);
    if (s.kind === 'state') return node.states.includes(s.name);
    if (s.kind === 'func') {
      const list = splitTop(s.arg, ',');
      if (s.name === 'not') return !list.some((x) => matches(node, x));
      if (/^(is|where|-webkit-any|-moz-any)$/.test(s.name)) return list.some((x) => matches(node, x));
      return false;
    }
    return false;
  });
}
/* Whether `node` matches complex selector `sel`, its ancestors being reached through `parent`. */
function matches(node, sel) {
  const parts = compounds(sel);
  const from = (n, k) => {
    if (!n || !matchCompound(n, parts[k].compound)) return false;
    if (k === parts.length - 1) return true;
    if (parts[k].comb === '>') return from(n.parent, k + 1);
    for (let a = n.parent; a; a = a.parent) if (from(a, k + 1)) return true;
    return false;
  };
  return from(node, 0);
}

/* The specificity [ids, classes, elements] of a complex selector, :not() and :is() counting their most specific
   argument and :where() nothing. */
function spec(sel) {
  const total = [0, 0, 0];
  for (const { compound } of compounds(sel)) {
    for (const s of simples(compound)) {
      if (s.kind === 'id') total[0]++;
      else if (s.kind === 'class' || s.kind === 'attr' || s.kind === 'state') total[1]++;
      else if (s.kind === 'tag' || s.kind === 'element') total[2]++;
      else if (s.kind === 'func' && s.name !== 'where') {
        if (!/^(not|is|has|-webkit-any|-moz-any)$/.test(s.name)) { total[1]++; continue; }
        const best = splitTop(s.arg, ',').map(spec).reduce((p, q) => (cmp(p, q) >= 0 ? p : q));
        for (let i = 0; i < 3; i++) total[i] += best[i];
      }
    }
  }
  return total;
}
const cmp = (p, q) => (p[0] - q[0]) || (p[1] - q[1]) || (p[2] - q[2]);

/* Whether cascade key `a` wins over `b`: compared item by item, the first that differs deciding. */
const wins = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
/* What `node` is drawn with for `props`, a shorthand and the longhands it resets, as the cascade gives it from ROWS:
   the important over the rest, then the more specific, then the later rule, then the later declaration in it.
   Unset, `initial`. */
function drawn(node, props, initial) {
  let best = null;
  for (const r of ROWS) {
    if (!props.some((p) => r.decls[p]) || !matches(node, r.selector)) continue;
    for (const p of props) {
      const d = r.decls[p];
      if (!d) continue;
      const key = [d.important ? 1 : 0, ...spec(r.selector), r.order, d.at];
      if (!best || wins(key, best.key)) best = { key, value: d.value };
    }
  }
  return best ? best.value : initial;
}

/* ---------- the menu, open on a fake page ---------- */

/* Something listeners are added to and removed from, as a document or a window is. */
function target(extra = {}) {
  return {
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((x) => x !== fn); },
    ...extra,
  };
}

/* The menu of places open on a Claude Code page in theme `kind` (vscode-dark, vscode-light), `place` checked, opened
   from the mouse, the pointer not yet over it. pointer(what) moves the pointer onto an item or the menu's edge,
   press(what, button) presses a button there, key(k) presses a key in the menu, and rows() is how each row is drawn:
   { place: { fill, ring, focus } }. */
function opened(kind, place = 'localSettings') {
  const body = fakeEl('body');
  body.root = true;
  const view = target({ innerWidth: 1000, innerHeight: 800 });
  const doc = target({ body, activeElement: body, defaultView: view });
  /* Whether the focus is on an item because a key put it there, as :focus-visible tells after a key. */
  let keyed = false;
  let cover = null;
  const el = (tag, cls, text) => {
    const e = fakeEl(tag);
    e.focus = () => { doc.activeElement = e; };
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (cls === 'cc-place-cover') cover = e;
    return e;
  };
  const anchor = fakeEl('span');
  body.append(anchor);
  RC.openPlaceMenu({ doc, el, anchor, places: PLACES, place, tips: {}, onPick() {}, onClose() {} });
  const menu = cover.children[0];
  const items = menu.children;
  /* What the pointer is on: null before it moves over the menu, the menu itself on its edge, or an item. */
  let on = null;
  /* A row as the cascade sees it, with the menu, the cover and the page's body above it; what the pointer is on and
     what holds it are :hover, and the row with the focus :focus, :focus-visible as well when a key put it there. */
  const rowNode = (b) => {
    const hover = on ? ['hover'] : [];
    const bodyNode = { tag: 'body', classes: [kind], attrs: { 'data-agent': 'Claude Code', 'data-look': 'panel' }, states: [...hover, 'focus-within'], parent: null };
    const coverNode = { tag: 'div', classes: ['cc-place-cover'], attrs: {}, states: [...hover, 'focus-within'], parent: bodyNode };
    const menuNode = { tag: 'div', classes: ['cc-place-menu'], attrs: { ...menu.attrs }, states: [...hover, 'focus-within'], parent: coverNode };
    const states = [];
    if (doc.activeElement === b) states.push('focus', 'focus-within', ...(keyed ? ['focus-visible'] : []));
    if (on === b) states.push('hover');
    return { tag: 'button', classes: b.className.split(/\s+/).filter(Boolean), attrs: { ...b.attrs, 'data-place': b.dataset.place }, states, parent: menuNode };
  };
  const rows = () => Object.fromEntries(items.map((b) => {
    const n = rowNode(b);
    return [b.dataset.place, { fill: drawn(n, ['background', 'background-color'], 'transparent'), ring: drawn(n, ['box-shadow'], 'none'), focus: doc.activeElement === b }];
  }));
  const pointer = (what) => { on = what; fire(menu, 'pointermove'); };
  const press = (what, button) => {
    const ev = fire(cover, 'mousedown', { target: what, button });
    if (!ev.prevented) { if (what.tagName === 'BUTTON') { what.focus(); keyed = false; } else doc.activeElement = body; }
    return ev;
  };
  const key = (k) => { const was = doc.activeElement; fire(menu, 'keydown', { key: k }); if (doc.activeElement !== was) keyed = true; };
  const focus = () => (doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.place : 'body');
  return { menu, items, rows, pointer, press, key, focus, marked: () => menu.getAttribute('data-roving') };
}

/* Which rows of `rows` have the faint fill, and which the ring of the accent. */
const lit = (rows) => ({
  filled: Object.keys(rows).filter((p) => rows[p].fill === FILL),
  ringed: Object.keys(rows).filter((p) => rows[p].ring !== 'none'),
  bare: Object.keys(rows).filter((p) => rows[p].fill !== FILL).every((p) => rows[p].fill === 'transparent'),
});

const THEMES = Object.freeze(['vscode-dark', 'vscode-light']);

test('the model of the cascade: the more specific rule wins and :where() adds nothing', () => {
  assert.deepEqual(spec('body[data-look="panel"] .cc-place-menu[data-roving] .cc-place-item:focus'), [0, 5, 1]);
  assert.deepEqual(spec('a:where(.x, #y) b'), [0, 0, 2]);
  assert.ok(ROWS.length >= 6, `the page's sheets have rules for the menu's rows (${ROWS.length})`);
});

test('opened from the mouse, before the pointer moves over the menu, the place checked has the focus on the faint fill inside the ring of the accent', () => {
  for (const kind of THEMES) {
    const p = opened(kind);
    const rows = p.rows();
    assert.equal(p.focus(), 'localSettings', `${kind}: the place checked has the focus`);
    assert.equal(p.marked(), null, `${kind}: the menu is not marked before the pointer moves over it`);
    assert.deepEqual([rows.localSettings.fill, rows.localSettings.ring], [FILL, RING], `${kind}: it is on the faint fill inside the ring`);
    assert.deepEqual(lit(rows), { filled: ['localSettings'], ringed: ['localSettings'], bare: true }, `${kind}: no other row is lit`);
  }
});

test('a right or a middle press on another item: the focus stays on the place checked, which gives up its fill and ring to the row under the pointer', () => {
  for (const kind of THEMES) {
    for (const button of [2, 1]) {
      const p = opened(kind);
      p.pointer(p.items[2]);
      assert.ok(p.press(p.items[2], button).prevented, `${kind}: the press of button ${button} on This project (shared) is prevented`);
      assert.equal(p.marked(), 'pointer', `${kind}: the press leaves the menu marked as the pointer's`);
      const rows = p.rows();
      assert.equal(p.focus(), 'localSettings', `${kind}: the focus is still on the place checked`);
      assert.deepEqual(lit(rows), { filled: ['projectSettings'], ringed: [], bare: true },
        `${kind}: after a press of button ${button} only This project (shared), under the pointer, is on the faint fill, and no row has the ring`);
    }
  }
});

test('a left press on the menu\'s edge above its first item leaves no row lit and the focus where it was', () => {
  for (const kind of THEMES) {
    const p = opened(kind);
    p.pointer(p.menu);
    assert.ok(p.press(p.menu, 0).prevented, `${kind}: the press on the menu's edge is prevented`);
    assert.equal(p.focus(), 'localSettings', `${kind}: the focus is still on the place checked`);
    assert.deepEqual(lit(p.rows()), { filled: [], ringed: [], bare: true }, `${kind}: no row is on the fill or has the ring, none being under the pointer`);
  }
});

test('Down after the presses, then a right press on All projects: the focus stays where Down put it, the row under the pointer alone on the fill and no row ringed', () => {
  for (const kind of THEMES) {
    const p = opened(kind);
    p.pointer(p.menu);
    p.press(p.menu, 0);
    p.key('ArrowDown');
    assert.equal(p.focus(), 'projectSettings', `${kind}: Down moves the focus to This project (shared)`);
    p.pointer(p.items[3]);
    assert.ok(p.press(p.items[3], 2).prevented, `${kind}: the right press on All projects is prevented`);
    assert.equal(p.marked(), 'pointer', `${kind}: the menu is the pointer's again once the pointer moves over it`);
    assert.equal(p.focus(), 'projectSettings', `${kind}: the focus stays on This project (shared)`);
    const rows = p.rows();
    assert.deepEqual(lit(rows), { filled: ['userSettings'], ringed: [], bare: true },
      `${kind}: All projects, under the pointer, alone on the faint fill; This project (shared), with the focus, without fill or ring`);
  }
});
