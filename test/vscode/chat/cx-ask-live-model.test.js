// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests, outside a window, of the model stand-in of step cx-ask-live (lib/cx-ask-live.js answerOf, startModel): each
 * request is answered from its own input, so that a request Codex sends late for an earlier pass's conversation, or one
 * more than the step expects, is answered as its own conversation stands and does not shift what the next request of
 * another conversation gets.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const L = require('./lib/cx-ask-live');

const TOOLS = [{ type: 'function', name: 'exec_command' }];
const user = (text) => ({ type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
const searchCall = (n) => ({ type: 'tool_search_call', call_id: `ts_ask_${n}`, execution: 'client', status: 'completed', arguments: {} });
const searchOut = (n) => ({ type: 'tool_search_output', call_id: `ts_ask_${n}`, tools: [] });
const askCall = (n) => ({ type: 'function_call', call_id: `call_ask_${n}`, name: 'request_user_input', namespace: 'message_user', arguments: '{}' });
const askOut = (n, output) => ({ type: 'function_call_output', call_id: `call_ask_${n}`, output });
const body = (input, o = {}) => JSON.stringify({ tools: TOOLS, input, ...o });
const said = (r) => r.items.map((it) => (it.type === 'message' ? it.content[0].text : `${it.type} ${it.call_id}`));

test('each request is answered from its own input: the search, then the question, then the reply to the answer', () => {
  assert.deepEqual(said(L.answerOf(body([user(L.ASK_MESSAGE)]), 2)), ['tool_search_call ts_ask_2']);
  assert.deepEqual(said(L.answerOf(body([user(L.ASK_MESSAGE), searchCall(2), searchOut(2)]), 2)), ['function_call call_ask_2']);
  const answered = L.answerOf(body([user(L.ASK_MESSAGE), searchCall(2), searchOut(2), askCall(2), askOut(2, '{"answers":{"config":{"answers":["Staging"]}}}')]), 2);
  assert.deepEqual(said(answered), [L.REPLY]);
  assert.deepEqual(said(L.answerOf(body([user(L.ASK_MESSAGE), searchCall(2), askCall(2), askOut(2, '{"answers":{}}')]), 2)), ['No answer came ({"answers":{}}).'],
    'an answer with nothing picked, as Codex gives when nobody answered');
});

test('a late request of an earlier pass is answered with its own ids, whatever pass the step is on', () => {
  assert.deepEqual(said(L.answerOf(body([user(L.ASK_MESSAGE), searchCall(1), searchOut(1)]), 2)), ['function_call call_ask_1']);
  assert.deepEqual(said(L.answerOf(body([user(L.ASK_MESSAGE), searchCall(1), askCall(1), askOut(1, 'Production')]), 2)), ['Changing the Production config.']);
});

test("Agent Tower's request for a title, which holds the message's words, gets a title and not the question", () => {
  const prompt = ['Give this conversation a title for the list of conversations it will be found in later.', '', '<message>', L.ASK_MESSAGE, '</message>'].join('\n');
  const r = L.answerOf(body([user(prompt)], { text: { format: { type: 'json_schema' } } }), 1);
  assert.equal(r.why, 'title');
  assert.deepEqual(JSON.parse(said(r)[0]), { title: 'Which config to change' });
  assert.equal(L.answerOf(JSON.stringify({ input: [user(prompt)] }), 1).why, 'title', 'with no tools too');
});

test('a request with no tools, one of another conversation and one with the question but no answer get Done', () => {
  assert.deepEqual(said(L.answerOf(JSON.stringify({ input: [user(L.ASK_MESSAGE)] }), 1)), ['Done.'], 'a title or summary request');
  assert.deepEqual(said(L.answerOf(body([user('Say hi.')]), 1)), ['Done.']);
  const waiting = L.answerOf(body([user(L.ASK_MESSAGE), searchCall(1), askCall(1)]), 1);
  assert.deepEqual(said(waiting), ['Done.']);
  assert.match(waiting.why, /asked, no answer/);
  assert.deepEqual(said(L.answerOf('not json', 1)), ['Done.']);
});

/* Posts `b` to the stand-in and gives the types and call ids, or the words, of the items it streams. */
function post(url, b) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${url}/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        const done = text.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6))).filter((e) => e.type === 'response.output_item.done');
        resolve(done.map((e) => (e.item.type === 'message' ? e.item.content[0].text : `${e.item.type} ${e.item.call_id}`)));
      });
    });
    req.on('error', reject);
    req.end(b);
  });
}

test('the stand-in gives each conversation the pass it was on when it first asked, and a request more does not shift the next one', async () => {
  const model = await L.startModel();
  try {
    const meta = (thread) => ({ client_metadata: { thread_id: thread } });
    assert.equal(L.expectQuestion(model, 1), 'call_ask_1');
    assert.deepEqual(await post(model.url, body([user(L.ASK_MESSAGE)], meta('th-one'))), ['tool_search_call ts_ask_1']);
    assert.equal(L.expectQuestion(model, 2), 'call_ask_2');
    /* The first conversation comes back late, and once more with the same input; the second one starts. */
    assert.deepEqual(await post(model.url, body([user(L.ASK_MESSAGE)], meta('th-one'))), ['tool_search_call ts_ask_1'], 'the first conversation keeps pass 1');
    assert.deepEqual(await post(model.url, body([user(L.ASK_MESSAGE)], meta('th-two'))), ['tool_search_call ts_ask_2']);
    assert.deepEqual(await post(model.url, body([user(L.ASK_MESSAGE), searchCall(1), searchOut(1), askCall(1), askOut(1, '')], meta('th-one'))), ['No answer came ().']);
    assert.deepEqual(await post(model.url, body([user(L.ASK_MESSAGE), searchCall(2), searchOut(2)], meta('th-two'))), ['function_call call_ask_2']);
    assert.deepEqual(await post(model.url, body([user(L.ASK_MESSAGE), searchCall(2), searchOut(2), askCall(2), askOut(2, 'Staging')], meta('th-two'))), [L.REPLY]);
    assert.deepEqual(model.seen.map((s) => s.why), ['asked', 'asked', 'asked', 'answer to call_ask_1', 'ts_ask_2 searched', 'answer to call_ask_2']);
    assert.ok(model.seen.every((s) => typeof s.thread === 'string' && Array.isArray(s.answered)), 'each request is kept with what it was and what it was answered');
  } finally { model.close(); }
});
