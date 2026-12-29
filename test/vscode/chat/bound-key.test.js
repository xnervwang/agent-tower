// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys window steps press for commands package.json binds to a different key on each system (lib/bound-key.js):
   the key VS Code takes on that system, and the step claude-ask-look presses each of its keys from there, with no key
   of one system written out. The chords of the prompt keys and of the keys to and from the message box are pressed by
   no step as written-out words: on a Mac and on Windows those are bound to nothing, or to the system's own Start menu. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { boundKey, keyOn, pressOf } = require('./lib/bound-key');
const { keysOf } = require('./lib/claude-ask-look');

const PKG = require('../../../package.json');
const LIB = path.join(__dirname, 'lib');
const STEP = fs.readFileSync(path.join(LIB, 'claude-ask-look.js'), 'utf8');
const SYSTEMS = ['linux', 'darwin', 'win32'];

test('a binding\'s key is its system\'s own, else its key, in Playwright\'s names and in the words a check uses', () => {
  const pkg = { contributes: { keybindings: [
    { command: 'x.up', key: 'ctrl+alt+up', mac: 'cmd+alt+up' },
    { command: 'x.back', key: 'cmd+escape', mac: 'cmd+escape', linux: 'ctrl+escape', win: 'alt+y' },
    { command: 'x.back', key: 'cmd+escape', mac: 'cmd+escape', linux: 'ctrl+escape', win: 'alt+y', when: 'focusedView == \'side\'' },
    { command: 'x.back', args: { other: true }, key: 'ctrl+shift+escape' },
  ] } };
  const of = (command, platform, more = {}) => { const k = boundKey(command, { pkg, platform, ...more }); return [k.key, k.press, k.name]; };
  assert.deepEqual(of('x.up', 'linux'), ['ctrl+alt+up', 'Control+Alt+ArrowUp', 'Ctrl+Alt+Up']);
  assert.deepEqual(of('x.up', 'win32'), ['ctrl+alt+up', 'Control+Alt+ArrowUp', 'Ctrl+Alt+Up']);
  assert.deepEqual(of('x.up', 'darwin'), ['cmd+alt+up', 'Meta+Alt+ArrowUp', 'Cmd+Option+Up']);
  assert.deepEqual(of('x.back', 'linux'), ['ctrl+escape', 'Control+Escape', 'Ctrl+Esc']);
  assert.deepEqual(of('x.back', 'darwin'), ['cmd+escape', 'Meta+Escape', 'Cmd+Esc']);
  assert.deepEqual(of('x.back', 'win32'), ['alt+y', 'Alt+y', 'Alt+Y']);
  assert.deepEqual(of('x.back', 'win32', { when: 'focusedView == \'side\'' }), ['alt+y', 'Alt+y', 'Alt+Y']);
  assert.deepEqual(of('x.back', 'linux', { args: { other: true } }), ['ctrl+shift+escape', 'Control+Shift+Escape', 'Ctrl+Shift+Esc']);
  assert.throws(() => boundKey('x.none', { pkg, platform: 'linux' }), /no binding in package\.json/);
  const split = { contributes: { keybindings: [{ command: 'x.two', key: 'ctrl+a' }, { command: 'x.two', key: 'ctrl+b' }] } };
  assert.throws(() => boundKey('x.two', { pkg: split, platform: 'linux' }), /bound to ctrl\+a, ctrl\+b, not one key/);
});

test('the step claude-ask-look\'s keys are those package.json binds on each system', () => {
  const pick = (command, { args, when = '' } = {}) => PKG.contributes.keybindings
    .filter((b) => b.command === command && JSON.stringify(b.args === undefined ? null : b.args) === JSON.stringify(args === undefined ? null : args)
      && (!when || String(b.when || '').includes(when)));
  const sources = {
    focusTab: pick('agentTower.chat.toggleFocusView'),
    focusSide: pick('agentTower.chat.toggleFocusView', { args: { where: 'sidebar' } }),
    up: pick('agentTower.chat.previousPrompt', { args: { where: 'sidebar' } }),
    down: pick('agentTower.chat.nextPrompt', { args: { where: 'sidebar' } }),
    back: pick('agentTower.chat.blurInput', { when: 'focusedView == \'agentTower.chat.sidebarSecondary\'' }),
  };
  for (const platform of SYSTEMS) {
    const keys = keysOf(platform);
    assert.deepEqual(Object.keys(keys).sort(), Object.keys(sources).sort());
    for (const [name, list] of Object.entries(sources)) {
      assert.ok(list.length, `${name}: a binding in package.json`);
      assert.equal(keys[name].key, keyOn(list[0], platform), `${platform} ${name}`);
      assert.equal(keys[name].press, pressOf(keyOn(list[0], platform)), `${platform} ${name}`);
    }
  }
  /* The systems differ where package.json makes them differ: the prompt keys on a Mac, the key back to the editor on
     a Mac and on Windows. */
  assert.notEqual(keysOf('darwin').up.press, keysOf('linux').up.press);
  assert.notEqual(keysOf('win32').back.press, keysOf('linux').back.press);
  assert.notEqual(keysOf('darwin').back.press, keysOf('linux').back.press);
});

test('the step presses each key it checks from its keys, and writes out none', () => {
  const body = STEP.slice(STEP.indexOf('async function run('));
  assert.deepEqual([...body.matchAll(/\.press\([^)]*'((?:Control|Meta|Alt|Shift)\+[^']*)'/g)].map((m) => m[1]), [], 'no chord written out');
  for (const k of ['up', 'down', 'back']) {
    assert.match(body, new RegExp(`page\\.keyboard\\.press\\(KEY\\.${k}\\.press\\)`), `${k} is pressed from KEY`);
    assert.match(body, new RegExp(`\\$\\{KEY\\.${k}\\.name\\}`), `the check of ${k} names the key pressed`);
  }
  assert.match(body, /page\.keyboard\.press\(key\.press\)/, 'Focus view\'s key comes from KEY');
  assert.equal([...body.matchAll(/focusKey\(s, (?:true|false), KEY\.focusSide\)/g)].length, 2, 'the side bar presses its own binding');
  assert.match(STEP, /^const KEY = keysOf\(process\.platform\);$/m);
});

test('no window step writes out the chord of a prompt key or of a key to and from the message box', () => {
  const commands = ['agentTower.chat.previousPrompt', 'agentTower.chat.nextPrompt', 'agentTower.chat.focusInput', 'agentTower.chat.blurInput'];
  const chords = new Set();
  for (const b of PKG.contributes.keybindings.filter((x) => commands.includes(x.command))) {
    const on = SYSTEMS.map((p) => keyOn(b, p));
    if (new Set(on).size > 1) for (const k of on) chords.add(pressOf(k));
  }
  assert.ok(chords.has('Control+Alt+ArrowUp') && chords.has('Control+Escape') && chords.has('Meta+Escape'), [...chords].join(', '));
  const found = [];
  for (const f of fs.readdirSync(LIB).filter((n) => n.endsWith('.js'))) {
    const text = fs.readFileSync(path.join(LIB, f), 'utf8');
    for (const m of text.matchAll(/\.press\(\s*(?:[^,()]+,\s*)?'([^']+)'/g)) if (chords.has(m[1])) found.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(found, []);
});
