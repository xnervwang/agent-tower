// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The column and the call rows of a Claude Code or OpenCode page as the Claude Code panel's new look lays them out
 * (media/claude-row-look.css): the column's least margin 16px, an open request as wide as the message box, a call's row
 * 4px past its words at either side, the words after a call's name in weight 500 (an MCP call's too), and the arrow
 * that opens a row in the row's flow only after words that fold its box, taking no room and showing only under the
 * pointer or the keyboard's focus on any other row; Open diff and Copy command take no room either and show only then,
 * before the state's words or the row's end. A Codex page keeps chat.css's rules, except for a shell call's box and
 * for hiding the rail where it has no room over an open request, which apply on every page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* Each rule of a sheet: its selectors, one string each, and its declarations as a map. */
function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    out.push({ selectors: splitList(m[1].trim()), decls });
  }
  return out;
}
/* A selector list split at its top-level commas (not those inside :is(), :not() or :has()). */
function splitList(s) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && depth === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
}
const SHEET_RULES = rules(SHEET);
const PAGE = 'body:not([data-agent="Codex"])';
/* The declarations of the rule of the sheet with `selector` among its selectors. */
function decls(selector) {
  const r = SHEET_RULES.find((x) => x.selectors.includes(selector));
  assert.ok(r, `a rule for ${selector}`);
  return r.decls;
}

test('the sheet is loaded after chat.css and tool-file-row.css, whose rules for the same parts it replaces', () => {
  const at = (file) => STYLES.findIndex((e) => e[0] === 'media' && e[1] === file);
  assert.ok(at('claude-row-look.css') > at('tool-file-row.css') && at('tool-file-row.css') > at('chat.css') && at('chat.css') >= 0);
});

test('every rule is for Claude Code and OpenCode pages only, so a Codex page keeps its own look, except the rules for a shell call\'s box and for hiding the rail, which apply on every page', () => {
  /* A shell call's box is drawn the same on every agent's page (body[data-agent]); a Codex page sets its colours on the
     shell call's row. */
  const shell = (s) => /\.tool\.cc-shell/.test(s) && !/cc-live/.test(s) && (s.startsWith('body[data-agent] ') || s.startsWith('body[data-agent]:not(.vscode-high-contrast) ')
    || /^body[.\w-]*\[data-agent="Codex"\] \.tool\.cc-shell$/.test(s));
  /* The rail with no room over an open request (rail-over.js) is hidden on every agent's page. */
  const railBy = (s) => s === 'body #rail.rail-by';
  for (const r of SHEET_RULES) for (const s of r.selectors) assert.ok(s.startsWith(PAGE) || shell(s) || railBy(s), s);
  assert.deepEqual(SHEET_RULES.find((x) => x.selectors.includes('body #rail.rail-by')).decls, { visibility: 'hidden' }, 'the rule every page shares only hides the rail');
});

test('the column\'s least margin is 16px, the panel\'s, at the log, the message box, the pinned message, the header and the quit box', () => {
  assert.equal(decls(PAGE)['--chat-edge'], '16px');
  const edge = 'max(var(--chat-edge), calc((100% - var(--dock)) / 2))';
  assert.equal(decls(`${PAGE} #log`)['padding-left'], edge);
  assert.equal(decls(`${PAGE} #pinned`).left, edge);
  assert.equal(decls(`${PAGE} #pageHead`).padding, `0 ${edge}`);
  assert.deepEqual([decls(`${PAGE} #bottom`)['padding-left'], decls(`${PAGE} #bottom`)['padding-right']], ['var(--chat-edge)', 'var(--chat-edge)']);
  const quit = decls(`${PAGE} .exit-box`);
  assert.equal(quit['margin-left'], 'max(var(--chat-edge), calc((100% - var(--dock, 1280px)) / 2))');
  assert.equal(quit['margin-right'], quit['margin-left']);
});

test('an open request stays as wide as the message box: wider than the log\'s column by what the rail\'s room takes past the margin', () => {
  assert.equal(decls(PAGE)['--ask-w'], 'min(var(--dock), calc(100% + max(0px, var(--rail-room) - var(--chat-edge))))');
  /* chat.css's own value, a Codex page's, is the same sum for its log's right padding of 35px and the scrollbar. */
  assert.match(CHAT_CSS, /\nbody \{\n\s*--dock: 1280px;\n\s*--ask-w: min\(var\(--dock\), calc\(100% \+ 35px - var\(--page-side\) \+ var\(--sb, 0px\)\)\);/);
  assert.match(CHAT_CSS, /\n#log \{[^}]*\n\s*padding: 12px 35px var\(--float-h, var\(--fade\)\) var\(--page-side\);/);
  /* The rail's room is its 35px beside the scrollbar. For a page 393px wide whose log keeps it at its right, the
     scrollbar 10px: the message box and the request both 361px. */
  assert.equal(decls(PAGE)['--rail-room'], 'calc(35px + var(--sb, 0px))');
  const page = 393, edge = 16, room = 35 + 10;
  const column = page - edge - room;
  assert.equal(Math.min(1280, column + Math.max(0, room - edge)), page - 2 * edge);
});

test('a call\'s row reaches 4px past its words at either side, as the panel\'s row', () => {
  assert.deepEqual(decls(`${PAGE} .tool-head`), { position: 'relative', 'margin-inline': '-4px', 'padding-inline': '4px' });
});

test('the words after a call\'s name are in weight 500, an MCP call\'s too, and those that are not a link in the panel\'s text colour', () => {
  assert.equal(decls(`${PAGE} .tool:not(.other) > .tool-head .tool-summary`)['font-weight'], '500');
  assert.ok(!SHEET_RULES.some((r) => r.selectors.some((s) => /\.mcp-row/.test(s)) && 'font-weight' in r.decls));
  assert.equal(decls(`${PAGE} .tool:not(.other) > .tool-head .tool-summary:not(.file-link):not(.plan-link)`).color, 'var(--cc-primary, var(--at-ink-read))');
  /* The link's own colour (chat.css) is left alone. */
  assert.ok(!SHEET_RULES.some((r) => r.selectors.some((s) => /\.file-link(?!\))/.test(s.replace(/:not\(\.file-link\)/g, '')))));
});

test('an empty state takes no room, and the arrow of a row without folding words has no width and shows only under the pointer or the focus', () => {
  assert.equal(decls(`${PAGE} .tool-head > .tool-state:empty`)['margin-right'], '-6px');
  const chev = decls(`${PAGE} .tool-head > .chev`);
  assert.deepEqual([chev.width, chev['margin-left'], chev.direction], ['0', '-6px', 'rtl']);
  const icon = decls(`${PAGE} .tool-head > .chev::before`);
  assert.deepEqual([icon.background, icon['box-shadow']], ['var(--page-bg)', '-8px 0 6px var(--page-bg)']);
  assert.equal(decls(`${PAGE} .tool-head:not(:hover):not(:focus-visible) > .chev::before`).opacity, '0');
});

test('where the state has words, that arrow stands before them, right to left of them, and opens downward once the row is open', () => {
  assert.equal(decls(`${PAGE} .tool-head:has(> .tool-state:not(:empty)) > .chev::before`).content, 'none');
  const loose = SHEET_RULES.filter((r) => r.selectors.some((s) => s.endsWith('> .tool-state:not(:empty)::before')));
  assert.equal(loose.length, 2);
  assert.deepEqual([loose[0].decls.content, loose[0].decls.right], ["'\\eab6'", '100%']);
  assert.equal(loose[1].decls.content, "'\\eab4'");
  for (const r of loose) assert.ok(r.selectors[0].includes(':is(:hover, :focus-visible)') && r.selectors[0].includes(':has(> .chev:not([hidden]))'), r.selectors[0]);
});

test('a row chat.css gives no arrow gets none from the words either', () => {
  /* Each class of a call's row whose arrow chat.css does not draw. */
  const none = new Set();
  for (const r of rules(CHAT_CSS)) {
    if (r.decls.display !== 'none') continue;
    for (const s of r.selectors) {
      const m = /\.tool((?:\.[a-z-]+)+)(?: > | )\.tool-head \.chev$/.exec(s) || /^\.tool\.([a-z-]+) \.chev$/.exec(s);
      if (m) none.add(m[1].replace(/^\./, '').split('.').pop());
    }
  }
  assert.deepEqual([...none].sort(), ['asking', 'bare-row', 'mcp-bare', 'tool-line']);
  const loose = SHEET_RULES.filter((r) => r.selectors.some((s) => s.endsWith('> .tool-state:not(:empty)::before')));
  for (const r of loose) for (const c of none) assert.ok(r.selectors[0].includes(`.${c}`), `${c} in ${r.selectors[0]}`);
});

test('after a change\'s counts or Command while the request waits, the arrow is in the flow 3px after them and always shown', () => {
  const counts = `${PAGE} .tool-head:has(> .tool-state > :is(.n-add, .n-del)) > .chev`;
  const command = `${PAGE} .tool.shut-row:not(.open) > .tool-head > .chev`;
  for (const s of [counts, command]) {
    assert.deepEqual(decls(s), { width: 'auto', margin: '0 -2px 0 -3px', direction: 'ltr' });
    const icon = decls(`${s}::before`);
    assert.deepEqual([icon.content, icon.opacity, icon.background, icon['box-shadow']], ["'\\eab6'", '1', 'none', 'none']);
  }
  assert.equal(decls(`${PAGE} .tool.open > .tool-head:has(> .tool-state > :is(.n-add, .n-del)) > .chev::before`).content, "'\\eab4'");
  /* Their arrow is not drawn a second time before their words. */
  const loose = SHEET_RULES.filter((r) => r.selectors.some((s) => s.endsWith('> .tool-state:not(:empty)::before')));
  for (const r of loose) assert.ok(r.selectors[0].includes(':not(:has(> .tool-state > :is(.n-add, .n-del)))'), r.selectors[0]);
  assert.ok(loose[0].selectors[0].includes('.shut-row:not(.open)'));
});

test('an open MCP call\'s Request keeps its own caret and the row shows no other', () => {
  assert.equal(decls(`${PAGE} .tool.open > .tool-head:has(> .tool-request:not([hidden])) > .chev::before`).content, 'none');
});

test('the counts are what the page writes for a change (chat.js changeLabel)', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(page, /parts\.push\(el\('span', 'n-add', `\+\$\{change\.added\}`\)\);/);
  assert.match(page, /parts\.push\(el\('span', 'n-del', `-\$\{change\.removed\}`\)\);/);
});

const BUTTON = `${PAGE} .tool-head > .tool-act:is(.tool-open-diff, .tool-copy):not([hidden])`;

test('Open diff and Copy command take no room: placed over the row, 2px before the state\'s words, else before the row\'s end', () => {
  assert.equal(decls(`${PAGE} .tool-head`).position, 'relative');
  const anchor = SHEET_RULES.find((r) => r.decls['anchor-name'] === '--row-end');
  assert.deepEqual(anchor.selectors, [`${PAGE} .tool-head > .tool-state:not(:empty)`, `${PAGE} .tool-head:has(> .tool-state:empty) > .chev`]);
  const b = decls(BUTTON);
  assert.deepEqual([b.position, b['position-anchor'], b.top, b.right, b.translate], ['absolute', '--row-end', 'anchor(center, 50%)', 'anchor(left, 0px)', '0 -50%']);
  assert.deepEqual([b.width, b.height, b.margin, b.padding, b.border], ['24px', '24px', '0 2px 0 0', '0', 'none']);
  assert.deepEqual([b.background, b['box-shadow'], b.visibility], ['var(--page-bg)', '-8px 0 6px var(--page-bg)', 'visible']);
  /* A hidden one stays hidden: chat.css's display: none for [hidden] is not overridden. */
  assert.ok(!SHEET_RULES.some((r) => r.decls.display && r.selectors.some((x) => /tool-(open-diff|copy)/.test(x) && !x.includes(':not([hidden])'))));
});

test('they show only while the pointer is on their row or the focus is on the head or on them, and then no other arrow is drawn there', () => {
  assert.deepEqual(decls(`${PAGE} .tool-head:not(:hover, :focus-visible):where(:not(:has(> .tool-act:is(.tool-open-diff, .tool-copy):focus-visible))) > .tool-act:is(.tool-open-diff, .tool-copy):not([hidden])`), { opacity: '0', 'pointer-events': 'none' });
  const none = decls(`${PAGE} .tool:not(.shut-row:not(.open)) > .tool-head:has(> .tool-act:is(.tool-open-diff, .tool-copy):not([hidden])):not(:has(> .tool-state > :is(.n-add, .n-del))) > .chev::before`);
  assert.equal(none.content, 'none');
  const loose = SHEET_RULES.filter((r) => r.selectors.some((x) => x.endsWith('> .tool-state:not(:empty)::before')));
  for (const r of loose) assert.ok(r.selectors[0].includes(':not(:has(> .tool-act:is(.tool-open-diff, .tool-copy):not([hidden])))'), r.selectors[0]);
});

test('on a log 700px wide or wider Open diff is drawn only where it covers neither the file\'s name nor its folder', () => {
  const at = SHEET.indexOf('@container (min-width: 700px)');
  assert.ok(at > 0);
  const inner = rules(SHEET.slice(at));
  const d = inner.find((r) => r.selectors.includes(`${PAGE} .tool-head > .tool-act.tool-open-diff:not([hidden])`)).decls;
  assert.deepEqual([d.left, d['justify-self'], d['position-visibility']], ['max(anchor(--row-name right, 0px), anchor(--row-folder right, 0px))', 'end', 'no-overflow']);
  assert.equal(inner.find((r) => r.selectors.includes(`${PAGE} .tool-head > .tool-lead`)).decls['anchor-name'], '--row-name');
  assert.equal(inner.find((r) => r.selectors.includes(`${PAGE} .tool-head > .tool-dir bdi`)).decls['anchor-name'], '--row-folder');
});

test('the buttons are the ones the page puts on an edit\'s and a command\'s row (chat.js)', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(page, /entry\.diffAct = el\('button', 'tool-act tool-open-diff'\);/);
  assert.match(page, /entry\.copyCmd = el\('button', 'tool-act tool-copy'\);/);
  assert.match(page, /entry\.head\.append\(entry\.name, entry\.summary, entry\.dir, entry\.from, entry\.state, el\('span', 'chev'\), entry\.exit, entry\.bgBtn, entry\.diffAct, entry\.artifactAct, entry\.copyCmd\);/);
});
