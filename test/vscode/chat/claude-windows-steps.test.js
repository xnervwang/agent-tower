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
 *   the arrow's screenshot   claude-answer-arrow cuts the strip out of a screenshot of the whole window, using the
 *                            strip's box read just before and just after it and only when the two readings agree; a
 *                            screenshot of the strip alone came out 2 pixels off its box on Windows
 *   the long open's limit    claude-long-open gives Windows, whose test machine opens the conversation more slowly, a
 *                            time limit of its own, in the same proportion to that machine's usual time as Linux's
 *                            limit is to Linux's, and checks the fastest of three conversations each opened for the
 *                            first time, so that one-time work in the window is not counted against the open
 *   reading the tab          claude-official-glyphs reads the tab while the window has the focus, bringing the window
 *                            to the front again whenever another program's window has taken the focus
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

test("the arrow's strip is cut out of a screenshot of the whole window, using a box that reads the same before and after the screenshot", async () => {
  const AA = require('./lib/claude-answer-arrow');
  const pixels = require('../lib/pixels');
  /* A 40 by 30 window, black, with one white pixel at (12, 9). */
  const data = Buffer.alloc(40 * 30 * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  data.fill(255, (9 * 40 + 12) * 4, (9 * 40 + 12) * 4 + 3);
  const png = pixels.encode({ width: 40, height: 30, data });
  const fakeStrip = (boxes) => {
    let n = 0;
    return { scrollIntoViewIfNeeded: async () => {}, boundingBox: async () => boxes[Math.min(n++, boxes.length - 1)] };
  };
  let shots = 0;
  const page = { screenshot: async () => { shots++; return png; } };
  const box = { x: 10, y: 8, width: 5, height: 4 };
  const got = await AA.stripPicture(page, fakeStrip([box, box]));
  assert.ok(got.img, 'a box that stays put gives a cut-out');
  assert.deepEqual([got.img.width, got.img.height, got.img.dx, got.img.dy], [5, 4, 0, 0]);
  assert.equal(got.img.data.readUInt32BE((1 * 5 + 2) * 4) >>> 8, 0xffffff, "the cut-out is the window's pixels in the box");
  shots = 0;
  const moved = { x: 10, y: 10, width: 5, height: 4 };
  const later = await AA.stripPicture(page, fakeStrip([box, moved, moved, moved]));
  assert.deepEqual([shots, later.boxes.length, later.img && later.img.data.readUInt32BE((1 * 5 + 2) * 4) >>> 8], [2, 2, 0],
    'when the box moves during the screenshot, the box and the screenshot are taken again until two box readings agree');
  const never = await AA.stripPicture(page, { scrollIntoViewIfNeeded: async () => {}, boundingBox: (() => { let y = 0; return async () => ({ x: 10, y: y++, width: 5, height: 4 }); })() }, 3);
  assert.deepEqual([never.img, never.boxes.length], [null, 3], 'a box that never settles gives no cut-out');
  const src = fs.readFileSync(path.join(LIB, 'claude-answer-arrow.js'), 'utf8');
  assert.doesNotMatch(src, /strip\.screenshot\(/, 'no screenshot of the strip alone');
  assert.match(src, /const pic = await stripPicture\(page, strip\);\n\s*if \(!check\(!!pic\.img, /);
});

test("the long conversation's open limit is 2.5 s on Windows and 2 s elsewhere, checked against the fastest of three first opens", () => {
  const LO = require('./lib/claude-long-open');
  assert.deepEqual([LO.openMs('win32'), LO.openMs('linux'), LO.openMs('darwin')], [2500, 2000, 2000]);
  assert.equal(LO.OPEN_MS, LO.openMs(process.platform));
  const src = fs.readFileSync(path.join(LIB, 'claude-long-open.js'), 'utf8');
  assert.equal(new Set(LO.IDS).size, 3, 'three separate conversations, so that no open reuses what an earlier open left behind');
  assert.match(src, /const files = IDS\.map\(\(id\) => data\.write\(home, folder, id, data\.long\(id, folder, /, 'each with a transcript of its own');
  assert.match(src, /observed\.best = shown\.length === IDS\.length \? Math\.min\(\.\.\.shown\) : -1;/, 'the fastest is checked, and only after all three have shown');
  assert.match(src, /check\(observed\.best >= 0 && observed\.best <= OPEN_MS, /);
});

test('the stopped tab is read only while the window has the focus, and the window is brought to the front each time it loses it', async () => {
  const { readFocused } = require('./lib/window-front');
  /* The window loses the focus twice before the tab shows as read; front() on this system only raises the page. */
  const focus = [false, true, false, true, true];
  let i = 0, raised = 0, reads = 0;
  const page = { bringToFront: async () => { raised++; } };
  const got = await readFocused(page, null, async () => focus[Math.min(i++, focus.length - 1)], async () => (++reads >= 2 ? 'plain' : null), 5000, 1);
  assert.deepEqual([got.value, got.fronted.length, raised, reads], ['plain', 2, 2, 2]);
  const none = await readFocused(page, null, async () => false, async () => 'plain', 30, 5);
  assert.equal(none.value, null, 'without the focus the tab is not read at all');
  assert.ok(none.fronted.length >= 2, 'and the window is brought to the front each time');
  const src = fs.readFileSync(path.join(LIB, 'claude-official-glyphs.js'), 'utf8');
  assert.match(src, /const read = await readFocused\(page, proc, isFocused, /);
});
