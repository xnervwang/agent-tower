// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts a Codex page shares with the other agents' pages, drawn as on a Claude Code page:
 *  - a stopped turn's Interrupted at 12/13 of the chat's font size, its dot centred on the Interrupted line
 *    (chat/media/chat.css, as claude-interrupted.css draws it on a Claude Code page);
 *  - a patch row's change side by side only in a box the shared rule finds wide enough (claude-row-sides.js), not
 *    whenever the change removes a line (chat/media/chat.js SIDES);
 *  - your message's fill, ink, time on its first line and fold (chat/media/chat.css), with no rule there that leaves a
 *    Codex page out, and Show more laid on its last line on every agent's page (chat/media/claude-own-message.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const JS = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const Sides = require('../../media/claude-row-sides.js');

/* The declarations of the rule with selector `sel` in chat.css, or null. */
function rule(sel) {
  const at = CSS.indexOf(`\n${sel} {\n`);
  if (at < 0) return null;
  const body = CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('\n}', at));
  return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
}

test('a stopped turn says Interrupted at 12/13 of the chat\'s font size on a Codex page, with the dot centred on the Interrupted line', () => {
  assert.deepEqual(rule('body[data-agent="Codex"] .interrupted-row'), { 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)' });
  assert.deepEqual(rule('body[data-agent="Codex"] .interrupted-row::before'), { top: 'calc(5px + 0.5lh - 3.5px)' });
  assert.deepEqual(rule('body[data-agent="Codex"] .interrupted-row[data-steps="last"]::after'), { height: '0.5lh' });
  /* The same as on a Claude Code page, and on an OpenCode page (claude-interrupted.css). */
  const cc = fs.readFileSync(path.join(MEDIA, 'claude-interrupted.css'), 'utf8');
  assert.match(cc, /body:not\(\[data-agent="Codex"\]\) \.interrupted-row \{\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  assert.match(cc, /top: calc\(5px \+ 0\.5lh - 3\.5px\);/);
  /* In chat.css the Codex .interrupted-row rule comes after the shared hollow dot's rule; the shared rule keeps the
     dot's border for every page. */
  assert.ok(CSS.indexOf('\nbody[data-agent="Codex"] .interrupted-row {') > CSS.indexOf('\nbody .interrupted-row::before {'));
});

test('a Codex page\'s patch row draws its change side by side only where the shared rule finds its box wide enough', () => {
  assert.match(JS, /\n\s*const SIDES = window\.ClaudeRowSides \? window\.ClaudeRowSides\.sides\(window\) : null;/, 'SIDES on every agent\'s page');
  assert.doesNotMatch(JS, /const SIDES = AGENT !== 'Codex'/);
  assert.doesNotMatch(JS, /change\.rows\.some\(\(r\) => r\.k === '-'\)/, 'no page splits a change because it removes a line');
  assert.match(JS, /const split = SIDES \? \(\) => SIDES\.of\(entry\.diffBox, change\) : \(\) => false;/);
  /* The shared rule: a box narrower than the rule's width keeps one column, and so does a change that only removes
     lines. */
  const fakeWin = (w) => ({ innerWidth: w, document: { body: {} }, getComputedStyle: () => ({ getPropertyValue: () => '' }) });
  const box = {};
  assert.equal(Sides.sides(fakeWin(500)).of(box, { added: 1, removed: 1 }), false, 'about 390px wide: one column');
  assert.equal(Sides.sides(fakeWin(1600)).of({}, { added: 0, removed: 3 }), false, 'only removed lines: one column');
  assert.equal(Sides.sides(fakeWin(1600)).of({}, { added: 1, removed: 1 }), true, 'wide enough, both sides: side by side');
});

test('your message on a Codex page has the shared fill and the strong ink, its time on its first line, and the shared fold', () => {
  assert.doesNotMatch(CSS, /:not\(\[data-agent="Codex"\]\)\)? \.msg\.user(?! \+ details)/, 'no rule in chat.css for your message leaves a Codex page out');
  assert.equal(rule('body .msg.user .user-box:where(*)').padding, '7px 11px 7px 8px', '7px over and under the words, 11px after them, 8px after the bar');
  assert.doesNotMatch(CSS, /:not\(\[data-agent="Codex"\]\):not\(\[data-off~="timestamps"\]\) #log \.msg\.user/);
  assert.ok(rule('body .msg.user, body #pinned')['--own-bg'], 'the fill on every agent\'s page');
  assert.equal(rule('body .msg.user:not(.peer) .bubble, body #pinned:not(.peer) .pinned-text').color, 'var(--own-text, var(--at-ink-strong))');
  assert.equal(rule('body:not([data-off~="timestamps"]) #log .msg.user :is(.meta, .bubble)::before').width, '0');
  assert.match(rule('body .msg.user .fold-clip.folded')['mask-image'], /calc\(100% - 1\.2em\)/);
  /* Show more lies on the last line on every agent's page, a Codex page too, by claude-own-message.css's rules on
     body[data-agent]; chat.css has none of its own for it. */
  assert.equal(rule('body .msg.user .fold-more'), null);
  const own = fs.readFileSync(path.join(MEDIA, 'claude-own-message.css'), 'utf8');
  assert.match(own, /\nbody\[data-agent\] \.msg\.user \.fold-more \{\n\s*position: absolute;\n\s*right: -3px;\n\s*bottom: -4px;\n\s*margin: 0;\n\}/);
  assert.doesNotMatch(own, /data-agent="Codex"\][^{]*\.fold-(more|less)/, 'none there leaves a Codex page out');
  /* In a narrow log a Codex page's time stays at the start of the first line, as on the other pages. */
  const narrow = CSS.slice(CSS.indexOf('@container (max-width: 600px) {'), CSS.indexOf('@container middle (max-width: 665px)'));
  assert.ok(narrow.includes('.tl > .meta {'));
  assert.doesNotMatch(narrow, /data-agent="Codex"\] \.msg\.user \.meta/);
});

test('a Codex turn\'s change card goes in its last reply, before the reply\'s time line and actions, with no dot of its own', () => {
  const at = JS.indexOf('  function placeChanges() {');
  const body = JS.slice(at, JS.indexOf('\n  }\n', at));
  assert.match(body, /if \(AGENT === 'Codex' && host\.el\.classList\.contains\('reply'\)\) \{\n\s*const acts = host\.acts && host\.acts\.parentNode === host\.el \? host\.acts : null;\n\s*const line = host\.meta && host\.meta\.parentNode === host\.el && !host\.el\.classList\.contains\('remark'\) \? host\.meta : acts;\n\s*if \(c\.el\.parentNode !== host\.el \|\| c\.el\.nextElementSibling !== line\) host\.el\.insertBefore\(c\.el, line\);/,
    'in the reply, before its time line under the words, which its actions share, or before its actions, or at its end');
  assert.match(body, /\} else if \(host\.el\.nextElementSibling !== c\.el\) host\.el\.after\(c\.el\);/, 'after the turn\'s last row elsewhere');
  /* The actions made later go after the card: replyActions appends them to the reply. */
  assert.match(JS, /\n {6}host\.el\.appendChild\(host\.acts\);\n/);
  assert.deepEqual(rule('body[data-agent="Codex"] .msg.reply > .changes-card.tl'), { margin: '12px 0 0', padding: '0' }, 'its box 4px further down, 16px under the words');
  assert.deepEqual(rule('body[data-agent="Codex"] .msg.reply > .changes-card.tl::before,\nbody[data-agent="Codex"] .msg.reply > .changes-card.tl::after'), { display: 'none' });
  assert.match(CSS, /\n\.changes-box \{\n\s*clear: left;\n\s*margin-top: 4px;/);
});
