// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's part in a denial and a refusal, as the Claude Code panel's new look has them:
 *  - a request declined with Esc (in the card's box, on the card, or with Esc set not to stop the turn) says so as it
 *    is answered (byEscape), as the panel's card tells its program; on no other page;
 *  - a shell call a hook, a rule of the settings or Don't ask mode refused (the engine's `refusedBy`) keeps the line
 *    between its command and the row that says why, as the panel keeps it over a refusal's reason
 *    (media/claude-shell-box.js refused());
 *  - the row that ends a stopped turn says Interrupted at 12/13 of the chat's size, its line that high, its dot on its
 *    middle in the panel's quiet ink and the line from the step above ending half a line down the row
 *    (media/claude-interrupted.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const SB = require('../../media/claude-shell-box.js');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CHAT_JS = chatText.script();
const SHEET = read('claude-interrupted.css');

/* The body of function `name` in chat.js. */
function fnBody(name) {
  const at = CHAT_JS.indexOf(`  function ${name}(`);
  assert.ok(at >= 0, `chat.js has ${name}()`);
  const end = CHAT_JS.indexOf('\n  }\n', at);
  return CHAT_JS.slice(at, end);
}

test('a deny given with Esc says so on a Claude Code page', () => {
  const answer = fnBody('answer');
  assert.match(answer, /const esc = decision === 'deny' && !!opts && opts\.byEscape === true && !!RC && NEW_LOOK;/, 'a deny with byEscape, on a Claude Code page (RC, the new look)');
  assert.match(answer, /api\.postMessage\(\{ type: 'permission', [^\n]*\n\s+\.\.\.\(esc \? \{ byEscape: true \} : \{\}\) \}\);/, 'goes with it');
  assert.match(fnBody('escapeFromDeny'), /answer\(entry, 'deny', \{ withoutWords: true, byEscape: true \}\);/, 'Esc in the card\'s box or on the card declines with it, without the box\'s words');
  assert.match(CHAT_JS, /else if \(act === 'deny'\) \{ e\.preventDefault\(\); answer\(waiting, 'deny', \{ byEscape: true \}\); \}/, 'and so does Esc set to decline the request instead of stopping the turn');
  assert.doesNotMatch(fnBody('stopTurn'), /byEscape/, 'Stop leaves the request to the program');
});

test('a call a hook, a rule or Don\'t ask mode refused keeps the line under its command', () => {
  for (const by of ['rule', 'hook', 'dont_ask', 'auto_mode']) assert.equal(SB.refused({ kind: 'tool', refusedBy: by }), true, by);
  assert.equal(SB.refused({ kind: 'tool', refusedBy: 'rule', outcome: 'declined' }), false, 'not one the user declined');
  for (const none of [{ kind: 'tool' }, { refusedBy: 'somebody' }, null, undefined, 'rule']) assert.equal(SB.refused(none), false, JSON.stringify(none));
  const line = CHAT_JS.split('\n').find((l) => l.includes('refusedOf(item)'));
  assert.match(CHAT_JS, /function shellRefused\(item\) \{\n\s*return window\.ClaudeShellBox\.refused\(item\);/, "claude-chat.js's hook, a Claude Code page's alone");
  assert.match(line, /ccShell && !blocked && !\(!!refusedOf && refusedOf\(item\)\) && window\.ClaudeShellBox\.oneRow\(/, 'chat.js does not mark its command as one row, on a Claude Code page');
  /* The row takes what refused it from the engine's toolResult. */
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  const at = 1000;
  for (const ev of [{ type: 'turnStart', turnId: 't1', at }, { type: 'toolCall', id: 'tu-1', name: 'Bash', input: { command: 'ls src' }, at },
    { type: 'toolResult', id: 'tu-1', content: 'Permission to use Bash with command ls src has been denied.', isError: true, refusedBy: 'rule', at },
    { type: 'toolCall', id: 'tu-2', name: 'Bash', input: { command: 'ls src' }, at }, { type: 'toolResult', id: 'tu-2', content: 'denied', isError: true, refusedBy: 'someone', at }]) s = vm.reduce(s, ev, at);
  const by = (id) => (s.items.find((it) => it.kind === 'tool' && it.toolId === id) || {}).refusedBy;
  assert.deepEqual([by('tu-1'), by('tu-2')], ['rule', undefined]);
});

/* The rules of `css`: [selector, declarations] each. */
const rules = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => [m[1].trim(), Object.fromEntries(m[2].split(';').map((d) => d.split(':')).filter((d) => d.length > 1).map(([k, ...v]) => [k.trim(), v.join(':').trim()]))]);

test('on a Claude Code or OpenCode page a stopped turn ends with an Interrupted row at 12/13 of the chat font size', () => {
  assert.deepEqual(rules(SHEET), [
    ['body[data-look="panel"] .interrupted-row', { 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)' }],
    ['body[data-look="panel"] .interrupted-row::before', { top: 'calc(5px + 0.5lh - 3.5px)', 'border-color': 'var(--cc-quiet, var(--muted))' }],
    ['body[data-look="panel"] .interrupted-row[data-steps="last"]::after', { height: '0.5lh' }],
    ['body[data-look="panel"] #log .tool.tl[data-tool^="mcp__"][data-next="row"]:has(+ .interrupted-row, + [hidden] + .interrupted-row, + .permission.settled + .interrupted-row)', { 'padding-bottom': '5px' }],
    ['body[data-look="panel"] #log .interrupted-row', { 'margin-bottom': '5px' }],
  ], 'only the type size, the dot and the line down to it, on every page but a Codex one, plus 5px of padding on an MCP row above it and 5px of margin under it');
  assert.match(read('claude-look.css'), /--cc-quiet:/, 'the quiet ink is claude-look.css\'s, as the panel draws the dot in its quiet foreground');
  assert.ok(pageAt('claude-interrupted.css') > pageAt('chat.css'), 'after chat.css, whose rules for the row it replaces');
  /* At the chat's 13px, the panel's 12px, and its line 1.5 of it, as chat.css sets the row's (18px); the dot 7px
     high at 5px of the row's padding plus half the line, less half of itself: 10.5px. */
  const size = 13 * 12 / 13;
  assert.equal(size, 12);
  assert.equal(5 + (size * 1.5) / 2 - 3.5, 10.5);
  assert.equal((size * 1.5) / 2, 9, 'the line from above ends 9px down, 1.5px over the dot');
  const chat = rules(chatText.style());
  assert.ok(chat.some(([sel, d]) => sel === 'body .tl' && d.padding === '5px 0 5px 20px'), 'the row keeps chat.css\'s 5px above its line');
  assert.ok(chat.some(([sel, d]) => sel === 'body .interrupted-row::before' && d.border === '1.5px solid var(--muted)'), 'and its hollow dot');
  for (const other of ['claude-row-look.css', 'claude-look.css', 'claude-reply-room.css']) assert.doesNotMatch(read(other), /interrupted-(?:row|words)/, `${other} does not draw the row`);
});
