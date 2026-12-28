// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The filter of the Slash commands dialog on a Claude Code or OpenCode page, and the dialog's ground, as the Claude Code
 * panel's new look draws its dialog's search field (media/claude-look.css): the filter has no fill of its own in a
 * light or a high contrast theme and the dialog's own well in a dark one, the panel's scrim at .19, wherever the page
 * is, and not the page's well; it is 26px high at the usual text size, 3px over and under its words inside a 1px
 * edge, however long the list under it; the dialog stands on the panel's raised surface, which a light theme works out from the editor's background,
 * in the side bar too. A Codex page keeps the filter of claude-extras.css.
 *
 * The cascade is worked out from the page's own sheets alone, in the order the page loads them, for the page's root,
 * body, the dialog's cover, its box and the filter, as the dialog has them when it opens (the filter empty and with
 * the focus): the rules that reach each, the more specific over the less and the later over the earlier, custom
 * properties taken from the nearest element that sets them, and var() read where a custom property is set.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHEETS = pageFiles.STYLES.filter((s) => s[0] === 'media').map((s) => s[1]);
/* The chat's text size the filter's words are at, the usual one. */
const TEXT = 13;

/* ---------- reading the sheets ---------- */

/* The index of the bracket that closes the one at `open` in `text`. */
function closing(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(' || text[i] === '[') depth++;
    if (text[i] === ')' || text[i] === ']') { depth--; if (!depth) return i; }
  }
  return text.length;
}
/* The parts of `text` between its commas outside brackets. */
function split(text) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/* Sheet `sheet`'s rules in order: { sheet, media, selector, decl: [[property, value, important]] }, one for each
   selector of a rule; `media` the condition of the @media or @supports block a rule is in, '' for none. */
function rulesOf(sheet, css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(head)) read(inner, head);
      else if (!head.startsWith('@')) {
        const decl = [];
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at <= 0) continue;
          const value = part.slice(at + 1).trim().replace(/\s+/g, ' ');
          decl.push([part.slice(0, at).trim(), value.replace(/\s*!important$/, ''), /!important$/.test(value)]);
        }
        for (const selector of split(head)) out.push({ sheet, media, selector: selector.replace(/\s+/g, ' '), decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
/* ---------- selectors ---------- */

/* Compound selector `text` as its simple selectors: { kind, name, value, arg }. */
function compound(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    let m;
    if ((m = /^\*/.exec(rest))) out.push({ kind: 'any' });
    else if ((m = /^[a-zA-Z][\w-]*/.exec(rest))) out.push({ kind: 'tag', name: m[0].toLowerCase() });
    else if ((m = /^#[\w-]+/.exec(rest))) out.push({ kind: 'id', name: m[0].slice(1) });
    else if ((m = /^\.[\w-]+/.exec(rest))) out.push({ kind: 'class', name: m[0].slice(1) });
    else if ((m = /^\[\s*([\w-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([\w-]+))\s*)?\]/.exec(rest))) out.push({ kind: 'attr', name: m[1], value: m[2] ?? m[3] ?? m[4] });
    else if ((m = /^::?[\w-]+/.exec(rest))) {
      let end = m[0].length, arg = null;
      if (rest[end] === '(') { const close = closing(rest, end); arg = rest.slice(end + 1, close); end = close + 1; }
      out.push({ kind: m[0].startsWith('::') ? 'element' : 'pseudo', name: m[0].replace(/^::?/, ''), arg });
      i += end;
      continue;
    } else { out.push({ kind: 'unread', text: rest }); break; }
    i += m[0].length;
  }
  return out;
}
/* Complex selector `text` as its compounds from left to right, each with the combinator before it (null for the
   first, unless the selector is relative). */
function complex(text) {
  const parts = [];
  let depth = 0, cur = '', comb = null;
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && /[\s>+~]/.test(ch)) {
      if (cur) { parts.push({ comb, simples: compound(cur) }); cur = ''; comb = ' '; }
      if (!/\s/.test(ch)) comb = ch;
      continue;
    }
    cur += ch;
  }
  if (cur) parts.push({ comb, simples: compound(cur) });
  return parts;
}

/* Three-valued logic: true, false, or null where this test cannot tell. */
const and = (list) => (list.includes(false) ? false : list.includes(null) ? null : true);
const or = (list) => (list.includes(true) ? true : list.includes(null) ? null : false);

/* The states the dialog's parts are in as it opens: the filter empty, with the focus, which the box and what holds
   it are within. */
function simple(el, s) {
  switch (s.kind) {
    case 'any': return true;
    case 'tag': return el.tag === s.name;
    case 'id': return el.id === s.name;
    case 'class': return el.classes.includes(s.name);
    case 'attr': return s.value === undefined ? s.name in el.attrs : el.attrs[s.name] === s.value;
    case 'element': return false;
    case 'pseudo':
      if (s.name === 'root') return el.tag === 'html';
      if (['not', 'is', 'where'].includes(s.name)) {
        const r = or(split(s.arg).map((x) => matches(el, complex(x))));
        return s.name === 'not' ? (r === null ? null : !r) : r;
      }
      if (s.name === 'has') {
        const parts = complex(s.arg);
        if (parts.length !== 1 || parts[0].comb !== '>') return null;
        return or(el.children.map((c) => and(parts[0].simples.map((x) => simple(c, x)))));
      }
      if (['focus', 'focus-visible', 'focus-within', 'hover', 'active', 'placeholder-shown', 'disabled', 'enabled', 'checked'].includes(s.name)) return el.states.includes(s.name);
      return null;
    default: return null;
  }
}
/* Whether complex selector `parts`, up to its compound `k`, matches element `el`. */
function matchFrom(el, parts, k) {
  const here = and(parts[k].simples.map((s) => simple(el, s)));
  if (here === false || k === 0) return here;
  const comb = parts[k].comb;
  if (comb === '>') return and([here, el.parent ? matchFrom(el.parent, parts, k - 1) : false]);
  if (comb === ' ') {
    const up = [];
    for (let a = el.parent; a; a = a.parent) up.push(matchFrom(a, parts, k - 1));
    return and([here, or(up)]);
  }
  return and([here, null]);
}
const matches = (el, parts) => matchFrom(el, parts, parts.length - 1);

/* How specific selector `parts` is, as [ids, classes, types]. */
function weight(parts) {
  const sum = (a, b) => a.map((v, i) => v + b[i]);
  const most = (list) => list.reduce((a, b) => (order(a, b) >= 0 ? a : b), [0, 0, 0]);
  const one = (s) => {
    if (s.kind === 'id') return [1, 0, 0];
    if (s.kind === 'class' || s.kind === 'attr') return [0, 1, 0];
    if (s.kind === 'tag' || s.kind === 'element') return [0, 0, 1];
    if (s.kind === 'pseudo') {
      if (s.name === 'where') return [0, 0, 0];
      if (['not', 'is', 'has'].includes(s.name)) return most(split(s.arg).map((x) => weight(complex(x))));
      return [0, 1, 0];
    }
    return [0, 0, 0];
  };
  return parts.flatMap((p) => p.simples).map(one).reduce(sum, [0, 0, 0]);
}
function order(a, b) { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }

/* ---------- the page ---------- */

/* Theme colours of the kind VS Code gives the page on its root: the editor's and the side bar's backgrounds of Light
   Modern and Dark Modern, of a light theme with a grey editor (Quiet Light's) and of the two high contrast themes, and
   an input's and a widget's background. */
const THEMES = Object.freeze({
  light: { classes: ['vscode-light'], editor: '#ffffff', side: '#f8f8f8', input: '#ffffff', widget: '#f8f8f8' },
  'light-grey': { classes: ['vscode-light'], editor: '#f5f5f5', side: '#f2f2f2', input: '#ffffff', widget: '#f3f3f3' },
  dark: { classes: ['vscode-dark'], editor: '#1f1f1f', side: '#181818', input: '#313131', widget: '#202020' },
  hc: { classes: ['vscode-high-contrast'], editor: '#000000', side: '#000000', input: '#000000', widget: '#0c141f' },
  'hc-light': { classes: ['vscode-high-contrast', 'vscode-high-contrast-light'], editor: '#ffffff', side: '#ffffff', input: '#ffffff', widget: '#ffffff' },
});
/* The root, body, cover, box and filter of a page in place `place` ('tab' or 'sidebar'), theme `theme`, of agent
   `agent`, with the Slash commands dialog open (media/claude-slash-dialog.js builds it). */
function pageOf({ place, theme, agent }) {
  const t = THEMES[theme];
  const el = (tag, classes, attrs, states = ['focus-within']) => ({ tag, classes, attrs, states, children: [], parent: null, style: {}, seen: new Map() });
  const chain = [
    el('html', [], { 'data-place': place, lang: 'en' }),
    el('body', t.classes, { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel' }),
    el('div', ['cl-cover'], {}),
    el('div', ['cl-dialog-box', 'cl-slash-box'], { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Slash commands', tabindex: '-1' }),
    el('input', ['cl-search'], { type: 'text', placeholder: 'Filter commands…', spellcheck: 'false', 'aria-label': 'Filter commands' }, ['focus', 'focus-visible', 'focus-within', 'placeholder-shown', 'enabled']),
  ];
  for (let i = 1; i < chain.length; i++) { chain[i].parent = chain[i - 1]; chain[i - 1].children.push(chain[i]); }
  chain[0].style = { '--vscode-editor-background': t.editor, '--vscode-sideBar-background': t.side, '--vscode-input-background': t.input,
    '--vscode-editorWidget-background': t.widget, '--vscode-chat-font-size': `${TEXT}px` };
  const [root, body, cover, box, filter] = chain;
  return { root, body, cover, box, filter };
}

/* The longhands that declaration `name: value` sets, among those read here. */
function longhands(name, value) {
  const words = value.split(' ');
  const four = (w) => [w[0], w[1] ?? w[0], w[2] ?? w[0], w[3] ?? w[1] ?? w[0]];
  switch (name) {
    case 'background': case 'background-color': return { background: value };
    case 'padding': { const [t, , b] = four(words); return { 'padding-top': t, 'padding-bottom': b }; }
    case 'padding-block': return { 'padding-top': words[0], 'padding-bottom': words[1] ?? words[0] };
    case 'padding-top': case 'padding-bottom': return { [name]: value };
    case 'border': case 'border-top': case 'border-bottom': case 'border-block': {
      const none = words.some((w) => w === 'none' || w === 'hidden');
      const width = words.find((w) => /^(\d|\.)/.test(w) || ['thin', 'medium', 'thick'].includes(w));
      const w = none ? '0px' : width ?? 'medium';
      return name === 'border-top' ? { 'border-top-width': w } : name === 'border-bottom' ? { 'border-bottom-width': w } : { 'border-top-width': w, 'border-bottom-width': w };
    }
    case 'border-width': { const [t, , b] = four(words); return { 'border-top-width': t, 'border-bottom-width': b }; }
    case 'border-style': return words.every((w) => w === 'none' || w === 'hidden') ? { 'border-top-width': '0px', 'border-bottom-width': '0px' } : {};
    case 'flex': {
      const numbers = words.filter((w) => /^[\d.]+$/.test(w));
      return { 'flex-shrink': value === 'none' ? '0' : ['auto', 'initial'].includes(value) ? '1' : numbers[1] ?? '1' };
    }
    case 'flex-shrink': case 'min-height': case 'height': case 'line-height': case 'box-sizing': return { [name]: value };
    default: return name.startsWith('--') ? { [name]: value } : {};
  }
}
const READ = ['background', 'padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width', 'min-height', 'height', 'line-height', 'box-sizing', 'flex-shrink'];
const CUSTOM = ['--at-raised', '--at-bg', '--page-bg', '--cc-scrim', '--cc-well'];

/* The page's rules in the order it loads them, each with its selector read and the longhands its declarations set. */
const RULES = SHEETS.flatMap((f) => rulesOf(f, fs.readFileSync(path.join(MEDIA, f), 'utf8'))).map((r, at) => {
  const parts = complex(r.selector);
  return { ...r, at, parts, w: weight(parts), sets: r.decl.map(([name, value, important]) => [longhands(name, value), important]) };
});

/* The declarations of property `prop` that reach element `el`, the winning one last; and those this test cannot tell
   about. */
function declared(el, prop) {
  const hits = [], unread = [];
  for (const r of RULES) {
    for (const [set, important] of r.sets) {
      if (!(prop in set)) continue;
      const m = matches(el, r.parts);
      if (m === false) continue;
      if (m === null || r.media) { unread.push(`${r.sheet}: ${r.media ? `${r.media} ` : ''}${r.selector}`); continue; }
      hits.push({ value: set[prop], important, w: r.w, at: r.at, rule: `${r.sheet}: ${r.selector}` });
    }
  }
  hits.sort((a, b) => (a.important - b.important) || order(a.w, b.w) || (a.at - b.at));
  return { hits, unread };
}
/* The value of custom property `name` on element `el`, its var()s read where it is set; null where none sets it or
   one of its var()s has neither a value nor a fallback. */
function custom(el, name, depth = 0) {
  if (depth > 40) throw new Error(`${name}: var() too deep`);
  if (name in el.style) return el.style[name];
  if (el.seen.has(name)) return el.seen.get(name);
  const { hits } = declared(el, name);
  const v = hits.length ? substitute(hits[hits.length - 1].value, (n) => custom(el, n, depth + 1)) : el.parent ? custom(el.parent, name, depth + 1) : null;
  el.seen.set(name, v);
  return v;
}
/* Value `value` with its var()s replaced by what `lookup` gives, their fallbacks where it gives none; null when one has
   neither. */
function substitute(value, lookup) {
  let out = '', i = 0;
  while (i < value.length) {
    const at = value.indexOf('var(', i);
    if (at < 0) { out += value.slice(i); break; }
    out += value.slice(i, at);
    const close = closing(value, at + 3);
    const [name, ...rest] = split(value.slice(at + 4, close));
    let v = lookup(name.trim());
    if (v === null && rest.length) v = substitute(rest.join(', '), lookup);
    if (v === null) return null;
    out += v;
    i = close + 1;
  }
  return out;
}
/* Property `prop` of element `el` as the page draws it: the winning declaration's value with its var()s read there. */
function computed(el, prop) {
  const { hits } = declared(el, prop);
  if (!hits.length) return null;
  return substitute(hits[hits.length - 1].value, (n) => custom(el, n));
}

/* Colour `text` as [r, g, b, a], for the forms used here: a hex colour, white, black, transparent, a colour with its
   alpha replaced (rgb(from … r g b / a)) and a mix of two colours in sRGB; null for others. */
function rgba(text) {
  const t = String(text || '').trim();
  if (t === 'transparent') return [0, 0, 0, 0];
  if (t === 'white') return [255, 255, 255, 1];
  if (t === 'black') return [0, 0, 0, 1];
  let m;
  if ((m = /^#([0-9a-f]{3,8})$/i.exec(t))) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (k) => parseInt(h.slice(k, k + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  if ((m = /^rgb\(\s*from\s+(.+?)\s+r\s+g\s+b\s*\/\s*([\d.]+)\s*\)$/.exec(t))) {
    const c = rgba(m[1]);
    return c && [c[0], c[1], c[2], Number(m[2])];
  }
  if ((m = /^color-mix\(\s*in srgb\s*,(.*)\)$/.exec(t))) {
    const sides = split(m[1]).map((s) => { const p = /^(.*?)\s+([\d.]+)%$/.exec(s); return p ? { c: rgba(p[1]), p: Number(p[2]) / 100 } : { c: rgba(s), p: null }; });
    if (sides.length !== 2 || !sides[0].c || !sides[1].c) return null;
    let [a, b] = sides.map((s) => s.p);
    if (a === null && b === null) a = b = 0.5;
    else if (a === null) a = 1 - b;
    else if (b === null) b = 1 - a;
    const alpha = sides[0].c[3] * a + sides[1].c[3] * b;
    if (!alpha) return [0, 0, 0, 0];
    const ch = (i) => (sides[0].c[i] * sides[0].c[3] * a + sides[1].c[i] * sides[1].c[3] * b) / alpha;
    return [ch(0), ch(1), ch(2), alpha * Math.min(1, a + b)];
  }
  return null;
}
const near = (got, want) => !!got && !!want && ((got[3] === 0 && want[3] === 0) || (got.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= 0.5) && Math.abs(got[3] - want[3]) <= 0.005));

const AGENTS = ['Claude Code', 'OpenCode'];
const PLACES = ['sidebar', 'tab'];
const every = (fn) => { for (const agent of AGENTS) for (const place of PLACES) for (const theme of Object.keys(THEMES)) fn({ agent, place, theme }, pageOf({ agent, place, theme })); };
const CLEAR = [0, 0, 0, 0];

test('every rule of the page\'s sheets that could set what is read here on the dialog or its filter is read', () => {
  assert.ok(SHEETS.includes('claude-extras.css') && SHEETS.includes('claude-look.css') && SHEETS.indexOf('claude-extras.css') < SHEETS.indexOf('claude-look.css'),
    'the page loads the dialog\'s sheet and then the new look\'s');
  const unread = new Set();
  for (const agent of [...AGENTS, 'Codex']) {
    for (const place of PLACES) {
      for (const theme of Object.keys(THEMES)) {
        const p = pageOf({ agent, place, theme });
        for (const prop of READ) for (const x of declared(p.filter, prop).unread) unread.add(`filter ${prop}: ${x}`);
        for (const x of declared(p.box, 'background').unread) unread.add(`box background: ${x}`);
        for (const el of [p.root, p.body, p.cover, p.box, p.filter]) for (const prop of CUSTOM) for (const x of declared(el, prop).unread) unread.add(`${el.tag}.${el.classes.join('.')} ${prop}: ${x}`);
      }
    }
  }
  assert.deepEqual([...unread], [], 'none in a @media or @supports block, none whose match on these parts this test cannot tell');
});

test('the filter has no fill of its own in a light or high contrast theme, and the dialog\'s well in a dark one, in the side bar and in a tab', () => {
  every(({ agent, place, theme }, p) => {
    const bg = computed(p.filter, 'background');
    const want = theme === 'dark' ? [0, 0, 0, 0.19] : CLEAR;
    assert.ok(near(rgba(bg), want), `${agent}, ${place}, ${theme}: ${bg}, want ${want}`);
    const { hits } = declared(p.filter, 'background');
    assert.ok(!/--cc-well/.test(hits[hits.length - 1].value), `${agent}, ${place}, ${theme}: it does not read the page's well (${hits[hits.length - 1].rule})`);
  });
  const dark = declared(pageOf({ agent: 'Claude Code', place: 'sidebar', theme: 'dark' }).filter, 'background').hits.pop();
  assert.equal(dark.value, 'rgb(from var(--cc-scrim) r g b / .19)', 'the dark one is the panel\'s scrim at .19, as the panel\'s dialog lays its well');
});

test('the filter is 26px high at the usual text size: 3px over and under its words on lines 1.4 high, inside a 1px edge, however long the list under it', () => {
  every(({ agent, place, theme }, p) => {
    const at = (prop) => computed(p.filter, prop);
    const where = `${agent}, ${place}, ${theme}`;
    assert.deepEqual([at('padding-top'), at('padding-bottom'), at('border-top-width'), at('border-bottom-width'), at('line-height'), at('min-height'), at('box-sizing')],
      ['3px', '3px', '1px', '1px', '1.4', '26px', 'border-box'], where);
    /* The box lays out what is in it in a column, and a list longer than the box has room for would squeeze the filter
       down to its least height. */
    assert.equal(at('flex-shrink'), '0', `${where}: the list under it does not squeeze it`);
    assert.equal(at('height'), null, `${where}: no rule sets its height`);
    const h = Math.max(parseFloat(at('min-height')), TEXT * parseFloat(at('line-height')) + 3 + 3 + 1 + 1);
    assert.ok(Math.abs(h - 26.19) <= 0.5, `${where}: ${h}px, as the panel's 26.19px`);
  });
});

test('the dialog stands on the panel\'s raised surface: in a light theme white 40% over the editor\'s background, in the side bar too', () => {
  for (const agent of AGENTS) {
    for (const place of PLACES) {
      for (const theme of ['light', 'light-grey']) {
        const p = pageOf({ agent, place, theme });
        const got = rgba(computed(p.box, 'background'));
        const want = rgba(`color-mix(in srgb, white 40%, ${THEMES[theme].editor})`);
        assert.ok(near(got, want), `${agent}, ${place}, ${theme}: ${got}, want ${want}`);
      }
    }
    const side = rgba(computed(pageOf({ agent, place: 'sidebar', theme: 'light' }).box, 'background'));
    assert.ok(near(side, [255, 255, 255, 1]), `${agent}: white in Light Modern's side bar, where its side bar is #f8f8f8`);
    assert.ok(!near(rgba(computed(pageOf({ agent, place: 'sidebar', theme: 'light-grey' }).box, 'background')), rgba('color-mix(in srgb, white 40%, #f2f2f2)')),
      `${agent}: not worked out from a grey side bar's background`);
  }
});

test('in a dark or high contrast theme the dialog keeps the page\'s raised surface', () => {
  for (const agent of AGENTS) {
    for (const place of PLACES) {
      for (const theme of ['dark', 'hc', 'hc-light']) {
        const p = pageOf({ agent, place, theme });
        assert.equal(computed(p.box, 'background'), custom(p.body, '--at-raised'), `${agent}, ${place}, ${theme}`);
      }
    }
  }
});

test('a Codex page keeps the filter of the dialog\'s own sheet and the page\'s raised surface', () => {
  for (const place of PLACES) {
    for (const theme of Object.keys(THEMES)) {
      const p = pageOf({ agent: 'Codex', place, theme });
      const where = `${place}, ${theme}`;
      for (const prop of ['background', 'padding-top', 'min-height']) {
        const { hits } = declared(p.filter, prop);
        assert.ok(!hits.length || hits[hits.length - 1].rule.startsWith('claude-extras.css: '), `${where}: ${prop} from ${hits.length ? hits[hits.length - 1].rule : 'none'}`);
      }
      assert.equal(computed(p.filter, 'padding-top'), '4px', where);
      assert.equal(computed(p.box, 'background'), custom(p.body, '--at-raised'), where);
    }
  }
});
