// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of Claude Code's request card that says how many unchanged lines of its change are left out, drawn as the
 * Claude Code panel's new look draws it, with the part it draws the same row of a call with (media/claude-row-context.css,
 * on the card the page draws in media/chat.js): its words in the quiet ink, in the chat's font at 0.85 of the chat's
 * size, not slanted, between a hairline of at most 12px and one that runs to the end of the row, 8px from each, the row
 * 10px in from each side. The page's style sheets are put in their order and each property of the card's row and of
 * its two hairlines worked out as the cascade picks it, in a dark, a light and a high contrast theme.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const vm = require('../../src/ui/view-model');
const { STYLES } = require('../../src/ui/page-files');
const { el, findAll } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* Every rule of the page's own style sheets, in the order the page loads them: { sheet, order, selectors, decls }, those
   inside a conditional at-rule (@media, @supports) taken as they are and the frames of an animation and a font's
   description left out; `decls` a Map of property to { value, important }. */
function pageRules() {
  const out = [];
  for (const [folder, file] of STYLES) {
    if (folder !== 'media') continue;
    const css = fs.readFileSync(path.join(ROOT, 'media', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const open = [];
    let text = '';
    for (const c of css) {
      if (c === '{') {
        if (open.length) open[open.length - 1].nested = true;
        /* An at-rule ended by a semicolon (@import) is no part of the selector after it. */
        open.push({ prelude: text.slice(text.lastIndexOf(';') + 1).trim(), nested: false });
        text = '';
      } else if (c === '}') {
        const block = open.pop();
        const within = open.map((o) => o.prelude);
        if (block && !block.nested && !block.prelude.startsWith('@') && !within.some((w) => /^@(-webkit-)?(keyframes|font-face)\b/.test(w))) {
          out.push({ sheet: file, order: out.length, selectors: split(block.prelude), decls: declarations(text) });
        }
        text = '';
      } else text += c;
    }
  }
  return out;
}

/* The declarations of a rule's body: a Map of property to { value, important }. */
function declarations(body) {
  const decls = new Map();
  for (const d of body.split(';')) {
    const i = d.indexOf(':');
    if (i < 0) continue;
    const value = d.slice(i + 1).trim();
    decls.set(d.slice(0, i).trim().toLowerCase(), { value: value.replace(/\s*!important$/, ''), important: /!important$/.test(value) });
  }
  return decls;
}

/* `list` split at its commas that are not inside brackets. */
function split(list) {
  const out = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && !depth) { out.push(list.slice(from, i).trim()); from = i + 1; }
  }
  out.push(list.slice(from).trim());
  return out.filter(Boolean);
}

/* The end of the bracket opened at `i`. */
function closing(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '(' || s[j] === '[') depth++;
    else if (s[j] === ')' || s[j] === ']') { depth--; if (!depth) return j; }
  }
  return s.length - 1;
}

/* A compound selector's parts: { tag, id, classes, attrs: [[name, value | null]], pseudos: [[name, argument | null]],
   element }, `element` its pseudo-element (`before`, `after`) or ''. */
function parts(compound) {
  const p = { tag: '', id: '', classes: [], attrs: [], pseudos: [], element: '' };
  let i = 0;
  const word = () => { const m = /^[\w-]+/.exec(compound.slice(i)); i += m ? m[0].length : 0; return m ? m[0] : ''; };
  if (/^[a-z*]/i.test(compound)) { p.tag = compound[0] === '*' ? (i++, '') : word().toLowerCase(); }
  while (i < compound.length) {
    const c = compound[i];
    if (c === '.') { i++; p.classes.push(word()); } else if (c === '#') { i++; p.id = word(); } else if (c === '[') {
      const j = closing(compound, i);
      const m = /^\[\s*([\w-]+)\s*(?:=\s*"?([^"\]]*)"?)?\s*\]$/.exec(compound.slice(i, j + 1));
      p.attrs.push(m ? [m[1], m[2] === undefined ? null : m[2]] : [compound.slice(i, j + 1), null]);
      i = j + 1;
    } else if (compound.startsWith('::', i)) { i += 2; p.element = word(); } else if (c === ':') {
      i++;
      const name = word();
      if (compound[i] === '(') { const j = closing(compound, i); p.pseudos.push([name, compound.slice(i + 1, j)]); i = j + 1; } else if (name === 'before' || name === 'after') p.element = name;
      else p.pseudos.push([name, null]);
    } else i++;
  }
  return p;
}

/* `selector` split into compounds and the combinators between them: [compound, combinator, compound, ...]. */
function steps(selector) {
  const out = [];
  let cur = '';
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === '(' || c === '[') { const j = closing(selector, i); cur += selector.slice(i, j + 1); i = j; continue; }
    if (c === '>' || c === '+' || c === '~' || /\s/.test(c)) {
      let j = i;
      let comb = ' ';
      while (j < selector.length && (/\s/.test(selector[j]) || '>+~'.includes(selector[j]))) { if (selector[j] !== ' ' && !/\s/.test(selector[j])) comb = selector[j]; j++; }
      if (cur) { out.push(cur, comb); cur = ''; }
      i = j - 1;
      continue;
    }
    cur += c;
  }
  if (cur) out.push(cur);
  if (typeof out[out.length - 1] === 'string' && out.length % 2 === 0) out.pop();
  return out;
}

/* A selector's specificity as [ids, classes, types], :is(), :not() and :has() by their heaviest argument, :where() as
   nothing. */
function specificity(selector) {
  const sum = [0, 0, 0];
  for (const [k, compound] of steps(selector).entries()) {
    if (k % 2) continue;
    const p = parts(compound);
    if (p.tag) sum[2]++;
    if (p.id) sum[0]++;
    sum[1] += p.classes.length;
    sum[1] += p.attrs.length;
    if (p.element) sum[2]++;
    for (const [name, arg] of p.pseudos) {
      if (name === 'where') continue;
      if (['is', 'not', 'has', 'matches'].includes(name)) {
        const most = split(arg).map(specificity).sort(heavier)[0] || [0, 0, 0];
        for (let i = 0; i < 3; i++) sum[i] += most[i];
      } else sum[1]++;
    }
  }
  return sum;
}
const heavier = (a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2];

/* Whether element `node` ({ tag, id, classes, attrs }) matches compound `p`; :root only the document's element, a state
   the page is in by the pointer or by where the element stands among its siblings (:hover, :first-child) counted as
   matching. */
function fits(node, p) {
  if (p.tag && p.tag !== node.tag) return false;
  if (p.id && p.id !== node.id) return false;
  if (!p.classes.every((c) => node.classes.includes(c))) return false;
  if (!p.attrs.every(([k, v]) => (v === null ? k in node.attrs : node.attrs[k] === v))) return false;
  return p.pseudos.every(([name, arg]) => {
    if (name === 'is' || name === 'where' || name === 'matches') return split(arg).some((s) => fits(node, parts(s)));
    if (name === 'not') return !split(arg).some((s) => fits(node, parts(s)));
    if (name === 'root') return node.tag === 'html';
    return true;
  });
}

/* Whether `selector` picks the last element of `chain` (its ancestors from the body down) or that element's
   pseudo-element `element`; a sibling combinator counted as matching. */
function picks(selector, chain, element) {
  const s = steps(selector);
  const last = parts(s[s.length - 1]);
  if (last.element !== element || !fits(chain[chain.length - 1], last)) return false;
  let at = chain.length - 1;
  for (let k = s.length - 3; k >= 0; k -= 2) {
    const comb = s[k + 1];
    const p = parts(s[k]);
    if (comb === '+' || comb === '~') continue;
    if (comb === '>') { at--; if (at < 0 || !fits(chain[at], p)) return false; continue; }
    let found = -1;
    for (let j = at - 1; j >= 0; j--) if (fits(chain[j], p)) { found = j; break; }
    if (found < 0) return false;
    at = found;
  }
  return true;
}

const node = (tag, classes, attrs = {}, id = '') => ({ tag, id, classes, attrs });
/* The card's row of unchanged lines left out and the elements it is in, as the page draws them (chat.js permission
   card in the log, drawChange) in theme `theme`. */
const cardRow = (theme) => [
  node('body', [theme], { 'data-agent': 'Claude Code' }),
  node('div', [], {}, 'middle'),
  node('main', [], {}, 'log'),
  node('div', ['permission']),
  node('div', ['tool-diff', 'perm-diff', 'cc-card']),
  node('div', ['diff-rows']),
  node('div', ['diff-row', 'd-gap']),
];

/* For each property of element `chain`'s pseudo-element `element` ('' for the element) that a rule of `rules` sets, the
   declaration the cascade keeps: { value, sheet, selector }; `padding` read as its four sides, a custom property left
   out (it draws nothing by itself). */
function cascade(rules, chain, element) {
  const won = new Map();
  for (const r of rules) {
    for (const selector of r.selectors) {
      if (!picks(selector, chain, element)) continue;
      const weight = specificity(selector);
      for (const [prop, d] of r.decls) {
        if (prop.startsWith('--')) continue;
        const sides = prop === 'padding' ? sidesOf(d.value).map((v, i) => [`padding-${['top', 'right', 'bottom', 'left'][i]}`, v]) : [[prop, d.value]];
        for (const [name, value] of sides) {
          const had = won.get(name);
          const beats = !had || (d.important !== had.important ? d.important : heavier(weight, had.weight) <= 0);
          if (beats) won.set(name, { value, sheet: r.sheet, selector, weight, important: d.important });
        }
      }
    }
  }
  return won;
}
const sidesOf = (v) => { const x = v.split(/\s+/); return [x[0], x[1] ?? x[0], x[2] ?? x[0], x[3] ?? x[1] ?? x[0]]; };

const RULES = pageRules();
const OURS = 'claude-row-context.css';
const THEMES = ['vscode-dark', 'vscode-light', 'vscode-high-contrast'];
/* What the panel's fold row and its hairlines are drawn with, in this page's names for the panel's values (the window
   step claude-card-fold compares what they resolve to with the panel's). */
const WANT = {
  '': { display: 'flex', 'align-items': 'center', gap: '8px', 'padding-top': '0', 'padding-right': '10px', 'padding-bottom': '0', 'padding-left': '10px',
    color: 'var(--cc-quiet)', 'font-family': 'var(--at-page-font)', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * .85)',
    'font-style': 'normal', 'white-space': 'nowrap', 'user-select': 'none' },
  before: { content: '""', flex: '0 1 12px', 'border-top': '1px solid var(--at-hairline)' },
  after: { content: '""', flex: '1', 'border-top': '1px solid var(--at-hairline)' },
};
/* What may still come from another sheet without changing how the row looks: the row is no flex item and its words
   never wrap, so its least width and where it breaks a word do nothing; a hairline holds no text to slant. */
const INERT = { '': ['min-width', 'overflow-wrap'], before: ['font-style'], after: ['font-style'] };

test("the card's row of unchanged lines left out is in the rules of a call row's, which load after chat.css", () => {
  const ours = RULES.filter((r) => r.sheet === OURS);
  assert.equal(ours.length, 3, 'the row, its two hairlines, the one after its words');
  for (const r of ours) {
    for (const s of r.selectors) assert.match(s, /^:is\(\.perm-diff\.cc-card, \.tool-diff\.cc-row\) \.diff-row\.d-gap(::before|::after)?$/, 'the card and the call row alike');
  }
  const order = STYLES.map((e) => e[1]);
  assert.ok(order.indexOf('chat.css') >= 0 && order.indexOf('chat.css') < order.indexOf(OURS), 'after chat.css, whose rules for the card it replaces');
  assert.deepEqual(specificity(':is(.perm-diff.cc-card, .tool-diff.cc-row) .diff-row.d-gap'), specificity('.perm-diff.cc-card .diff-row.d-gap'),
    "as heavy as chat.css's rule for the card's row, so that being later decides");
});

for (const theme of THEMES) {
  test(`in ${theme}, the cascade gives the card's row and its hairlines the panel's look, nothing left of chat.css's`, () => {
    for (const element of ['', 'before', 'after']) {
      const won = cascade(RULES, cardRow(theme), element);
      const where = element ? `::${element}` : 'the row';
      for (const [prop, value] of Object.entries(WANT[element])) {
        const got = won.get(prop);
        assert.ok(got, `${where}: ${prop} is set`);
        assert.equal(got.value, value, `${where}: ${prop}`);
        assert.equal(got.sheet, OURS, `${where}: ${prop} from ${OURS}, not ${got.sheet} ${got.selector}`);
      }
      for (const [prop, got] of won) {
        if (got.sheet === OURS || INERT[element].includes(prop)) continue;
        assert.fail(`${where}: ${prop}: ${got.value} is left from ${got.sheet} ${got.selector}`);
      }
    }
  });
}

test("a call row's count is drawn alike, and a Codex or OpenCode page's card keeps its own", () => {
  const row = (theme) => [...cardRow(theme).slice(0, 3), node('div', ['tool']), node('div', ['tool-diff', 'cc-row']), node('div', ['diff-rows']), node('div', ['diff-row', 'd-gap'])];
  for (const element of ['', 'before', 'after']) {
    const card = cascade(RULES, cardRow('vscode-dark'), element);
    const call = cascade(RULES, row('vscode-dark'), element);
    for (const prop of Object.keys(WANT[element])) {
      const [a, b] = [card.get(prop), call.get(prop)];
      assert.ok(a && b && a.value === b.value, `${element || 'row'} ${prop}: the card's ${a && a.value} as the row's ${b && b.value}`);
    }
  }
  /* A card with no file card of the new look, as on a Codex or an OpenCode page, has no cc-card. */
  const plain = cardRow('vscode-dark').map((n) => (n.classes.includes('perm-diff') ? node('div', ['tool-diff', 'perm-diff']) : n));
  const won = cascade(RULES, plain, '');
  assert.notEqual((won.get('color') || {}).sheet, OURS, "a card without cc-card is not drawn by the rows' rules");
  assert.match(PAGE, /entry\.cardDiff = el\('div', 'tool-diff perm-diff'\);/, "the card's change is drawn in a box of its own, not a call row's");
  assert.match(PAGE, /entry\.cardDiff\.classList\.toggle\('cc-card', !!file\);/, 'which has cc-card only for the file card of the new look');
  assert.match(PAGE, /const file = RC && NEW_LOOK && !decided \? fileCardOf\(entry, req, change\) \|\| RC\.readCard\(req, winCwds\.length > 0\) : null;/, 'which only a Claude Code page has (RC)');
  assert.match(PAGE, /const RC = AGENT === 'Claude Code' && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null;/);
});

/* The source of plan.py, which an Edit changes on lines 4 and 18, a blank line beside each and 13 lines between. */
const PLAN_OLD = 'RATE = 0.05\n\ndef monthly(total):\n    return total / 12\n\ndef yearly(total):\n    return total * 12\n\ndef weekly(total):\n    return total / 52\n\ndef daily(total):\n    return total / 365\n\nLIMIT = 100';
const BEFORE = `# Monthly budget helpers.\nimport math\n\n${PLAN_OLD}\nNAME = "budget"\n`;
const PLAN_NEW = PLAN_OLD.replace('RATE = 0.05', 'RATE = 0.07').replace('LIMIT = 100', 'LIMIT = 120');

test("the card draws the count of an Edit's unchanged lines as a row of its change box, which the rules pick", () => {
  const FILE = '/w/project/plan.py';
  const input = { file_path: FILE, old_string: PLAN_OLD, new_string: PLAN_NEW };
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }], vm.initialState(), 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'toolu_f1', name: 'Edit', input }, 2);
  s = vm.reduce(s, { type: 'permission', requestId: 'req-f1', toolId: 'toolu_f1',
    request: { kind: 'edit', tool: 'Edit', path: FILE, diff: { path: FILE, before: BEFORE, after: BEFORE.replace(PLAN_OLD, PLAN_NEW) } } }, 3);
  const item = s.items.find((x) => x.kind === 'permission');
  const card = RC.fileCard(item.request, item.change, null, false, (p) => p, item.editChange);
  const short = card.change.rows.map((r) => (r.k === '~' ? `~${r.count}` : `${r.k}${r.t}`));
  assert.deepEqual(short, ['-RATE = 0.05', '+RATE = 0.07', '~13', '-LIMIT = 100', '+LIMIT = 120'], 'the two changes and the 13 lines between them as one count');

  const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
  const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
  const drawFrom = PAGE.indexOf('  function diffCell(');
  const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const drawChange = new Function('document', 'el', `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`)({ body: { dataset: { cwd: '/w' } } }, el);
  const box = el('div', 'tool-diff perm-diff cc-card');
  drawChange(box, card.change, false, RC.signOf);
  const gaps = findAll(box, /\bd-gap\b/);
  assert.deepEqual(gaps.map((g) => g.textContent), ['13 unchanged lines']);
  const chain = [];
  for (let n = gaps[0]; n; n = n.parent) chain.unshift(node(n.tagName.toLowerCase(), String(n.className).split(/\s+/).filter(Boolean)));
  chain.unshift(...cardRow('vscode-dark').slice(0, 4));
  assert.equal(cascade(RULES, chain, '').get('color').sheet, OURS, 'the row the card draws is the one the rules pick');
  assert.equal(cascade(RULES, chain, 'before').get('border-top').value, '1px solid var(--at-hairline)');
});
