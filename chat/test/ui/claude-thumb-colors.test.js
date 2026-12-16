// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours the user's settings give a scroll bar's thumb on a Claude Code or OpenCode page
 * (media/claude-thumb-colors.js): asked for when the page starts and whenever its theme changes, the answer to the
 * last ask set on the body as --cc-own-thumb-<name>, one it does not give removed; the page starting it, and the
 * extension answering it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const T = require('../../media/claude-thumb-colors.js');

const ROOT = path.join(__dirname, '..', '..');

/* A page whose body has theme `themeId`: its style's custom properties, what it posts, the listener it is given, and
   the observer watching the body. */
function fakePage(themeId) {
  const props = new Map();
  const body = {
    dataset: { vscodeThemeId: themeId },
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
  };
  const posted = [];
  const page = { doc: { body }, props, posted, listener: null, observer: null };
  page.post = (m) => posted.push(m);
  page.listen = (fn) => { page.listener = fn; };
  page.Observer = class {
    constructor(cb) { this.cb = cb; page.observer = this; }
    observe(target, options) { this.target = target; this.options = options; }
    disconnect() { this.off = true; }
  };
  return page;
}
const start = (p) => T.follow({ doc: p.doc, post: p.post, listen: p.listen, Observer: p.Observer });

test('the page asks for the colours of its theme when it starts', () => {
  const p = fakePage('Dark Modern');
  const f = start(p);
  assert.deepEqual(p.posted, [{ type: 'thumbColors', themeId: 'Dark Modern', ask: 1 }]);
  assert.equal(f.ask(), 1);
  assert.equal(p.observer.target, p.doc.body);
  assert.deepEqual(p.observer.options, { attributes: true, attributeFilter: ['data-vscode-theme-id'] });
});

test('the answer to the last ask is set on the body, one colour it does not give or that is not one removed', () => {
  const p = fakePage('Dark Modern');
  start(p);
  p.listener({ type: 'thumbColors', ask: 1, colors: { background: '#ff000080', hoverBackground: '#00ff00' } });
  assert.deepEqual(Object.fromEntries(p.props), { '--cc-own-thumb-background': '#ff000080', '--cc-own-thumb-hoverBackground': '#00ff00' });
  p.listener({ type: 'thumbColors', ask: 1, colors: { background: 'red', activeBackground: '#123' } });
  assert.deepEqual(Object.fromEntries(p.props), { '--cc-own-thumb-activeBackground': '#123' });
  p.listener({ type: 'thumbColors', ask: 1 });
  assert.deepEqual(Object.fromEntries(p.props), {});
});

test('a change of theme asks again, and an answer to an earlier ask or another message is passed over', () => {
  const p = fakePage('Dark Modern');
  const f = start(p);
  p.doc.body.dataset.vscodeThemeId = 'Light Modern';
  p.observer.cb();
  assert.deepEqual(p.posted.at(-1), { type: 'thumbColors', themeId: 'Light Modern', ask: 2 });
  p.listener({ type: 'thumbColors', ask: 1, colors: { background: '#111111' } });
  p.listener({ type: 'codeColors', ask: 2, colors: { background: '#222222' } });
  p.listener(null);
  assert.deepEqual(Object.fromEntries(p.props), {});
  p.listener({ type: 'thumbColors', ask: 2, colors: { background: '#333333' } });
  assert.deepEqual(Object.fromEntries(p.props), { '--cc-own-thumb-background': '#333333' });
  f.stop();
  assert.equal(p.observer.off, true);
});

test('a page with no theme named asks with an empty one, and without a body or a channel nothing is followed', () => {
  const p = fakePage(undefined);
  start(p);
  assert.deepEqual(p.posted, [{ type: 'thumbColors', themeId: '', ask: 1 }]);
  assert.equal(T.follow({ doc: {}, post: () => {}, listen: () => {} }), null);
  assert.equal(T.follow({ doc: fakePage('X').doc, post: null, listen: () => {} }), null);
});

test('a Claude Code or OpenCode page starts it, a Codex page does not, and the extension answers it', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  const call = page.indexOf('window.ClaudeThumbColors.follow(');
  assert.ok(call > 0, 'chat.js starts ClaudeThumbColors');
  assert.match(page.slice(page.lastIndexOf('\n', page.lastIndexOf('if (', call)), call), /if \(AGENT !== 'Codex' && window\.ClaudeThumbColors\)/);
  const panel = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(panel, /case 'thumbColors':\s*\n\s*require\('\.\.\/host\/claude-thumb-colors'\)\.answer\(this\.vscode, msg, \(m\) => this\.post\(m\)\);/);
  const { at } = require('./page-order');
  assert.ok(at('claude-thumb-colors.js') >= 0 && at('claude-thumb-colors.js') < at('chat.js'), 'the page loads claude-thumb-colors.js before chat.js');
});
