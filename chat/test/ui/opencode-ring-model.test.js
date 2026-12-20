// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On an OpenCode page the box over the context ring names the model (media/claude-composer-footer.css). OpenCode names a
 * model by its provider's long name ("Claude Haiku 4.5 (Global)"), so the name wraps onto more lines to the left of
 * the count instead of being cut short, and the count stays at the right of the first line. A Claude Code page names
 * its model by Claude Code's short name or id, which is cut short only when it would not fit.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const FOOTER = rulesOf(read('claude-composer-footer.css'));
const BASE = rulesOf(chatText.style());
const OC = 'body[data-agent="OpenCode"] #ctxBox .ctx-model';

test('on an OpenCode page the model name in the box over the ring wraps instead of being cut short', () => {
  assert.ok(FOOTER.some((r) => r.selector === OC), `${OC}: in claude-composer-footer.css`);
  assert.deepEqual(of(FOOTER, OC), { overflow: 'visible', 'text-overflow': 'clip', 'white-space': 'normal', 'overflow-wrap': 'anywhere' });
  assert.deepEqual(of(FOOTER, 'body[data-agent="OpenCode"] #ctxBox .ctx-head'), { 'align-items': 'flex-start' }, 'the count at the right of its first line');
  assert.ok(at('claude-composer-footer.css') > at('chat.css'), 'loaded after chat.css, whose rule cuts the name short');
});

test('a Claude Code page still cuts short a name that does not fit', () => {
  const cut = of(BASE, '.ctx-model');
  assert.deepEqual([cut.overflow, cut['text-overflow'], cut['white-space']], ['hidden', 'ellipsis', 'nowrap']);
  assert.ok(FOOTER.filter((r) => /ctx-model|ctx-head/.test(r.selector)).every((r) => r.selector.startsWith('body[data-agent="OpenCode"] ')),
    'no rule for another page applies to the name');
});
