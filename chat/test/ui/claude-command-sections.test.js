// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows' corners, the sections and the foot of a Claude Code or OpenCode page's command menu, as the Claude Code
 * panel's new look draws its own (media/claude-command-sections.css, media/claude-version-row.js): rows with corners of
 * 4px; a section's name 25px high at the usual text size, 12px in from the list's left; between two sections a line of
 * its own, 4px under the last row and 4px over the next name, ending 7px short of where the rows end, 22px from the
 * menu's outer edge with only the slash typed; and with only the slash typed, "v" and the program's version at the
 * right of a row under the last section, which the host sends with the commands (chat-panel.js postCommands). A Codex
 * page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const { at } = require('./page-order');
const { el } = require('./codex-fake-page');
const VR = require('../../media/claude-version-row.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-sections.css'), 'utf8');
const ROWS_SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-rows.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const LOOK_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const RULES = rulesOf(SHEET);
const ROWS = rulesOf(ROWS_SHEET);

const MENU = 'body:not([data-agent="Codex"]) #menu[data-kind="slash"]';
const ROW = `${MENU} .menu-item`;
const HEAD = `${MENU} .model-group-label.panel-section`;
const AFTER = `${HEAD}.after`;
const LINE = `${AFTER}::before`;
const FOOT = `${MENU} .menu-version`;
const FOOT_TEXT = `${MENU} .menu-version-text`;
/* The rows' text size on the page, the size the panel's command menu has at VS Code's usual chat font size. */
const TEXT = 13;

/* `v` in px: var() taken from `vars` (their fallback when not there), em in an element of `em` px, and a calc() of
   sums, products and quotients of those worked out; NaN when it does not come to a length. */
function px(v, vars = {}, em = TEXT) {
  let s = String(v);
  for (let i = 0; i < 8 && /var\(/.test(s); i++) {
    s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (_, name, fb) => (name in vars ? vars[name] : (fb !== undefined ? fb : 'NaN')));
  }
  s = s.trim().replace(/^calc\((.*)\)$/, '$1').replace(/(-?\d*\.?\d+)em\b/g, (_, n) => String(Number(n) * em)).replace(/(-?\d*\.?\d+)px\b/g, '$1');
  if (!/^[\d.\s+\-*/()]+$/.test(s)) return NaN;
  // eslint-disable-next-line no-new-func
  const n = Function(`return (${s});`)();
  return Math.round(n * 100) / 100;
}
/* The menu's custom properties: both sheets', with or without words after the slash. */
function varsOf(words) {
  const pick = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('--')));
  return { ...pick(of(ROWS, MENU)), ...(words ? pick(of(ROWS, `${MENU}:not([data-words=""])`)) : {}), ...pick(of(RULES, MENU)) };
}
/* Four values of a padding or margin shorthand, top right bottom left. */
function sides(v) {
  const p = topLevel(String(v).replace(/ (?=[^()]*(?:\(|$))/g, ',')).map((x) => x.trim());
  if (p.length === 1) return [p[0], p[0], p[0], p[0]];
  if (p.length === 2) return [p[0], p[1], p[0], p[1]];
  if (p.length === 3) return [p[0], p[1], p[2], p[1]];
  return p;
}

test('the sheet loads after chat.css and claude-command-rows.css, and its rules win over chat.css\'s for the same parts', () => {
  assert.ok(at('claude-command-sections.css') > at('chat.css'), 'after chat.css');
  assert.ok(at('claude-command-sections.css') > at('claude-command-rows.css'), 'after claude-command-rows.css, whose --inset and --row-end it uses');
  assert.ok(at('claude-command-sections.css') > at('claude-look.css'), 'after claude-look.css, whose inks it uses');
  for (const [mine, theirs] of [[ROW, '.menu-item'], [HEAD, '.model-group-label'], [HEAD, 'body:not([data-agent="Codex"]) #menu .model-group-label.panel-section'],
    [AFTER, '.model-group-label.panel-section.after']]) {
    assert.ok(compare(specificity(mine), specificity(theirs)) > 0, `${mine} is more specific than ${theirs}`);
  }
});

test('every rule is for the command menu of a Claude Code or OpenCode page: none for a Codex page, the @ list or the model menu', () => {
  const heads = [...SHEET.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.ok(heads.length >= 8, heads.join('\n'));
  for (const h of heads) {
    for (const sel of topLevel(h)) assert.ok(sel.trim().replace(/^body\.vscode-high-contrast:not/, 'body:not').startsWith(MENU), sel);
  }
  assert.doesNotMatch(SHEET, /data-kind="at"|#modelMenu/);
});

test('a row\'s corners are 4px, the panel\'s --corner-radius-small, lit or not', () => {
  const vars = varsOf(false);
  assert.equal(px(vars['--corner-radius-small']), 4);
  assert.equal(of(RULES, ROW)['border-radius'], 'var(--corner-radius-small)');
  assert.match(CHAT_CSS, /\n\.menu-item \{[^}]*border-radius: 6px;/, "chat.css's 6px stays for the other menus");
  /* The lit row has no corners of its own in chat.css: its fill and its high contrast outline follow the row's. */
  for (const r of rulesOf(CHAT_CSS).filter((x) => /\.menu-item\.active/.test(x.selector))) assert.equal(r.decl['border-radius'], undefined, r.selector);
});

test("a section's name: 12px in from the list's left, 4px over and 3px under its words on the menu's 18px line, 25px high", () => {
  const vars = varsOf(false);
  const h = of(RULES, HEAD);
  const size = px(of(rulesOf(CHAT_CSS), 'body:not([data-agent="Codex"]) #menu .model-group-label.panel-section')['font-size']);
  assert.equal(size, 12, "chat.css's size of a section's name, 12/13 of the rows' text");
  const [top, right, bottom, left] = sides(h.padding).map((x) => px(x, vars));
  assert.deepEqual({ top, right, bottom, left }, { top: 4, right: 12, bottom: 3, left: 12 });
  assert.equal(px(vars['--keyline']), 12, "the panel's --keyline of its menus");
  assert.equal(px(h['line-height'], vars, size), TEXT + 5, "the menu's line, 5px more than the rows' text");
  assert.equal(top + px(h['line-height'], vars, size) + bottom, 25);
  assert.deepEqual([h.margin, h['border-top']], ['0', '0'], 'no margin and no line of its own: the line between sections is drawn apart');
});

test("a section's name is in the menu's quiet ink, the theme's description colour in a high contrast theme", () => {
  assert.equal(of(RULES, HEAD).color, 'var(--cc-menu-quiet)');
  assert.equal(of(RULES, `body.vscode-high-contrast:not([data-agent="Codex"]) #menu[data-kind="slash"] .model-group-label.panel-section`).color, 'var(--cc-quiet)');
  /* Those inks as claude-look.css works them out, the menu's being the one the model menu's quiet words have. */
  assert.match(LOOK_CSS, /body:not\(\[data-agent="Codex"\]\) \{[^}]*--cc-menu-quiet: oklab\(from var\(--cc-quiet\) calc\(l \+ \.03\) a b\);/);
  assert.match(LOOK_CSS, /body\.vscode-high-contrast:not\(\[data-agent="Codex"\]\) \{[^}]*--cc-quiet: var\(--vscode-descriptionForeground\);/);
});

test('between two sections a line of its own, 4px under the last row and 4px over the next name, in the page\'s hairline', () => {
  const vars = varsOf(false);
  const after = of(RULES, AFTER);
  const line = of(RULES, LINE);
  assert.deepEqual([after.position, line.content, line.position], ['relative', '""', 'absolute']);
  const room = px(after['margin-top']);
  const top = px(line.top), height = px(line.height);
  /* From the last row's foot: the room over the name, of which the line takes its 1px at `top` over the name. */
  assert.deepEqual({ overLine: room + top, height, underLine: -top - height }, { overLine: 4, height: 1, underLine: 4 });
  assert.equal(line.background, 'var(--at-hairline)');
  /* The page's hairline is the panel's: the text colour at 11%, the contrast border in a high contrast theme. */
  assert.match(CHAT_CSS, /:root \{[^}]*--at-hairline: color-mix\(in srgb, var\(--at-fg\) 11%, transparent\);/);
  assert.match(CHAT_CSS, /body\.vscode-high-contrast \{[^}]*--at-hairline: var\(--vscode-contrastBorder\);/);
  assert.equal(px(line.left, vars), 12);
});

test("the line ends 7px short of where the rows end: 22px from the menu's outer edge with only the slash, the bar's room kept", () => {
  const border = px(/^(\d+px) solid /.exec(of(rulesOf(CHAT_CSS), '#menu').border)[1]);
  const bar = (words) => px(of(ROWS, `${MENU}::-webkit-scrollbar`).width, varsOf(words));
  const right = (words) => px(of(RULES, LINE).right, varsOf(words));
  assert.equal(border + bar(false) + right(false), 22, 'only the slash: the 1px border, the bar\'s 14px of room and 7px');
  assert.equal(right(false), 7);
  /* With words the rows end 5px from the list's edge or the bar (--row-end), and the line 7px short of that. */
  assert.equal(right(true), 12);
  assert.equal(border + bar(true) + right(true), 22, 'with words and a list that scrolls: the border, the 9px bar and 12px');
});

test('the version row: 12px in from the left, 7px from where the rows end, 4px over and 3px under its words, 25px high', () => {
  const vars = varsOf(false);
  const f = of(RULES, FOOT);
  const size = px(f['font-size']);
  assert.equal(size, 11.05, '.85 of the rows\' text, the panel\'s --app-font-size-meta');
  const [top, right, bottom, left] = sides(f.padding).map((x) => px(x, vars));
  assert.deepEqual({ top, right, bottom, left }, { top: 4, right: 7, bottom: 3, left: 12 });
  assert.equal(px(f['line-height'], vars, size), TEXT + 5, "on the menu's line, as the sections' names");
  assert.equal(top + px(f['line-height'], vars, size) + bottom, 25);
  assert.deepEqual([f.display, f['justify-content'], of(RULES, FOOT_TEXT)['margin-left']], ['flex', 'space-between', 'auto'], 'its words at its right');
  assert.equal(f.color, 'var(--cc-menu-quiet)');
});

test('the version can be selected and copied, the row around it not; the list keeps 5px under it', () => {
  assert.equal(of(RULES, FOOT)['user-select'], 'none');
  assert.deepEqual([of(RULES, FOOT_TEXT)['user-select'], of(RULES, FOOT_TEXT).cursor, of(RULES, FOOT_TEXT)['overflow-wrap']], ['text', 'text', 'anywhere']);
  const vars = varsOf(false);
  assert.equal(px(of(RULES, MENU)['padding-bottom'], vars), 5, "the panel's list ends with --inset under its last row");
  /* chat.css's 4px over the list stays: the panel's list has 4px over its first section's name too. */
  assert.match(CHAT_CSS, /\n#menu \{[^}]*padding: 4px 0;/);
});

test('the version row\'s words are "v" and the version, for a version the program gives; nothing else', () => {
  assert.equal(VR.textOf('2.1.347'), 'v2.1.347');
  assert.equal(VR.textOf(' 2.1.400-beta.1 '), 'v2.1.400-beta.1');
  for (const no of ['', null, undefined, 'v2.1.347', '2.1', 'latest', '2.1.347 (Claude Code)', '<b>1.2.3</b>', 42]) assert.equal(VR.textOf(no), '', String(no));
});

test('the version row is drawn for the command menu of a Claude Code or OpenCode page with nothing after the slash, once the version is known', () => {
  const row = VR.rowFor({ kind: 'slash', query: '', agent: 'Claude Code', version: '2.1.347' }, el);
  assert.equal(row.className, 'menu-version');
  assert.deepEqual(row.children.map((c) => [c.className, c.textContent]), [['menu-version-text', 'v2.1.347']]);
  assert.equal(row.textContent, 'v2.1.347', 'no Report a problem beside it, as in the panel\'s new look');
  assert.ok(VR.rowFor({ kind: 'slash', query: '', agent: 'OpenCode', version: '1.14.25' }, el), 'an OpenCode page too, with its program\'s version');
  for (const [why, args] of [['words after the slash', { query: 'm' }], ['a Codex page', { agent: 'Codex' }], ['the @ list', { kind: 'at' }],
    ['no version yet', { version: '' }], ['no element maker', { el: null }]]) {
    const o = { kind: 'slash', query: '', agent: 'Claude Code', version: '2.1.347', ...args };
    assert.equal(VR.rowFor(o, 'el' in args ? args.el : el), null, why);
  }
});

test('the page keeps the version the commands message gives and puts the row after the menu\'s other rows', () => {
  assert.match(PAGE, /let programVersion = '';\n\s*const VR = AGENT !== 'Codex' && window\.ClaudeVersionRow \? window\.ClaudeVersionRow : null;/);
  assert.match(PAGE, /hostCommands = Array\.isArray\(m\.page\)[^\n]*\n\s*programVersion = typeof m\.version === 'string' \? m\.version : '';/);
  const render = PAGE.slice(PAGE.indexOf('  function renderMenu() {'), PAGE.indexOf('\n  function updateMenu() {'));
  const foot = render.indexOf("const foot = menu.kind === 'slash' && VR ? VR.rowFor({ kind: menu.kind, query: menu.token.query, agent: AGENT, version: programVersion }, el) : null;");
  assert.ok(foot > 0, 'renderMenu draws the foot');
  assert.ok(foot > render.indexOf("rows.push(el('div', 'menu-empty', menu.token.query ? 'No matching commands' : 'No slash commands available'))"), 'after the rows and the words for no rows');
  assert.ok(foot < render.indexOf('menuEl.replaceChildren(...rows);'), 'before the rows go in the menu');
  assert.ok(at('claude-version-row.js') >= 0 && at('claude-version-row.js') < at('chat.js'), 'the page loads claude-version-row.js before chat.js');
});

test("the host sends the agent's program's version with the commands, and nothing that is not a version", () => {
  const sent = (version) => {
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = 'claude';
    conversation.commands = () => [];
    if (version !== undefined) conversation.programVersion = () => version;
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
    try {
      chat.postCommands();
      return panel.posted.filter((m) => m.type === 'commands').pop().version;
    } finally { chat.dispose(); }
  };
  assert.equal(sent('2.1.347'), '2.1.347');
  assert.equal(sent(undefined), '', 'a conversation without programVersion (Codex\'s)');
  assert.equal(sent(''), '', 'a program that has not said it yet');
  assert.equal(sent('2.1.347 <img src=x>'), '', 'what is not a version is not sent');
  assert.equal(sent({ toString: () => '9.9.9' }), '9.9.9', 'read as text');
});
