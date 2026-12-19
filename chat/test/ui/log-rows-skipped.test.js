// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of the log out of sight are skipped (media/chat.css, content-visibility: auto on #log's children once
 * chat.js has marked them drawn, each keeping the height it was last drawn at), so that
 * a key typed in the message box lays out and paints the rows in sight alone however long the conversation is: without
 * it, on a conversation of ten thousand rows each key that makes the bottom bar a line higher or lower lays every row
 * out again. Left out are what sticks to an edge of the log or stands over its end, which a skipped row could not keep
 * in place, your messages, whose buttons stand 10px over the message (chat.css .user-actions) and would be cut, and
 * every row with a screen reader on, as in Claude Code's panel. A skipped row clips what it holds to its own box and
 * stacks it under the rows after it, so the menus a row opens are put on the page's body, outside the row.
 * The window step typing-lag times the keys on a long conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CHAT_CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CHAT_JS = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');

/* Each rule of `css` (no at-rules inside it) as { selector, decls: Map }. */
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const decls = new Map();
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
    }
    out.push({ selector: m[1].trim().replace(/\s+/g, ' '), decls });
  }
  return out;
}

const SKIP = 'body:not(.vscode-using-screen-reader) #log > [data-drawn]:not(';

test('the log\'s rows out of sight are skipped once drawn, keeping the height they were last drawn at', () => {
  const all = rules(CHAT_CSS);
  const found = all.filter((r) => r.selector.startsWith(SKIP));
  assert.equal(found.length, 1, 'one rule skips the log\'s rows');
  assert.equal(found[0].decls.get('content-visibility'), 'auto');
  /* The height is recorded on every row, drawn or not, so that a row marked drawn has one when it is first skipped. */
  const sized = all.filter((r) => r.selector === '#log > *' && r.decls.has('contain-intrinsic-block-size'));
  assert.equal(sized.length, 1, 'every row of the log records its height');
  assert.match(sized[0].decls.get('contain-intrinsic-block-size'), /^auto \d+px$/);
  assert.ok(!all.some((r) => /#log/.test(r.selector) && r.decls.has('contain-intrinsic-size')), 'only the block size is held: a row\'s width stays the log\'s');
});

test('chat.js marks each row of the log drawn a frame after it comes', () => {
  assert.match(CHAT_JS, /new MutationObserver\(\(list\) => \{ for \(const m of list\) take\(m\.addedNodes\); \}\)\.observe\(log, \{ childList: true \}\)/);
  assert.match(CHAT_JS, /setAttribute\('data-drawn', ''\)/);
  assert.match(CHAT_JS, /requestAnimationFrame\(\(\) => \{ marking = requestAnimationFrame\(mark\); \}\)/, 'two frames: one draws the row and records its height');
});

test('your messages, whose buttons stand over their top edge, and what sticks to an edge of the log or stands over its end are not skipped', () => {
  const r = rules(CHAT_CSS).find((x) => x.selector.startsWith(SKIP));
  assert.ok(r);
  const left = r.selector.slice(SKIP.length, -1).split(/,\s*(?![^()]*\))/).map((s) => s.trim());
  for (const s of ['.msg.user', '#status', '#queued', '.cc-perch', '.next-notice', '.permission:not(.settled)', '.question:not(.settled)']) {
    assert.ok(left.includes(s), `${s} is left out`);
  }
});

test('no rule turns content-visibility on for the log or anything over it', () => {
  for (const r of rules(CHAT_CSS)) {
    if (!r.decls.has('content-visibility') || r.selector.startsWith(SKIP)) continue;
    assert.doesNotMatch(r.selector, /(^|[\s>,])(#log|#middle|body|html)(?=$|[\s,:.[])(?!\s*>)/, `${r.selector} sets content-visibility`);
  }
});

test('the buttons over your message stand over its top edge, which is why your messages are not skipped', () => {
  const r = rules(CHAT_CSS).find((x) => x.selector === '.user-actions');
  assert.ok(r && /^-/.test(r.decls.get('top') || ''), '.user-actions stands over the message');
});

test('the menus a row opens are put on the page\'s body, outside the row', () => {
  for (const v of ['copyMenu', 'msgMenu', 'queueMenu']) {
    assert.match(CHAT_JS, new RegExp(`document\\.body\\.append\\(${v}\\)`), `${v} goes on the body`);
  }
});
