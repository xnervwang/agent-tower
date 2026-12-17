// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words and marks of a Claude Code page's menus as the Claude Code panel's new look has them: the program's
 * shorter words for a command (menuDescription) kept by the engine and shown by the command menu and the Slash
 * commands dialog; /bug a row of its own, listed once words are typed; the program's /clear under Slash Commands beside
 * Clear session, written "/clear (reset)" when found by another of its names, with the sections in the panel's order;
 * the tooltips of the Effort row, the "/" button and Extension settings; the effort slider's tooltip drawn by the page
 * 1.5s after the pointer comes to it; and the rules of the lists' looks (a switch's words whole or not at all, the lit
 * row's words stronger, a folder cut at its start, a picked file's mark, the terminal's prompt, a model's line broken
 * anywhere, the arrow over Learn more). The window step claude-menu-words looks at them in a window.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const ES = require('../../media/effort-slider.js');
const { commandsOf } = require('../../../src/engines/claude/mapper.js');
const { fakeEl, el, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = read('media', 'chat.js');

/* The program's commands of a session with history, and the page's, as the host gives them. */
const PROGRAM = [
  { name: 'clear', description: 'Start a new session with empty context; loops carry over, and the old one stays in /resume', aliases: ['reset', 'new'] },
  { name: 'init', description: 'Initialize a new CLAUDE.md file with codebase documentation' },
  { name: 'resume', description: 'Resume a conversation' },
  { name: 'review', description: 'Review a pull request', menuDescription: 'Review a PR' },
];
const OWN = [
  { name: 'clear', description: 'Start a new session', over: true, aliases: ['reset'] },
  { name: 'new', description: 'Open a new session' },
  { name: 'history', description: 'Resume a session' },
  { name: 'feedback', description: 'Send feedback to Anthropic or report a bug', over: true, args: true },
  { name: 'bug', description: 'Send feedback to Anthropic or report a bug', over: true, args: true, filterOnly: true },
];
const rows = (q, program = PROGRAM) => C.slashItems(program, OWN, q, { agentName: 'Claude Code' })
  .map((i) => `${i.section}: ${i.action ? i.label : `/${i.name}`}${i.aliasTyped ? ` (${i.aliasTyped})` : ''}`);

test('the engine keeps the program\'s shorter words for a command, and none where the program gives none', () => {
  const list = commandsOf([
    { name: 'review', description: 'Review a pull request in full', menuDescription: 'Review a PR', aliases: ['pr'] },
    { name: 'init', description: 'Initialize', menuDescription: '  ' },
    { name: 'cost', description: 'Show cost' },
  ]);
  assert.deepEqual(list, [
    { name: 'review', description: 'Review a pull request in full', menuDescription: 'Review a PR', aliases: ['pr'] },
    { name: 'init', description: 'Initialize' },
    { name: 'cost', description: 'Show cost' },
  ]);
});

test('the command menu and the Slash commands dialog show the shorter words where the program gives them', () => {
  assert.match(PAGE, /row\.append\(name, matchDesc\(it\.name, it\.menuDescription \|\| it\.description, q\)\);\n\s*\}/);
  /* The row's tooltip keeps the whole description (tower-ui's command menu). */
  assert.match(PAGE, /row\.title = it\.description \|\| it\.menuDescription \|\| '';/);
  const dialog = read('media', 'claude-slash-dialog.js');
  assert.match(dialog, /const wordsOf = \(c\) => text\(c && c\.menuDescription\) \|\| text\(c && c\.description\);/);
  assert.match(dialog, /el\('span', 'cl-skill-desc', r\.kind === 'command' \? wordsOf\(r\.command\) : text\(s\.description\)\)/);
  assert.match(dialog, /holds\(typed, `\/\$\{c\.name\}`, c\.description, c\.menuDescription, /, 'found by them too');
  const review = C.slashItems(PROGRAM, OWN, 'review', { agentName: 'Claude Code' }).find((i) => i.name === 'review');
  assert.equal(review.menuDescription, 'Review a PR', 'carried to the menu\'s row');
});

test('the program\'s /clear is listed under Slash commands as the panel lists it, by its other names too, the sections in the panel\'s order', () => {
  assert.deepEqual(rows('reset'), ['Slash Commands: /clear (reset)'], '/reset: that row alone, Clear session not found by the program\'s other name');
  assert.deepEqual(rows('clear'), ['Slash Commands: /clear', 'Session: Clear session']);
  assert.deepEqual(rows('new').slice(0, 3), ['Slash Commands: /clear (new)', 'Slash Commands: /init', 'Session: New session'], 'its own section after');
  assert.ok(rows('res').includes('Slash Commands: /clear (reset)'));
  /* The program's own /clear row (tower-ui's command menu): sent, the page runs Clear session in its place (chat.js
     bareOver). */
  const clear = C.slashItems(PROGRAM, OWN, 'reset', { agentName: 'Claude Code' })[0];
  assert.deepEqual([clear.name, clear.page, clear.action, clear.description, clear.aliasTyped],
    ['clear', false, undefined, PROGRAM[0].description, 'reset'], 'the program\'s row in its words');
  assert.ok(!C.slashItems(PROGRAM, OWN, 'clear', { agentName: 'OpenCode' }).some((i) => i.description === PROGRAM[0].description), 'an OpenCode page left as it was');
  assert.match(PAGE, /if \(it\.aliasTyped\) name\.append\(` \(\$\{it\.aliasTyped\}\)`\);/, 'the row writes the other name after its own');
});

test('/bug is a row of its own, under Slash commands once words are typed, and opens the feedback box as /feedback does', () => {
  assert.ok(!rows('').some((r) => r.endsWith('/bug')), 'not with nothing typed');
  assert.ok(rows('bu').includes('Slash Commands: /bug'));
  /* /feedback is the panel's Report a problem on a Claude Code page (tower-ui's command menu). */
  assert.ok(rows('feed').includes('Support: Report a problem'));
  const host = fs.readFileSync(path.join(ROOT, 'src', 'host', 'claude-extras.js'), 'utf8');
  assert.match(host, /\{ name: 'feedback', kind: 'feedback', call: 'submitFeedback', hiddenBy: 'feedback', words: true, description: 'Send feedback to Anthropic or report a bug', icon: 'feedback' \},/);
  assert.match(host, /\{ name: 'bug', kind: 'feedback', call: 'submitFeedback', hiddenBy: 'feedback', words: true, filterOnly: true, description: 'Send feedback to Anthropic or report a bug', icon: 'feedback' \},/);
});

test('the box marks the whole slash command its text starts with, as the panel\'s box marks a command it took', () => {
  const names = ['compact', 'review', 'clear'];
  assert.deepEqual(C.commandRange('/compact keep it short', names), { start: 0, end: 8 });
  assert.equal(C.commandRange('/compact', names), null, 'not while the command is still being typed');
  assert.equal(C.commandRange('/compa keep', names), null, 'not a command it does not know');
  assert.equal(C.commandRange(' /compact x', names), null, 'only at the start');
  assert.equal(C.commandRange('/plugin:review x', names), null);
  assert.match(PAGE, /const command = AGENT !== 'Codex' \? C\.commandRange\(text, \[\.\.\.commands, \.\.\.hostCommands\]\.map\(\(c\) => c && c\.name\)\) : null;/, 'a Codex page keeps its box as it is');
  assert.match(PAGE, /parts\.push\(el\('span', r === command \? 'mention command-mark' : 'mention', text\.slice\(r\.start, r\.end\)\)\);/, 'in the look of a picked file');
});

test('the tooltips of the Effort row, the "/" button and Extension settings are the panel\'s on a Claude Code page', () => {
  assert.match(PAGE, /if \(AGENT !== 'Claude Code'\) label\.title = 'Click for the next effort level';/, 'the label has none of its own there');
  assert.match(PAGE, /effortBox\.title = e\.fixed \|\| \(AGENT === 'Claude Code' \? 'Set how hard the model tries' : ''\);/, 'the whole row says it');
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.match(panel, /<button id="slashBtn" class="tool-btn slash" type="button" title="\$\{engine === 'claude' \? 'Show command menu \(\/\)' : 'Commands \(\/\)'\}" hidden>/);
  const host = read('index.js');
  assert.match(host, /description: engine === 'codex' \? "Open Agent Tower's settings" : 'Open extension settings', icon: 'gear' \}/);
});

/* A document with a body, for the slider's tooltip, whose listeners a test fires by hand. */
function tipDoc() {
  const body = el('body');
  body.root = true;
  const on = {};
  const make = (tag) => {
    const e = fakeEl(tag);
    const props = {};
    e.style.setProperty = (k, v) => { props[k] = v; };
    e.style.getPropertyValue = (k) => props[k] || '';
    e.getBoundingClientRect = () => ({ left: 0, top: 0, right: 205, bottom: 29, width: 205, height: 29 });
    return e;
  };
  return {
    body, on, documentElement: { clientWidth: 300, clientHeight: 600 },
    createElement: make,
    addEventListener: (t, fn) => { (on[t] = on[t] || []).push(fn); },
    removeEventListener: (t, fn) => { on[t] = (on[t] || []).filter((f) => f !== fn); },
    fire: (t, ev) => { for (const fn of (on[t] || []).slice()) fn(ev); },
    make,
  };
}

test('the slider\'s tooltip is the page\'s: 1.5s after the pointer comes to it, under it and inside the page, gone when the pointer leaves', () => {
  const doc = tipDoc();
  const waits = [];
  const box = doc.make('div');
  box.className = 'model-effort-steps';
  doc.body.append(box);
  box.getBoundingClientRect = () => ({ left: 180, top: 100, right: 280, bottom: 114, width: 100, height: 14 });
  const e = { values: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }], value: 'low', name: 'Low', fixed: '' };
  ES.attach(box, e, { doc, wait: (f, ms) => { waits.push([f, ms]); return waits.length; }, unwait: () => {} });
  assert.deepEqual([box.title, box.dataset.tip], ['', 'Click or drag to set effort level'], 'no browser tooltip, nor the row\'s');
  fire(box, 'pointerenter');
  assert.deepEqual(waits.map(([, ms]) => ms), [1500]);
  waits[0][0]();
  const tip = doc.body.children.find((c) => /\beffort-tip\b/.test(c.className));
  assert.ok(tip, 'shown');
  assert.deepEqual([tip.className, tip.textContent, tip.attrs.role || tip.getAttribute && tip.getAttribute('role')], ['cc-row-tip effort-tip', 'Click or drag to set effort level', 'tooltip']);
  assert.deepEqual([tip.style.left, tip.style.top], ['87px', '120px'], 'under the slider, 6px from it, kept 8px inside the page\'s right side');
  fire(box, 'pointerleave');
  assert.ok(!doc.body.children.includes(tip), 'gone');
  fire(box, 'pointerenter');
  waits[1][0]();
  assert.equal(doc.body.children.filter((c) => /\beffort-tip\b/.test(c.className)).length, 1);
  doc.fire('keydown', { type: 'keydown', target: doc.body });
  assert.equal(doc.body.children.filter((c) => /\beffort-tip\b/.test(c.className)).length, 0, 'a key takes it away');
  assert.deepEqual(ES.tipSpot({ left: 100, right: 200, top: 580, bottom: 594 }, { width: 100, height: 29 }, { width: 400, height: 600 }), { left: 100, top: 545 },
    'over the slider where the page has no room under it');
  const fixed = doc.make('div');
  ES.attach(fixed, { ...e, fixed: 'Set by CLAUDE_CODE_EFFORT_LEVEL' }, { doc, wait: () => 0, unwait: () => {} });
  assert.equal(fixed.dataset.tip, 'Set by CLAUDE_CODE_EFFORT_LEVEL', 'an effort a variable fixes says so');
});

test('the lists\' looks follow the panel\'s', () => {
  const look = read('media', 'claude-menu-look.css');
  assert.match(look, /\.menu-item\.panel\.menu-switch > \.menu-desc \{[^}]*white-space: nowrap;[^}]*\}/, 'a switch\'s words whole or not at all');
  assert.match(look, /:not\(\.vscode-high-contrast\) #menu\[data-kind="slash"\] \.menu-item\.active :is\(\.menu-desc, \.menu-trail, \.menu-effort-now\) \{\n\s*color: color-mix\(in oklab, var\(--cc-quiet\) 80%, var\(--cc-menu-strong\)\);/);
  assert.match(look, /#menu\[data-kind="at"\] \.menu-item > \.menu-desc \{\n\s*direction: rtl;\n\s*text-align: left;\n\}/, 'a folder cut at its start');
  assert.match(look, /#menu\[data-kind="at"\] \.menu-item > \.menu-desc::after \{\n\s*content: "\\200E";\n\}/);
  assert.match(look, /#menu\[data-kind="at"\]::before \{\n\s*top: 0;\n\s*margin-bottom: -16px;\n\s*mask-image: linear-gradient\(black, transparent\);\n\s*animation-range: 1px calc\(100% \+ 1px\);/, 'the top fade once scrolled');
  assert.match(look, /#menu\[data-kind="at"\]::after \{\n\s*bottom: 0;\n\s*margin-top: -16px;\n\s*mask-image: linear-gradient\(transparent, black\);\n\s*animation-range: 0 calc\(100% - 1px\);/, 'the foot fade until the end');
  assert.match(look, /\.menu-item\.panel > \.menu-prompt-icon \{[^}]*width: 16px;[^}]*height: 16px;[^}]*stroke-width: 1\.25;/);
  assert.match(PAGE, /\} else if \(it\.action === 'slash_command_terminal' && !it\.note && !it\.trail\) \{\n[^\n]*\n\s*row\.append\(matchName\('', it\.label, q\), promptIcon\(\)\);/);
  assert.match(PAGE, /path\.setAttribute\('d', 'M4\.625 5\.625L9 10L4\.625 14\.375M10\.625 14\.375H15\.375'\);/);
  const inks = read('media', 'claude-menu-inks.css');
  assert.match(inks, /\.mode-menu \.mode-row:is\(:hover, :focus-visible, \.active\) \.menu-desc \{\n\s*color: color-mix\(in oklab, var\(--cc-quiet\) 80%, var\(--cc-menu-strong\)\);/);
  assert.match(read('media', 'model-menu-focus.css'), /#modelMenu \.menu-item\.model-row\.described \.menu-desc \{\n\s*overflow-wrap: anywhere;\n\}/);
  const rowsCss = read('media', 'claude-composer-rows.css');
  assert.match(rowsCss, /body:not\(\[data-agent="Codex"\]\) \.input-marks \.mention \{[^}]*13%[^}]*box-shadow: -2px 0 0 [^}]*2px 0 0 /);
  assert.match(rowsCss, /body:not\(\[data-agent="Codex"\]\)\.vscode-high-contrast \.input-marks \.mention \{[^}]*box-shadow: none;[^}]*text-decoration: underline;/);
  const filter = read('media', 'claude-command-filter.css');
  assert.match(filter, /\.cl-slash-box > \.cl-dialog-content \{\n\s*container-type: inline-size;\n\}/);
  assert.match(filter, /\.cl-slash-box \.cl-skill-words \{\n\s*grid-template-columns: minmax\(0, 1fr\);\n\s*align-items: baseline;\n\}/, 'narrow: the line under the name; wide: on its baseline');
  assert.match(filter, /@container \(width >= 40em\) \{\n[^}]*\.cl-slash-box \.cl-skill-words \{\n\s*grid-template-columns: minmax\(0, 12\.5em\) minmax\(0, 1fr\);/, 'wide: a 12.5em column of names');
  assert.doesNotMatch(read('media', 'claude-slash-dialog.js'), /gridTemplateColumns/, 'no column set on the row itself');
  assert.match(read('media', 'claude-slash-dialog.js'), /const field = el\('div', 'cl-search-field'\);\n\s*field\.append\(filter\);\n\s*box\.append\(head, field, content\);/);
  assert.match(filter, /\.cl-slash-box > \.cl-search-field > \.cl-search \{\n\s*margin-bottom: 0;\n\s*padding-left: 29px;\n\}/, 'the words 29px in');
  assert.match(filter, /\.cl-slash-box > \.cl-search-field::before \{[^}]*width: 16px;[^}]*mask-image: url\("data:image\/svg\+xml,[^"]*M10\.361 10\.36L13\.375 13\.38/, 'a 16px magnifier');
  assert.match(read('media', 'claude-permission-mode.css'), /\.cl-mode-line-more \{[^}]*cursor: default;[^}]*\}/, 'Learn more under an arrow, as the panel\'s button');
});

test('the mode menu\'s head, keys and rows are laid out as the panel\'s, the mode in use with the drawn check', () => {
  const inks = read('media', 'claude-menu-inks.css');
  assert.match(inks, /body:not\(\[data-agent="Codex"\]\) \.mode-menu-head \{\n\s*align-items: baseline;\n\s*padding-block: 4px;\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);\n\s*font-weight: 500;\n\s*line-height: calc\(var\(--vscode-chat-font-size, 13px\) \+ 5px\);/,
    '4px over and under, on one baseline, "Mode" on the rows\' 18px lines');
  assert.match(inks, /body\.vscode-high-contrast:not\(\[data-agent="Codex"\]\) \.mode-menu-title \{\n\s*color: var\(--cc-quiet\);\n\s*font-weight: 600;\n\}/, 'a high contrast theme\'s "Mode" quieter and heavier');
  assert.match(inks, /body:not\(\[data-agent="Codex"\]\) \.mode-menu-keys \{\n\s*display: inline;\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* \.85\);\n\s*font-weight: 400;\n\}/, '"to switch" in the smaller type at weight 400');
  const kbd = /body:not\(\[data-agent="Codex"\]\) \.mode-menu-keys kbd \{([^}]*)\}/.exec(inks);
  assert.ok(kbd, 'a rule for the keys');
  for (const d of ['display: inline-block;', 'min-width: 1.55em;', 'padding: 0 4px;', 'border: 1px solid var(--at-hairline-strong);', 'border-radius: 4px;',
    'background: none;', 'box-shadow: none;', 'font-size: inherit;', 'font-weight: 500;', 'line-height: 1.35;', 'text-align: center;']) assert.ok(kbd[1].includes(d), d);
  assert.match(PAGE, /keys\.append\(el\('kbd', null, 'Shift'\), document\.createTextNode\(' '\), el\('kbd', null, 'Tab'\), document\.createTextNode\(' to switch'\)\);/, 'a space between the keys');
  assert.match(inks, /body:not\(\[data-agent="Codex"\]\) \.mode-menu \.mode-row \{\n\s*width: calc\(100% - 10px\);\n\s*margin-inline: 5px;\n\s*padding-inline: 7px;\n\s*gap: 8px;\n\s*border-radius: 4px;\n\}/,
    'each row 5px in from the menu\'s sides, 7px inside it, 8px between its parts, corners of 4px');
  assert.match(inks, /body:not\(\[data-agent="Codex"\]\) \.mode-menu \.mode-row > :first-child \{\n\s*margin-inline: 2px;\n\}/, 'the icon in a 20px place');
  assert.match(inks, /body:not\(\[data-agent="Codex"\]\) \.mode-menu \.mode-row\.current \.menu-desc \{\n\s*margin-inline-end: -24px;\n\}/, 'the line under the check: its 16px and the 8px gap');
  assert.match(PAGE, /row\.append\(modeIcon\(m\.value\), words, \.\.\.\(m\.value === modeSelect\.value \? \[drawnCheck\(\)\] : \[\]\)\);/, 'the model menu\'s drawn check');
  assert.match(inks, /body:not\(\[data-agent="Codex"\]\) \.mode-menu \.mode-row > \.model-check \{[^}]*width: 16px;[^}]*height: 16px;[^}]*color: var\(--cc-menu-strong\);/);
});

test('the rail stands over the bar under the log on a Claude Code or OpenCode page, so that what opens there goes under it', () => {
  const look = read('media', 'claude-menu-look.css');
  const z = /body:not\(\[data-agent="Codex"\]\) #rail \{\n\s*z-index: (\d+);\n\}/.exec(look);
  assert.ok(z, 'a z-index for the rail');
  const bottom = /\n#bottom \{[^}]*z-index: (\d+);/.exec(read('media', 'chat.css'));
  assert.ok(bottom && Number(z[1]) > Number(bottom[1]), 'over the bar');
  const html = read('src', 'ui', 'chat-panel.js');
  assert.ok(html.indexOf('<div id="rail"') < html.indexOf('<footer id="bottom">') && html.indexOf('<div id="middle">') < html.indexOf('<div id="rail"'), 'the rail in the middle part, before the bar');
});

test('a command\'s row in the Slash commands dialog is as tight as the panel\'s', () => {
  const filter = read('media', 'claude-command-filter.css');
  assert.match(filter, /body:not\(\[data-agent="Codex"\]\) \.cl-slash-box \.cl-skill-list:has\(> \.cl-skill > \.cl-option\) \{\n\s*gap: 0;\n\}/, 'no room between the command rows');
  assert.match(filter, /body:not\(\[data-agent="Codex"\]\) \.cl-slash-box \.cl-skill-words\.cl-option \{\n\s*padding: 4px 8px;\n\s*column-gap: 0;\n\}/, '4px over and under, 8px at the sides');
  assert.match(filter, /body:not\(\[data-agent="Codex"\]\) \.cl-slash-box \.cl-skill-words\.cl-option \.cl-skill-name \{\n\s*grid-row: auto;\n\s*padding-inline-end: 12px;\n\s*line-height: 1\.5;\n\}/, 'the name on the row\'s first line alone, 12px clear of its line, on lines 1.5 high');
  const order = read('src', 'ui', 'page-files.js');
  assert.ok(order.indexOf("'claude-look.css'") > 0 && order.indexOf("'claude-look.css'") < order.indexOf("'claude-command-filter.css'"), 'after claude-look.css, whose rules for the rows it replaces');
});
