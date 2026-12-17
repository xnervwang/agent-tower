// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code turn whose model call failed in its connection ("API Error: Connection refused", ECONNREFUSED) is one
 * that may pass when sent again, as the Claude Code panel offers Try again under it; the "refused" in its words is not
 * the model refusing. Its first words are in the panel's error colour at a weight of 500, and Copy's icon is the
 * panel's two squares 16px across (claude-error-ink.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { errorOf } = require('../../../src/engines/claude/mapper.js');
const P = require('../../media/chat.js');

const CSS = fs.readFileSync(path.join(__dirname, '../../media/claude-error-ink.css'), 'utf8');
const ruleOf = (sel) => {
  const at = CSS.indexOf(`${sel} {`);
  assert.ok(at >= 0, `a rule for ${sel}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};

test('a failure of the connection is unavailable, and the error row offers Try again under it', () => {
  for (const words of ['API Error: Connection refused — check that the endpoint is reachable (ECONNREFUSED)', 'API Error: Connection error.',
    'API Error: connect ECONNRESET 10.0.0.1:443', 'API Error: Request timed out.']) {
    const e = errorOf({ is_error: true, result: words });
    assert.equal(e.kind, 'unavailable', words);
    assert.deepEqual(P.errorWays({ cause: e.kind, text: words }), ['again'], words);
  }
});

test('a model that refuses and an HTTP status keep their own kinds', () => {
  assert.equal(errorOf({ is_error: true, result: 'The model refused to answer.' }).kind, 'refused');
  assert.equal(errorOf({ is_error: true, api_error_status: 401, result: 'API Error: 401 Connection refused' }).kind, 'auth');
  assert.equal(errorOf({ is_error: true, api_error_status: 400, result: 'API Error: 400 Connection error' }).kind, 'badRequest');
});

test('the error\'s first words are in the panel\'s error colour at 500, on any page but a Codex one', () => {
  const head = ruleOf('body:not([data-agent="Codex"]) .turn-error .error-head');
  assert.match(head, /color: var\(--cc-error\);/);
  assert.match(head, /font-weight: 500;/);
});

test('Copy\'s icon under the error is the panel\'s Copy, 16px across, drawn in the text colour', () => {
  const box = ruleOf('body:not([data-agent="Codex"]) .turn-error .error-copy > .codicon-copy');
  assert.match(box, /width: 16px;/);
  assert.match(box, /height: 16px;/);
  const face = ruleOf('body:not([data-agent="Codex"]) .turn-error .error-copy > .codicon-copy::before');
  assert.match(face, /content: '';/);
  assert.match(face, /background: currentColor;/);
  for (const prop of ['-webkit-mask', 'mask']) {
    const m = new RegExp(`\\n  ${prop}: url\\("data:image/svg\\+xml,([^"]+)"\\) center / 16px 16px no-repeat;`).exec(face);
    assert.ok(m, `${prop} draws the icon`);
    const svg = decodeURIComponent(m[1]);
    assert.match(svg, /stroke-width='1\.25'/, 'in lines of 1.25');
    assert.match(svg, /<path d='M8\.775 2\.625L4\.225 2\.625C3\.665 2\.625/, 'the square behind');
    assert.match(svg, /<path d='M10\.375 5\.625L11\.775 5\.625C12\.335 5\.625/, 'the edge of the square in front');
  }
});

test('the error\'s time stays at the start of its first line in a narrow log too, on any page but a Codex one', () => {
  const meta = ruleOf('body:not([data-agent="Codex"]) .notice.level-error.turn-error.tl > .meta');
  assert.match(meta, /float: left;/);
  assert.match(meta, /margin-right: 6px;/);
  const CHAT = fs.readFileSync(path.join(__dirname, '../../media/chat.css'), 'utf8');
  assert.match(CHAT, /@container \(max-width: 600px\) \{\n  \.tl > \.meta, body\[data-agent="Codex"\] \.msg\.user \.meta \{\n    float: none;/, 'the narrow log\'s rule this one outweighs');
  assert.match(CHAT, /\.turn-error \.error-ways \{\n  clear: both;/, 'Copy and Try again still go under the words');
});
