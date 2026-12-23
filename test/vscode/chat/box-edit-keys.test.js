// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys the window step box-edit-keys (lib/box-edit-keys.js) presses in the message box on each system (keysOf):
   Cmd and Option on macOS, Ctrl, Home and End elsewhere. On macOS, Select All, Undo, Redo, cut, copy and paste are sent
   the way the window passes them to a webview, with no editing command for the browser (pressRaw), so the step fails
   on a page that keeps one of them from VS Code. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keysOf, pressRaw, MAC_KEY_CODES } = require('./lib/box-edit-keys');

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
    assert.deepEqual([...k.raw], [], `${platform}: Playwright presses every key itself`);
  }
});

test('a raw key goes down and up with its modifiers held, no key events of the modifiers themselves and no editing command', async () => {
  const sent = [];
  await pressRaw({ send: async (method, params) => { sent.push([method, params]); } }, 'Meta+Shift+z');
  assert.ok(sent.every(([m]) => m === 'Input.dispatchKeyEvent'));
  assert.ok(sent.every(([, p]) => !('commands' in p) && !('text' in p)), 'nothing for the page\'s browser to do by itself');
  /* The Chrome DevTools Protocol's modifier bits: Meta 4, Shift 8, both held 12. A key down of the Command key by itself
     is taken by VS Code's application menu on a Mac, which opens its About dialog. */
  assert.deepEqual(sent.map(([, p]) => [p.type, p.key, p.modifiers]), [['rawKeyDown', 'Z', 12], ['keyUp', 'Z', 12]]);
  /* The letter with its Windows code and, as a Mac's window gives it, its macOS code: Z is 0x06 there, and Windows' 90 a
     keypad key. */
  assert.deepEqual(sent.map(([, p]) => [p.code, p.windowsVirtualKeyCode, p.nativeVirtualKeyCode]), [['KeyZ', 90, 0x06], ['KeyZ', 90, 0x06]]);
});

test('every raw key a Mac presses has its macOS key code', () => {
  for (const combo of keysOf('darwin').raw) assert.ok(combo.split('+').pop().toLowerCase() in MAC_KEY_CODES, combo);
  assert.deepEqual([MAC_KEY_CODES.a, MAC_KEY_CODES.c, MAC_KEY_CODES.v, MAC_KEY_CODES.x, MAC_KEY_CODES.y, MAC_KEY_CODES.z], [0x00, 0x08, 0x09, 0x07, 0x10, 0x06]);
});

test('the step presses its keys through keysOf, and on a Mac the raw ones through pressRaw', () => {
  const body = STEP.slice(STEP.indexOf('const KEYS = keysOf(process.platform);'));
  const chords = [...body.matchAll(/'((?:Control|Meta|Alt)\+[^']*)'/g)].map((m) => m[1]);
  assert.deepEqual(chords.filter((c) => c.startsWith('Meta+') || c.startsWith('Alt+')), [], 'the step writes out no Cmd or Option key');
  for (const k of ['selectAll', 'undo', 'redo', 'redoY', 'cut', 'copy', 'paste', 'wordBack', 'wordOn', 'deleteWord', 'lineStart', 'lineEnd', 'boxStart', 'boxEnd', 'deleteLine']) {
    assert.ok(body.includes(`KEYS.${k}`), `the step presses KEYS.${k}`);
  }
  /* The only Ctrl keys the step writes out are a Mac's Emacs keys, pressed only on a Mac. */
  const emacs = body.slice(body.indexOf('if (KEYS.mac) {'), body.indexOf('/* Undo and Redo of words typed. */'));
  const ctrl = chords.filter((c) => c.startsWith('Control+'));
  assert.deepEqual(ctrl, ['Control+a', 'Control+e', 'Control+b', 'Control+n', 'Control+d', 'Control+h', 'Control+k', 'Control+f', 'Control+p'],
    'Ctrl+Y is VS Code\'s webview\'s own on a Mac; Ctrl+F and P are a Claude Code or OpenCode page\'s');
  assert.ok(ctrl.every((c) => emacs.includes(`'${c}'`)), ctrl.join(', '));
  assert.match(STEP, /const press = async \(combo\) => \{ if \(cdp && KEYS\.raw\.includes\(combo\)\) await pressRaw\(cdp, combo\); else await page\.keyboard\.press\(combo\); \};/);
  assert.match(STEP, /const expect = async \(what, key, want, ms\) => \{\n {6}await press\(key\);/, 'every key the step checks goes through press');
});
