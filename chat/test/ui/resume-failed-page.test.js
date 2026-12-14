// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of a Codex conversation that did not open, as Codex's own page has it (media/resume-failed.js): a close
 * button after the red row's Retry that only puts the row away, the header's "New chat" and the placeholder of a
 * conversation under way, "Ask for follow-up changes"; a banner of another kind has neither.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RF = require('../../media/resume-failed.js');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'resume-failed.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'resume-failed.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

test('the header and placeholder of such a page', () => {
  RF.decorate(null, true);
  assert.deepEqual(RF.head({ status: 'idle', title: '' }), { status: 'idle', title: 'New chat' });
  assert.deepEqual(RF.head(null), { status: 'idle', title: 'New chat' }, 'idle before the page has its head');
  assert.equal(RF.active(), true);
  assert.equal(CH.placeholderOf({ started: RF.active() }), 'Ask for follow-up changes', 'the placeholder Codex\'s page has there');
  RF.decorate(null, false);
  const h = { status: 'idle', title: 'Something' };
  assert.equal(RF.head(h), h, 'a banner of another kind leaves the header as it is');
  assert.equal(RF.active(), false);
});

test('chat.js draws them: the close button with each banner, the header through it, and the placeholder of a conversation under way', () => {
  const fn = PAGE.slice(PAGE.indexOf('function applyReadOnly(m)'), PAGE.indexOf('/* ---------- messages from the extension ---------- */'));
  assert.match(fn, /window\.ResumeFailed\.decorate\(heldBar, failed, icon\)/);
  assert.match(PAGE, /head: \(\) => \(window\.ResumeFailed \? window\.ResumeFailed\.head\(head\) : head\)/);
  assert.match(PAGE, /if \(CH && !goalMode && !childNote && window\.ResumeFailed && window\.ResumeFailed\.active\(\)\) input\.placeholder = CH\.placeholder\(\{ plan: T\.planOn\(lastOptions\), started: true \}\);/);
  assert.ok(PANEL.indexOf("media('resume-failed.js')") > 0 && PANEL.indexOf("media('resume-failed.js')") < PANEL.indexOf("media('chat.js')"));
  assert.match(PANEL, /media\('resume-failed\.css'\)/);
});

test('its close button puts the row away and does nothing else; the row is drawn in the theme\'s colours', () => {
  assert.match(OWN, /shut\.setAttribute\('aria-label', 'Close'\);/);
  assert.match(OWN, /shut\.addEventListener\('click', \(\) => \{ bar\.hidden = true; \}\);/);
  assert.doesNotMatch(OWN, /postMessage/, 'nothing goes to the extension');
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i);
  assert.match(CSS, /\.held-bar\[hidden\] \{\s*display: none;/);
});
