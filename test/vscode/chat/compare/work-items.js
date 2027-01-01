// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cases lib/cx-compare.js pictures in Codex's own page and in Agent Tower's: the entries Codex itself puts in a
 * conversation (reasoning, replies, plan updates, commands, file changes, MCP calls, web searches and images, sub-agents,
 * questions, declined requests, the context's use), written by test/corpus/codex-work-items.js. Each case is one
 * conversation with entries of one kind; a mark sits at each entry that gets a picture of its own.
 *
 * The cases named live-… picture what only a running turn shows: a request waiting for the user (a command's, a file
 * change's, a permission's, an MCP tool's form, a question), a command printing as it runs and one left running in the
 * background, a reply and a thinking row streaming, an MCP call and a sub-agent still running, and a plan being
 * updated. Each sends a message once its conversation is open and has the model stand-in answer it with the calls of
 * `respond`, then pictures the page once the entry shows. config() gives Codex the tools those calls need: the plan and
 * question tools, sub-agents, the permissions tool and the made-up MCP server test/corpus/codex-demo-mcp.js.
 */
const fs = require('fs');
const path = require('path');
const { conversation } = require(path.join(__dirname, '..', '..', '..', 'corpus', 'codex-work-items.js'));

const DAY = 86400000;
/* Made-up case ids, one per case, shaped like Codex thread ids. */
const idOf = (n) => `019b2b00-0000-7000-8000-${String(n).padStart(12, '0')}`;

/* Two small PNG images, one red and one blue. */
function png(w, h, rgb) {
  const zlib = require('zlib');
  const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill(rgb).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
const RED = png(64, 48, [220, 40, 40]);
const BLUE = png(48, 64, [40, 80, 220]);

const LONG_LINES = Array.from({ length: 120 }, (_, i) => `test ${String(i + 1).padStart(3, '0')} passed in ${(i % 7) + 2} ms`).join('\n');
const PARSER_DIFF = '@@ -11,3 +11,5 @@\n // line 11 of the parser\n-function parse(input) { return input.split(","); }\n+function parse(input) {\n+  return input.match(/("[^"]*"|[^,]+)/g) || [];\n+}\n // line 13 of the parser\n';
const BIG = Array.from({ length: 400 }, (_, i) => `export const value${i} = ${i}; // generated row ${i}`).join('\n') + '\n';
const MARKDOWN = [
  '## What changed', '', 'The parser now keeps a quoted field whole:', '',
  '- `parse("a,b")` gives `["a", "b"]`', '- `parse(\'"a,b",c\')` gives `["\\"a,b\\"", "c"]`', '  - a nested point', '  - and another', '', '1. read the field', '2. keep the quotes', '',
  '| Case | Before | After |', '| --- | --- | --- |', '| plain | ok | ok |', '| quoted | split | whole |', '',
  '```js', 'function parse(input) {', '  return input.match(/("[^"]*"|[^,]+)/g) || [];', '}', '```', '',
  'See [the parser](src/parser.js#L12), [the notes](notes.md) and [the CSV rules](https://www.rfc-editor.org/rfc/rfc4180).', '',
  '![the screenshot](shot.png)', '', '![the blue picture by its whole path](CWD/two.png)', '', '![a picture from the web](https://upload.wikimedia.org/wikipedia/commons/4/47/PNG_transparency_demonstration_1.png)', '',
  '> A quoted note about the change.', '', '---', '', '**Bold**, *italic*, ~~struck~~ and a line with `inline code`.',
].join('\n');

function cases({ cwd, now }) {
  fs.mkdirSync(path.join(cwd, 'src'), { recursive: true });
  fs.writeFileSync(path.join(cwd, 'shot.png'), RED);
  fs.writeFileSync(path.join(cwd, 'two.png'), BLUE);
  const start = now - 2 * DAY;
  const out = [];
  const add = (name, n, build, more = {}) => {
    const c = conversation({ id: idOf(n), cwd, start });
    const extra = build(c) || [];
    out.push({ name, rollouts: [{ id: c.id, lines: c.lines }, ...extra], ...more });
  };
  /* Codex's page folds the work of a finished turn under "Worked for …": each fold of the page opened, last first, and
     the page pictured again (worked-open), so that its rows show beside Agent Tower's. */
  /* A check of Agent Tower's page (lib/cx-compare.js expect): it shows every text in `has` and none in `lacks`. */
  const tower = (what, has, lacks = [], more = {}) => ({ expect: { side: 'tower', what, has, lacks, ...more } });
  const opened = (...at) => [{ expandAll: { official: true } }, { picture: 'worked-open' }, ...at.flatMap((text, i) => [{ scroll: text }, { picture: `worked-open-${i + 1}` }])];

  /* Opened first and not looked at: the first conversation a window opens in Codex's page can be pictured before that
     page has drawn it (a one-time dialog of the window appears and closes while the page opens). */
  add('warm-up', 99, (c) => { c.turn({ user: 'Warm up the window.', steps: [{ say: 'Warm.', phase: 'final_answer' }] }); }, { ready: 'Warm.' });

  add('reasoning', 1, (c) => {
    c.turn({ user: 'Think it through before you answer.', steps: [
      { reasoning: ['**Inspecting the parser**\n\nI will read `src/parser.js` to see how it splits a line.'] },
      { say: 'The parser splits on every comma.', phase: 'commentary' },
      { reasoning: ['**Planning the fix**'] },
      { reasoning: ['**Reading the code**\n\nThe split happens once.', '**Checking quotes**\n\nQuoted fields keep their commas.', '**Choosing a regex**\n\nA match of a quoted run or a run without commas works.'] },
      { reasoning: [Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of a long chain of thought about the parser, its quoting rules and the edge cases at the ends of a line.`).join('\n\n')] },
      { raw: ['Raw reasoning text with no summary at all.'] },
      { say: 'It needs a regex that keeps quoted fields whole.', phase: 'final_answer' },
    ] });
  }, { ready: 'Think it through before you answer.', live: [tower('each reasoning item is a Thought row, and the commentary and the answer are separate replies', ['Thought', 'The parser splits on every comma.', 'It needs a regex that keeps quoted fields whole.']),
    ...opened('The parser splits on every comma', 'Paragraph 1 of a long chain', 'It needs a regex')] });

  add('replies', 2, (c) => {
    c.turn({ user: 'Summarise the change with examples.', steps: [{ say: MARKDOWN.replace('CWD/', `${cwd.replace(/\\/g, '/')}/`), phase: 'final_answer' }] });
    c.turn({ user: 'Explain every detail.', steps: [{ say: Array.from({ length: 50 }, (_, i) => `Point ${i + 1}: one more detail of the change and why it is safe to ship.`).join('\n\n'), phase: 'final_answer' }] });
  }, { ready: 'What changed', marks: [{ name: 'table', text: 'quoted' }, { name: 'images', text: 'A quoted note' }, { name: 'long', text: 'Point 50:' }],
    live: [tower('a reply\'s markdown: headings, lists, a table, a code block named by its language, links to a file\'s line and the web, a quote, and a long reply shown in full',
      ['What changed', 'a nested point', 'Case', 'quoted', 'JavaScript', 'the parser (line 12)', 'the CSV rules', 'A quoted note about the change.', 'Point 50:']),
      tower('an image a reply names by its full path shows in the reply; one at a web address is a link to open in the browser, which the page does not load', [], [],
        { hasSelector: ['img[alt="the blue picture by its whole path"]', 'a.image-link'], lacksSelector: ['img[src^="http:"]', 'img[src^="https:"]'] })] });

  add('plan', 3, (c) => {
    c.turn({ user: 'Fix the parser step by step.', steps: [
      { plan: [{ step: 'Read the parser', status: 'completed' }, { step: 'Handle quoted commas', status: 'in_progress' }, { step: 'Run the tests', status: 'pending' }], explanation: 'Fixing the split in three steps.' },
      { command: 'rg -n "split" src', output: 'src/parser.js:12:function parse(input) { return input.split(","); }\n' },
      { plan: [{ step: 'Read the parser', status: 'completed' }, { step: 'Handle quoted commas', status: 'completed' }, { step: 'Run the tests', status: 'in_progress' }] },
      { say: 'The plan is nearly done.', phase: 'final_answer' },
    ] });
    c.turn({ user: 'Finish it.', steps: [{ plan: [{ step: 'Read the parser', status: 'completed' }, { step: 'Handle quoted commas', status: 'completed' }, { step: 'Run the tests', status: 'completed' }] }, { say: 'All three steps are done.', phase: 'final_answer' }] });
  }, { ready: 'Fix the parser step by step.', live: [tower('each update_plan is a plan card with its steps\' states and its explanation, the replay reading them from the rollout', ['Update plan', '3 items · 1 done', '3 items · 2 done', '3 items · 3 done', 'Fixing the split in three steps.']),
    ...opened('Fix the parser step by step.', 'Finish it.')] });

  add('proposal', 4, (c) => {
    c.turn({ user: 'Plan the migration first.', steps: [{ proposal: '# Migrate the parser\n\n1. Add the new split.\n2. Port the callers.\n3. Remove the old code.\n' }, { say: 'Here is the plan.', phase: 'final_answer' }] });
  }, { ready: 'Plan the migration first.', live: [tower('a plan proposed in plan mode is a row with its title that opens it', ['Codex’s plan', 'Migrate the parser'])] });

  add('commands', 5, (c) => {
    c.turn({ user: 'Run the checks.', steps: [
      { command: 'ls -la', output: 'total 16\ndrwxr-xr-x 3 dev dev 4096 Dec  1 09:00 .\n-rw-r--r-- 1 dev dev   24 Dec  1 09:00 README.md\ndrwxr-xr-x 2 dev dev 4096 Dec  1 09:00 src\n' },
      { command: "sed -n '1,40p' src/parser.js", output: '// line 1 of the parser\n// line 2 of the parser\n' },
      { command: 'rg -n "parse" src', output: 'src/parser.js:12:function parse(input) {\n' },
      { command: "printf '\\033[31mred error\\033[0m and \\033[32mgreen ok\\033[0m\\n'", output: '\u001b[31mred error\u001b[0m and \u001b[32mgreen ok\u001b[0m\n' },
      { command: 'cat missing.txt', output: 'cat: missing.txt: No such file or directory\n', exit: 1 },
      { command: 'true', output: '' },
      { command: 'npm test', output: LONG_LINES + '\n', ms: 4200 },
      { command: 'head -c 64 build/app.bin', output: '\u0000\u0001\u0002\ufffd\ufffd ELF binary \u0000\u0000\n' },
      { command: 'rm -rf build', status: 'declined' },
      { command: "printf 'name? '; read n; echo \"hello $n\"", output: 'name? Ada\r\nhello Ada\r\n' },
      { say: 'The checks ran; one file is missing.', phase: 'final_answer' },
    ] });
    c.turn({ user: 'Run the long test and stop it.', end: 'aborted', steps: [{ command: 'for i in $(seq 1 100); do echo test $i; sleep 0.2; done', output: 'test 1\ntest 2\n', exit: 130, status: 'failed' }] });
  }, { ready: 'Run the checks.', live: [tower('commands: each is a row named the way Codex parsed it, with its output, its exit code when it failed, "No output" when it printed nothing, a long output cut to a line count, a declined command marked as declined, and a stopped turn ending Interrupted',
      ['Listed', 'parser.js', 'for parse in src', 'red error and green ok', 'Exit code 1', 'No output', 'npm test', 'more lines', 'The command was declined.', 'hello Ada', 'Exit code 130', 'Interrupted'], ['\u001b']),
    ...opened('Run the checks.', 'red error', 'npm test', 'head -c 64', 'rm -rf build', 'Run the long test')] });

  add('files', 6, (c) => {
    c.turn({ user: 'Make the changes.', steps: [
      { patch: [{ path: 'notes.md', add: '# Notes\n\nThe parser now handles quoted commas.\n' }] },
      { patch: [{ path: 'src/parser.js', update: PARSER_DIFF }] },
      { patch: [{ path: 'old.txt', delete: 'old notes\n' }, { path: 'a.txt', update: '@@ -1 +1 @@\n-alpha\n+beta\n', move: 'b.txt' }] },
      { patch: [{ path: 'src/generated.js', add: BIG }] },
      { patch: [{ path: 'locked/new.txt', add: 'cannot be written\n' }], status: 'failed', stderr: `Failed to write file ${cwd}/locked/new.txt\n` },
      { patch: [{ path: 'secret.txt', add: 'do not write\n' }], status: 'declined' },
      { say: 'Four changes landed; one write failed and one you declined.', phase: 'final_answer' },
    ] });
  }, { ready: 'Make the changes.', live: [tower('file changes: each is an Edit row with its diff and every file\'s line counts; a move, a deletion, a failure and a declined change are each marked, and the turn ends with its change card',
      ['Add notes.md', 'Update src/parser.js', 'Move to b.txt', 'Delete old.txt', 'Add src/generated.js', '+400', 'The change could not be written:', 'The change was declined.', 'Edited 5 files', 'Show 2 more files', 'View changes'],
      /* The big file's row in its diff counts all its 400 lines, not the 160 the diff shows. */
      ['+159', '+160']),
    ...opened('Make the changes.', 'generated.js', 'locked', 'secret.txt', 'Four changes landed')] });

  add('mcp', 7, (c) => {
    c.turn({ user: 'Use the demo tools.', steps: [
      { mcp: { server: 'demo', tool: 'echo', args: { text: 'hello from the model' }, content: [{ type: 'text', text: 'echo: hello from the model' }] } },
      { mcp: { server: 'demo', tool: 'picture', args: { color: 'blue' }, content: [{ type: 'text', text: 'Here is the picture.' }, { type: 'image', data: BLUE.toString('base64'), mimeType: 'image/png' }] } },
      { mcp: { server: 'demo', tool: 'broken', args: {}, content: [{ type: 'text', text: 'The tool failed: the table "orders" does not exist.' }], isError: true } },
      { mcp: { server: 'demo', tool: 'crash', args: {}, error: 'tool call error: tool call failed for `demo/crash`\n\nCaused by:\n    Mcp error: -32603: internal error in the demo server' } },
      { mcp: { server: 'demo', tool: 'table', args: { n: 3 }, content: [], structured: { rows: [{ id: 1, name: 'row 1' }, { id: 2, name: 'row 2' }, { id: 3, name: 'row 3' }] } } },
      { mcp: { server: 'demo', tool: 'delete_rows', args: { table: 'users', where: 'true' }, content: [{ type: 'text', text: 'user rejected MCP tool call' }], isError: true, readOnly: false } },
      { say: 'All the demo tools ran.', phase: 'final_answer' },
    ] });
  }, { ready: 'Use the demo tools.', live: [tower('MCP calls: a row per call with its server, tool and result, for text, a marked error, a protocol error, structured content and a call the user declined',
      ['Echo text', 'echo: hello from the model', 'Draw a picture', 'The tool failed: the table "orders" does not exist.', 'Mcp error: -32603', '"rows"', 'user rejected MCP tool call']),
    ...opened('Use the demo tools.', 'table', 'All the demo tools ran.')] });

  add('web-images', 8, (c) => {
    c.turn({ user: 'Look it up and show me.', steps: [
      { search: { query: 'csv split quoted commas javascript', action: { type: 'search', query: 'csv split quoted commas javascript', queries: ['csv split quoted commas javascript', 'regex csv fields'] } } },
      { search: { query: 'https://example.com/csv', action: { type: 'openPage', url: 'https://example.com/csv' } } },
      { search: { query: "'quoted' in https://example.com/csv", action: { type: 'findInPage', url: 'https://example.com/csv', pattern: 'quoted' } } },
      { view: 'shot.png' },
      { view: 'two.png' },
      { image: { prompt: 'A small red square icon for the parser', result: RED.toString('base64') } },
      { say: 'I looked it up, looked at two pictures and made an icon.', phase: 'final_answer' },
    ] });
  }, { ready: 'Look it up and show me.', live: [tower('each web search is a row showing what was searched, opened or found; two image views share one row, and a generated image shows', ['Web search', 'csv split quoted commas javascript', 'https://example.com/csv', "'quoted' in https://example.com/csv", 'Viewed 2 images', 'A small red square icon for the parser']),
    ...opened('Look it up and show me.', 'I looked it up')] });

  const child = conversation({ id: idOf(91), cwd, start: start + 120000 });
  add('agents', 9, (c) => {
    const a = [{ id: child.id, nickname: 'Carson' }];
    c.turn({ user: 'Count the lines with a helper agent.', steps: [
      { say: 'I will ask a helper to count.', phase: 'commentary' },
      { collab: { tool: 'spawn_agent', agents: a, prompt: 'Count the lines in src and report the total.', states: { [child.id]: 'pending_init' }, output: JSON.stringify({ agent_id: child.id, nickname: 'Carson' }) } },
      { collab: { tool: 'wait', agents: a, states: { [child.id]: { completed: 'There are 42 lines in total.' } } } },
      { collab: { tool: 'send_input', agents: a, prompt: 'Also say which file is longer.', states: { [child.id]: { completed: 'There are 42 lines in total.' } } } },
      { collab: { tool: 'wait', agents: a, states: { [child.id]: { completed: 'b.js is longer, with 22 lines.' } } } },
      { collab: { tool: 'close_agent', agents: a, states: { [child.id]: { completed: 'b.js is longer, with 22 lines.' } } } },
      { subAgent: { kind: 'started', threadId: idOf(92), path: '/root/verify_totals' } },
      { sleep: 1200 },
      { subAgent: { kind: 'completed', threadId: idOf(92), path: '/root/verify_totals' } },
      { say: 'The helper counted 42 lines; b.js is longer.', phase: 'final_answer' },
    ] });
    child.lines[0].payload.source = { subagent: { thread_spawn: { parent_thread_id: c.id, depth: 1, agent_nickname: 'Carson', agent_role: 'default' } } };
    child.lines[0].payload.agent_nickname = 'Carson';
    child.turn({ user: 'Count the lines in src and report the total.', steps: [{ command: 'wc -l src/*.js', output: ' 20 src/a.js\n 22 src/b.js\n 42 total\n' }, { say: 'There are 42 lines in total.', phase: 'final_answer' }] });
    child.turn({ user: 'Also say which file is longer.', steps: [{ say: 'b.js is longer, with 22 lines.', phase: 'final_answer' }] });
    return [{ id: child.id, lines: child.lines }];
  }, { ready: 'Count the lines with a helper agent.', live: [tower('each sub-agent call is a row of what it asked or did, each report shows the sub-agent\'s words, and a sub-agent Codex started on its own is a row with its name; no conversation ids or tool names of the protocol',
      ['Count the lines in src and report the total.', 'Wait for sub-agents', 'Also say which file is longer.', 'Close a sub-agent', 'There are 42 lines in total.', 'b.js is longer, with 22 lines.', 'Verify totals', 'The helper counted 42 lines; b.js is longer.'],
      [child.id, 'closeAgent', 'sendInput', 'spawnAgent']), ...opened('Count the lines with a helper agent.', 'The helper counted')] });
  /* The sub-agent's conversation opened on its own, as a click on its row would open it. */
  out.push({ name: 'agent-transcript', rollouts: [{ id: child.id, lines: child.lines }, out[out.length - 1].rollouts[0]], ready: 'There are 42 lines in total.',
    live: [tower('a sub-agent\'s own conversation shows each of its turns', ['wc -l src/*.js', 'There are 42 lines in total.', 'Also say which file is longer.', 'b.js is longer, with 22 lines.'])] });

  add('questions', 10, (c) => {
    c.turn({ user: 'Build it.', steps: [
      { ask: [{ id: 'target', header: 'Target', question: 'Which target should the build use?', options: [{ label: 'Release (Recommended)', description: 'Optimised, no debug info' }, { label: 'Debug', description: 'With symbols' }] },
        { id: 'tests', header: 'Tests', question: 'Run the tests after?', options: [{ label: 'Yes (Recommended)', description: 'Takes a minute' }, { label: 'No', description: 'Faster' }] }],
      answers: { target: { answers: ['Release (Recommended)'] }, tests: { answers: ['Yes (Recommended)'] } } },
      { ask: [{ id: 'bucket', header: 'Bucket', question: 'Where should the artifacts go?', options: [{ label: 'Production', description: 'The live bucket' }, { label: 'Nowhere', description: 'Keep them local' }] }], answers: { bucket: { answers: ['Use the staging bucket instead'] } } },
      { ask: [{ id: 'skip', header: 'Skip', question: 'Skip this one?', options: [{ label: 'Skip', description: 'Leave it out' }, { label: 'Keep', description: 'Do it anyway' }] }], answers: {} },
      { asyncAsk: [{ title: 'Which colour should the badge be?', options: ['Green', 'Blue'] }, { title: 'Round corners?', options: ['Yes', 'No'] }] },
      { say: 'Built the release target; I asked about the badge.', phase: 'final_answer' },
    ] });
  }, { ready: 'Build it.', live: [tower('questions: a card per question with the answers given and any typed answer in full; a skipped question says Codex went on without it, and the questions that did not wait show by their titles',
      ['Which target should the build use?', 'Release (Recommended)', 'Run the tests after?', 'Yes (Recommended)', 'Where should the artifacts go?', 'Codex went on without your answer', 'Skip this one?', 'Which colour should the badge be?', 'Round corners?'],
      ["Couldn't show this part"], { whole: ['Use the staging bucket instead'] }), ...opened('Build it.', 'Built the release target')] });

  add('context', 11, (c) => {
    c.turn({ user: 'Read the whole log.', steps: [{ command: 'cat build.log', output: LONG_LINES + '\n' }, { tokens: 236000 }, { say: 'The log is long; the context is nearly full.', phase: 'final_answer' }], input: 236000 });
  }, { ready: 'Read the whole log.', live: [tower('a turn with the context nearly full says how much of it is used', ['ctx 91%', 'build.log']), ...opened('Read the whole log.', 'The log is long')] });

  /* ---- a running turn: the model stand-in answers the message each case sends with its calls ---- */
  let callN = 0;
  const call = (name, args, namespace) => ({ type: 'function_call', call_id: `call_live_${++callN}`, name, ...(namespace ? { namespace } : {}), arguments: JSON.stringify(args) });
  const exec = (cmd, more = {}) => call('exec_command', { cmd, yield_time_ms: 2000, ...more });
  const search = (query) => ({ type: 'tool_search_call', call_id: `ts_live_${++callN}`, execution: 'client', status: 'completed', arguments: { query, limit: 8 } });
  /* The sub-agent spawn_agent started, from its output in the request that follows it. */
  const spawned = (body) => { const m = /\\?"agent_id\\?"\s*:\s*\\?"([0-9a-f-]{36})/.exec(String(body)); return m ? m[1] : ''; };
  const reply = (text, more = {}) => ({ items: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] }], ...more });
  /* With `more.allow`, each command Codex asks about is allowed once on both pages (live()'s `allowing` step), so that
     a case about a running command also runs on Windows, where Codex asks before every command until its sandbox is set
     up, and on Linux, where it asks to run the command outside the sandbox (outside()). */
  /* With `more.moving`, the page keeps changing while it is pictured (a reply coming in, a command printing), and the
     picture is taken as it comes in (lib/cx-compare.js picture()), not once it has ended. */
  const liveCase = (name, n, send, respond, wait, more = {}) => add(name, n, (c) => {
    c.turn({ user: 'Get ready.', steps: [{ say: 'Ready.', phase: 'final_answer' }] });
  }, { ready: 'Get ready.', live: [{ respond }, ...(more.allow ? [{ allowing: true }] : []), { send }, { wait }, ...(more.checks || []),
    { picture: 'live', ...(more.moving ? { moving: true } : {}) }, ...(more.after || [])], note: more.note });
  /* The folder in a request, as Codex shows it: on Windows a path from the root resolves on the current drive. */
  const folder = (p) => (process.platform === 'win32' ? path.win32.resolve(p) : p);
  /* Once the turn has ended, Codex's fold of its work is opened and the page is pictured again (live-open). */
  const afterEnd = (text, checks = []) => ({ after: [{ wait: text }, ...checks, { expandAll: { official: true } }, { picture: 'live-open' }] });
  const checked = (...checks) => ({ checks });

  liveCase('live-approval-command', 21, 'Make the build folder outside the sandbox.',
    [{ items: [exec('mkdir -p /tmp/cxp-build', { sandbox_permissions: 'require_escalated', justification: 'Create the build folder the release needs' })] }, reply('Made it.')],
    'cxp-build', checked(tower('a command\'s approval sits over the message box with the command, its reason and the answers', ['Allow this command?', 'mkdir -p /tmp/cxp-build', 'Create the build folder the release needs', 'Allow once', 'Deny'])));
  /* The same approval answered: allowed on both pages, the command runs and the turn goes on; and the turn stopped from
     the card, which on Codex's page has no choice to stop the turn, so its Deny is pressed there, and Codex goes on. */
  liveCase('live-approval-allow', 34, 'Make the allowed folder outside the sandbox.',
    [{ items: [exec('mkdir -p /tmp/cxp-allowed', { sandbox_permissions: 'require_escalated', justification: 'Create the folder the release copies to' })] }, reply('Made the allowed folder.')],
    'cxp-allowed', { after: [{ click: { official: 'Allow once', tower: 'Allow once' } }, { wait: 'Made the allowed folder.' },
      tower('an allowed command runs in its row, the approval closes and the turn goes on', ['mkdir -p /tmp/cxp-allowed', 'Made the allowed folder.'], ['Allow this command?']),
      { expandAll: { official: true } }, { picture: 'live-open' }] });
  liveCase('live-approval-stop', 35, 'Make the stopped folder outside the sandbox.',
    [{ items: [exec('mkdir -p /tmp/cxp-stopped', { sandbox_permissions: 'require_escalated', justification: 'Create the folder the release stages in' })] }, reply('Went on without the folder.')],
    'cxp-stopped', { after: [{ click: { official: 'Deny', tower: 'Deny and stop the turn' } }, { wait: { official: 'Went on without the folder.', tower: 'Interrupted' } },
      tower('stopping the turn from its approval ends it Interrupted, with the command Declined, no reply and the approval closed', ['mkdir -p /tmp/cxp-stopped', 'Declined', 'Interrupted'], ['Allow this command?', 'Went on without the folder.']),
      { expandAll: { official: true } }, { picture: 'live-open' }] });
  liveCase('live-approval-patch', 22, 'Write the note outside the project.',
    [{ items: [{ type: 'custom_tool_call', call_id: 'call_live_patch', name: 'apply_patch', status: 'completed', input: '*** Begin Patch\n*** Add File: /tmp/cxp-outside/note.md\n+# A note written outside the project\n*** End Patch' }] }, reply('Wrote it.')],
    'note.md', checked(tower('a file change\'s approval shows the file and its lines while it waits', ['Make this edit to', 'note.md?', '# A note written outside the project', 'Allow once'])));
  liveCase('live-permission-network', 23, 'Fetch the dependency list.',
    [{ items: [search('permissions request network access')] }, { items: [call('request_permissions', { reason: 'Download the dependency list from the registry', permissions: { network: { enabled: true } } }, 'permissions')] }, reply('Fetched.')],
    'Download the dependency list', checked(tower('a request for network access shows its reason while it waits', ['Allow Codex to connect to the internet?', 'Download the dependency list from the registry'])));
  liveCase('live-permission-files', 24, 'Write the cache.',
    [{ items: [search('permissions request file system write')] }, { items: [call('request_permissions', { reason: 'Write the build cache', permissions: { file_system: { write: ['/tmp/cxp-cache'] } } }, 'permissions')] }, reply('Cached.')],
    'Write the build cache', checked(tower('a request to write a folder shows the folder and the reason while it waits', [folder('/tmp/cxp-cache'), 'Write the build cache'])));
  liveCase('live-mcp-form', 25, 'Clear the old orders.',
    [{ items: [search('demo delete rows')] }, { items: [call('delete_rows', { table: 'orders', where: 'id < 10' }, 'mcp__demo')] }, reply('Cleared.')],
    'delete_rows', checked(tower('an MCP tool\'s approval form shows the tool and its arguments while it waits', ['delete_rows', 'orders', 'id < 10'])));
  liveCase('live-question', 26, 'Build it.',
    [{ items: [search('ask user question input')] }, { items: [call('request_user_input', { questions: [{ id: 'target', header: 'Target', question: 'Which target should the build use?',
      options: [{ label: 'Release (Recommended)', description: 'Optimised, no debug info' }, { label: 'Debug', description: 'With symbols' }] }] }, 'message_user')] }, reply('Built.')],
    'Which target should the build use?', checked(tower('the model\'s question, not blocking as Codex sends it, is a card to answer with its options', ['Which target should the build use?', 'Release (Recommended)', 'Debug', 'Submit answer'], ["Couldn't show this part", 'Something went wrong'])));
  /* Codex runs a command with PowerShell on Windows, with bash elsewhere: the same sixty lines, one each half second. */
  const WIN = process.platform === 'win32';
  /* On Linux Codex's sandbox is bubblewrap, which needs user namespaces that a container may not give (bwrap: No
     permissions to create a new namespace): there a command run in it fails at once, with none of its output, on both
     pages. A case about a command that runs has the command ask to run outside the sandbox there, as the model does for
     a command the sandbox would stop, and the page allows it once. */
  const LINUX = process.platform === 'linux';
  const outside = (justification) => (LINUX ? { sandbox_permissions: 'require_escalated', justification } : {});
  /* A command Codex asks about first (on Windows, and on Linux as above) is reported with no process of its own: its
     item starts with the approval (source "agent", no processId), so it holds no terminal while the turn runs. On macOS
     Codex runs it in a terminal of its own (unified exec), which the page counts while the turn runs. */
  const ASKED = WIN || LINUX;
  const slowTests = WIN ? '1..60 | ForEach-Object { "slow test $_ passed"; Start-Sleep -Milliseconds 500 }'
    : 'for i in $(seq 1 60); do echo "slow test $i passed"; sleep 0.5; done';
  liveCase('live-command-running', 27, 'Run the slow tests.',
    [{ items: [exec(slowTests, { yield_time_ms: 40000, ...outside('Run the slow tests') })] }, reply('The slow tests passed.')],
    { official: 'Running command', tower: 'slow test 6 passed' }, { allow: true, moving: true, ...afterEnd('The slow tests passed.'),
      ...checked(ASKED ? tower('a running command shows its output as it comes', ['slow test 6 passed'])
        : tower('a running command shows its output as it comes, and the terminal it holds', ['slow test 6 passed', '1 terminal'])) });
  liveCase('live-background', 28, 'Start the dev server.',
    [{ items: [exec('echo "server listening on 4173"; sleep 900', { yield_time_ms: 800, ...outside('Start the dev server') })] }, reply('The dev server is running in the background.')],
    /* On Agent Tower's page the check waits until what it reads is there: the reply's words can show before the turn's
       end marks the command as left running and the terminal pill counts it (as on Windows, where the command holds
       no terminal while the turn runs). */
    { official: 'running in the background', tower: 'Started in the background' }, { allow: true, ...afterEnd('running in the background'),
      checks: [{ wait: { tower: '1 terminal' } }, tower('a command still running when its turn ends is marked as started in the background', ['Started in the background', '1 terminal'])] });
  liveCase('live-streaming', 29, 'Explain the change slowly.',
    [reply(Array.from({ length: 40 }, (_, i) => `Sentence ${i + 1} of a reply that keeps coming while the page is pictured.`).join(' '), { gapMs: 250 })],
    'Sentence 3 of', { moving: true, ...checked(tower('a reply shows as it streams', ['Sentence 3 of'])) });
  /* The summary and the reply in one answer: Codex ends a turn on an answer that makes no call, so a reply given as an
     answer of its own after the summary would never be asked for. */
  liveCase('live-thinking', 30, 'Think about it first.',
    [{ gapMs: 1500, items: [{ type: 'reasoning', summary: [{ type: 'summary_text', text: '**Weighing the options**\n\nThe regex keeps quoted fields whole, and a small state machine would too; the regex is shorter and the tests already cover it.' }], encrypted_content: null },
      ...reply('The regex it is.').items] }],
    { official: 'Think about it first.', tower: 'Think about it first.' }, afterEnd('The regex it is.', [tower('a streamed reasoning summary ends as a Thought row with how long it took', ['Thought for'])]));
  liveCase('live-mcp-running', 31, 'Wait for the slow tool.',
    [{ items: [search('demo slow')] }, { items: [call('slow', { ms: 25000 }, 'mcp__demo')] }, reply('The slow tool finished.')],
    { official: 'Thinking', tower: 'Slow' }, { ...afterEnd('The slow tool finished.'), ...checked(tower('an MCP call in progress shows as a row while the turn works', ['Demo', 'Slow', 'Working'])) });
  liveCase('live-subagent-running', 32, 'Ask a helper to check the totals.',
    [{ items: [search('spawn agent wait')] }, { items: [call('spawn_agent', { message: 'Check the totals slowly.' }, 'multi_agent_v1')] }, { items: (body) => [call('wait_agent', { targets: [spawned(body)], timeout_ms: 60000 }, 'multi_agent_v1')] }, reply('The helper is done.'),
      { child: true, gapMs: 3000, items: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Checking the totals one row at a time, which takes a while to finish, so the helper is still running when the page is pictured.' }] }] }],
    { official: 'background agent', tower: 'Check the totals slowly' }, { ...afterEnd('The helper is done.'), ...checked(tower('a sub-agent at work shows as a running row, with a background agent count over the message box', ['Check the totals slowly.', 'Running', '1 background agent'])) });
  liveCase('live-plan', 33, 'Fix it step by step.',
    [{ items: [call('update_plan', { explanation: 'Three steps.', plan: [{ step: 'Read the parser', status: 'completed' }, { step: 'Handle quoted commas', status: 'in_progress' }, { step: 'Run the tests', status: 'pending' }] })] }, reply('Working through the plan.')],
    'Working through the plan.', { ...afterEnd('Working through the plan.'), ...checked(tower('a plan updated during the turn shows as a plan card', ['Update plan', '3 items · 1 done', 'Three steps.'])) });

  return out;
}

/* The tools the live cases' calls need, and the made-up MCP server they call. */
function config() {
  const server = path.join(__dirname, '..', '..', '..', 'corpus', 'codex-demo-mcp.js');
  return ['[features]', 'multi_agent = true', 'request_permissions_tool = true', 'default_mode_request_user_input = true', '',
    '[tools.update_plan]', 'enabled = true', '', '[tools.experimental_request_user_input]', 'enabled = true', '',
    '[mcp_servers.demo]', `command = ${JSON.stringify(process.execPath)}`, `args = [${JSON.stringify(server)}]`, ''].join('\n');
}

module.exports = { cases, config, idOf };
