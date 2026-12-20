// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-focus-steps] think=<gate> run=<gate>`,
 * for the window test of Focus view's one fold for a turn's many steps (lib/claude-focus-steps.js): thirteen steps
 * between your message and the reply, four thoughts with words among nine calls (five commands, one of which fails
 * with an exit code, three reads and a code search). It waits at gate `think` while the third thought is streaming and at
 * gate `run` while the last command runs (t7-bg-kit.js gate), so that the step can read the page at those two points.
 */
const path = require('path');
const kit = require('./t7-bg-kit');

const STEPS = Object.freeze({
  thoughts: Object.freeze(['Where does the upload retry live?', 'The client reads its count from retry.js.', 'The failing test names the wait, so the log may say more.', 'One more run of the whole suite.']),
  files: Object.freeze(['src/upload.js', 'src/retry.js', 'docs/retry.md']),
  search: Object.freeze({ pattern: 'retryCount', path: 'src' }),
  commands: Object.freeze([
    Object.freeze({ command: 'rg -n retry src', description: 'Find the retry code', output: 'src/retry.js:3:export const retryCount = 1;' }),
    Object.freeze({ command: 'npm run lint', description: 'Lint the sources', output: 'No problems found.' }),
    Object.freeze({ command: 'npm test -- retry', description: 'Run the retry tests', output: 'Exit code 1\n1 failing: waits two seconds between tries', fails: true }),
    Object.freeze({ command: 'git log --oneline -3', description: 'Show the last commits', output: 'a1b2c3d Retry once\n9f8e7d6 Log the retry count\n5c4b3a2 Add the client' }),
    Object.freeze({ command: 'npm test', description: 'Run the tests', output: 'Tests: 11 passed, 1 failed' }),
  ]),
  done: 'The client retries once with no wait; the notes ask for three tries two seconds apart.',
});

/* One answer of the model: thinking `words` first when given, then `call`, streamed and sent whole as the program does. */
function answer(ctx, words, call) {
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  const whole = (block) => ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [block], usage: ctx.usage }, parent_tool_use_id: null, ...ctx.base() });
  const blocks = [...(words ? [{ type: 'thinking', thinking: words, signature: 'c3RhbmQtaW4=' }] : []), call];
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage: ctx.usage } });
  blocks.forEach((b, index) => {
    if (b.type === 'thinking') {
      stream({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } });
      stream({ type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: b.thinking } });
      stream({ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: b.signature } });
    } else {
      stream({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
      stream({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
    }
    whole(b);
    stream({ type: 'content_block_stop', index });
  });
  stream({ type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: ctx.usage });
  stream({ type: 'message_stop' });
  ctx.keep({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: blocks, stop_reason: 'tool_use', stop_sequence: null, usage: ctx.usage } });
}

async function play(ctx, words) {
  /* The gate the message names for `key` ('think' or 'run'), or '' for none. */
  const gate = (key) => (new RegExp(`\\b${key}=([a-z0-9-]+)`).exec(String(words || '')) || [])[1] || '';
  const bash = (c) => ({ type: 'tool_use', id: ctx.id('toolu'), name: 'Bash', input: { command: c.command, description: c.description } });
  const ran = (call, c) => {
    if (!c.fails) { ctx.result(call.id, c.output, { stdout: c.output, stderr: '', interrupted: false, isImage: false }); return; }
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.id, content: c.output, is_error: true }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${c.output}` });
    ctx.keep({ type: 'user', message, toolUseResult: `Error: ${c.output}` });
  };
  const read = (f) => {
    const file = path.join(ctx.cwd, f);
    const call = { type: 'tool_use', id: ctx.id('toolu'), name: 'Read', input: { file_path: file } };
    return { call, done: () => ctx.result(call.id, `     1\t// ${f}\n`, { type: 'text', file: { filePath: file, content: `// ${f}\n`, numLines: 1, startLine: 1, totalLines: 1 } }) };
  };
  const [T1, T2, T3, T4] = STEPS.thoughts;
  const [rg, lint, failing, log, tests] = STEPS.commands;
  let c = bash(rg);
  answer(ctx, T1, c);
  ran(c, rg);
  let r = read(STEPS.files[0]);
  answer(ctx, '', r.call);
  r.done();
  r = read(STEPS.files[1]);
  answer(ctx, T2, r.call);
  r.done();
  const grep = { type: 'tool_use', id: ctx.id('toolu'), name: 'Grep', input: { pattern: STEPS.search.pattern, path: STEPS.search.path } };
  answer(ctx, '', grep);
  ctx.result(grep.id, 'src/retry.js', { mode: 'files_with_matches', filenames: ['src/retry.js'], numFiles: 1 });
  c = bash(lint);
  answer(ctx, '', c);
  ran(c, lint);
  c = bash(failing);
  answer(ctx, '', c);
  ran(c, failing);
  /* The third thought streams until the step opens gate `think`. */
  const rest = kit.thinking(ctx, T3);
  if (gate('think')) await kit.gate(gate('think'));
  c = bash(log);
  rest([c], 'tool_use');
  ran(c, log);
  r = read(STEPS.files[2]);
  answer(ctx, '', r.call);
  r.done();
  c = bash(tests);
  answer(ctx, T4, c);
  if (gate('run')) await kit.gate(gate('run'));
  ran(c, tests);
  ctx.answer([{ type: 'text', text: STEPS.done }], 'end_turn');
  ctx.end(STEPS.done, { num_turns: 11 });
}

module.exports = { play, STEPS };
