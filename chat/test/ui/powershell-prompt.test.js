// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompt before a command on a Claude Code or OpenCode request card (media/command-lines.css and its wiring in
 * media/chat.js), as the Claude Code panel's new look draws it: "$" before a bash command, ">" before a PowerShell one.
 * The page marks a PowerShell command's box data-shell="PowerShell", and the mark goes once the box holds anything else.
 * Only the sign changes: its place and ink are the "$"'s. A Codex page keeps its own command box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'command-lines.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const ON = 'body:not([data-agent="Codex"])';
const BOX = `${ON} .permission:not(.settled) .perm-what.mono`;
const POWERSHELL = `${BOX}[data-shell="PowerShell"]::before`;

test('a PowerShell command\'s box has ">" for its prompt, in the "$"\'s place and ink, not read out', () => {
  const rules = rulesOf(CSS);
  assert.deepEqual(of(rules, POWERSHELL), { content: "'>' / ''" }, 'only the sign is its own; nothing is read out');
  assert.deepEqual(of(rules, `${BOX}::before`), { content: "'$' / ''", position: 'absolute', left: '8px' }, 'any other command keeps its "$"');
  /* Every page but a Codex one, and only on an open card's command box. */
  assert.deepEqual(rules.filter((r) => /data-shell/.test(r.selector)).map((r) => r.selector), [POWERSHELL]);
});

test('the ">" wins over every rule that draws a sign before a command\'s box, in any order of the sheets', () => {
  const signs = [...rulesOf(CHAT_CSS), ...rulesOf(CSS)].filter((r) => 'content' in r.decl && /\.perm-what\.mono(?:\[[^\]]*\])?::before$/.test(r.selector) && r.selector !== POWERSHELL);
  assert.ok(signs.length >= 2, `the "$" rules of chat.css and command-lines.css: ${signs.map((r) => r.selector).join(' | ')}`);
  for (const r of signs) {
    assert.ok(compare(specificity(POWERSHELL), specificity(r.selector)) > 0, `${POWERSHELL} outranks ${r.selector}`);
  }
});

/* The part of chat.js that fills a request card's command box, run on its own on stand-ins for the box. */
function fillBox() {
  const from = '        /* A command on a Claude Code or OpenCode page in its lines, words and steps (window.CommandLines). */';
  const to = '        entry.what.hidden = !lines.what;';
  const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
  assert.ok(a >= 0 && b > a, 'chat.js fills the command box in one place');
  const code = PAGE.slice(a, b);
  assert.match(code, /if \(lines\.mono && req\.tool === 'PowerShell'\) entry\.what\.dataset\.shell = 'PowerShell';\n\s*else delete entry\.what\.dataset\.shell;/,
    'the box is marked as PowerShell\'s for a PowerShell command, and unmarked for anything else');
  /* CE is the part that lets a Claude Code command be changed on its card (claude-command-edit.js): none here, so the box
     is filled as on any page. */
  const run = vmod.runInNewContext(`(function (entry, lines, req, AGENT, window, inFolder, CE) {\n${code}\n})`, {});
  return (what, req, decided, agent = 'Claude Code') => {
    const lines = P.requestLines(req, decided);
    run({ what }, lines, req, agent, { CommandLines: { fill: (box, text) => { box.textContent = text; } } }, (s) => s, null);
    return what;
  };
}

/* A stand-in for the card's command box: its classes, its dataset and its text. */
function box() {
  const classes = new Set();
  return { textContent: '', dataset: {}, classes, classList: { toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); return on; } } };
}

test('the page marks a PowerShell command\'s box as PowerShell\'s, and takes the mark off once the box holds anything else', () => {
  const fill = fillBox();
  const ps = { kind: 'command', tool: 'PowerShell', summary: 'List the notes', command: 'Get-ChildItem -Path notes -Filter *.md | Select-Object Name', description: 'List the notes' };
  const bash = { kind: 'command', tool: 'Bash', summary: 'List the notes', command: 'ls notes', description: 'List the notes' };
  const e = box();
  fill(e, ps, false);
  assert.equal(e.dataset.shell, 'PowerShell');
  assert.ok(e.classes.has('mono'));
  assert.equal(e.textContent, ps.command);
  /* The same box drawn again for a bash command, as when the card is reused: the mark is gone, its "$" back. */
  fill(e, bash, false);
  assert.ok(!('shell' in e.dataset), 'a bash command\'s box has no mark');
  assert.ok(e.classes.has('mono'));
  /* Once answered the request shows no command box, and none of the box's mark is left. */
  fill(e, ps, false);
  assert.equal(e.dataset.shell, 'PowerShell');
  fill(e, ps, true);
  assert.ok(!('shell' in e.dataset) && !e.classes.has('mono'), 'an answered request\'s box is not a PowerShell command\'s');
  /* A request of any other tool has no command box and no mark. */
  fill(e, { kind: 'other', tool: 'WebFetch', summary: 'Fetch a page', url: 'https://example.com/' }, false);
  assert.ok(!('shell' in e.dataset));
  /* An OpenCode page's shell command is bash's: no mark. */
  fill(e, { kind: 'command', tool: 'bash', summary: 'ls', command: 'ls' }, false, 'OpenCode');
  assert.ok(!('shell' in e.dataset) && e.classes.has('mono'));
});
