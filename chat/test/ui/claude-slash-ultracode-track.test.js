// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Ultracode's switch in the command menu, on a Claude Code or OpenCode page: on, its track is in Ultracode's colour, as
 * the Claude Code panel's command menu draws it (its switch has Ultracode's tone there) and as the page's model menu
 * already draws it; off, it is drawn as every other switch that is off. The other switches of the command menu keep
 * the colour of a switch that is on.
 *
 * The classes are those the page itself gives a track: the class lists of the page's three switch tracks are taken
 * from media/chat.js and worked out for each switch and state. Their style is then worked out from the page's own
 * sheets, in the order the page loads them, stacked as the browser stacks them (importance, specificity, order), so
 * that a later rule for switches that are on cannot take Ultracode's colour away unnoticed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const pageFiles = require('../../src/ui/page-files');
const { topLevel } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const ULTRACODE = 'var(--vscode-charts-purple, #a855f7)';

/* ---------- the classes the page gives a switch's track ---------- */

/* The class list of the track built inside the function of chat.js that starts with `head`, up to the next function
   at the same depth, as a function of the names it reads. */
function trackClassesIn(head, names) {
  const at = PAGE.indexOf(head);
  assert.ok(at >= 0, `chat.js has "${head}"`);
  const next = PAGE.indexOf('\n  function ', at + head.length);
  const body = PAGE.slice(at, next < 0 ? PAGE.length : next);
  const found = [...body.matchAll(/el\('span', `(switch-track[^`]*)`\)/g)].map((m) => m[1]);
  return found.map((tpl) => {
    // eslint-disable-next-line no-new-func
    const make = new Function(...names, `return \`${tpl}\`;`);
    return (...args) => make(...args).split(/\s+/).filter(Boolean).sort();
  });
}
const MODEL_MENU = trackClassesIn('function renderSwitches()', ['on', 'o']);
const PANEL_ROW = trackClassesIn('function panelRow(it, i)', ['it']);
const MENU_ROWS = trackClassesIn('function renderMenu()', ['it']);

/* The command menu's switches as the page lists them on a Claude Code page (chat.js SLASH_SWITCHES), by their names. */
const SWITCHES = [{ name: 'ultracode', label: 'Ultracode', icon: 'rocket' }, { name: 'thinking', label: 'Thinking', icon: 'lightbulb' },
  { name: 'switch-models', label: 'Switch models when a message is flagged', icon: 'arrow-swap' }];

test('the command menu lists Ultracode by the name the page draws its switch by, with no words typed or some', () => {
  assert.match(PAGE, /const SLASH_SWITCHES = Object\.freeze\(\{ ultracode: \{ name: 'ultracode', icon: 'rocket' \},/);
  const own = SWITCHES.map((s) => ({ ...s, description: '', toggle: true, section: 'Model', run() {} }));
  for (const q of ['', 'ultra']) {
    const it = C.slashItems([], own, q, { agentName: 'Claude Code' }).find((c) => c.label === 'Ultracode');
    assert.ok(it, `"/${q}" lists Ultracode`);
    assert.deepEqual([it.name, it.panel, it.action, it.toggle], ['ultracode', true, 'ultracode', true], `"/${q}": a row of the panel's Model section, by its name`);
  }
});

test("each of the command menu's switch rows gives Ultracode's track Ultracode's class, as the model menu does, and no other switch's", () => {
  assert.equal(MODEL_MENU.length, 1, "the model menu's switch track");
  assert.equal(PANEL_ROW.length, 1, "the command menu's panel row's switch track");
  assert.equal(MENU_ROWS.length, 1, "the command menu's slash row's switch track");
  for (const on of [true, false]) {
    const model = MODEL_MENU[0](on, { id: 'ultracode' });
    assert.deepEqual(model, ['switch-track', ...(on ? ['on'] : []), 'ultracode'].sort(), `the model menu's Ultracode, ${on ? 'on' : 'off'}`);
    for (const [where, draw] of [['panel row', PANEL_ROW[0]], ['slash row', MENU_ROWS[0]]]) {
      assert.deepEqual(draw({ name: 'ultracode', toggle: on }), model, `the command menu's ${where}: Ultracode ${on ? 'on' : 'off'}, as in the model menu`);
      for (const s of SWITCHES.slice(1)) {
        assert.deepEqual(draw({ name: s.name, toggle: on }), ['switch-track', ...(on ? ['on'] : [])].sort(), `the command menu's ${where}: ${s.label} ${on ? 'on' : 'off'}`);
      }
    }
  }
});

/* ---------- the page's sheets ---------- */

const FORCED = '@media (forced-colors: active)';
/* A sheet's rules in order: { media, selector, decl }, `media` the condition of the at-rule a rule is in ('' for none),
   `decl` its declarations by property as { value, important }. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@keyframes')) { /* frames, not rules */ } else if (head.startsWith('@')) walk(inner, `${media} ${head.replace(/\s+/g, ' ')}`.trim());
      else {
        const decl = {};
        for (const part of inner.split(';')) {
          const c = part.indexOf(':');
          if (c <= 0) continue;
          const raw = part.slice(c + 1).trim().replace(/\s+/g, ' ');
          decl[part.slice(0, c).trim()] = { value: raw.replace(/\s*!important$/, ''), important: /!important$/.test(raw) };
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ media, selector, decl });
      }
      i = j;
    }
  };
  walk(text, '');
  return out;
}
const RULES = pageFiles.STYLES.filter((e) => pageFiles.OWN.has(e[0]))
  .flatMap(([folder, file]) => rulesOf(fs.readFileSync(path.join(ROOT, ...pageFiles.FOLDERS[folder], file), 'utf8')));
const TRACK_RULES = RULES.filter((r) => /\.switch-track\b/.test(r.selector) && !/\.switch-thumb\b/.test(r.selector));

/* An element: { tag, id, classes, attrs, parent }. */
const node = (tag, { id = '', classes = [], attrs = {} } = {}, parent = null) => ({ tag, id, classes: new Set(classes), attrs, parent });

/* One compound selector (a tag, classes, ids, attribute tests, :not() of one compound) as a test and its specificity. */
function compound(src) {
  const parts = [];
  let i = 0;
  const name = () => { const m = /^[\w-]+/.exec(src.slice(i)); assert.ok(m, `a name in "${src}" at ${i}`); i += m[0].length; return m[0]; };
  if (/^[a-z]/.test(src)) { const tag = name(); parts.push({ spec: [0, 0, 1], test: (e) => e.tag === tag }); }
  while (i < src.length) {
    if (src[i] === '.') { i++; const c = name(); parts.push({ spec: [0, 1, 0], test: (e) => e.classes.has(c) }); } else if (src[i] === '#') {
      i++; const d = name(); parts.push({ spec: [1, 0, 0], test: (e) => e.id === d });
    } else if (src[i] === '[') {
      const end = src.indexOf(']', i);
      const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(src.slice(i, end + 1));
      assert.ok(m, `an attribute test in "${src}"`);
      i = end + 1;
      parts.push({ spec: [0, 1, 0], test: (e) => (m[2] === undefined ? m[1] in e.attrs : e.attrs[m[1]] === m[2]) });
    } else if (src.startsWith(':not(', i)) {
      let depth = 0, j = i + 4;
      for (; j < src.length; j++) { if (src[j] === '(') depth++; else if (src[j] === ')' && --depth === 0) break; }
      const inner = compound(src.slice(i + 5, j));
      i = j + 1;
      parts.push({ spec: inner.spec, test: (e) => !inner.test(e) });
    } else assert.fail(`a selector this test does not read: "${src}"`);
  }
  return { spec: parts.reduce((a, p) => a.map((n, k) => n + p.spec[k]), [0, 0, 0]), test: (e) => parts.every((p) => p.test(e)) };
}
/* A whole selector: compounds joined by descendant and child combinators. */
function selector(src) {
  const steps = [];
  let comb = null;
  for (const t of src.replace(/\s*>\s*/g, ' > ').split(' ').filter(Boolean)) { if (t === '>') comb = '>'; else { steps.push({ comb, c: compound(t) }); comb = ' '; } }
  const matchFrom = (e, k) => {
    if (!steps[k].c.test(e)) return false;
    if (k === 0) return true;
    if (steps[k].comb === '>') return !!e.parent && matchFrom(e.parent, k - 1);
    for (let p = e.parent; p; p = p.parent) if (matchFrom(p, k - 1)) return true;
    return false;
  };
  return { spec: steps.reduce((a, s) => a.map((n, k) => n + s.c.spec[k]), [0, 0, 0]), test: (e) => matchFrom(e, steps.length - 1) };
}
const later = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);

/* What the page's track rules give element `e` for `props`: those outside any condition, and with `forced` also those
   under the system's forced colours; an important declaration over any other, then by specificity, then by order. */
function styleOf(e, props, { forced = false } = {}) {
  const won = {};
  TRACK_RULES.forEach((r, order) => {
    if (r.media && !(forced && r.media === FORCED)) return;
    const s = selector(r.selector);
    if (!s.test(e)) return;
    for (const p of props) {
      const d = r.decl[p];
      if (!d) continue;
      const prev = won[p];
      const beats = !prev || (d.important !== prev.important ? d.important : later(s.spec, prev.spec) > 0 || (later(s.spec, prev.spec) === 0 && order > prev.order));
      if (beats) won[p] = { ...d, spec: s.spec, order };
    }
  });
  return Object.fromEntries(props.map((p) => [p, won[p] ? (won[p].important ? `${won[p].value} !important` : won[p].value) : undefined]));
}

/* A page for `agent` in a theme of kind `kind`, and a track drawn with `classes` in its model menu's switch row, in a
   panel row of its command menu and in a slash row of it. */
function tracksOf(agent, kind, classes) {
  const themes = { dark: ['vscode-dark'], light: ['vscode-light'], hc: ['vscode-high-contrast'], hcLight: ['vscode-high-contrast', 'vscode-high-contrast-light'] }[kind];
  const body = node('body', { classes: themes, attrs: { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel' } });
  const box = node('div', { classes: ['model-switch-box'] }, node('div', { id: 'modelMenu', classes: ['model-menu'] }, body));
  const slash = node('div', { id: 'menu', attrs: { role: 'listbox', 'data-kind': 'slash' } }, body);
  const rows = { 'model menu': node('button', { classes: ['model-switch'], attrs: { role: 'switch' } }, box),
    'panel row': node('div', { classes: ['menu-item', 'slash', 'panel', 'menu-switch'], attrs: { role: 'option' } }, slash),
    'slash row': node('div', { classes: ['menu-item', 'slash', 'menu-switch'], attrs: { role: 'option' } }, slash) };
  return Object.entries(rows).map(([where, row]) => [where, node('span', { classes }, row)]);
}
const TRACK = ['background', 'box-shadow', 'outline'];
const KINDS = ['dark', 'light', 'hc', 'hcLight'];
const AGENTS = ['Claude Code', 'OpenCode'];

test('every rule for a switch\'s track is one this test reads', () => {
  assert.ok(TRACK_RULES.length >= 6, "the track's own rules, Ultracode's, the off and on looks and the forced colours'");
  for (const r of TRACK_RULES) assert.doesNotThrow(() => selector(r.selector), r.selector);
  assert.ok(TRACK_RULES.some((r) => r.selector === '.switch-track.on.ultracode' && r.decl.background && r.decl.background.value === ULTRACODE),
    "Ultracode's colour is the theme's purple chart colour, as the panel's (its --app-ultracode-color is its fifth chart colour)");
});

test("in the command menu Ultracode's switch is on in Ultracode's colour with the fill's edge inside it, as in the model menu, in every theme", () => {
  const ultracode = PANEL_ROW[0]({ name: 'ultracode', toggle: true });
  for (const agent of AGENTS) {
    for (const kind of KINDS) {
      for (const [where, track] of tracksOf(agent, kind, ultracode)) {
        const s = styleOf(track, TRACK);
        assert.deepEqual([s.background, s['box-shadow'], s.outline], [ULTRACODE, 'inset 0 0 0 1px var(--cc-fill-border)', undefined], `${agent}, ${kind}, ${where}`);
      }
    }
  }
});

test("off, Ultracode's switch in the command menu is drawn as every switch that is off: the page's well inside the control's edge", () => {
  const ultracode = PANEL_ROW[0]({ name: 'ultracode', toggle: false });
  const thinking = PANEL_ROW[0]({ name: 'thinking', toggle: false });
  for (const agent of AGENTS) {
    for (const kind of KINDS) {
      const others = new Map(tracksOf(agent, kind, thinking));
      for (const [where, track] of tracksOf(agent, kind, ultracode)) {
        const s = styleOf(track, TRACK);
        assert.deepEqual([s.background, s['box-shadow']], ['var(--cc-well)', 'inset 0 0 0 1px var(--cc-control-border)'], `${agent}, ${kind}, ${where}`);
        assert.deepEqual(s, styleOf(others.get(where), TRACK), `${agent}, ${kind}, ${where}: as Thinking's off`);
      }
    }
  }
});

test("the command menu's other switches that are on are not drawn in Ultracode's colour", () => {
  for (const s of SWITCHES.slice(1)) {
    const classes = PANEL_ROW[0]({ name: s.name, toggle: true });
    for (const agent of AGENTS) {
      for (const kind of KINDS) {
        for (const [where, track] of tracksOf(agent, kind, classes)) assert.notEqual(styleOf(track, TRACK).background, ULTRACODE, `${s.label}, ${agent}, ${kind}, ${where}`);
      }
    }
  }
});

test("with the system's forced colours Ultracode's switch that is on is in Highlight in the command menu, as every switch that is on", () => {
  const ultracode = PANEL_ROW[0]({ name: 'ultracode', toggle: true });
  for (const agent of AGENTS) {
    for (const kind of KINDS) {
      for (const [where, track] of tracksOf(agent, kind, ultracode)) {
        assert.equal(styleOf(track, TRACK, { forced: true }).background, 'Highlight !important', `${agent}, ${kind}, ${where}`);
      }
    }
  }
});
