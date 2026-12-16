// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours the user's settings give a scroll bar's thumb (chat/src/host/claude-thumb-colors.js): those of
 * workbench.colorCustomizations in the user's settings for every theme, then those under the keys that name the
 * theme, a value that is not a colour passed over, "default" dropping one given before it; and the answer the page is
 * sent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../src/host/claude-thumb-colors');

/* The "workbench" configuration with `globalValue` and `workspaceValue` for colorCustomizations, its colorTheme `theme`. */
const config = (globalValue, { workspaceValue, theme = '' } = {}) => ({
  inspect: (k) => (k === 'colorCustomizations' ? { globalValue, workspaceValue } : undefined),
  get: (k) => (k === 'colorTheme' ? theme : undefined),
});

test('the colours for every theme are taken, the three thumbs only', () => {
  const c = config({ 'scrollbarSlider.background': '#ff000080', 'scrollbarSlider.hoverBackground': '#0f0', 'scrollbarSlider.activeBackground': '#0000ffcc', 'scrollbar.shadow': '#000000' });
  assert.deepEqual(T.thumbColors('Some Theme', c), { background: '#ff000080', hoverBackground: '#0f0', activeBackground: '#0000ffcc' });
});

test('the keys that name the theme come after those for every theme; those for other themes are left out', () => {
  const value = {
    'scrollbarSlider.background': '#111111',
    '[Other Theme]': { 'scrollbarSlider.background': '#222222' },
    '[Some*]': { 'scrollbarSlider.hoverBackground': '#333333' },
    '[Nope][Some Theme]': { 'scrollbarSlider.background': '#444444' },
  };
  assert.deepEqual(T.thumbColors('Some Theme', config(value)), { background: '#444444', hoverBackground: '#333333' });
  assert.deepEqual(T.thumbColors('Other Theme', config(value)), { background: '#222222' });
});

test('a value that is not a colour is passed over, and "default" drops the colour given before it', () => {
  const value = {
    'scrollbarSlider.background': '#123456',
    'scrollbarSlider.hoverBackground': 'red',
    'scrollbarSlider.activeBackground': '#12345',
    '[Some Theme]': { 'scrollbarSlider.background': 'default' },
  };
  assert.deepEqual(T.thumbColors('Some Theme', config(value)), {});
  assert.deepEqual(T.thumbColors('Another', config(value)), { background: '#123456' });
});

test('only the user\'s settings count, not a workspace\'s', () => {
  assert.deepEqual(T.thumbColors('X', config(undefined, { workspaceValue: { 'scrollbarSlider.background': '#ff0000' } })), {});
});

test('no settings, settings that are not an object, or a configuration that throws give no colours', () => {
  assert.deepEqual(T.thumbColors('X', config(undefined)), {});
  assert.deepEqual(T.thumbColors('X', config(['#ff0000'])), {});
  assert.deepEqual(T.thumbColors('X', null), {});
  assert.deepEqual(T.thumbColors('X', { inspect: () => { throw new Error('no'); } }), {});
  assert.deepEqual(T.thumbColors(undefined, config({ 'scrollbarSlider.background': '#abc' })), { background: '#abc' });
});

test('the answer names the ask, with the colours of the theme the page names', () => {
  const sent = [];
  const workbench = config({ '[Page Theme]': { 'scrollbarSlider.background': '#010203' }, '[Set Theme]': { 'scrollbarSlider.background': '#040506' } }, { theme: 'Set Theme' });
  const vscode = { workspace: { getConfiguration: (s) => (s === 'workbench' ? workbench : null) } };
  T.answer(vscode, { type: 'thumbColors', themeId: 'Page Theme', ask: 3 }, (m) => sent.push(m));
  assert.deepEqual(sent, [{ type: 'thumbColors', ask: 3, colors: { background: '#010203' } }]);
});

test('a page that names no theme gets those of the theme workbench.colorTheme names', () => {
  const sent = [];
  const workbench = config({ '[Set Theme]': { 'scrollbarSlider.activeBackground': '#040506' } }, { theme: 'Set Theme' });
  T.answer({ workspace: { getConfiguration: () => workbench } }, { type: 'thumbColors', ask: 1 }, (m) => sent.push(m));
  assert.deepEqual(sent, [{ type: 'thumbColors', ask: 1, colors: { activeBackground: '#040506' } }]);
});

test('an ask that is not a whole number is answered as 0, and a configuration that throws with no colours', () => {
  const sent = [];
  T.answer({ workspace: { getConfiguration: () => { throw new Error('gone'); } } }, { ask: 'x' }, (m) => sent.push(m));
  assert.deepEqual(sent, [{ type: 'thumbColors', ask: 0, colors: {} }]);
});
