// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On Claude Code and OpenCode pages, diff lines and call-row counts follow the official Claude Code panel's design. In
 * media/chat.css, --at-diff-add-bg uses the theme's inserted-line background tinted toward green. --at-diff-del-bg uses
 * the theme's removed-line background. Both use the panel's alpha. In light themes, both backgrounds come from the
 * theme's line fills. In high contrast themes, diff lines have no fill. With media/claude-diff-colors.css, line marks
 * and counts use the panel's green for additions and red for removals. In dark themes, removed-line marks use a lighter
 * red. In light themes, the diff container keeps all marks dark. Unapplied changes use the quiet text colour. Request
 * cards limit the lightness of marks and counts for readability against the card background. They use the card's text
 * colour for unapplied changes and semibold text in high contrast themes. changeLabel in media/chat.js formats counts
 * as "+1 −1", with a minus sign for removals and grouped thousands. A Codex page keeps its own on its call rows; its
 * request card's fills, marks and numbers are the other pages' (claude-look.css, claude-diff-colors.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { STYLES } = require('../../src/ui/page-files');
const { el, fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const CHAT_CSS = chatText.style();
const CARD_CSS = read('claude-card-diff.css');
const CSS = read('claude-diff-colors.css');
const LOOK_CSS = read('claude-look.css');

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The sheet's rules in order, { at, selector, decl } for each selector of each rule: `at` the conditions of the @media
   and @supports blocks it is in, joined with " & " ('' for none), `decl` its declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, at) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(head)) walk(inner, [...at, head.replace(/\s+/g, ' ')]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const k = part.indexOf(':');
          if (k > 0) decl[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: at.join(' & '), selector, decl });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}
/* What the rules for `selector` (under `at`) of `rules` set, the later over the earlier. */
const setBy = (rules, selector, at = '') => Object.assign({}, ...rules.filter((r) => r.selector === selector && r.at === at).map((r) => r.decl));
/* A colour written without its spaces and with ".6" for "0.6", to compare two ways of writing one formula. */
const flat = (v) => String(v || '').replace(/\s+/g, '').replace(/(^|[^\d.])0\./g, '$1.');

/* The specificity of selector `s` as [ids, classes, elements]: :is() and :not() count their most specific argument,
   :where() nothing. Enough for the selectors of these sheets. */
function specificity(s) {
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const more = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
  let out = [0, 0, 0], rest = '';
  for (let i = 0; i < s.length; i++) {
    const m = /^:(is|not|where)\(/.exec(s.slice(i));
    if (!m) { rest += s[i]; continue; }
    let depth = 1, j = i + m[0].length;
    while (j < s.length && depth) { if (s[j] === '(') depth++; else if (s[j] === ')') depth--; j++; }
    if (m[1] !== 'where') out = add(out, topLevel(s.slice(i + m[0].length, j - 1)).map((x) => specificity(x.trim())).reduce((a, b) => (more(b, a) ? b : a), [0, 0, 0]));
    rest += ' ';
    i = j - 1;
  }
  rest = rest.replace(/\[[^\]]*\]/g, () => { out[1]++; return ' '; }).replace(/::[\w-]+/g, () => { out[2]++; return ' '; })
    .replace(/#[\w-]+/g, () => { out[0]++; return ' '; }).replace(/[.:][\w-]+/g, () => { out[1]++; return ' '; });
  rest.replace(/(^|[\s>+~])([a-zA-Z][\w-]*)/g, () => { out[2]++; return ''; });
  return out;
}
const beats = (a, b) => { const x = specificity(a), y = specificity(b); return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0; };

/* The Claude Code panel's new look's fills of added and removed lines, written from the theme's colours. */
const TURN = 'calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1))';
const OFFICIAL = Object.freeze({
  add: `oklch(from oklab(from var(--vscode-diffEditor-insertedTextBackground, #9ccc2c33) l calc(a * 128) calc(b * 128)) l calc(c / 128) ${TURN} / calc(alpha * .6))`,
  del: 'oklab(from var(--vscode-diffEditor-removedTextBackground, #ff000033) l a b / max(alpha * .45, min(alpha * 999, .4, .041 / hypot(l - .25, a, b))))',
  lightAdd: `oklch(from oklab(from var(--vscode-diffEditor-insertedLineBackground, #9bb95533) l calc(a * 128) calc(b * 128)) l calc(c / 128) ${TURN} / calc(alpha * .7))`,
  lightDel: 'oklab(from var(--vscode-diffEditor-removedLineBackground, #ff000033) l a b / max(alpha * .4, min(alpha * 999, .4, .034 / hypot(l - .98, a, b))))',
});

const P = 'body[data-look="panel"]';
const ADD_SIGN = `${P} .tool-diff:not(.not-applied) .d-add .diff-sign`;
const DEL_SIGN = `${P} .tool-diff:not(.not-applied) .d-del .diff-sign`;
const NOT_APPLIED = `${P} .tool-diff.not-applied .diff-sign`;
const FILL = '@media (forced-colors: none) & @supports (writing-mode: sideways-lr)';
const RULES = rulesOf(CSS);

test("an added and a removed line take the fills the panel's new look works out from the theme's colours", () => {
  const chat = rulesOf(CHAT_CSS);
  const root = setBy(chat, ':root');
  assert.equal(flat(root['--at-diff-add-bg']), flat(OFFICIAL.add), 'an added line: the inserted text fill, turned towards green, at .6 of its alpha');
  assert.equal(flat(root['--at-diff-del-bg']), flat(OFFICIAL.del), 'a removed line: the removed text fill, at .45 of its alpha or more where that would be faint');
  const light = setBy(chat, 'body.vscode-light');
  assert.equal(flat(light['--at-diff-add-bg']), flat(OFFICIAL.lightAdd), "a light theme's added line: its inserted line fill, at .7 of its alpha");
  assert.equal(flat(light['--at-diff-del-bg']), flat(OFFICIAL.lightDel), "a light theme's removed line: its removed line fill");
  const hc = setBy(chat, 'body.vscode-high-contrast');
  assert.deepEqual([hc['--at-diff-add-bg'], hc['--at-diff-del-bg']], ['transparent', 'transparent'], 'a high contrast theme fills no line');
  assert.ok(chat.findIndex((r) => r.selector === 'body.vscode-high-contrast' && r.decl['--at-diff-add-bg']) > chat.findIndex((r) => r.selector === 'body.vscode-light' && r.decl['--at-diff-add-bg']),
    "the high contrast fills come after the light theme's");
  assert.deepEqual([setBy(chat, '.diff-row.d-add').background, setBy(chat, '.diff-row.d-del').background], ['var(--at-diff-add-bg)', 'var(--at-diff-del-bg)'],
    "a call's row and a request card draw their lines with them");
});

test("a Codex page's call rows keep the fills of the theme's inserted and removed lines; its request card takes the other pages' fills", () => {
  const chat = rulesOf(CHAT_CSS);
  const codex = setBy(chat, 'body[data-look="codex"]');
  assert.deepEqual([codex['--at-diff-add-bg'], codex['--at-diff-del-bg']],
    ['var(--vscode-diffEditor-insertedLineBackground, rgba(155, 185, 85, 0.2))', 'var(--vscode-diffEditor-removedLineBackground, rgba(255, 0, 0, 0.2))']);
  const at = (sel) => chat.findIndex((r) => r.selector === sel && r.decl['--at-diff-add-bg']);
  assert.ok(at('body[data-look="codex"]') > at('body.vscode-light') && at('body[data-look="codex"]') > at('body.vscode-high-contrast'),
    "its fills come after the light and the high contrast themes' fills, which have the same specificity");
  assert.equal(specificity('body[data-look="codex"]').join(), specificity('body.vscode-light').join());
  /* On a Codex request card the fills are the other pages' (claude-look.css), with the same order and specificity, so a
     light high contrast theme leaves its lines unfilled there too. */
  const look = rulesOf(LOOK_CSS);
  const card = [['body[data-look="codex"] .permission', OFFICIAL.add, OFFICIAL.del], ['body.vscode-light[data-look="codex"] .permission', OFFICIAL.lightAdd, OFFICIAL.lightDel],
    ['body.vscode-high-contrast[data-look="codex"] .permission', 'transparent', 'transparent']];
  for (const [sel, add, del] of card) {
    const set = setBy(look, sel);
    assert.deepEqual([flat(set['--at-diff-add-bg']), flat(set['--at-diff-del-bg'])], [flat(add), flat(del)], sel);
  }
  const lookAt = (sel) => look.findIndex((r) => r.selector === sel && r.decl['--at-diff-add-bg']);
  assert.ok(lookAt(card[0][0]) >= 0 && lookAt(card[0][0]) < lookAt(card[1][0]) && lookAt(card[1][0]) < lookAt(card[2][0]), 'the base, the light and the high contrast fills in that order');
  assert.equal(specificity(card[1][0]).join(), specificity(card[2][0]).join(), 'the light and the high contrast fills of the same weight');
  assert.ok(beats(card[1][0], card[0][0]), "the light theme's over the base");
  assert.deepEqual(look.filter((r) => r.decl['--at-diff-add-bg'] || r.decl['--at-diff-del-bg']).map((r) => r.selector), card.map((c) => c[0]),
    "on a Codex page only the request card gets them; the rest of the page, call rows included, keeps chat.css's");
  assert.ok(STYLES.findIndex((e) => e[1] === 'claude-look.css') > STYLES.findIndex((e) => e[1] === 'chat.css'), 'after chat.css');
});

test("the marks of a change's lines and a row's counts are in the panel's green and red", () => {
  assert.equal(setBy(RULES, ADD_SIGN).color, 'var(--cc-added-text)', 'the mark of an added line');
  assert.equal(setBy(RULES, DEL_SIGN).color, 'var(--cc-removed-text)', 'the mark of a removed line');
  assert.equal(setBy(RULES, `${P} .tool-state > .n-add`).color, 'var(--cc-added-text)', "a row's count of lines added");
  assert.equal(setBy(RULES, `${P} .tool-state > .n-del`).color, 'var(--cc-removed-text)', "a row's count of lines removed");
  assert.equal(setBy(RULES, NOT_APPLIED).color, 'var(--cc-quiet)', 'a change not applied marks its lines in the quiet ink');
  /* On a Codex page the rules apply only to a request card: through the card's own rules, and through Codex items added
     beside the row and card rules. */
  const codex = RULES.filter((r) => !r.selector.includes('[data-look="panel"]'));
  assert.ok(RULES.length > 0 && RULES.every((r) => r.selector.startsWith('body')));
  assert.ok(codex.length > 0 && codex.every((r) => /^body(\.[\w-]+)*(?:\[data-agent\]|\[data-look="codex"\]) (:where\()?\.(permission|perm-diff)\b/.test(r.selector)), codex.map((r) => r.selector).join('\n'));
  for (const [codexItem, other] of [['body[data-look="codex"] .perm-diff:not(.not-applied) .d-add .diff-sign', ADD_SIGN], ['body[data-look="codex"] .perm-diff:not(.not-applied) .d-del .diff-sign', DEL_SIGN],
    ['body[data-look="codex"] .perm-diff.not-applied .diff-sign', NOT_APPLIED]]) {
    assert.deepEqual(setBy(RULES, codexItem), setBy(RULES, other), codexItem);
    assert.equal(specificity(codexItem).join(), specificity(other).join(), `${codexItem} weighs as ${other}`);
  }
});

test("in a dark theme a removed line's mark is drawn lighter and less vivid, and in a light theme every mark darker", () => {
  const dark = setBy(RULES, 'body.vscode-dark[data-look="panel"] .tool-diff:not(.not-applied) .d-del .diff-sign', FILL);
  assert.equal(flat(dark['-webkit-text-fill-color']), flat('oklab(from currentColor max(l, .78) calc(a * min(1, .15 / hypot(a, b))) calc(b * min(1, .15 / hypot(a, b))) / alpha)'));
  /* In a light theme the marks are in the change's lines, whose box draws all it holds darker, as the panel's one rule
     for them does (claude-card-diff.css); the marks inherit it and have no rule of their own. */
  const box = setBy(rulesOf(read('claude-card-diff.css')), 'body.vscode-light[data-look="panel"] .tool-diff .diff-rows', FILL);
  assert.equal(flat(box['-webkit-text-fill-color']), flat('oklab(from currentColor min(l, .48) a b / alpha)'));
  assert.ok(!RULES.some((r) => /vscode-light/.test(r.selector) && r.decl['-webkit-text-fill-color']), 'no light rule of the marks\' own');
  assert.equal(RULES.filter((r) => r.decl['-webkit-text-fill-color']).length, 2, 'only the removed line\'s mark in a dark theme is drawn this way, on a Codex card through its own item too');
  assert.ok(RULES.some((r) => r.selector === 'body.vscode-dark[data-look="codex"] .perm-diff:not(.not-applied) .d-del .diff-sign' && r.at === FILL), 'a Codex card\'s item');
  assert.ok(RULES.filter((r) => r.decl['-webkit-text-fill-color']).every((r) => r.at === FILL), 'only where forced colours are off and the colour can be worked out');
});

/* A request card's own rules apply on every page, Codex included. */
const CARD = (theme, k) => `body.vscode-${theme}[data-agent] .permission .perm-diff:not(.not-applied) .d-${k} .diff-sign`;
const CARD_NOT_APPLIED = 'body[data-agent] .permission .perm-diff.not-applied :is(.d-add, .d-del) .diff-sign';

test("on a request card the marks are held to a lightness that reads on the card, and a change not applied is marked in the text colour", () => {
  assert.equal(flat(setBy(RULES, CARD('dark', 'add')).color), flat('oklab(from var(--cc-added-text) max(l, .76) a b)'));
  assert.equal(flat(setBy(RULES, CARD('dark', 'del')).color), flat('oklab(from var(--cc-removed-text) max(l, .76) a b)'));
  assert.equal(flat(setBy(RULES, CARD('light', 'add')).color), flat('oklab(from var(--cc-added-text) min(l, .47) a b)'));
  assert.equal(flat(setBy(RULES, CARD('light', 'del')).color), flat('oklab(from var(--cc-removed-text) min(l, .47) a b)'));
  assert.equal(setBy(RULES, CARD_NOT_APPLIED).color, 'var(--cc-primary)', "Show Claude's version on a card: its added and removed lines' marks in the text colour");
  for (const [card, row] of [[CARD('dark', 'add'), ADD_SIGN], [CARD('dark', 'del'), DEL_SIGN], [CARD('light', 'add'), ADD_SIGN], [CARD('light', 'del'), DEL_SIGN], [CARD_NOT_APPLIED, NOT_APPLIED]]) {
    assert.ok(beats(card, row), `${card} over ${row}`);
  }
});

test('in a high contrast theme the marks are semibold; the size of a row\'s counts is that of its other words', () => {
  assert.equal(setBy(RULES, `body.vscode-high-contrast[data-look="panel"] .tool-diff .diff-sign`)['font-weight'], '600');
  assert.ok(RULES.every((r) => !r.decl['font-size'] && !r.decl['font-variant-numeric']), 'the sheet sizes no words of a row (claude-row-look.css does)');
});

test("the sheet's rules win over the page's and the card's rules for the same marks", () => {
  for (const [ours, theirs] of [
    [ADD_SIGN, '.d-add .diff-sign'], [DEL_SIGN, '.d-del .diff-sign'], [`${P} .tool-state > .n-add`, '.n-add'], [`${P} .tool-state > .n-del`, '.n-del'],
    [NOT_APPLIED, '.tool-diff.cc-row.not-applied .diff-sign'], [NOT_APPLIED, '.perm-diff.not-applied .diff-sign'],
  ]) assert.ok(beats(ours, theirs), `${ours} over ${theirs}`);
  assert.ok(CARD_CSS.includes('.tool-diff.cc-row.not-applied .diff-sign {') && CHAT_CSS.includes('.perm-diff.not-applied .diff-sign {') && CHAT_CSS.includes('.d-add .diff-sign, .n-add {'),
    'the rules it wins over are those of the page and the card');
  assert.ok([ADD_SIGN, DEL_SIGN].every((s) => s.includes('.tool-diff:not(.not-applied)')), 'a change not applied keeps the quiet ink: the green and red skip it');
  const at = (f) => STYLES.findIndex((e) => e[0] === 'media' && e[1] === f);
  assert.ok(at('claude-diff-colors.css') > at('chat.css') && at('claude-diff-colors.css') > at('claude-card-diff.css') && at('chat.css') >= 0, 'the page loads it after chat.css and claude-card-diff.css');
});

/* chat.js's changeLabel, with the countRole it calls, on a page of `agent`, with the request card's helpers on a Claude
   Code or OpenCode page as the page has them (MARKS). */
function labelOf(agent, change) {
  const from = PAGE.indexOf('  function changeLabel(');
  const to = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function countRole(', from)) + 4;
  assert.ok(from > 0 && to > from, 'the page has changeLabel');
  const document = { createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
  const changeLabel = new Function('document', 'el', 'AGENT', 'MARKS', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGE.slice(from, to)}\nreturn changeLabel;`)(document, el, agent, agent !== 'Codex' ? RC : null, pageHook({ AGENT: agent }));
  const target = el('span', 'tool-state');
  changeLabel(target, change);
  return { text: target.textContent, parts: target.children.filter((c) => c.tagName !== '#TEXT').map((c) => [c.className, c.textContent]) };
}

test('on a Claude Code page a row counts its lines as the panel\'s new look does: "+1 −1", the thousands grouped, a nought left out', () => {
  assert.deepEqual(labelOf('Claude Code', { kind: 'edit', added: 1, removed: 1 }), { text: '+1 −1', parts: [['n-add', '+1'], ['n-del', '−1']] });
  assert.deepEqual(labelOf('Claude Code', { kind: 'edit', added: 1204, removed: 31 }).text, '+1,204 −31');
  assert.deepEqual(labelOf('Claude Code', { kind: 'edit', added: 0, removed: 3 }), { text: '−3', parts: [['n-del', '−3']] });
  assert.deepEqual(labelOf('Claude Code', { kind: 'write', added: 8, removed: 0 }), { text: '+8', parts: [['n-add', '+8']] });
  assert.deepEqual(labelOf('Claude Code', { kind: 'edit', added: 0, removed: 0 }), { text: '', parts: [] });
});

test('a Codex page keeps its own way of counting a row', () => {
  assert.deepEqual(labelOf('Codex', { kind: 'edit', added: 1, removed: 1 }), { text: '+1 -1', parts: [['n-add', '+1'], ['n-del', '-1']] });
  assert.equal(labelOf('Codex', { kind: 'edit', added: 1204, removed: 0 }).text, '+1204');
  assert.equal(labelOf('Codex', { kind: 'edit', added: 0, removed: 0 }).text, '+0');
  assert.equal(labelOf('Codex', { kind: 'write', added: 3, removed: 0 }).text, '3 lines');
});
