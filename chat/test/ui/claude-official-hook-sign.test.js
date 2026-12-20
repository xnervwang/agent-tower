// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
// The hooked arrow before a wrapped or continued line is the Claude Code extension's own drawing, unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const chatText = require('./page-text');

const media = path.join(__dirname, '..', '..', 'media');
const OFFICIAL = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 -4 16 26' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath transform='matrix(-1 0 0 1 16 0)' d='M13.375 3.625L13.375 6.575C13.375 7.555 13.375 8.045 13.184 8.419C13.016 8.749 12.749 9.016 12.419 9.184C12.045 9.375 11.555 9.375 10.575 9.375L2.625 9.375M5.625 12.375L2.625 9.375L5.625 6.375'/%3E%3C/svg%3E\")";

function defined(file, name) {
  const css = chatText.sheet(file) ?? fs.readFileSync(path.join(media, file), 'utf8');
  const all = [...css.matchAll(new RegExp(`${name}:\\s*(url\\("[^"]*"\\))`, 'g'))].map((m) => m[1]);
  assert.equal(all.length, 1, `${file} defines ${name} once`);
  return all[0];
}

test('the code block wrap mark is the official hooked arrow', () => {
  assert.equal(defined('chat.css', '--wrap-mark'), OFFICIAL);
});

test('the command continuation sign is the official hooked arrow', () => {
  assert.equal(defined('command-lines.css', '--cc-goes-on-sign'), OFFICIAL);
});

test('the notices name where the hooked arrow comes from', () => {
  const notes = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'ThirdPartyNotices.txt'), 'utf8');
  assert.match(notes, /Claude Code hooked arrow[\s\S]*newLook\.css[\s\S]*2\.1\.347/);
});
