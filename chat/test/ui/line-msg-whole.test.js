// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message folded to a line (media/line-msg.js), opened, shows whole in its well under the line, with no scroll of its
 * own: chat.js paintLineMsg unfolds such a row, and an opened long message of yours has its box capped in height with a
 * scroll bar (claude-own-message.css); the line's well undoes that cap, so that the wheel over it scrolls the log.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const css = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/* The declarations of the rules whose selector is `selector` exactly, in sheet `name`. */
const rulesOf = (name, selector) => [...css(name).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')).includes(selector)).map((m) => m[2]);

test('an opened line message\'s well holds the whole message, with no height cap or scroll of its own', () => {
  const capped = rulesOf('claude-own-message.css', 'body[data-agent] .msg.user .user-box:has(> .fold-less:not([hidden]))');
  assert.ok(capped.some((d) => /max-height:/.test(d) && /overflow-y:\s*auto/.test(d)), 'an opened long message of yours is capped and scrolls, as on the panel');
  const well = rulesOf('chat-box.css', '#log .msg.user.line-msg .user-box').join(';');
  assert.match(well, /max-height:\s*none/, 'the line\'s well takes no height cap');
  assert.match(well, /overflow:\s*visible/, 'and no scroll of its own');
  const paint = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.match(paint, /LM\.paint\(entry, item,[^\n]*\)\) entry\.unfolded = true;/, 'the row a line is drawn for is unfolded, which is why its well undoes the cap');
});
