// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the notes a Claude Code or OpenCode page draws as the Claude Code panel's new look does
 * (media/claude-command-note.css, media/chat.js fillOther and notesOnly): a command's answer the program gives as a
 * note, /rename's "Session renamed to: ...", is a short dash and its words small in the quiet ink, with no time, no
 * delay and no figures under its turn; the line under a /clear whose words were not sent is one too, under the /clear
 * drawn as your message, which offers nothing to fork, rewind or edit (showRewind; index.js nothingToFork). And a
 * message the program recorded as a command it ran has its name in the command font before the page knows the
 * program's commands (media/page-extras.js sentCommandName, chat.js userWords).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-note.css'), 'utf8');
const P = 'body:not([data-agent="Codex"]) .notice.level-local.note-form';

/* The declarations of the rule whose selector is `sel`. */
function rule(sel) {
  const i = css.indexOf(`\n${sel} {`);
  assert.ok(i >= 0, `a rule ${sel}`);
  return css.slice(i + sel.length + 3, css.indexOf('}', i)).replace(/\s+/g, ' ').trim();
}

test('a note\'s words are 20px in, at twelve thirteenths of the chat\'s size on lines half as tall again, in the quiet ink, 3.5px under your message and 21px over the next', () => {
  assert.equal(rule(P), 'position: relative; margin: 3.5px 0 21px; padding-left: 20px; font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13); line-height: 1.5; color: var(--at-ink-quiet);');
});

test('a short dash 3px in, 7px long and 1.5px thick, level with the middle of the first line', () => {
  assert.equal(rule(`${P}::before`), 'content: ""; position: absolute; left: 3px; top: calc(var(--vscode-chat-font-size, 13px) * 12 / 13 * 0.75 - 0.75px); width: 7px; height: 0; border-top: 1.5px solid currentColor;');
});

test('a note in columns has its first line quiet and the rest in the text\'s colour', () => {
  assert.equal(rule(`${P}[data-note-form="columns"]`), 'color: var(--at-fg);');
  assert.equal(rule(`${P}[data-note-form="columns"]::first-line`), 'color: var(--at-ink-quiet);');
});

test('the line under a /clear has 5px over and under its words, the dash moved down with them, and is not pulled up', () => {
  assert.equal(rule(`${P}.cleared-note`), 'margin-top: 6.5px; padding-top: 5px; padding-bottom: 5px;');
  assert.equal(rule(`${P}.cleared-note::before`), 'top: calc(5px + var(--vscode-chat-font-size, 13px) * 12 / 13 * 0.75 - 0.75px);');
});

test('the sheet comes after chat.css, whose rules for a command\'s line it replaces, and before the page\'s last sheet', () => {
  assert.ok(at('chat.css') >= 0 && at('chat.css') < at('claude-command-note.css'));
  assert.ok(at('claude-command-note.css') < at('claude-view-under.css'));
});

test('the page draws a note with no time or delay, its form on the row, and the /clear\'s line marked', () => {
  assert.match(PAGE, /const noted = NEW_LOOK && AGENT !== 'Codex' && !!item\.noteForm;\n\s*entry\.el\.classList\.toggle\('note-form', noted\);/);
  assert.match(PAGE, /entry\.el\.classList\.toggle\('cleared-note', noted && item\.cleared === true\);/);
  assert.match(PAGE, /if \(noted\) entry\.el\.dataset\.noteForm = item\.noteForm; else delete entry\.el\.dataset\.noteForm;/);
  assert.match(PAGE, /entry\.lineTime\.hidden = rewound \|\| noted;/);
  assert.match(PAGE, /if \(noted\) \{ const after = entry\.lineTime\.nextElementSibling; if \(after && after\.classList\.contains\('elapsed'\)\) after\.remove\(\); \}\n\s*else if \(!rewound\) stampIn\(entry\.lineTime, item\);/);
});

test('a turn whose command the program answered with a note shows no figures, as one that only compacted', () => {
  assert.match(PAGE, /if \(it\.kind !== 'compaction' && !\(it\.kind === 'other' && \(it\.otherKind === 'promptBlocked' \|\| \(it\.otherKind === 'localCommand' && !!it\.noteForm\)\)\)\) return false;/);
});

test('the /clear a new session shows offers nothing to fork, rewind or edit, and the session still has nothing to fork', () => {
  assert.match(PAGE, /if \(entry\.item && entry\.item\.cleared === true\) \{\n\s*for \(const b of \[entry\.rewindBtn, entry\.forkBtn, entry\.menuBtn, entry\.editBtn\]\) if \(b\) b\.hidden = true;\n\s*return;\n\s*\}/);
  assert.match(INDEX, /c\.state\.items\.some\(\(it\) => \(it\.kind === 'user' && it\.cleared !== true\) \|\| it\.kind === 'text'\)/);
  assert.match(PANEL, /clearedLines\(words, note\) \{\n\s*const t = String\(note \|\| ''\)\.trim\(\);\n\s*if \(t\) this\.dispatch\(\{ type: 'ui\.cleared', words: String\(words \|\| ''\), note: t, at: this\.now\(\) \}\);/);
});

test('a message the program recorded as a command it ran gives its name whether or not the lists have it', () => {
  assert.equal(X.sentCommandName('/p9-zz words', [[], []], true), '/p9-zz');
  assert.equal(X.sentCommandName('/p9-zz words', [[], []]), '', 'not without the record');
  assert.equal(X.sentCommandName('/p9-zz words', [[], []], 'yes'), '', 'only for true');
  assert.equal(X.sentCommandName('no slash', [[], []], true), '', 'a message with no name gives none');
  assert.match(PAGE, /entry\.body\.replaceChildren\(\.\.\.userWords\(item\.text, true, item\.command === true\)\);/);
  assert.match(PAGE, /X\.sentCommandName\(s, \[commands, hostCommands\], recorded\)/);
});
