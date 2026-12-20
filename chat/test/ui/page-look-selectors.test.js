// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's look in the style sheets of media/: a rule for the Claude Code panel's look (a Claude Code or OpenCode
 * page) is on body[data-look="panel"] and one for a Codex page's look on body[data-look="codex"], so that a page is drawn
 * by the look its host gives it rather than by the program's name. data-agent is left to what only one program has.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHEETS = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).sort();
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const count = (text, part) => text.split(part).length - 1;

/* What is still on data-agent="Codex", with why. chat.css's rule that points the theme's colours at a Codex page's green
   starts where the sidebar's home page ends the part of chat.css it embeds (src/host/chat-sidebar.js ACCENT_END, which
   names that rule's first line): it moves to data-look with that end. */
const KEPT = [{ file: 'chat.css', text: '\nbody[data-agent="Codex"]:not(.vscode-high-contrast) {\n', count: 1, host: path.join('src', 'host', 'chat-sidebar.js') }];

test('no style sheet tells a Claude Code or OpenCode page by its not being Codex\'s', () => {
  const found = SHEETS.filter((f) => count(read(f), ':not([data-agent="Codex"])') > 0).map((f) => `${f}: ${count(read(f), ':not([data-agent="Codex"])')}`);
  assert.deepEqual(found, [], 'these are body[data-look="panel"]');
});

test('no style sheet draws a Codex page\'s look by its program\'s name, but the rules kept here', () => {
  const found = [];
  for (const f of SHEETS) {
    const css = read(f);
    const kept = KEPT.filter((k) => k.file === f).reduce((n, k) => n + count(css, k.text) * count(k.text, '[data-agent="Codex"]'), 0);
    const left = count(css, '[data-agent="Codex"]') - kept;
    if (left) found.push(`${f}: ${left}`);
  }
  assert.deepEqual(found, [], 'these are body[data-look="codex"]');
});

test('each rule kept on data-agent="Codex" is still there, once, and still named where its reason is', () => {
  for (const k of KEPT) {
    assert.equal(count(read(k.file), k.text), k.count, `${k.file}: ${JSON.stringify(k.text)}`);
    const host = fs.readFileSync(path.join(__dirname, '..', '..', k.host), 'utf8');
    const literal = `'${k.text.replace(/\n$/, '').replace(/\n/g, '\\n')}'`;
    assert.ok(host.includes(literal), `${k.host} names it as ${literal}; once it does not, the rule moves to data-look and leaves this list`);
  }
});

test('data-look is only ever panel or codex in a style sheet', () => {
  const values = new Set();
  for (const f of SHEETS) for (const m of read(f).matchAll(/\[data-look\s*([~|^$*]?=)\s*(["']?)([^"'\]\s]*)\2\s*\]/g)) values.add(`${m[1]}${m[3]}`);
  assert.deepEqual([...values].sort().filter((v) => v !== '=panel' && v !== '=codex'), []);
});
