// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The key package.json binds a command to on a system, for a window step to press and to name in its checks. VS Code
 * takes a binding's `mac`, `win` or `linux` key on that system and its `key` otherwise, so a key written out in a step
 * is one system's only: Ctrl+Alt+Up, which goes to the message before on Linux and Windows, is bound to nothing on a
 * Mac, where the binding is Cmd+Alt+Up, and Ctrl+Esc belongs to Windows' Start menu, where the binding is Alt+Y.
 *
 * boundKey(command, { args, when, platform }) gives { key, press, name } of the bindings of `command` whose `args` are
 * `args` (none when left out) and whose `when` holds the words `when`, when given: `key` as package.json writes it
 * ("cmd+alt+up"), `press` as Playwright's keyboard takes it ("Meta+Alt+ArrowUp") and `name` as a check says it
 * ("Cmd+Option+Up"), on `platform` (a process.platform value, this machine's by default). It throws when no binding
 * matches, or when those that do give different keys on that system.
 */
const PKG = require('../../../../package.json');

/* package.json's modifiers and keys, as Playwright names them. */
const MODS = Object.freeze({ ctrl: 'Control', shift: 'Shift', alt: 'Alt', cmd: 'Meta', meta: 'Meta', win: 'Meta' });
const KEYS = Object.freeze({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', escape: 'Escape', enter: 'Enter', tab: 'Tab',
  space: 'Space', backspace: 'Backspace', delete: 'Delete', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown' });
/* The words a check uses for Playwright's names, as each system's keyboard labels the keys. */
const WORDS = Object.freeze({ Control: 'Ctrl', Shift: 'Shift', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc' });
const META = Object.freeze({ darwin: 'Cmd', win32: 'Win' });

/* The key of binding `b` on `platform`, as VS Code picks it. */
function keyOn(b, platform) {
  const own = platform === 'darwin' ? b.mac : platform === 'win32' ? b.win : b.linux;
  return String(own || b.key || '');
}

/* "cmd+alt+up" as Playwright presses it, and as a check names it on `platform`. */
function pressOf(key) {
  const parts = String(key).split('+');
  const last = parts.pop();
  for (const m of parts) if (!MODS[m]) throw new Error(`bound-key: no Playwright name for the modifier ${m} of ${key}`);
  return [...parts.map((m) => MODS[m]), KEYS[last] || (last.length === 1 ? last : last.charAt(0).toUpperCase() + last.slice(1))].join('+');
}
function nameOf(press, platform) {
  return press.split('+').map((p) => (p === 'Meta' ? META[platform] || 'Super' : p === 'Alt' ? (platform === 'darwin' ? 'Option' : 'Alt')
    : WORDS[p] || (p.length === 1 ? p.toUpperCase() : p))).join('+');
}

const sameArgs = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);

function boundKey(command, { args, when = '', platform = process.platform, pkg = PKG } = {}) {
  const all = ((pkg && pkg.contributes && pkg.contributes.keybindings) || [])
    .filter((b) => b && b.command === command && sameArgs(b.args, args) && (!when || String(b.when || '').includes(when)));
  const keys = [...new Set(all.map((b) => keyOn(b, platform)).filter(Boolean))];
  if (keys.length !== 1) {
    throw new Error(`bound-key: ${command}${args === undefined ? '' : ` ${JSON.stringify(args)}`}${when ? ` (when ${when})` : ''} on ${platform}: `
      + (keys.length ? `bound to ${keys.join(', ')}, not one key` : 'no binding in package.json'));
  }
  const press = pressOf(keys[0]);
  return Object.freeze({ key: keys[0], press, name: nameOf(press, platform) });
}

module.exports = { boundKey, keyOn, pressOf, nameOf };
