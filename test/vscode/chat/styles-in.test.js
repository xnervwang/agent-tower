// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The new-conversation step reads the send button's dimmed look only once the page's style sheets have loaded
   (lib/styles-in.js), not as soon as the message box is in the DOM. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { stylesIn } = require('./lib/styles-in');

const RUN = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');

/* Runs stylesIn against a stand-in document with these links' sheets and this readyState. */
const look = (readyState, sheets) => {
  const was = global.document;
  global.document = { readyState, querySelectorAll: (q) => (q === 'link[rel="stylesheet"]' ? sheets.map((sheet) => ({ sheet })) : []) };
  try { return stylesIn(); } finally { global.document = was; }
};

test('the styles are in once every linked style sheet has loaded and the head has been read', () => {
  assert.strictEqual(look('interactive', [{}, {}]), true);
  assert.strictEqual(look('complete', [{}]), true);
  assert.strictEqual(look('interactive', [{}, null]), false, 'a link whose file has not loaded has no sheet');
  assert.strictEqual(look('loading', [{}]), false);
});

test('new-conversation waits for the styles before it reads the send button the page opens with', () => {
  const at = RUN.indexOf("step('new-conversation');");
  assert.ok(at > 0);
  const body = RUN.slice(at, RUN.indexOf('const welcome = await chat.evaluate', at));
  const wait = body.indexOf('await until(() => chat.evaluate(stylesIn)');
  const read = body.indexOf('const dimmed = await sendLook();');
  assert.ok(wait > 0 && read > wait, 'the wait comes before the first read of the send button');
});
