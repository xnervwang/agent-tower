// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that some Claude Code window steps of test/vscode/chat/run.js read what a Windows machine draws as it is:
 *   the status bar's count   claude-ask-first-state waits for the extension host to count the conversation that needs
 *                            the user, which it does on its own pass after the page has drawn the card
 *   a killed program         claude-exit-help names what ended the stand-in as the page does: the signal, or on
 *                            Windows, which has no signals, the exit code 1 Node gives for a killed process
 *   the OpenCode card's box  claude-hc-box-ring checks the OpenCode request card's box for other words, which it has
 *                            now, as it checks the Claude Code card's
 *   the code's font          claude-long-words draws the code in Courier New where the machine's monospace font is not
 *                            as wide as the panel reckons a row's characters, as Windows' Consolas is not, and puts the
 *                            setting back
 *   the time line's dots     claude-call-cost narrows the Edit's time line a pixel at a time, so that a line beginning
 *                            with a "·" is found whatever widths the machine's fonts give
 *   the time line's wrap     claude-call-cost asks the Edit's time line to wrap only at a width where it is wider on one
 *                            line than its row, which on Windows, whose monospace font is narrower, 393px is not, and
 *                            asks that it wraps at one of the widths at least
 *   the selection's path     claude-sent-selection-eye looks for the file's path in the text that went for a selection
 *                            as VS Code has it, with a lower-case drive letter on Windows, not as the run gave the folder
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const VM = require('../../../chat/src/ui/view-model');
const DF = require('../../../chat/media/claude-diff-fold.js');

const LIB = path.join(__dirname, 'lib');
const read = (name) => fs.readFileSync(path.join(LIB, name), 'utf8');

test('the status bar is read once the host has counted the conversation, not at the frame the card is drawn', () => {
  const src = read('claude-ask-first-state.js');
  assert.match(src, /const told = await until\(async \(\) => \(\(await needsYou\(\)\) \? true : null\), \d+, \d+\);\n\s*check\(!!told, 'the status bar says a conversation needs the user'/);
  assert.doesNotMatch(src, /check\(await needsYou\(\), 'the status bar says a conversation needs the user'\)/);
});

test('a program killed with SIGKILL is named by its signal, or by exit code 1 where Windows ends it so', () => {
  const src = read('claude-exit-help.js');
  assert.match(src, /const SIGNAL_OF = process\.platform === 'win32' \? 'exit code 1' : 'SIGKILL';/);
  assert.match(src, /box\.fold === `Details · \$\{SIGNAL_OF\}`/);
  /* What the page makes of either end: the signal when Node gives one, else the exit code. */
  assert.equal(VM.exitOf({ kind: 'exited', signal: 'SIGKILL', message: 'Claude Code exited on SIGKILL.' }, 'claude').by, 'SIGKILL');
  assert.equal(VM.exitOf({ kind: 'exited', exitCode: 1, message: 'Claude Code exited with code 1.' }, 'claude').by, 'exit code 1');
  assert.equal(VM.exitOf({ kind: 'exited', message: 'Claude Code exited with code 1.' }, 'claude').by, 'exit code 1', 'read off the words where the error has no code');
});

test("the OpenCode request card's box for other words is framed and ringed as the Claude Code card's", () => {
  const src = read('claude-hc-box-ring.js');
  assert.match(src, /await box\(`OpenCode \$\{name\}`, hc, 'the box for other words', DENY, \(\) => ocBox\.click\(\), \(w\) => oc\.fill\(DENY_INPUT, w\), look\);/);
  assert.doesNotMatch(src, /shows no box for other words/);
  const features = JSON.parse(fs.readFileSync(path.join(__dirname, 'ui-features.json'), 'utf8'));
  const ring = features.find((f) => f.id === 'claude-hc-box-ring');
  assert.ok(ring && /an OpenCode page's request card has the box for other words too/.test(ring.what), 'ui-features.json says so');
});

test("the long words' rows are compared in a font as wide as the panel reckons, Courier New where the machine's is not", () => {
  const src = read('claude-long-words.js');
  assert.equal(DF.CHAR_EM, 0.6, 'the panel reckons a character at 0.6 of the type size');
  assert.match(src, /const WIDE_FONT = '"Courier New", monospace';/);
  assert.match(src, /if \(Math\.abs\(em - DF\.CHAR_EM\) > EM_NEAR\) \{\n\s*fontSet = true;\n\s*await call\('await vscode\.workspace\.getConfiguration\(\)\.update\("chat\.editor\.fontFamily", arg, vscode\.ConfigurationTarget\.Global\); return true;', WIDE_FONT\);/);
  assert.match(src, /if \(fontSet\) await call\('await vscode\.workspace\.getConfiguration\(\)\.update\("chat\.editor\.fontFamily", arg, vscode\.ConfigurationTarget\.Global\); return true;', fontWas === undefined \? null : fontWas\)/,
    'the setting is put back');
  assert.ok(src.indexOf('const emOf = ') > src.indexOf("common.drewCleanly(check, ended, 'the rows with long words');") && src.indexOf('const emOf = ') < src.indexOf('for (const [px, name, tag, want] of WIDTHS)'),
    'the font is settled before any width is measured');
});

test("the Edit's time line is narrowed a pixel at a time and each dot is found on the line of the part before it", () => {
  const CC = require('./lib/claude-call-cost');
  assert.equal(typeof CC.dotsAcross, 'function');
  const src = read('claude-call-cost.js');
  assert.match(src, /for \(let w = full; w >= least; w--\) \{\n\s*meta\.style\.width = `\$\{w\}px`;/);
  assert.match(src, /meta\.style\.width = was;\n\s*return \{ full, least, dots, starts \};/, 'the line is put back as it was');
  assert.match(src, /const across = await c\.f\.evaluate\(dotsAcross, \['Edit', editName\]\);\n\s*check\(!!across && across\.full > across\.least && !across\.dots\.length && !across\.starts\.length,/);
});

test("the Edit's time line is asked to wrap only where it is wider on one line than its row, and to wrap at one width at least", () => {
  const CC = require('./lib/claude-call-cost');
  /* A line narrower than its row, one within half a pixel of it, and one wider. */
  assert.equal(CC.mustWrap({ oneLine: 312.4, room: 318.6 }), false, 'a line narrower than its row stays on one line');
  assert.equal(CC.mustWrap({ oneLine: 312.4, room: 312.2 }), false, 'within half a pixel of the row it is taken to fit');
  assert.equal(CC.mustWrap({ oneLine: 340.1, room: 271.6 }), true, 'a line wider than its row must wrap');
  assert.equal(CC.mustWrap(null), false);
  const src = read('claude-call-cost.js');
  assert.match(src, /meta\.style\.width = '10000px';\n\s*const oneLine = stamp \? r2\(stamp\.getBoundingClientRect\(\)\.width\) : 0;\n\s*meta\.style\.width = was;/,
    'the one-line width is read with the row made wide enough for the line, and the row put back');
  assert.match(src, /check\(!!v && \(wraps \? lines\.length >= 2 : lines\.length === 1\),/, 'the wrap check follows mustWrap, not the width alone');
  assert.match(src, /check\(wrapped\.length > 0, /, 'the line has to wrap at one of the widths at least');
  assert.doesNotMatch(src, /check\(!!v && lines\.length >= 2,/, 'no width is taken to wrap the line whatever the fonts');
});

test('the text that went for a selection is looked for with the file\'s path as VS Code has it', () => {
  const src = read('claude-sent-selection-eye.js');
  assert.match(src, /const sentPath = await call\('return vscode\.Uri\.file\(arg\)\.fsPath;', file\)/);
  assert.match(src, /const editorSaid = `The user selected the lines \$\{EDITOR_LINE \+ 1\} to \$\{EDITOR_LINE \+ 1\} from \$\{sentPath\}:/);
  assert.match(src, /const addedSaid = `\$\{sentPath\}:\$\{ADDED_LINE \+ 1\}:/);
  assert.doesNotMatch(src, /Said = `[^`]*\$\{file\}/, 'neither text is looked for with the path the run gave');
});
