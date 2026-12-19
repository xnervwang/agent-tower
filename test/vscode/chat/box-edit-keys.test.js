// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys the window step box-edit-keys (lib/box-edit-keys.js) presses in the message box, by system (keysOf): the
   Cmd and Option keys on macOS and the Ctrl keys, Home and End elsewhere, as a user of each presses them; and on macOS
   the keys whose work VS Code does (Select All, Undo, Redo, cut, copy, paste) sent as the window hands them to a webview,
   with no editing command for the page's browser (pressRaw), so that a page keeping one of them from VS Code fails. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keysOf, pressRaw } = require('./lib/box-edit-keys');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'box-edit-keys.js'), 'utf8');

test('the editing keys are the Cmd and Option keys on macOS and the Ctrl keys, Home and End on Linux and Windows', () => {
  const mac = keysOf('darwin');
  assert.deepEqual([mac.selectAll, mac.undo, mac.redo, mac.redoY, mac.cut, mac.copy, mac.paste],
    ['Meta+a', 'Meta+z', 'Meta+Shift+z', 'Meta+y', 'Meta+x', 'Meta+c', 'Meta+v']);
  assert.deepEqual([mac.wordBack, mac.wordOn, mac.deleteWord, mac.lineStart, mac.lineEnd, mac.boxStart, mac.boxEnd, mac.deleteLine],
    ['Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+Backspace', 'Meta+ArrowLeft', 'Meta+ArrowRight', 'Meta+ArrowUp', 'Meta+ArrowDown', 'Meta+Backspace']);
  assert.deepEqual([...mac.raw], ['Meta+a', 'Meta+z', 'Meta+Shift+z', 'Meta+y', 'Meta+x', 'Meta+c', 'Meta+v']);
  for (const platform of ['linux', 'win32']) {
    const k = keysOf(platform);
    assert.deepEqual([k.selectAll, k.undo, k.redo, k.redoY, k.cut, k.copy, k.paste],
      ['Control+a', 'Control+z', 'Control+Shift+z', 'Control+y', 'Control+x', 'Control+c', 'Control+v'], platform);
    assert.deepEqual([k.wordBack, k.wordOn, k.deleteWord, k.lineStart, k.lineEnd, k.boxStart, k.boxEnd, k.deleteLine],
      ['Control+ArrowLeft', 'Control+ArrowRight', 'Control+Backspace', 'Home', 'End', 'Control+Home', 'Control+End', ''], platform);
    assert.deepEqual([...k.raw], [], `${platform}: every key is pressed as Playwright presses it`);
  }
});

test('a raw key goes down and up with its modifiers and no editing command', async () => {
  const sent = [];
  await pressRaw({ send: async (method, params) => { sent.push([method, params]); } }, 'Meta+Shift+z');
  assert.ok(sent.every(([m]) => m === 'Input.dispatchKeyEvent'));
  assert.ok(sent.every(([, p]) => !('commands' in p) && !('text' in p)), 'nothing for the page\'s browser to do by itself');
  assert.deepEqual(sent.map(([, p]) => [p.type, p.key, p.modifiers]), [
    ['rawKeyDown', 'Meta', 4], ['rawKeyDown', 'Shift', 12], ['rawKeyDown', 'Z', 12], ['keyUp', 'Z', 12], ['keyUp', 'Shift', 4], ['keyUp', 'Meta', 0]]);
  const z = sent[2][1];
  assert.deepEqual([z.code, z.windowsVirtualKeyCode], ['KeyZ', 90]);
});

test('the step presses its keys through keysOf, and on a Mac the raw ones through pressRaw', () => {
  const body = STEP.slice(STEP.indexOf('const KEYS = keysOf(process.platform);'));
  const chords = [...body.matchAll(/'((?:Control|Meta|Alt)\+[^']*)'/g)].map((m) => m[1]);
  assert.deepEqual(chords.filter((c) => c.startsWith('Meta+') || c.startsWith('Alt+')), [], 'no Cmd or Option key written in place');
  for (const k of ['selectAll', 'undo', 'redo', 'redoY', 'cut', 'copy', 'paste', 'wordBack', 'wordOn', 'deleteWord', 'lineStart', 'lineEnd', 'boxStart', 'boxEnd', 'deleteLine']) {
    assert.ok(body.includes(`KEYS.${k}`), `the step presses KEYS.${k}`);
  }
  /* The Ctrl keys written in place are a Mac's Emacs keys, pressed only there. */
  const emacs = body.slice(body.indexOf('if (KEYS.mac) {'), body.indexOf('/* Undo and Redo of words typed. */'));
  const ctrl = chords.filter((c) => c.startsWith('Control+'));
  assert.deepEqual(ctrl, ['Control+a', 'Control+e', 'Control+b', 'Control+n', 'Control+d', 'Control+h', 'Control+k', 'Control+f', 'Control+p'],
    'Ctrl+Y is VS Code\'s webview\'s own on a Mac; Ctrl+F and P are a Claude Code or OpenCode page\'s');
  assert.ok(ctrl.every((c) => emacs.includes(`'${c}'`)), ctrl.join(', '));
  assert.match(STEP, /const press = async \(combo\) => \{ if \(cdp && KEYS\.raw\.includes\(combo\)\) await pressRaw\(cdp, combo\); else await page\.keyboard\.press\(combo\); \};/);
  assert.match(STEP, /const expect = async \(what, key, want, ms\) => \{\n {6}await press\(key\);/, 'every key the step checks goes through press');
});
