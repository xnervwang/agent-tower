// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the Agent map /workflows and /tasks open while nothing runs in the background (media/chat.js openMap,
 * media/chat.css): the pill's element, which holds the map, takes no room under the message box and draws nothing
 * there, as Claude Code's panel shows no pill then, and its map still covers the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The declarations of the rule whose selector is `sel` exactly, by property. */
function rule(sel) {
  const at = CSS.indexOf(`\n${sel} {\n`);
  assert.ok(at >= 0, `a rule ${sel} in chat.css`);
  const body = CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
  return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));
}

test('with nothing in the background the map\'s pill takes no room under the box and draws nothing there', () => {
  assert.deepEqual(rule('#background.solo'), { position: 'absolute', width: '0', height: '0', margin: '0', padding: '0', background: 'none' });
  assert.deepEqual(rule('#background.solo > summary'), { display: 'none' }, 'its line is not drawn either');
  assert.ok(CSS.indexOf('\n#background.solo {\n') > CSS.indexOf('\n.pill {\n'), 'after the pills\' own rule');
});

test('the map itself still covers the page from the pill\'s element, which the page marks solo while it shows it alone', () => {
  const list = rule('#background > .bg-list');
  assert.deepEqual([list.position, list.inset], ['fixed', '0']);
  assert.match(PAGE, /bgEl\.classList\.toggle\('solo', solo && !!m\);/);
  assert.match(PAGE, /paintMap\(m \|\| \(soloOpen \? C\.soloMap\(head\) : null\), !m\);/);
});
