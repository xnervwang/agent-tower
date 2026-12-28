// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The comparisons' model stand-in (lib/cx-compare.js startModel()): an entry queued for a case's conversation is not
 * taken by a late request of another case's conversation, one that went on by itself after its case was pictured.
 */
const test = require('node:test');
const assert = require('node:assert');
const { startModel } = require('./lib/cx-compare');

const reply = (text) => ({ items: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] }] });
/* A turn's request (it gives the model tools) of conversation `thread`, and the text of the stream that answers it. */
const ask = (url, thread) => fetch(`${url}/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ tools: [{ type: 'function', name: 'exec_command' }], client_metadata: { thread_id: thread } }) }).then((r) => r.text());

test("a late request of another case's conversation takes none of the entries queued for this case", async () => {
  const model = await startModel();
  try {
    model.state.others = new Set(['019b2b00-0000-7000-8000-000000000026']);
    model.state.queue.push(reply('For this case.'));
    const late = await ask(model.url, '019B2B00-0000-7000-8000-000000000026');
    assert.match(late, /Done\./, "the other case's conversation gets the plain reply");
    assert.doesNotMatch(late, /For this case\./);
    assert.equal(model.seen[model.seen.length - 1].took, "none: another case's conversation");
    const own = await ask(model.url, '019b2b00-0000-7000-8000-000000000028');
    assert.match(own, /For this case\./, "this case's conversation still gets its entry");
    assert.equal(model.state.queue.length, 0);
  } finally {
    model.close();
  }
});
