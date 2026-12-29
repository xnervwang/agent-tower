// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * AGENT_TOWER_CHAT_TEST_BACKEND for the chat checks: createOpenCode's shape (src/opencode/index.js) with the scripted
 * conversation of test/ui/fake-conversation.js as each session, so no OpenCode and no model are needed. A session's
 * first turn draws every kind of item, a permission request included; a message "Say: <text>" is answered with <text>,
 * for a reply the test writes itself, "Demo: <name>" plays the turn listed under <name> in DEMOS, for the pictures
 * that compare the page with Claude Code's, and a last line "Play: <steps>", a JSON list of steps for
 * fake-conversation.js (the engine's events, waits, and permission requests that wait for their answer), plays those,
 * for a window test that makes a turn of its own; the lines before it are the message's words, which name the
 * conversation. Sessions and the events each one emitted are kept in
 * fake-backend.json in the chat pages' folder (chat/src/paths.js: AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat), so a
 * reloaded window finds them again. Several processes may have that file at once (the window's extension host, the
 * conversation host, a window test that reads or writes it), so each backend keeps what it last read or wrote in memory
 * and reads the file again only once its inode, size or modification time says it changed; each change is written at
 * once.
 * Each conversation says what it still waits for in a `pending` event, as OpenCode's does (REPORTS_PENDING): its
 * commands in the background and its subagents that run, sent whenever that list changes, at the end of each turn, and
 * to a listener that comes while no turn runs; it goes to the listeners alone, not into the session's events.
 *
 * With AGENT_TOWER_CHAT_FAKE_DEMO=1 each session also offers what a real OpenCode 2 does: a mode and an effort to
 * pick (a session started with an effort, createSession `effort`, starts at it, and an effort preferred with
 * preferEffort() is taken when the next model is set, as the OpenCode engine takes one), three slash commands, images, PDF and text files, workspace files and selections in a message, and rewinding to
 * before a message. A message with images, files or selections gets a reply that describes them (an image by the colour
 * of its first pixel, a PDF by its size, a file by its text). The message shows each PDF and text file under the name
 * the real backend gives it (src/opencode/index.js documentBlocks), and a Pasted text with its words, as an engine that
 * gives them does (src/engines/contract.js Attachment `text`). Prompts that a window test would send to a real model get scripted answers like
 * a model's (PROMPTS below): a turn may write files in the folder, start a subagent, move a
 * command to the background, ask a question, wait a while before it asks to run a command, run a command in the
 * foreground that Run in background moves (runInBackground()), or start a turn of its own when its background work
 * ends. A command
 * started "in the background for <n> seconds" ends on its own between turns, and the turn for its end begins a moment
 * later, as Claude Code's does; the conversation host's program then holds that session for a few seconds after the
 * host lets go of it, as a Claude Code program does until it exits (runningElsewhere() in a window says so).
 * A message a supervisor sent for the user, or one another conversation sent through Agent Tower, names its sender on
 * its first line. It is answered by the prompt or the "Demo: <name>" on its last line, or else with a short reply of
 * its own, never with the script's next turn. A supervisor's notice or hand-off, and a notice Agent Tower sends the
 * conversation itself, gets a short reply too.
 * With AGENT_TOWER_CHAT_FAKE_PLAIN=1, for a window test with several agents, a new session has no demo turns.
 * AGENT_TOWER_CHAT_FAKE_RELEASE in the environment OpenCode is started with (agentTower.chat.opencode.environment,
 * which a window test sets for a window of its own) names a file, for a step that holds a turn only until it has done
 * what it needs the turn for: a "Wait <n> seconds, then reply with only the word <w>." turn then ends its wait the
 * first time that file says something other than it did when the wait began, and replies with <w>. The file is read
 * every RELEASE_POLL_MS, the same on every system; n seconds remain the longest wait. Without the variable the turn
 * waits all n seconds.
 * A restart() with another environment than the one it started with while a turn runs waits for the turns to end, as
 * src/opencode/index.js does: restartState() says it waits and onDidChangeRestart() tells each change, for the banner
 * of the pages (chat/src/host/engine-restart.js); one with that environment again drops the wait, and restartNow()
 * stops the turns running and ends it at once. Nothing else of a restart is played.
 * AGENT_TOWER_CHAT_FAKE_REWIND, with DEMO, plays an engine whose rewind offers more than OpenCode's (src/engines/contract.js
 * rewindModes): a comma-separated list of 'both', 'conversation' and 'code', and 'forks' among them for one that goes on
 * in a new conversation, as Claude Code's panel does, 'slow' for a staging of the code that takes a second. Its staging only works out what goes back and answers as Claude
 * Code's engine does (the totals, the modes commit can take, a link listed as skipped): the files go back when the
 * rewind is committed, in the mode commit names, and the conversation then gets the engine's codeRewind line. A file
 * written with `backupFailed` is neither listed nor put back, and counted as the engine's skippedForFailedBackup. It can
 * also fork from before a message, with the files or without. With DEMO, a session's sessionChanges() gives the files its
 * turns wrote, as the real backend does (changesOf).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createFakeConversation, demoTurns, streamText } = require(path.join(__dirname, '..', 'ui', 'fake-conversation.js'));
const messageLine = require(path.join(__dirname, '..', '..', '..', 'src', 'message-line.js'));
const mapper = require(path.join(__dirname, '..', '..', 'src', 'opencode', 'mapper.js'));
/* A retry event for `attempt` in `waitMs` after OpenCode 2's `error` ({ type, message, status }), as the real backend
   maps it, without `at`: playing it gives it its time. */
const retryOf = (attempt, waitMs, error) => {
  const { at, ...ev } = mapper.retryEvent({ attempt, retryAfterMs: waitMs, error }, 0);
  return ev;
};
/* The real backend's way of naming the documents a message carries, which received() shows them under. */
const documentBlocks = (...a) => require(path.join(__dirname, '..', '..', 'src', 'opencode', 'index.js')).documentBlocks(...a);
/* The chat pages' folder, as the extension finds it: AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat. A window test on a
   conversation corpus leaves the variable unset. */
const chatHome = () => require(path.join(__dirname, '..', '..', 'src', 'paths.js')).root();

const MODELS = [
  { id: 'fake/fake-small', invokeId: 'fake-small', providerId: 'fake', name: 'Fake Small', vendor: 'Test', contextWindow: 32000, maxOutputTokens: 4096, known: false },
  { id: 'fake/fake-large', invokeId: 'fake-large', providerId: 'fake', name: 'Fake Large', vendor: 'Test', contextWindow: 200000, maxOutputTokens: 8192, known: false },
  { id: 'opencode/fake-free', invokeId: 'fake-free', providerId: 'opencode', name: 'Fake Free', vendor: 'OpenCode', contextWindow: 32000, maxOutputTokens: 4096, known: false },
  /* The same model in two Bedrock geographies, so that the model picker has a row to unfold. */
  { id: 'amazon-bedrock/us.fake.fake-geo', invokeId: 'us.fake.fake-geo', providerId: 'amazon-bedrock', name: 'Fake Geo (US)', vendor: 'Amazon Bedrock', contextWindow: 32000, maxOutputTokens: 4096, known: false },
  { id: 'amazon-bedrock/eu.fake.fake-geo', invokeId: 'eu.fake.fake-geo', providerId: 'amazon-bedrock', name: 'Fake Geo (EU)', vendor: 'Amazon Bedrock', contextWindow: 32000, maxOutputTokens: 4096, known: false },
];

const DEMO = process.env.AGENT_TOWER_CHAT_FAKE_DEMO === '1';
const REWIND_LIST = DEMO ? String(process.env.AGENT_TOWER_CHAT_FAKE_REWIND || '').split(',').map((x) => x.trim()).filter(Boolean) : [];
const REWIND_MODES = REWIND_LIST.filter((m) => ['both', 'conversation', 'code'].includes(m));
const REWIND_FORKS = REWIND_LIST.includes('forks');
const REWIND_SLOW_MS = REWIND_LIST.includes('slow') ? 1000 : 0;
const SLOW_MS = 400;
/* The time between two steps of a session's turn (fake-conversation.js stepMs). */
const STEP_MS = 60;
/* The variable of OpenCode's environment that names the release file, and how often a wait reads it: each read is
   followed by a { wait } step of the rest, after the step gap. */
const RELEASE_VAR = 'AGENT_TOWER_CHAT_FAKE_RELEASE';
const RELEASE_POLL_MS = 100;
const RESTART_POLL_MS = 100;
/* What the release file says now: '' when it is not there, null when it cannot be read just now (Windows refuses a read
   for a moment while another process, such as a virus scanner, has the file open). */
function releaseText(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? '' : null; }
}
const COMMANDS = [
  { name: 'compact', description: 'Summarize the conversation to make room in the context window' },
  { name: 'init', description: 'Write an AGENTS.md for this project' },
  { name: 'review', description: 'Review the changes in the working tree' },
];
const OPTION_VALUES = {
  mode: { name: 'Mode', values: [{ value: 'build', name: 'Build', description: 'Edits files and runs commands' }, { value: 'plan', name: 'Plan', description: 'Reads and plans, changes nothing' }] },
  effort: { name: 'Effort', values: [{ value: 'default', name: 'Default' }, { value: 'low', name: 'Low' }, { value: 'high', name: 'High' }] },
};

/* The demo turns, by the name after "Demo: ". Each is a list of steps for fake-conversation.js. */
const DEMOS = {
  conversation: () => [
    ...streamText('Read the exporter before changing it.', 16, 'reasoning'),
    ...streamText("I'll add the CSV export first and mark the plan row as in progress.", 12),
    { type: 'toolCall', id: 'd-1', name: 'bash', input: { command: 'ls src && git log --oneline -3', description: 'List the source files and recent commits' } },
    { type: 'toolResult', id: 'd-1', content: 'sum.js\n3f2a1c0 Add sum\n9b8e7d6 First commit', isError: false },
    { type: 'toolCall', id: 'd-2', name: 'write', input: { path: 'src/export.js', content: 'module.exports = (rows) => rows.map((r) => r.join(",")).join("\\n");\n' } },
    { type: 'toolResult', id: 'd-2', content: 'Wrote src/export.js (1 line).', isError: false, display: { created: true } },
    { type: 'usage', input: 5200, output: 160, contextUsed: 5360, costUsd: 0.0182 },
    ...streamText('The exporter is written. Next I\'ll wire `export` into the CLI with the `--month` filter.\n\n- **src/export.js** joins each row with commas.\n- The tests come next.\n', 14),
  ],
  question: () => [
    { type: 'toolCall', id: 'dq-t', name: 'question', input: { questions: [{ question: 'Which config should I change?', header: 'Config' }] } },
    { type: 'question', requestId: 'dq-1', toolId: 'dq-t', message: 'Which config should I change?', schema: { type: 'object', required: ['config'], properties: {
      config: { type: 'string', title: 'Config', description: 'Which config should I change?', oneOf: [
        { const: 'staging', title: 'Staging', description: 'The staging config' }, { const: 'production', title: 'Production', description: 'The production config' }] },
      config_custom: { type: 'string', description: 'Other' } } } },
    { type: 'toolResult', id: 'dq-t', content: 'Config: Staging', isError: false },
    ...streamText("I'll change the staging config.", 10),
  ],
  subagent: () => [
    { type: 'toolCall', id: 'ds-1', name: 'task', input: { description: 'Look through the notes', prompt: 'Look through notes.txt for the retry delay.', subagent_type: 'general' } },
    { type: 'subagent', childId: 'ses_demo_child', title: 'Look through the notes', status: 'running', toolId: 'ds-1', event: { type: 'toolCall', id: 'dc-1', name: 'read', input: { path: 'notes.txt' } } },
    { type: 'subagent', childId: 'ses_demo_child', status: 'running', event: { type: 'toolResult', id: 'dc-1', content: 'Some notes.', isError: false } },
    { type: 'subagent', childId: 'ses_demo_child', status: 'running', event: { type: 'text', delta: 'The notes do not name a retry delay.' } },
    { wait: 400 },
    { type: 'subagent', childId: 'ses_demo_child', status: 'done' },
    { type: 'toolResult', id: 'ds-1', content: 'The notes do not name a retry delay.', isError: false },
    ...streamText('The helper looked: the notes do not name a retry delay.', 12),
  ],
  helper: () => [
    { type: 'toolCall', id: 'dh-1', name: 'task', input: { description: 'Look through the notes', prompt: 'Look through notes.txt for the retry delay.', subagent_type: 'general' } },
    { type: 'subagent', childId: 'ses_demo_helper', title: 'Look through the notes', status: 'running', toolId: 'dh-1', event: { type: 'toolCall', id: 'dh-c1', name: 'read', input: { path: 'notes.txt' } } },
    ...streamText('A helper is looking through the notes in the background.', 12),
  ],
  background: () => [
    { type: 'toolCall', id: 'db-1', name: 'bash', input: { command: 'sleep 600; echo done', description: 'Start the long job in the background' } },
    { type: 'toolResult', id: 'db-1', content: 'Started in the background (process 4242).', isError: false },
    { type: 'background', id: 'db-1', kind: 'shell', title: 'sleep 600; echo done', status: 'running', pid: 4242 },
    ...streamText('Started the long job in the background.', 12),
  ],
  error: () => [
    { type: 'toolCall', id: 'de-1', name: 'bash', input: { command: 'npm test', description: 'Run the test suite' } },
    { type: 'toolResult', id: 'de-1', content: 'Exit code 127\n/bin/bash: npm: command not found', isError: true },
    ...streamText('npm is not installed on this machine, so the tests did not run.', 12),
  ],
  running: () => [
    ...streamText('Build first, then run the tests.', 16, 'reasoning'),
    { type: 'toolCall', id: 'dr-1', name: 'bash', input: { command: 'npm run build', description: 'Build the project' } },
    { wait: 600000 },
  ],
  compact: () => [
    { type: 'compaction', status: 'running' },
    { wait: 300 },
    { type: 'compaction', status: 'completed', summary: 'The user asked for a CSV export; src/export.js is written and the CLI is next.' },
  ],
  /* The chat page's coloured code, an edit's change, links to files, thinking, a todo list and a long reply. */
  'page-code': () => [
    ...streamText('Here is the helper in JavaScript and in Python:\n\n```js\n// Adds two numbers.\nfunction sum(a, b) {\n  const total = a + b;\n  return total;\n}\n'
      + "module.exports = { sum, name: 'sum', limit: 10 };\n```\n\n```python\ndef total(rows):\n    \"\"\"Sum the amounts.\"\"\"\n"
      + "    return sum(r['amount'] for r in rows if r is not None)\n```\n\nAnd its output, a block with no language:\n\n```\nsum(2, 3) = 5\n```\n", 24),
  ],
  'page-edit': () => [
    { type: 'toolCall', id: 'pe-1', name: 'edit', input: { filePath: 'src/sum.js', oldString: 'module.exports = (a, b) => a + b;',
      newString: '/* Adds two numbers. */\nmodule.exports = (a, b) => {\n  return a + b;\n};' } },
    { type: 'toolResult', id: 'pe-1', content: 'Edit applied successfully.', isError: false },
    { type: 'toolCall', id: 'pe-2', name: 'write', input: { filePath: 'src/table.txt', content: Array.from({ length: 300 }, (_, i) => `row ${i + 1}`).join('\n') } },
    { type: 'toolResult', id: 'pe-2', content: 'Wrote file successfully.', isError: false },
    { type: 'toolCall', id: 'pe-3', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Update File: README.md\n@@\n # Demo project\n+\n+Adds and exports numbers.\n*** End Patch' } },
    { type: 'toolResult', id: 'pe-3', content: 'Success. Updated README.md', isError: false },
    ...streamText('Changed src/sum.js and README.md, and wrote src/table.txt.', 16),
  ],
  'page-paths': () => [
    { type: 'toolCall', id: 'pp-1', name: 'read', input: { filePath: 'src/sum.js' } },
    { type: 'toolResult', id: 'pp-1', content: '1\tmodule.exports = (a, b) => a + b;', isError: false },
    ...streamText('The sum is in `src/sum.js:1`, and README.md describes the project. notes.txt holds notes; src/missing.js does not exist. '
      + 'The web page is https://example.com/README.md.', 20),
  ],
  'page-thinking': () => [
    ...streamText('The user asks whether the retry delay can change without a restart. The scheduler copies the value once, when it starts, so a change needs a restart.', 20, 'reasoning'),
    ...streamText('Not today: the scheduler reads the delay once, when it starts.', 16),
  ],
  'page-todo': () => [
    ...streamText('Making a list of the steps first.', 16),
    { type: 'toolCall', id: 'pt-1', name: 'todowrite', input: { todos: [
      { content: 'Read the exporter', status: 'completed' }, { content: 'Write the CSV export', status: 'in_progress' },
      { content: 'Run the tests', status: 'pending' }, { content: 'Ask about an Excel export', status: 'cancelled' }] } },
    { type: 'toolResult', id: 'pt-1', content: 'Todos updated: 1/4 completed, 1 in progress, 1 pending.', isError: false },
    ...streamText("I'm on the CSV export now.", 16),
  ],
  'page-long': () => [
    ...streamText(Array.from({ length: 40 }, (_, i) => `Step ${i + 1} of the plan: read the next part of the exporter and note what it writes.`).join('\n\n'), 80),
  ],
  /* Four commands moved to the background, as an engine that says how each ended reports them (src/engines/contract.js
     background `outcome`): one still running, one that failed, one stopped and one that completed. page-bg-last ends
     the one still running. */
  'page-bg-ends': () => [
    ...backgroundCall('pb-1', 'npm run watch', 'running'),
    ...backgroundCall('pb-2', 'npm test', 'failed'),
    ...backgroundCall('pb-3', 'sleep 900', 'stopped'),
    ...backgroundCall('pb-4', 'make docs', 'completed'),
    ...streamText('Four commands went to the background; npm run watch is still running.', 16),
  ],
  'page-bg-last': () => [
    { type: 'background', id: 'pb-1', kind: 'shell', title: 'npm run watch', status: 'done', outcome: 'completed' },
    ...streamText('npm run watch has ended.', 12),
  ],
  /* A turn of three replies of the model, each part naming the reply it belongs to (replyId), as OpenCode's engine names
     them: a one-line text before a call in the same reply, then a one-line text that ends its own reply, followed by a
     reply that starts with a call, then the last reply's text. */
  'page-remarks': () => [
    ...ofReply('msg_pr_a', streamText('Checking the test first.', 8)),
    { type: 'toolCall', id: 'pr-1', name: 'read', input: { filePath: 'notes.txt' }, replyId: 'msg_pr_a' },
    { type: 'toolResult', id: 'pr-1', content: '1\tSome notes.', isError: false },
    ...ofReply('msg_pr_b', streamText('That is all this reply says.', 8)),
    { type: 'toolCall', id: 'pr-2', name: 'bash', input: { command: 'ls src', description: 'List the source files' }, replyId: 'msg_pr_c' },
    { type: 'toolResult', id: 'pr-2', content: 'sum.js', isError: false },
    ...ofReply('msg_pr_d', streamText('Both are read: the notes and the source folder.', 12)),
  ],
  /* Thinking rows after a reply's text and after a call: words that end their reply, a thinking row and a call in the
     next reply, then a thinking row and the last reply's words. */
  'page-think-rows': () => [
    ...ofReply('msg_pt_a', streamText('The folder holds README.md, notes.txt and src with sum.js in it.', 12)),
    ...ofReply('msg_pt_b', streamText('Read the sum next, to see what it adds.', 16, 'reasoning')),
    { type: 'toolCall', id: 'pt-r1', name: 'bash', input: { command: 'cat src/sum.js', description: 'Show the sum' }, replyId: 'msg_pt_b' },
    { type: 'toolResult', id: 'pt-r1', content: 'module.exports = (a, b) => a + b;', isError: false },
    ...ofReply('msg_pt_c', streamText('It adds its two numbers; nothing else to read.', 16, 'reasoning')),
    ...ofReply('msg_pt_c', streamText('The sum adds its two numbers and returns the total.', 12)),
  ],
  /* A subagent that ends with a report and none of its steps: its own transcript was not read. */
  'page-sub-empty': () => [
    { type: 'toolCall', id: 'pse-1', name: 'task', input: { description: 'Count the notes', prompt: 'Count the lines of notes.txt.', subagent_type: 'general' } },
    { type: 'subagent', childId: 'ses_demo_empty', title: 'Count the notes', status: 'running', toolId: 'pse-1' },
    { type: 'toolResult', id: 'pse-1', content: 'Started the subagent ses_demo_empty in the background.', isError: false },
    ...streamText('A helper is counting the notes.', 12),
    { wait: 300 },
    { type: 'subagent', childId: 'ses_demo_empty', title: 'Count the notes', status: 'done', summary: 'notes.txt has one line.' },
  ],
};

/* A bash call whose command goes on in the background, the background event saying it runs, and for `outcome`
   'failed', 'stopped' or 'completed' the event of its end with that outcome. */
function backgroundCall(id, command, outcome) {
  const bg = { type: 'background', id, kind: 'shell', title: command, pid: 0 };
  return [
    { type: 'toolCall', id, name: 'bash', input: { command, description: `Start ${command} in the background`, run_in_background: true } },
    { type: 'toolResult', id, content: 'Started in the background.', isError: false },
    { ...bg, status: 'running' },
    ...(outcome === 'running' ? [] : [{ wait: 150 }, { ...bg, status: 'done', outcome }]),
  ];
}

/* `steps` (text or reasoning deltas) as parts of the model's reply `replyId`. */
const ofReply = (replyId, steps) => steps.map((s) => ({ ...s, replyId }));

/* How long a backgrounded command runs before it ends and the agent starts a turn of its own. */
const BACKGROUND_MS = 8000;
/* How long after a command started "in the background for <n> seconds" ends the agent begins its turn for that end, as
   Claude Code tells the model of it a moment after the command's end. */
const NOTICE_GAP_MS = 200;
/* How long a command moved to the background (Run in background) runs on there before it ends. */
const MOVED_MS = 5000;
/* How long the conversation host's program still holds such a session once the host let go of it, as a Claude Code
   program exits within the 3 s its engine waits once its input closed (src/engines/claude/conversation.js endInput). */
const HOLD_MS = 3000;
/* Where a window's engine says such a session is open meanwhile, as the router words a Claude Code one
   (src/engines/claude/sessions.js TOWER_HOST_PLACE). */
const HOST_PLACE = 'the Agent Tower background process';

/* The colour of a PNG's first pixel by name, for 8-bit RGB or RGBA; '' for anything else. Every PNG filter stores the
   first pixel of the first row as it is. */
function pngColour(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return '';
    let at = 8, depth = 0, type = -1;
    const idat = [];
    while (at + 8 <= buf.length) {
      const len = buf.readUInt32BE(at);
      const kind = buf.toString('latin1', at + 4, at + 8);
      const data = buf.subarray(at + 8, at + 8 + len);
      if (kind === 'IHDR') { depth = data[8]; type = data[9]; }
      if (kind === 'IDAT') idat.push(data);
      if (kind === 'IEND') break;
      at += 12 + len;
    }
    if (depth !== 8 || (type !== 2 && type !== 6) || !idat.length) return '';
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const [r, g, b] = [raw[1], raw[2], raw[3]];
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    if (hi < 60) return 'black';
    if (lo > 200) return 'white';
    if (hi - lo < 30) return 'grey';
    return hi === r ? 'red' : hi === g ? 'green' : 'blue';
  } catch (_) { return ''; }
}

/* What a message carried, as the real backend shows it on the message (src/opencode/index.js send: a picture with its
   data, as mapper.js imageAttachment gives it, and fileBlocks), and the lines of a reply that says what each was. */
function received(extra) {
  const attachments = [];
  const lines = [];
  for (const img of (extra && Array.isArray(extra.images) ? extra.images : [])) {
    const name = String(img.name || 'image');
    attachments.push(mapper.imageAttachment(name, img.mediaType, typeof img.data === 'string' ? img.data : ''));
    const colour = pngColour(Buffer.from(String(img.data || ''), 'base64'));
    lines.push(`${name} (${img.mediaType}) is ${colour ? `a ${colour} image` : 'an image'}.`);
  }
  /* A PDF is named with its size; a text file is read as its byte order mark says, UTF-8 without one. Each is named as
     the real backend names it on the message (documentBlocks); a Pasted text carries its words. */
  for (const d of (extra && Array.isArray(extra.documents) ? extra.documents : [])) {
    const shown = documentBlocks([d], true).shown[0];
    const name = shown ? shown.name : String(d.name || 'Document');
    const bytes = Buffer.from(String(d.data || ''), 'base64');
    const code = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    const words = d.kind === 'pdf' ? '' : new TextDecoder(code).decode(bytes);
    attachments.push({ kind: 'document', name, mediaType: d.kind === 'pdf' ? 'application/pdf' : 'text/plain', size: bytes.length,
      ...(d.kind === 'text' && d.pasted === true && words ? { text: words } : {}) });
    if (d.kind === 'pdf') { lines.push(`${name} is a PDF of ${bytes.length} bytes.`); continue; }
    lines.push(`${name} reads: ${words.trim().slice(0, 500)}`);
  }
  for (const f of (extra && Array.isArray(extra.files) ? extra.files : [])) {
    const name = String(f.name || path.basename(String(f.path)));
    if (typeof f.text === 'string') {
      const from = Number(f.startLine) > 0 ? Number(f.startLine) : 0;
      const to = Number(f.endLine) > from ? Number(f.endLine) : from;
      const label = from ? `${name}:${from}${to > from ? `-${to}` : ''}` : name;
      /* With the text that went for it, as the real backend gives a selection sent as an embedded resource. */
      attachments.push({ kind: 'selection', name: label, path: f.path, text: f.text });
      lines.push(`The selection ${label} reads: ${f.text.trim()}`);
    } else {
      attachments.push({ kind: 'file', name, path: f.path });
      let text = '';
      try { text = fs.readFileSync(f.path, 'utf8').trim().slice(0, 500); } catch (e) { text = `(it could not be read: ${e.code || e.message})`; }
      lines.push(`${name} reads: ${text}`);
    }
  }
  return { attachments, lines };
}

const allowed = (decision) => typeof decision === 'string' && decision !== 'deny';
/* A session's history as OpenCode records it and src/opencode/mapper.js replays it: without the requests a turn made
   and their answers, but with each answered or dismissed question tool call's question, settled, before the call's
   result (mapper.settledQuestion, from what the call recorded), and a call denied on its card marked declined, from the
   error OpenCode gave it (mapper.outcomeOfError; a denied call here ends with OpenCode 2's words for it). A turn
   stopped as its window closed has no turnEnd here, because the conversation is disposed before that event comes;
   replayed() adds one, as OpenCode's history does (mapper.js replayEnd). */
const ASKED = new Set(['permission', 'permissionSettled', 'question', 'questionSettled']);
const replayed = (events) => {
  const asked = new Map();
  const out = [];
  for (const e of events) {
    if (ASKED.has(e.type)) continue;
    if (e.type === 'toolCall' && e.name === 'question') asked.set(e.id, e.input);
    if (e.type === 'toolResult' && asked.has(e.id)) {
      const q = mapper.settledQuestion(e.id, asked.get(e.id), e.isError ? { error: e.content } : { answers: e.answers });
      if (q) out.push(q);
    }
    out.push(e.type === 'toolResult' && e.isError && mapper.outcomeOfError(e.content) ? { ...e, outcome: 'declined' } : e);
  }
  let open = null;
  for (const e of out) { if (e.type === 'turnStart') open = e; else if (e.type === 'turnEnd') open = null; }
  if (!open) return out;
  const last = out[out.length - 1];
  return [...out, { type: 'turnEnd', turnId: open.turnId, reason: 'endTurn', ...(last && last.at != null ? { at: last.at } : {}) }];
};
const capital = (w) => (w ? w[0].toUpperCase() + w.slice(1) : w);
/* The steps of a message whose last line is "Play: <JSON list>", each an object; null for any other message. */
function playedSteps(text) {
  const m = /(?:^|\n)Play: (\[.*\])$/.exec(String(text));
  if (!m) return null;
  let steps = null;
  try { steps = JSON.parse(m[1]); } catch (_) { return null; }
  return Array.isArray(steps) && steps.length && steps.every((x) => x && typeof x === 'object' && !Array.isArray(x)) ? steps : null;
}
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; } };
/* `x` as it reads back from the sessions' file: what goes into the sessions kept in memory, or comes out of them to a
   caller, is a copy of its own, as each read of the file gave one. */
const clone = (x) => JSON.parse(JSON.stringify(x));

/*
 * Runs the plugin's own `script` with `args`, `asked` on its standard input, with the Node the extension recorded, as
 * the plugin does (opencode-plugin/agent-work-plan/index.js startOf()): Agent Tower's Node launcher, and on Windows the
 * program of this machine's record, started directly (src/node-launcher.js). It resolves to what the script prints.
 * The message and supervisor scripts write a request and wait for its answer.
 */
function pluginScript(script, asked, args = [], not = 'Not sent') {
  const hooks = path.join(chatHome(), 'opencode-plugin', 'agent-work-plan', 'hooks');
  const launcher = require(path.join(__dirname, '..', '..', '..', 'src', 'node-launcher.js'));
  let command = launcher.launcherPath();
  const env = { ...process.env };
  if (process.platform === 'win32') {
    let lines = [];
    try { lines = fs.readFileSync(path.join(launcher.binDir(), launcher.NODES, launcher.machineName()), 'utf8').replace(/\r/g, '').split('\n'); } catch (_) { /* none */ }
    command = lines[0] || process.execPath;
    if (lines[0] ? (lines[1] || '').trim() === 'electron' : !!process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
  }
  return new Promise((resolve) => {
    let out = '';
    let child;
    try {
      child = require('child_process').spawn(command, [path.join(hooks, script), ...args], { env, windowsHide: true });
    } catch (e) { resolve(`${not}: ${e.message}`); return; }
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', (e) => resolve(`${not}: ${e.message}`));
    child.on('close', () => resolve(out.trim() || `${not}: ${script} printed nothing.`));
    child.stdin.on('error', () => { /* the script may exit without reading */ });
    child.stdin.end(JSON.stringify(asked));
  });
}
/* The plugin's message_conversation tool ({ kind, session, to, text }). */
const messageTool = (asked) => pluginScript('message-tool.js', asked);
/* The plugin's supervise_* tools ({ kind, session, ...the tool's parameters }), with the plans folder as the plugin
   passes it. */
const superviseTool = (asked) => pluginScript('supervise-tool.js', asked, [path.join(chatHome(), 'plans')], 'Not done');
/* The plugin's schedule_* tools ({ op, session, call }), with the plans folder as the plugin passes it. */
const scheduleTool = (asked) => pluginScript('schedule-tool.js', asked, [path.join(chatHome(), 'plans')], 'Not done');
/* The plugin's set_title tool ({ title, asked }) for `session`, played as the plugin's retitle() plays it
   (chat/opencode-plugin/agent-work-plan/index.js): the request in <plans>/retitle/, then the window's answer beside it,
   in the tool's words. */
function retitleTool(session, input) {
  const dir = path.join(chatHome(), 'plans', 'retitle');
  const key = `${Date.now().toString(16)}${crypto.randomBytes(5).toString('hex')}`;
  const request = path.join(dir, `${key}.json`), answer = path.join(dir, `${key}.result.json`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${request}.tmp`, JSON.stringify({ format: 1, key, agent: 'OpenCode', sessionId: session, title: input.title, at: Date.now(), via: 'tool',
      ...(input.asked === true ? { asked: true } : {}) }));
    fs.renameSync(`${request}.tmp`, request);
  } catch (e) { return Promise.resolve(`Not renamed: the request could not be written (${e.message}).`); }
  return new Promise((resolve) => {
    const end = Date.now() + 15000;
    const look = () => {
      let r = null;
      try { r = JSON.parse(fs.readFileSync(answer, 'utf8')); } catch (_) { /* not yet */ }
      if (r) {
        try { fs.unlinkSync(answer); } catch (_) { /* gone */ }
        resolve(r.outcome === 'done' ? `Renamed: the conversation is now titled ${JSON.stringify(String(r.title || ''))}.`
          : `Not renamed: ${String(r.reason || r.outcome || 'no reason was given')}.`);
        return;
      }
      if (Date.now() > end) { resolve('Not renamed: no VS Code window took the request within 15 seconds.'); return; }
      setTimeout(look, 200);
    };
    look();
  });
}
/* The turn for supervise_<kind> with `input`: the tool call, then the plugin script's answer, an error unless it
   matches `good`. */
const supervising = (t, kind, input, good) => {
  const call = t.id('sup');
  return [
    { type: 'toolCall', id: call, name: `supervise_${kind}`, input },
    () => superviseTool({ kind, session: t.session, ...input }).then((said) => [
      { type: 'toolResult', id: call, content: said, isError: !good.test(said) }, ...streamText(good.test(said) ? 'Done.' : 'It was not done.', 12)]),
  ];
};
/* How a supervisor's notice or hand-off begins (src/notices.js), or a notice Agent Tower sends the conversation itself
   (src/opencode/tower-turns.js). */
const NOTICE = /^\s*(?:Supervisor notice from |Steward notice from |Handoff from |Agent Tower notice, not a message from the user:)/;
const { isTowerNotice } = require(path.join(__dirname, '..', '..', 'src', 'opencode', 'tower-turns.js'));

/*
 * The prompts a window test sends, with the turn a model would answer each with. `t` gives a session's id
 * (session) and folder (cwd), its picked options (option(id)), a fresh id for a tool call or request (id(kind)), a write
 * that rewinding can undo (write(file, text)), a subagent session (child(title)) and a turn of the agent's own after
 * `ms` (later(ms, steps)).
 */
const PROMPTS = [
  [/^Use the supervise_list tool\.$/, (m, t) => {
    const call = t.id('sup');
    return [
      { type: 'toolCall', id: call, name: 'supervise_list', input: {} },
      () => superviseTool({ kind: 'list', session: t.session }).then((said) => [
        { type: 'toolResult', id: call, content: said, isError: /^Not done/.test(said) }, ...streamText(/^Not done/.test(said) ? 'It was not listed.' : 'Listed.', 12)]),
    ];
  }],
  [/^Use the supervise_relay tool to pass ([A-Za-z0-9._-]+:\S+) this message: ([\s\S]+)$/, (m, t) => {
    const call = t.id('sup');
    const input = { to: m[1], text: m[2] };
    return [
      { type: 'toolCall', id: call, name: 'supervise_relay', input },
      () => superviseTool({ kind: 'relay', session: t.session, ...input }).then((said) => [
        { type: 'toolResult', id: call, content: said, isError: !/^Sent/.test(said) }, ...streamText(/^Sent/.test(said) ? 'Passed on.' : 'It was not passed on.', 12)]),
    ];
  }],
  /* The plugin's supervise_manage and supervise_peek tools, played the same way, for a window test with several
     agents. */
  [/^Use the supervise_manage tool to (take|drop) (\S+)\.$/, (m, t) => supervising(t, 'manage', { op: m[1], key: m[2] }, /^Done/)],
  [/^Use the supervise_manage tool to turn (all|new) (on|off)\.$/, (m, t) => supervising(t, 'manage', { op: m[1], value: m[2] }, /^Done/)],
  [/^Use the supervise_peek tool to read (\S+)\.$/, (m, t) => supervising(t, 'peek', { key: m[1] }, /^(?!Not done)/)],
  /* supervise_open in a new worktree, as a supervisor asks for one. */
  [/^Use the supervise_open tool to open (.+?) in the new worktree (\S+) with this message: ([\s\S]+)$/, (m, t) => supervising(t, 'open', { folder: m[1], worktree: m[2], text: m[3] }, /^Opened/)],
  [/^Use the list_conversations tool\.$/, (m, t) => {
    const call = t.id('msg');
    return [
      { type: 'toolCall', id: call, name: 'list_conversations', input: {} },
      () => messageTool({ kind: 'list', session: t.session }).then((said) => [
        { type: 'toolResult', id: call, content: said, isError: /^Not /.test(said) }, ...streamText(/^Not /.test(said) ? 'It was not listed.' : 'Listed.', 12)]),
    ];
  }],
  /* The plugin's message_conversation tool: the call, as the window hears of it, then what the plugin's script says. */
  [/^Use the message_conversation tool to send ([A-Za-z0-9._-]+:\S+) this message: ([\s\S]+)$/, (m, t) => {
    const call = t.id('msg');
    const input = { to: m[1], text: m[2] };
    return [
      { type: 'toolCall', id: call, name: 'message_conversation', input },
      () => messageTool({ kind: 'send', session: t.session, ...input }).then((said) => [
        { type: 'toolResult', id: call, content: said, isError: !/^Sent:/.test(said) }, ...streamText(/^Sent:/.test(said) ? 'Sent.' : 'It was not sent.', 12)]),
    ];
  }],
  /* The plugin's schedule_delete tool: the call, which the conversation host confirms a request by, then what the
     plugin's script says. */
  [/^Use the schedule_delete tool to delete the scheduled task ([0-9a-f]{12})\.$/, (m, t) => {
    const call = t.id('sched');
    const input = { id: m[1] };
    return [
      { type: 'toolCall', id: call, name: 'schedule_delete', input },
      () => scheduleTool({ op: 'delete', session: t.session, call: input }).then((said) => [
        { type: 'toolResult', id: call, content: said, isError: /^Not done/.test(said) }, ...streamText(/^Not done/.test(said) ? 'It was not done.' : 'Asked.', 12)]),
    ];
  }],
  /* The plugin's schedule_create tool with the parameters written as a JSON object: the call, then what the plugin's
     script says. */
  [/^Use the schedule_create tool with (\{.*\})\.$/, (m, t) => {
    const call = t.id('sched');
    const input = JSON.parse(m[1]);
    return [
      { type: 'toolCall', id: call, name: 'schedule_create', input },
      () => scheduleTool({ op: 'create', session: t.session, call: input }).then((said) => [
        { type: 'toolResult', id: call, content: said, isError: /^Not done/.test(said) }, ...streamText(/^Not done/.test(said) ? 'It was not done.' : 'Asked.', 12)]),
    ];
  }],
  /* The plugin's set_title tool, with asked true or without it: the call as the window receives it, then the window's
     answer. */
  [/^Use the set_title tool(?: with asked (true))? to rename this conversation to (.+)\.$/, (m, t) => {
    const call = t.id('title');
    const input = m[1] ? { title: m[2], asked: true } : { title: m[2] };
    return [
      { type: 'toolCall', id: call, name: 'set_title', input },
      () => retitleTool(t.session, input).then((said) => [
        { type: 'toolResult', id: call, content: said, isError: !/^Renamed:/.test(said) }, ...streamText(/^Renamed:/.test(said) ? 'Renamed.' : 'It was not renamed.', 12)]),
    ];
  }],
  /* A retry of a call the server is overloaded for, from the error OpenCode 2 gives for it, which mapper.js retryEvent
     maps to a reason. */
  [/^Retry once, then reply with only the word (\w+)\.$/, (m) => [
    retryOf(2, 4000, { type: 'provider.unknown', message: 'Overloaded (fake backend)', status: 529 }),
    { wait: 2500 },
    { type: 'retry', attempt: 0 },
    ...streamText(m[1], 12),
  ]],
  /* A retry of a rate-limited call: no reason, and the provider's words as the cause, as OpenCode's TUI shows them. */
  [/^Retry once after a rate limit, then reply with only the word (\w+)\.$/, (m) => [
    retryOf(2, 4000, { type: 'provider.rate-limit', message: 'Too many requests (fake backend)', status: 429 }),
    { wait: 2500 },
    { type: 'retry', attempt: 0 },
    ...streamText(m[1], 12),
  ]],
  /* A retry after an expired token, an error with no known reason, whose message the engine shows as the cause. */
  [/^Retry once after an expired token, then reply with only the word (\w+)\.$/, (m) => [
    retryOf(2, 4000, { type: 'provider.auth', message: 'The security token included in the request is expired (fake backend)', status: 403 }),
    { wait: 2500 },
    { type: 'retry', attempt: 0 },
    ...streamText(m[1], 12),
  ]],
  /* A turn the provider fails because it does not serve the model, with the error alone, as OpenCode's engine ends it. */
  [/^Fail with a model the provider does not serve\.$/, () => [
    { wait: 300 },
    { type: 'turnEnd', reason: 'error', error: { kind: 'modelNotEnabled', message: 'The provided model identifier is invalid. (fake backend)' } },
  ]],
  /* A turn a limit of the account's stopped, as OpenCode's engine ends one that OpenCode failed with provider.quota. */
  [/^Stop at a usage limit\.$/, () => [
    { wait: 300 },
    { type: 'turnEnd', reason: 'error', error: { kind: 'usageLimit', message: 'You exceeded your current quota (fake backend)' } },
  ]],
  /* A turn whose program quits while it writes, in the words OpenCode's engine gives for it (src/opencode/client.js). */
  [/^Write a little, then quit\.$/, () => [
    ...streamText('Lighthouses have kept sailors off the rocks for over two thousand years, and the first of them', 12),
    { wait: 300 },
    { type: 'turnEnd', reason: 'error', error: { kind: 'unavailable', message: 'OpenCode exited (SIGKILL)' } },
  ]],
  [/^列出工作目录下的文件$/, (m, t) => {
    const names = fs.readdirSync(t.cwd).filter((n) => !n.startsWith('.')).sort();
    const call = t.id('ls'), ask = t.id('ls');
    return [
      { type: 'toolCall', id: call, name: 'bash', input: { command: 'ls', description: 'List the files in the working folder' } },
      { type: 'permission', requestId: ask, toolId: call, request: { kind: 'execute', tool: 'bash', summary: 'ls', command: 'ls' } },
      (got) => (allowed(got[ask])
        ? [{ type: 'toolResult', id: call, content: names.join('\n'), isError: false }, ...streamText(`工作目录下有：${names.join('、')}。`, 12)]
        : [{ type: 'toolResult', id: call, content: mapper.DECLINED_ERRORS[0], isError: true }, ...streamText('没有列出文件。', 12)]),
    ];
  }],
  [/^Use the write tool to create a file named (\S+) containing the word (\w+)\./, (m, t) => {
    if (t.option('mode') === 'plan') return streamText(`No: in plan mode I may not write files, so ${m[1]} was not created.`, 12);
    return t.writes([{ name: m[1], text: m[2] }], `Yes: ${m[1]} now holds ${m[2]}.`);
  }],
  [/^Use the write tool to create a file named (\S+?),? containing exactly (\S+?),? then use the edit tool to change (\S+) so that it contains exactly: (.+?) Then reply with only the word (\w+)\.$/,
    (m, t) => t.writes([{ name: m[1], text: m[2] }, { name: m[3], text: m[4], edit: true }], m[5])],
  [/^Use the subagent tool to start one subagent/, (m, t) => {
    const title = 'Sleep and say finished';
    const task = t.id('task'), step = t.id('sub'), ask = t.id('sub');
    const child = t.child(title);
    const sub = { childId: child, title };
    return [
      { type: 'toolCall', id: task, name: 'task', input: { description: title, prompt: 'Use the shell tool to run the command sleep 8, then reply finished.', subagent_type: 'general' } },
      { type: 'subagent', childId: child, title, status: 'running', toolId: task, event: { type: 'toolCall', id: step, name: 'bash', input: { command: 'sleep 8', description: 'Wait eight seconds' } } },
      { type: 'toolResult', id: task, content: `Started the subagent ${child} in the background.`, isError: false },
      ...streamText('Started one subagent; it runs in the background.', 12),
      () => t.later(800, [
        { wait: 1500 },
        { type: 'permission', requestId: ask, toolId: step, request: { kind: 'execute', tool: 'bash', summary: 'sleep 8', command: 'sleep 8' }, subagent: sub },
        { wait: 1500 },
        { type: 'subagent', childId: child, status: 'running', event: { type: 'toolResult', id: step, content: '', isError: false } },
        { type: 'subagent', childId: child, status: 'running', event: { type: 'text', delta: 'finished' } },
        { type: 'subagent', childId: child, status: 'done' },
        ...streamText('The subagent has finished.', 12),
      ]),
    ];
  }],
  /* Asked and answered as OpenCode 2.4.1's question tool does: the form built from the call's input, the answer's text
     as the result, and the answers kept with the call (`answers`, its rawOutput.metadata), from which replayed() brings
     the question back. */
  [/^Use the question tool to ask me whether I prefer (\w+) or (\w+)/, (m, t) => {
    const call = t.id('question'), ask = t.id('question');
    const q = `Do you prefer ${m[1]} or ${m[2]}?`;
    const input = { questions: [{ question: q, header: 'Colour', options: [{ label: capital(m[1]) }, { label: capital(m[2]) }] }] };
    return [
      { type: 'toolCall', id: call, name: 'question', input },
      { type: 'question', requestId: ask, toolId: call, message: 'Questions', schema: mapper.questionSchema(input) },
      (got) => {
        const answer = got[ask];
        const c = answer && answer.action === 'accept' && answer.content ? answer.content : null;
        const pick = c ? String(c.q0_custom || c.q0 || '') : '';
        return pick
          ? [{ type: 'toolResult', id: call, content: `User has answered your questions: "${q}"="${pick}". You can now continue with the user's answers in mind.`, isError: false, answers: [[pick]] },
            ...streamText(pick, 12)]
          : [{ type: 'toolResult', id: call, content: mapper.QUESTION_DISMISSED, isError: true }, ...streamText('You did not pick a colour.', 12)];
      },
    ];
  }],
  [/^Run the command `([^`]+)` with the shell tool, then reply with only the word (\w+)\.$/, (m, t) => {
    const call = t.id('bash'), ask = t.id('bash');
    return [
      { type: 'toolCall', id: call, name: 'bash', input: { command: m[1], description: 'Run the command' } },
      { type: 'permission', requestId: ask, toolId: call, request: { kind: 'execute', tool: 'bash', summary: m[1], command: m[1] } },
      (got) => (allowed(got[ask])
        ? [{ type: 'toolResult', id: call, content: m[1].replace(/^echo\s+/, ''), isError: false }, ...streamText(m[2], 12)]
        : [{ type: 'toolResult', id: call, content: mapper.DECLINED_ERRORS[0], isError: true }, ...streamText('The command was not run.', 12)]),
    ];
  }],
  /* A turn that runs a while before it asks to run a command, as one still running when the window reloads. */
  [/^Wait (\d{1,2}) seconds, then run the command `([^`]+)` with the shell tool, then reply with only the word (\w+)\.$/, (m, t) => {
    const call = t.id('bash'), ask = t.id('bash');
    return [
      { wait: Number(m[1]) * 1000 },
      { type: 'toolCall', id: call, name: 'bash', input: { command: m[2], description: 'Run the command' } },
      { type: 'permission', requestId: ask, toolId: call, request: { kind: 'execute', tool: 'bash', summary: m[2], command: m[2] } },
      (got) => (allowed(got[ask])
        ? [{ type: 'toolResult', id: call, content: m[2].replace(/^echo\s+/, ''), isError: false }, ...streamText(m[3], 12)]
        : [{ type: 'toolResult', id: call, content: mapper.DECLINED_ERRORS[0], isError: true }, ...streamText('The command was not run.', 12)]),
    ];
  }],
  [/^Use the shell tool to start the command "([^"]+)" in the background for (\d{1,3}) seconds, and once it has ended reply on your own with only the word (\w+)\.$/, (m, t) => {
    const call = t.id('bg');
    const bg = { type: 'background', id: call, kind: 'shell', title: m[1], pid: 0 };
    t.lingers();
    return [
      { type: 'toolCall', id: call, name: 'bash', input: { command: m[1], description: 'Start the command in the background', run_in_background: true } },
      { type: 'toolResult', id: call, content: 'Started in the background.', isError: false },
      { ...bg, status: 'running' },
      ...streamText('started', 12),
      () => t.ends(Number(m[2]) * 1000, { ...bg, status: 'done', outcome: 'completed' }, streamText(m[3], 12)),
    ];
  }],
  [/^Use the shell tool to start the command "([^"]+)" in the background/, (m, t) => {
    const call = t.id('bg');
    const pid = 4000 + Number(call.split('-').pop());
    const bg = { type: 'background', id: call, kind: 'shell', title: m[1], pid };
    return [
      { type: 'toolCall', id: call, name: 'bash', input: { command: m[1], description: 'Start the command in the background', run_in_background: true } },
      { type: 'toolResult', id: call, content: `Started in the background (process ${pid}).`, isError: false },
      { ...bg, status: 'running' },
      ...streamText('started', 12),
      () => t.later(BACKGROUND_MS, [{ ...bg, status: 'done' }, ...streamText(`The background command has ended: ${m[1].split(/;\s*echo\s+/).pop()}`, 12)]),
    ];
  }],
  /* A command in the foreground that Run in background can move, as Claude Code offers once it has run a few seconds (a
     `foreground` event): moved, the turn goes on at once and the command ends in the background MOVED_MS later. */
  [/^Use the shell tool to run the command "([^"]+)" in the foreground for (\d{1,3}) seconds, then reply with only the word (\w+)\.$/, (m, t) => {
    const call = t.id('fg');
    const bg = { type: 'background', id: call, kind: 'shell', title: m[1], pid: 0 };
    return [
      { type: 'toolCall', id: call, name: 'bash', input: { command: m[1], description: 'Run the command' } },
      { type: 'foreground', toolId: call },
      () => t.foreground(call, Number(m[2]) * 1000).then((moved) => (moved
        ? [{ type: 'toolResult', id: call, content: 'Command was moved to the background.', isError: false }, { ...bg, status: 'running' }, ...streamText(m[3], 12),
          () => { t.after(MOVED_MS, { ...bg, status: 'done', outcome: 'completed' }); return null; }]
        : [{ type: 'toolResult', id: call, content: '', isError: false }, ...streamText(m[3], 12)])),
    ];
  }],
  [/^Use the shell tool to run the command "([^"]+)" in the foreground/, (m, t) => [
    { type: 'toolCall', id: t.id('bash'), name: 'bash', input: { command: m[1], description: 'Run the command and wait for it' } },
    { wait: 600000 },
    ...streamText('slept', 12),
  ]],
  [/^Reply with exactly (?:the following line and nothing else, and do not use any tool|this line and nothing else): ([\s\S]+)$/, (m) => streamText(m[1], 24)],
  [/^Reply with only the word (\w+)\.$/, (m) => streamText(m[1], 12)],
  [/^Wait (\d{1,2}) seconds, then reply with only the word (\w+)\.$/, (m, t) => [t.wait(Number(m[1]) * 1000), ...streamText(m[2], 12)]],
  [/^\/compact$/, () => [
    { type: 'compaction', status: 'running' },
    { wait: 300 },
    { type: 'compaction', status: 'completed', summary: '## Objective\n\nCheck the chat page against the window test.\n\n## Progress\n\n- The files were listed, a subagent ran, and a turn was rewound.\n' },
  ]],
];

/* Windows refuses a read or a rename for a moment while another process, such as a virus scanner, has the file open. */
const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES']);
function retried(fn) {
  for (let i = 0; ; i++) {
    try { return fn(); } catch (e) {
      if (process.platform !== 'win32' || !BUSY.has(e && e.code) || i >= 20) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

/* The files the turns of `s` from its user message `messageId` onward wrote, each with the text it had before the first
   of them: [file, before]. */
function laterWrites(s, messageId) {
  const order = s.events.filter((e) => e.type === 'userMessage' && e.messageId).map((e) => e.messageId);
  const at = order.indexOf(messageId);
  if (at < 0) return null;
  const later = new Set(order.slice(at));
  const first = new Map();
  for (const w of s.writes || []) if (later.has(w.msg) && !w.backupFailed && !first.has(w.file)) first.set(w.file, w.before);
  return [...first];
}
/* How many files the turns from `messageId` on wrote whose backup failed (a write marked `backupFailed`), which a
   rewind neither restores nor deletes, as Claude Code's engine counts them (skippedForFailedBackup). */
function failedBackups(s, messageId) {
  const order = s.events.filter((e) => e.type === 'userMessage' && e.messageId).map((e) => e.messageId);
  const later = new Set(order.slice(Math.max(0, order.indexOf(messageId))));
  return new Set((s.writes || []).filter((w) => later.has(w.msg) && w.backupFailed).map((w) => w.file)).size;
}

/* A whole-file unified patch of `rel` from `before` to `after` (null for a file that is not there), as OpenCode 2's
   session.diff gives one without context: every line of the old text removed, every line of the new one added. */
function wholePatch(rel, before, after) {
  const lines = (t) => (t ? t.replace(/\n$/, '').split('\n') : []);
  const a = lines(before);
  const b = lines(after);
  const bare = (t) => (t && !t.endsWith('\n') ? ['\\ No newline at end of file'] : []);
  return [`diff --git a/${rel} b/${rel}`, `--- ${before === null ? '/dev/null' : `a/${rel}`}`, `+++ ${after === null ? '/dev/null' : `b/${rel}`}`,
    `@@ -${a.length ? 1 : 0},${a.length} +${b.length ? 1 : 0},${b.length} @@`, ...a.map((l) => `-${l}`), ...bare(before), ...b.map((l) => `+${l}`), ...bare(after), ''].join('\n');
}
/* What session `s` changed, as the real backend's sessionChanges() gives it (src/opencode/index.js): each file it wrote,
   from its text before the first write to its text now. With AGENT_TOWER_CHAT_FAKE_SNAPSHOTS=off, as OpenCode with its
   snapshot setting false: no files, and no snapshots. */
function changesOf(s) {
  if (process.env.AGENT_TOWER_CHAT_FAKE_SNAPSHOTS === 'off') return { files: [], root: s.cwd, repository: true, snapshots: false };
  const first = new Map();
  for (const w of s.writes || []) if (!first.has(w.file)) first.set(w.file, w.before);
  const files = [];
  for (const [file, before] of first) {
    const after = readText(file);
    if (after === before) continue;
    const rel = path.relative(s.cwd, file).split(path.sep).join('/');
    const patch = wholePatch(rel, before, after);
    const count = (t) => (t ? t.replace(/\n$/, '').split('\n').length : 0);
    files.push({ file: rel, status: before === null ? 'added' : after === null ? 'deleted' : 'modified', additions: count(after), deletions: count(before), patch });
  }
  return { files, root: s.cwd, repository: true, snapshots: true };
}

/* The events of `s` before the turn of its user message `messageId`. */
function eventsBefore(s, messageId) {
  const at = s.events.findIndex((e) => e.type === 'userMessage' && e.messageId === messageId);
  let from = at;
  for (let i = at; i >= 0; i--) if (s.events[i].type === 'turnStart') { from = i; break; }
  return s.events.slice(0, Math.max(0, from));
}

/* opts.spawn is there in the conversation host (src/engines/opencode/index.js gives it the host's runners). */
function createOpenCode(opts = {}) {
  const inHost = typeof (opts && opts.spawn) === 'function';
  /* The program agentTower.chat.opencode.path names, as the extension starts it and restart() changes it. */
  let binaryPath = opts && typeof opts.binaryPath === 'string' ? opts.binaryPath : '';
  /* The release file the environment names (RELEASE_VAR), as OpenCode is started with it and restart() changes it. */
  const releaseOf = (env) => String((env && typeof env === 'object' && env[RELEASE_VAR]) || '');
  let releaseFile = releaseOf(opts && opts.env);
  /* The environment it runs with as it started or last started again, the latest restart() gave, and the timer that
     looks every RESTART_POLL_MS for the turns to have ended while a restart waits (restartState()). */
  const envKey = (env) => JSON.stringify(env && typeof env === 'object' ? env : {});
  let startedWith = envKey(opts && opts.env);
  let envNow = startedWith;
  let restartWaits = null;
  const restartHeard = new Set();
  const tellRestart = () => { const st = { pending: !!restartWaits }; for (const fn of [...restartHeard]) { try { fn(st); } catch (_) { /* the others still run */ } } };
  const turnsRun = () => [...live.values()].some((c) => c.status && c.status !== 'idle');
  const restarted = () => {
    startedWith = envNow;
    if (!restartWaits) return;
    clearInterval(restartWaits);
    restartWaits = null;
    tellRestart();
  };
  const file = path.join(chatHome(), 'fake-backend.json');
  /* The sessions as this backend last read or wrote the file, { db, key }, key naming the file they came from: its
     device, inode, size and modification time, which a write by any process changes (a rename puts in a new inode, a
     write in place a new size or time). A read finds the file as it was and gives the same sessions; a write keeps the
     sessions it wrote with the key of the file it renamed into place. Each new file is written under a name of this
     process's, so that two processes writing at once do not write into one file. */
  let kept = null;
  const keyOf = (st) => `${st.dev}:${st.ino}:${st.size}:${st.mtimeNs}`;
  const tmpFile = `${file}.${process.pid}.tmp`;
  const read = () => {
    let st;
    try { st = retried(() => fs.statSync(file, { bigint: true })); } catch (_) { kept = null; return { sessions: {} }; }
    if (kept && kept.key === keyOf(st)) return kept.db;
    try {
      const fd = retried(() => fs.openSync(file, 'r'));
      try {
        const now = fs.fstatSync(fd, { bigint: true });
        const db = JSON.parse(fs.readFileSync(fd, 'utf8'));
        kept = { db, key: keyOf(now) };
        return db;
      } finally { fs.closeSync(fd); }
    } catch (_) { kept = null; return { sessions: {} }; }
  };
  const write = (db) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmpFile, JSON.stringify(db));
    const st = fs.statSync(tmpFile, { bigint: true });
    retried(() => fs.renameSync(tmpFile, file));
    kept = { db, key: keyOf(st) };
  };
  const listeners = new Set();
  const changed = (sessionId) => { for (const fn of [...listeners]) { try { fn({ sessionId }); } catch (_) { /* the others still run */ } } };
  const live = new Map();

  /* A file written by a turn of `sessionId` whose user message is `msg`, kept so that rewinding to before it can put
     the file back. */
  function writeFile(sessionId, msg, file, text) {
    const db = read();
    const s = db.sessions[sessionId];
    if (s) { (s.writes = s.writes || []).push({ msg, file, before: readText(file) }); write(db); }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }

  /* A subagent's session, which the list leaves out as OpenCode's does. */
  function addChild(parent, title) {
    const db = read();
    const id = `ses_${crypto.randomBytes(8).toString('hex')}`;
    db.sessions[id] = { id, title, cwd: parent.cwd, parent: parent.id, lastActiveAt: Date.now(), lastUserAt: 0, lastReplyAt: 0, model: parent.model, events: [] };
    write(db);
    changed(id);
    return id;
  }

  const putBack = (file, text) => { if (text === null) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, text); };
  /* Each rewind call a session has had, kept in it for the checks: 'files' (rewindFiles), 'stage' (with the files),
     'keep' (with files false), 'clear' and 'commit'. */
  const called = (s, call) => { (s.rewindCalls = s.rewindCalls || []).push(call); };
  /* The lines of a file's text, 0 for none: what putting it back adds, or what taking it away removes. */
  const lineCount = (text) => (text == null ? 0 : String(text).split('\n').filter((l, i, a) => l || i < a.length - 1).length);

  /* AGENT_TOWER_CHAT_FAKE_REWIND's engine (see the top of this file): its rewind and fork calls, in place of OpenCode's. */
  function choosingRewind() {
    const isLink = (file) => { try { return fs.lstatSync(file).isSymbolicLink(); } catch (_) { return false; } };
    const listed = (s, pairs) => pairs.map(([file, before]) => {
      if (isLink(file)) return { file: path.relative(s.cwd, file), status: 'skipped', additions: 0, deletions: 0, patch: '' };
      const now = readText(file);
      return { file: path.relative(s.cwd, file), status: before === null ? 'deleted' : now === null ? 'added' : 'modified', additions: lineCount(before), deletions: lineCount(now), patch: '' };
    });
    /* Claude Code's engine's order of its modes, and its line once the files are back (src/engines/claude/rewind.js). */
    const ENGINE_ORDER = ['both', 'code', 'conversation'];
    const doneText = (n) => (n ? `Code rewind completed, but ${n} ${n === 1 ? 'file was' : 'files were'} skipped: the tracked path is (or became) a link or other non-regular file, `
      + 'its directory changed since the checkpoint, it is behind a link in a folder that sandboxed commands can write, or its backup could not be safely read' : 'Code rewind successful');
    /* Puts the files of `pairs` back, links left alone, and gives conversation `id` the engine's line on it: the number
       of files left alone. */
    const rewindFiles = (id, pairs) => {
      let skipped = 0;
      for (const [file, before] of pairs) { if (isLink(file)) skipped += 1; else putBack(file, before); }
      const c = live.get(id);
      if (c) c.emit({ type: 'other', kind: 'codeRewind', title: doneText(skipped), detail: { skippedLinks: skipped }, at: Date.now() });
      return skipped;
    };
    const copyBefore = (db, s, messageId) => {
      const now = Date.now();
      const copy = { ...clone(s), id: `ses_${crypto.randomBytes(8).toString('hex')}`, title: s.title ? `${s.title} (fork)` : '', createdAt: now, lastActiveAt: now,
        lastUserAt: 0, lastReplyAt: 0, cost: 0, tokensIn: 0, tokensOut: 0, viewed: 0, archived: 0, forkOf: s.id, events: clone(eventsBefore(s, messageId)), writes: [] };
      delete copy.staged;
      db.sessions[copy.id] = copy;
      return copy;
    };
    return {
      rewindModes: () => REWIND_MODES.slice(),
      async rewindStage(id, messageId, opts = {}) {
        const mode = opts && opts.mode ? String(opts.mode) : 'conversation';
        if (!REWIND_MODES.includes(mode)) throw Object.assign(new Error(`This conversation cannot rewind ${mode}.`), { code: 'unsupported' });
        const { db, s } = session(id);
        const pairs = laterWrites(s, messageId);
        if (!pairs) throw new Error(`no message ${messageId} in ${id}`);
        if (mode !== 'conversation' && REWIND_SLOW_MS) await new Promise((r) => setTimeout(r, REWIND_SLOW_MS));
        const files = mode === 'conversation' ? [] : listed(s, pairs);
        const changes = files.filter((f) => f.status !== 'skipped');
        const modes = mode === 'conversation' || !files.length ? ['conversation'] : ENGINE_ORDER;
        s.staged = { messageId, mode, pairs: mode === 'conversation' ? [] : pairs, modes: modes.filter((m) => REWIND_MODES.includes(m)), turnId: opts.turnId || '' };
        write(db);
        if (mode === 'conversation') return { messageId, tracked: false, files: [], conversationOnly: true, ...(REWIND_FORKS ? { forks: true } : {}) };
        const failed = failedBackups(s, messageId);
        return { messageId, tracked: true, files, insertions: changes.reduce((n, f) => n + f.additions, 0), deletions: changes.reduce((n, f) => n + f.deletions, 0),
          modes: s.staged.modes.slice(), ...(failed ? { skippedForFailedBackup: failed } : {}), ...(REWIND_FORKS && mode !== 'code' ? { forks: true } : {}) };
      },
      async rewindClear(id) {
        const { db, s } = session(id);
        delete s.staged;
        write(db);
      },
      async rewindCommit(id, opts = {}) {
        const staging = session(id);
        const st = staging.s.staged;
        if (!st) throw new Error(`nothing staged for ${id}`);
        const mode = opts && opts.mode ? String(opts.mode) : st.mode;
        if (Array.isArray(st.modes) && !st.modes.includes(mode)) throw Object.assign(new Error('No edits can be undone from here.'), { code: 'unsupported' });
        delete staging.s.staged;
        write(staging.db);
        const skipped = mode === 'conversation' ? 0 : rewindFiles(id, st.pairs);
        if (mode === 'code') { changed(id); return undefined; }
        /* Read again: the line the files' rewind added is in the record now. */
        const { db, s } = session(id);
        if (REWIND_FORKS) {
          const copy = copyBefore(db, s, st.messageId);
          write(db);
          changed(copy.id);
          return { id: copy.id, cwd: copy.cwd, ...(skipped ? { warning: doneText(skipped) } : {}) };
        }
        const gone = new Set(s.events.slice(eventsBefore(s, st.messageId).length).filter((e) => e.type === 'userMessage').map((e) => e.messageId));
        s.events = eventsBefore(s, st.messageId);
        s.writes = (s.writes || []).filter((w) => !gone.has(w.msg));
        write(db);
        changed(id);
        return undefined;
      },
      canForkBefore: () => true,
      async forkBefore(id, messageId, opts = {}) {
        const pairs = laterWrites(session(id).s, messageId);
        if (!pairs) throw new Error(`no message ${messageId} in ${id}`);
        const skipped = opts && opts.code === true ? rewindFiles(id, pairs) : -1;
        const { db, s } = session(id);
        const copy = copyBefore(db, s, messageId);
        write(db);
        changed(copy.id);
        return { id: copy.id, cwd: copy.cwd, title: copy.title, ...(skipped >= 0 ? { codeRewind: { skippedLinks: skipped, text: doneText(skipped) } } : {}) };
      },
    };
  }

  /* The conversation of session `saved`, a copy of the record as it was when the conversation opened, which its
     history() gives. */
  function handle(saved) {
    /* OpenCode 2 loads a session on the effort its last turn ran with, as a recorded session/load answer shows. */
    const picked = { mode: 'build', effort: saved.variant || 'default' };
    /* An effort preferEffort() named, taken when the next model is set. */
    let preferred = '';
    const messageId = () => `msg_${crypto.randomBytes(8).toString('hex')}`;
    const plain = process.env.AGENT_TOWER_CHAT_FAKE_PLAIN === '1';
    /* A message sent during a turn is held as OpenCode's engine holds one. */
    const c = createFakeConversation({ turns: saved.events.length || plain ? [] : demoTurns(), stepMs: STEP_MS, messageId, holds: true,
      turnStart: () => ({ ...(picked.effort !== 'default' ? { effort: picked.effort } : {}), mode: picked.mode }) });
    let model = saved.model || MODELS[0].id;
    let asking = 0;
    /* The user message whose turn is playing; rewinding to before it puts back the files that turn writes. */
    let current = '';
    /* The calls running in the foreground that runInBackground() can move, by id: each ends its wait, true once moved. */
    const movable = new Map();
    /* A wait of `ms` that ends early the first time `release` says something other than it did when the wait began: a
       step that reads the file, then a short { wait } step and itself again until the time is up. The waits are the
       conversation's own, so a stop, Send now and closing end it as they end any wait of the turn. */
    const releasedWait = (ms, release) => () => {
      /* What it says as the wait begins, read again while Windows refuses the read for a moment. */
      let seen = '';
      try { seen = retried(() => fs.readFileSync(release, 'utf8')); } catch (_) { seen = ''; }
      const end = Date.now() + ms;
      const look = () => {
        const now = releaseText(release);
        const left = end - Date.now();
        if ((now !== null && now !== seen) || left <= 0) return null;
        return [{ wait: Math.min(left, Math.max(1, RELEASE_POLL_MS - STEP_MS)) }, look];
      };
      return look();
    };
    let seq = 0;
    const t = {
      session: saved.id,
      cwd: saved.cwd,
      option: (id) => picked[id] || '',
      id: (kind) => `ci-${kind}-${++seq}`,
      /* A step that waits `ms`: with a release file, one that ends sooner once the file changes (releasedWait). */
      wait: (ms) => (releaseFile ? releasedWait(ms, releaseFile) : { wait: ms }),
      write: (file, text) => writeFile(saved.id, current, file, text),
      child: (title) => addChild(saved, title),
      later: (ms, steps) => { setTimeout(() => { if (!c.disposed) c.start(steps); }, ms); },
      /* Event `ev` after `ms`, between turns, and NOTICE_GAP_MS later a turn of the agent's own with `steps`. */
      ends: (ms, ev, steps) => {
        setTimeout(() => {
          if (c.disposed) return;
          c.emit({ ...ev, at: Date.now() });
          setTimeout(() => { if (!c.disposed) c.start(steps); }, NOTICE_GAP_MS);
        }, ms);
      },
      /* Call `call` in the foreground for `ms`: true once runInBackground() moves it, false once its time is up or the
         turn is stopped. */
      foreground: (call, ms) => new Promise((resolve) => {
        const done = (moved) => { clearTimeout(timer); movable.delete(call); resolve(moved); };
        const timer = setTimeout(() => done(false), ms);
        movable.set(call, done);
      }),
      /* Event `ev` after `ms`, between turns. */
      after: (ms, ev) => { setTimeout(() => { if (!c.disposed) c.emit({ ...ev, at: Date.now() }); }, ms); },
      /* The session is held by the conversation host's program for HOLD_MS once the host lets go of it. */
      lingers: () => { const db = read(); if (db.sessions[saved.id]) { db.sessions[saved.id].lingers = true; write(db); } },
      /* Writes (or, with `edit`, edits) each file in the folder once its permission request is allowed, then says `reply`. */
      writes(list, reply) {
        const steps = [];
        for (const w of list) {
          const file = path.join(saved.cwd, w.name);
          const before = readText(file);
          const tool = w.edit ? 'edit' : 'write';
          const call = t.id(tool), ask = t.id(tool);
          steps.push(
            { type: 'toolCall', id: call, name: tool, input: w.edit ? { filePath: file, oldString: before || '', newString: w.text } : { filePath: file, content: w.text } },
            { type: 'permission', requestId: ask, toolId: call, request: { kind: 'edit', tool, summary: `${w.edit ? 'Edit' : 'Write'} ${w.name}`, path: w.name, diff: { path: w.name, before: before || '', after: w.text } } },
            (got) => {
              if (!allowed(got[ask])) return { type: 'toolResult', id: call, content: mapper.DECLINED_ERRORS[0], isError: true };
              t.write(file, w.text);
              return { type: 'toolResult', id: call, content: `${w.edit ? 'Edited' : 'Wrote'} ${w.name}.`, isError: false };
            });
        }
        return [...steps, ...streamText(reply, 12)];
      },
    };
    /* The turn a message gets: what it carried, or the answer PROMPTS has for it; null for the script's next turn. */
    const answer = (text, extra) => {
      const got = received(extra);
      if (got.attachments.length) return [{ type: 'userMessage', text, attachments: got.attachments, messageId: messageId() }, ...streamText(got.lines.join('\n'), 16)];
      if (NOTICE.test(text)) return streamText('Noted.', 12);
      const from = /^\s*Sent by the (?:supervisor|steward) [^\n]* for the user:[ \t]*\r?\n([\s\S]*)$/i.exec(text);
      const peer = from ? null : messageLine.messageFrom(text);
      const body = from ? from[1] : peer ? peer.body : null;
      const asked = body !== null ? (body.trim().split(/\r?\n/).pop() || '').trim() : text.trim();
      const demo = body !== null ? /^Demo: ([\w-]+)$/.exec(asked) : null;
      if (demo && DEMOS[demo[1]]) return DEMOS[demo[1]]();
      const play = playedSteps(asked);
      if (play) return play;
      for (const [re, make] of PROMPTS) {
        const m = re.exec(asked);
        if (m) return make(m, t);
      }
      return body !== null ? streamText('Noted; on it.', 12) : null;
    };
    /* What it still waits for once its turn is over, as OpenCode's engine lists it (src/opencode/index.js pendingNow()):
       its commands in the background and its subagents that run, from the events it gave, its history's first. */
    const commands = new Map();
    const children = new Map();
    const noteWork = (ev) => {
      if (!ev || (ev.type !== 'background' && ev.type !== 'subagent')) return false;
      const [of, key] = ev.type === 'background' ? [commands, String(ev.id)] : [children, String(ev.childId)];
      const label = String(ev.title || (of.get(key) || {}).label || '');
      if (ev.status === 'running') of.set(key, { kind: ev.type === 'background' ? 'command' : 'subagent', label }); else of.delete(key);
      return true;
    };
    for (const ev of saved.events) noteWork(ev);
    const pendingNow = () => [...commands.values(), ...children.values()].map((x) => ({ ...x }));
    /* The listeners other than the record's own (below), which `pending` goes to; sent when the list changed, or always
       (at the end of a turn), as OpenCode's notePending() sends it. */
    const subs = new Set();
    let pendingKey = '';
    const notePending = (always) => {
      const items = pendingNow();
      const key = JSON.stringify(items);
      if (key === pendingKey && always !== true) return;
      pendingKey = key;
      const ev = { type: 'pending', items };
      for (const fn of [...subs]) { try { fn(ev); } catch (_) { /* the others still hear it */ } }
    };
    /* A notice of Agent Tower's is synthetic, as the real backend's mapper marks it (src/opencode/mapper.js). */
    const emitAll = c.emit;
    c.emit = (ev) => {
      const out = emitAll.call(c, ev && ev.type === 'userMessage' && ev.synthetic !== true && isTowerNotice(ev.text) ? { ...ev, synthetic: true } : ev);
      if (noteWork(ev)) notePending();
      else if (ev && ev.type === 'turnEnd') notePending(true);
      return out;
    };
    Object.assign(c, {
      id: saved.id, cwd: saved.cwd, title: saved.title, status: 'idle', waitingTool: '', lastUserAt: saved.lastUserAt, lastReplyAt: saved.lastReplyAt,
      respondPermission: (rid, d) => c.respond(rid, d),
      history: async () => replayed(saved.events),
      reload: async () => replayed(clone((read().sessions[saved.id] || saved).events)),
      checkBackground: () => {},
      runInBackground: (toolId) => { const done = movable.get(String(toolId || '')); if (!done) return 'notFound'; done(true); return 'moved'; },
      getModel: () => model,
      setModel: (m) => {
        model = typeof m === 'string' ? m : m.id;
        const db = read(); if (db.sessions[saved.id]) { db.sessions[saved.id].model = model; write(db); }
        if (DEMO && preferred) { picked.effort = preferred; preferred = ''; c.emit({ type: 'options', options: c.options() }); }
      },
      /* The effort to take with the next model set, as the OpenCode engine takes one (src/opencode/index.js). */
      preferEffort: (v) => { if (DEMO && OPTION_VALUES.effort.values.some((x) => x.value === v)) preferred = v; },
    });
    /* For a test that has the model act by itself: plays the turn PROMPTS has for
       `prompt` without a user message. */
    const own = globalThis.__agentTowerChatFakeOwnTurn || (globalThis.__agentTowerChatFakeOwnTurn = new Map());
    own.set(saved.id, (prompt) => {
      for (const [re, make] of PROMPTS) {
        const m = re.exec(prompt);
        if (m) { c.start(make(m, t)); return true; }
      }
      return false;
    });
    c.on((ev) => {
      const db = read();
      const s = db.sessions[saved.id];
      if (!s) return;
      /* As the event is now: the listeners after this one may change theirs. */
      s.events.push(clone(ev));
      s.lastActiveAt = Date.now();
      if (ev.type === 'turnStart') { c.status = 'working'; s.agent = picked.mode; s.variant = picked.effort === 'default' ? '' : picked.effort; }
      if (ev.type === 'permission') { asking++; c.status = 'waiting'; c.waitingTool = ev.request.tool; c.waitingKind = 'permission'; }
      if (ev.type === 'question') { asking++; c.status = 'waiting'; c.waitingTool = 'question'; c.waitingKind = 'question'; }
      if ((ev.type === 'permissionSettled' || ev.type === 'questionSettled') && --asking <= 0) { c.status = 'working'; c.waitingTool = ''; c.waitingKind = ''; }
      if (ev.type === 'userMessage') {
        s.lastUserAt = c.lastUserAt = ev.at || Date.now();
        if (!s.title) s.title = c.title = String(ev.text).slice(0, 60);
        if (ev.messageId) current = ev.messageId;
      }
      if (ev.type === 'turnEnd') { s.lastReplyAt = c.lastReplyAt = ev.at || Date.now(); c.status = 'idle'; }
      if (ev.type === 'title') s.title = ev.title;
      /* Adds each usage event to the session's totals, as the page's figures do; the session store gives the totals
         to Agent Tower's Account & usage. */
      if (ev.type === 'usage') {
        s.cost = (s.cost || 0) + (Number(ev.costUsd) || 0);
        s.tokensIn = (s.tokensIn || 0) + (Number(ev.input) || 0);
        s.tokensOut = (s.tokensOut || 0) + (Number(ev.output) || 0);
      }
      write(db);
      if (['turnStart', 'turnEnd', 'permission', 'permissionSettled', 'userMessage'].includes(ev.type)) changed(saved.id);
    });
    /* A listener hears `pending` as well; one that comes while no turn runs, such as the conversation host's for one
       opened from the list, hears what is left at once, as OpenCode's on() tells it. */
    const listen = c.on;
    c.on = (listener) => {
      const off = listen.call(c, listener);
      if (typeof listener !== 'function') return off;
      subs.add(listener);
      setImmediate(() => {
        if (!subs.has(listener) || c.disposed || c.busy) return;
        try { listener({ type: 'pending', items: pendingNow() }); } catch (_) { /* its own failure */ }
      });
      return () => { subs.delete(listener); return off(); };
    };
    if (DEMO) {
      Object.assign(c, {
        commands: () => COMMANDS,
        /* As the OpenCode engine's, with its limit of a message's files, images and words together (MAX_MESSAGE_BYTES). */
        attachments: () => ({ images: true, files: true, selection: true, pdf: true, text: true, maxBytes: 7 * 1024 * 1024 }),
        options: () => Object.entries(OPTION_VALUES).map(([id, o]) => ({ id, name: o.name, value: picked[id], values: o.values })),
        /* OpenCode answers a change with the options as they are now. */
        setOption: (id, value) => { if (OPTION_VALUES[id]) { picked[id] = value; c.emit({ type: 'options', options: c.options() }); } },
        /* Implement this plan?, as the OpenCode engine answers it (src/opencode/index.js implementPlan): out of plan mode
           for build, then the message, refused while a turn runs. Each one sent is counted, for the window test. */
        implementPlan: () => {
          if (c.status !== 'idle') return Promise.reject(new Error('Wait for the turn to end before implementing the plan.'));
          if (picked.mode !== 'build') c.setOption('mode', 'build');
          const db = read();
          if (db.sessions[saved.id]) { db.sessions[saved.id].implemented = (db.sessions[saved.id].implemented || 0) + 1; write(db); }
          return c.send('Please implement the plan.');
        },
        /* The conversation's changes, as OpenCode 2 gives them (changesOf). */
        showsChanges: () => true,
        sessionChanges: async () => {
          /* How often the changes were read, for a window test that checks nothing reads them between clicks. */
          const n = globalThis.__agentTowerChatFakeChanges || (globalThis.__agentTowerChatFakeChanges = { count: 0 });
          n.count++;
          return changesOf(read().sessions[saved.id] || saved);
        },
      });
    }
    /* A stop ends a call's wait in the foreground, as it ends any other wait of the turn. */
    const stop = c.abort;
    c.abort = (...a) => { for (const done of [...movable.values()]) done(false); return stop.apply(c, a); };
    const send = c.send;
    let said = 0;
    c.send = (text, extra) => {
      const demo = /^Demo: ([\w-]+)/.exec(String(text));
      if (demo && DEMOS[demo[1]]) c.script(DEMOS[demo[1]]());
      /* "Slowly: <words>" streams them a word every SLOW_MS, for a window test that reloads in the middle of a reply. */
      const slow = /^Slowly: ([\s\S]+)$/.exec(String(text));
      if (slow) {
        const turnId = `slow-${++said}`;
        const words = slow[1].trim().split(/\s+/);
        c.status = 'working';
        c.emit({ type: 'turnStart', turnId });
        c.emit({ type: 'userMessage', text: String(text), messageId: messageId() });
        return new Promise((resolve) => {
          let i = 0;
          const next = () => {
            if (i < words.length) { c.emit({ type: 'text', delta: `${i ? ' ' : ''}${words[i++]}` }); setTimeout(next, SLOW_MS); return; }
            const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
            c.emit(end);
            resolve(end);
          };
          setTimeout(next, SLOW_MS);
        });
      }
      const m = /^Say: ([\s\S]+)$/.exec(String(text));
      if (!m) {
        /* The answer goes with the message, so that messages queued behind a turn each get their own. */
        const steps = !demo && answer(String(text), extra);
        return send.call(c, text, extra, steps || undefined);
      }
      const turnId = `say-${++said}`;
      setTimeout(() => {
        c.emit({ type: 'turnStart', turnId });
        c.emit({ type: 'userMessage', text: String(text), messageId: messageId() });
        for (let i = 0; i < m[1].length; i += 24) c.emit({ type: 'text', delta: m[1].slice(i, i + 24) });
        c.emit({ type: 'turnEnd', turnId, reason: 'endTurn' });
      }, 60);
      return Promise.resolve();
    };
    const dispose = c.dispose;
    c.dispose = () => {
      live.delete(saved.id);
      subs.clear();
      if (inHost) { const db = read(); const s = db.sessions[saved.id]; if (s && s.lingers) { s.heldUntil = Date.now() + HOLD_MS; write(db); } }
      dispose.call(c);
    };
    live.set(saved.id, c);
    return c;
  }

  /* A list row as the real engine's summary() gives it, with createdAt from the session's start, which OpenCode's
     session table records; a session kept from before the fake recorded its start has none. */
  const row = (s) => {
    const c = live.get(s.id);
    const out = { id: s.id, title: s.title, cwd: s.cwd, lastActiveAt: s.lastActiveAt, status: c ? c.status : 'idle', lastUserAt: s.lastUserAt, lastReplyAt: s.lastReplyAt, open: !!c,
      ...(s.createdAt ? { createdAt: s.createdAt } : {}) };
    if (c && c.status === 'waiting') out.waitingFor = c.waitingKind === 'question' ? { kind: 'question', tool: '' } : { kind: 'permission', tool: c.waitingTool };
    return out;
  };
  const session = (id) => {
    const db = read();
    const s = db.sessions[id];
    if (!s) throw new Error(`no session ${id}`);
    return { db, s };
  };

  return {
    /* Reports an OpenCode 2, so the extension does not say the work plan needs a newer one; at the path the settings name,
       as OpenCode is found, else at one of its own. */
    detect: () => ({ path: binaryPath || '/fake/opencode', version: { major: 2, minor: 0, patch: 0, text: '2.0.0-fake' }, line: 2 }),
    listSessions: async () => Object.values(read().sessions).filter((s) => !s.parent).map(row).sort((a, b) => b.lastActiveAt - a.lastActiveAt),
    isChild: (id) => !!(read().sessions[id] || {}).parent,
    /* In a window: where a session the conversation host's program still holds is open, else ''. */
    runningElsewhere: (id) => (!inHost && Number((read().sessions[id] || {}).heldUntil) > Date.now() ? HOST_PLACE : ''),
    onDidChangeSessions(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    /* `temporary` and `engine` are kept in the record, for checks of what the window asked for. */
    async createSession(cwd, { model, effort, temporary, engine } = {}) {
      const db = read();
      const now = Date.now();
      const s = { id: `ses_${crypto.randomBytes(8).toString('hex')}`, title: '', cwd, createdAt: now, lastActiveAt: now, lastUserAt: 0, lastReplyAt: 0, model: model || MODELS[0].id, events: [] };
      if (DEMO && typeof effort === 'string' && effort !== 'default' && OPTION_VALUES.effort.values.some((v) => v.value === effort)) s.variant = effort;
      if (temporary === true) s.temporary = true;
      if (typeof engine === 'string' && engine) s.engine = engine;
      db.sessions[s.id] = s;
      write(db);
      changed(s.id);
      return handle(clone(s));
    },
    async openSession(id) {
      if (live.has(id)) return live.get(id);
      const saved = read().sessions[id];
      if (!saved) throw new Error(`no session ${id}`);
      /* A record a check wrote with `notKept` fails as Codex fails to open a conversation it never kept. */
      if (saved.notKept) {
        throw Object.assign(new Error('the program never kept this conversation'), { code: 'notKept', engine: 'opencode', temporary: saved.notKept.temporary === true });
      }
      return handle(clone(saved));
    },
    canRename: () => true,
    async renameSession(id, title) {
      const db = read();
      if (!db.sessions[id]) throw new Error(`no session ${id}`);
      db.sessions[id].title = String(title);
      write(db);
      const c = live.get(id);
      if (c) { c.title = String(title); c.emit({ type: 'title', title: String(title) }); }
      changed(id);
    },
    canFork: () => true,
    async forkSession(id) {
      const db = read();
      const from = db.sessions[id];
      if (!from) throw new Error(`no session ${id}`);
      const now = Date.now();
      /* Like OpenCode 2, a fork copies the messages and starts with no turn, cost or tokens of its own. */
      const s = { ...clone(from), id: `ses_${crypto.randomBytes(8).toString('hex')}`, title: from.title ? `${from.title} (fork)` : '', createdAt: now, lastActiveAt: now,
        lastUserAt: 0, lastReplyAt: 0, cost: 0, tokensIn: 0, tokensOut: 0, viewed: 0, archived: 0, forkOf: id };
      db.sessions[s.id] = s;
      write(db);
      changed(s.id);
      return { id: s.id, cwd: s.cwd };
    },
    canRewind: () => DEMO,
    /* Restores each file that the turns from `messageId` onward wrote to its state before the first of them, and keeps
       what they left, for rewindClear; with `files: false` it leaves the files and lists none, as OpenCode does then.
       Either way it first puts back what a staging before it restored, as OpenCode's does. */
    async rewindStage(id, messageId, { files: withFiles = true } = {}) {
      const { db, s } = session(id);
      const order = s.events.filter((e) => e.type === 'userMessage' && e.messageId).map((e) => e.messageId);
      const at = order.indexOf(messageId);
      if (at < 0) throw new Error(`no message ${messageId} in ${id}`);
      called(s, withFiles === false ? 'keep' : 'stage');
      if (s.staged) for (const [file, text] of Object.entries(s.staged.left || {})) putBack(file, text);
      if (withFiles === false) {
        s.staged = { messageId, left: {} };
        write(db);
        return { messageId, tracked: false, files: [] };
      }
      const later = new Set(order.slice(at));
      const first = new Map();
      for (const w of s.writes || []) if (later.has(w.msg) && !first.has(w.file)) first.set(w.file, w.before);
      const left = {};
      const files = [];
      for (const [file, before] of first) {
        const now = readText(file);
        left[file] = now;
        putBack(file, before);
        files.push({ file: path.relative(s.cwd, file), status: before === null ? 'deleted' : now === null ? 'added' : 'modified', additions: lineCount(before), deletions: lineCount(now) });
      }
      s.staged = { messageId, left };
      write(db);
      return { messageId, tracked: true, files };
    },
    /* The files rewindStage would put back, listed as OpenCode's export gives them: each one the turns from
       `messageId` onward wrote, once, without their lines; nothing is written. */
    async rewindFiles(id, messageId) {
      const { db, s } = session(id);
      const order = s.events.filter((e) => e.type === 'userMessage' && e.messageId).map((e) => e.messageId);
      const at = order.indexOf(messageId);
      if (at < 0) throw new Error(`no message ${messageId} in ${id}`);
      called(s, 'files');
      write(db);
      const later = new Set(order.slice(at));
      const files = [];
      for (const w of s.writes || []) if (later.has(w.msg) && !files.includes(w.file)) files.push(w.file);
      return { messageId, tracked: true, files: files.map((f) => ({ file: path.relative(s.cwd, f) })) };
    },
    async rewindClear(id) {
      const { db, s } = session(id);
      called(s, 'clear');
      write(db);
      if (!s.staged) return;
      for (const [file, text] of Object.entries(s.staged.left)) putBack(file, text);
      delete s.staged;
      write(db);
    },
    /* Drops the message rewindStage named, with its turn and everything after it. */
    async rewindCommit(id) {
      const { db, s } = session(id);
      if (!s.staged) throw new Error(`nothing staged for ${id}`);
      called(s, 'commit');
      const at = s.events.findIndex((e) => e.type === 'userMessage' && e.messageId === s.staged.messageId);
      let from = at;
      for (let i = at; i >= 0; i--) if (s.events[i].type === 'turnStart') { from = i; break; }
      const gone = new Set(s.events.slice(from).filter((e) => e.type === 'userMessage').map((e) => e.messageId));
      s.events = s.events.slice(0, from);
      s.writes = (s.writes || []).filter((w) => !gone.has(w.msg));
      delete s.staged;
      write(db);
      changed(id);
    },
    async userMessages(id) {
      return session(id).s.events.filter((e) => e.type === 'userMessage' && e.messageId).map((e) => ({ id: e.messageId, text: String(e.text || ''), at: e.at || 0 }));
    },
    /* In place of the calls above when it plays an engine with more choices. */
    ...(REWIND_MODES.length ? choosingRewind() : {}),
    info: () => ({ path: '/fake/opencode', version: { major: 2, minor: 0, patch: 0, text: '2.0.0-fake' }, pid: process.pid, agent: { name: 'fake' } }),
    dataPaths: async () => ({ db: file }),
    mcpList: async () => 'No MCP servers configured (the fake backend has none)',
    /* OpenCode 2's saved data (src/opencode/index.js savedData) from fake-saved.json in the chat pages' folder, which a
       window test writes: { project, rules, servers, skills }. A rule removed and a server added are written back, a
       server to `servers` with the file `opencode mcp add` would write; instructions are read from the folders as the
       real backend reads them. */
    savedData: async (op, args = {}) => {
      const fileOf = path.join(chatHome(), 'fake-saved.json');
      let d = {};
      try { d = JSON.parse(fs.readFileSync(fileOf, 'utf8')); } catch (_) { d = {}; }
      const save = () => fs.writeFileSync(fileOf, JSON.stringify(d, null, 2));
      const saved = require(path.join(__dirname, '..', '..', 'src', 'opencode', 'saved-data.js'));
      const cwd = String((args && args.cwd) || '');
      const configDir = path.join(chatHome(), 'fake-opencode-config');
      if (op === 'instructions') return saved.instructionFiles({ cwd, configDir });
      if (op === 'permissions') return { project: d.project || (cwd ? { id: 'fake-project', directory: cwd } : null), rules: d.rules || [] };
      if (op === 'removePermission') { d.rules = (d.rules || []).filter((r) => r.id !== args.id); save(); return true; }
      if (op === 'mcpServers') return { servers: d.servers || [], project: cwd ? saved.configFileIn(cwd) : '', global: saved.configFileIn(configDir) };
      if (op === 'addMcpServer') {
        saved.mcpAddArgs(args);
        const file = args.global ? saved.configFileIn(configDir) : saved.configFileIn(cwd);
        const server = args.url ? { type: 'remote', url: args.url, disabled: false } : { type: 'local', command: args.command, disabled: false };
        d.servers = (d.servers || []).filter((x) => x.name !== args.name).concat([{ name: args.name, ...server, file }]);
        save();
        return { file };
      }
      if (op === 'skills') return { started: true, skills: d.skills || [] };
      throw new Error(`the fake backend has no ${op}`);
    },
    /* The credentials a window test wrote to fake-credentials.json in the chat pages' folder, in the shape of the real
       backend's credentials(); none until it writes one. */
    credentials: async () => {
      try { return JSON.parse(fs.readFileSync(path.join(chatHome(), 'fake-credentials.json'), 'utf8')); } catch (_) { return []; }
    },
    async deleteSession(id) { const c = live.get(id); if (c) c.dispose(); const db = read(); delete db.sessions[id]; write(db); changed(id); },
    /* The session list's records, as OpenCode 2's /api session.list rows (src/opencode/session-index.js). A
       session's turn counts as busy from its last message until its reply; `viewed` is the reply the list was told was
       seen. */
    sessionStore: () => ({
      rows: async () => Object.values(read().sessions).map((s) => {
        const busy = s.lastUserAt || 0;
        const idle = s.lastReplyAt || 0;
        return { id: s.id, title: s.title || undefined, parentID: s.parent || undefined, fork: s.forkOf ? { sessionID: s.forkOf } : undefined, location: { directory: s.cwd },
          time: { created: s.createdAt || s.lastActiveAt || 0, updated: s.lastActiveAt || 0, ...(busy ? { busy } : {}), ...(idle ? { idle } : {}),
            ...(s.viewed ? { viewed: s.viewed } : {}), ...(s.archived ? { archived: s.archived } : {}) },
          cost: s.cost || 0, tokens: { input: s.tokensIn || 0, output: s.tokensOut || 0, reasoning: 0, cache: { read: 0, write: 0 } },
          model: s.model ? { id: String(s.model).split('/').slice(1).join('/'), providerID: String(s.model).split('/')[0] } : undefined };
      }),
      view: async (id, idle) => { const db = read(); if (db.sessions[id]) { db.sessions[id].viewed = idle; write(db); } },
      stats: async (from) => ({ cost: Object.values(read().sessions).filter((s) => (s.lastReplyAt || 0) >= from).reduce((n, s) => n + (s.cost || 0), 0) }),
    }),
    listModels: () => MODELS,
    defaultModel: () => MODELS[0],
    bedrockStatus: () => ({ state: 'notListed', models: 0, opencodeMajor: 1, help: 'The fake backend has no Bedrock.' }),
    restart: async (o) => {
      if (o && typeof o.binaryPath === 'string') binaryPath = o.binaryPath;
      if (o && o.env && typeof o.env === 'object') { releaseFile = releaseOf(o.env); envNow = envKey(o.env); }
      /* Back to the environment it runs with: nothing waits. */
      if (envNow === startedWith) { if (restartWaits) { clearInterval(restartWaits); restartWaits = null; tellRestart(); } return; }
      if (!turnsRun()) { restarted(); return; }
      if (restartWaits) return;
      restartWaits = setInterval(() => { if (!turnsRun()) restarted(); }, RESTART_POLL_MS);
      if (typeof restartWaits.unref === 'function') restartWaits.unref();
      tellRestart();
    },
    restartState: () => ({ pending: !!restartWaits }),
    onDidChangeRestart: (fn) => { restartHeard.add(fn); return { dispose: () => restartHeard.delete(fn) }; },
    restartNow: async () => {
      if (!restartWaits) return false;
      for (const c of [...live.values()]) if (c.status && c.status !== 'idle' && typeof c.abort === 'function') c.abort();
      restarted();
      return true;
    },
    remoteCalls: ['restartNow'],
    async dispose() { if (restartWaits) clearInterval(restartWaits); for (const c of [...live.values()]) c.dispose(); listeners.clear(); restartHeard.clear(); },
  };
}

/* Its conversations send `pending` as OpenCode's do (src/engines/contract.js reportsPending), so the conversation host
   closes one that is idle as it closes a real one. */
const REPORTS_PENDING = true;

module.exports = { createOpenCode, REPORTS_PENDING, MODELS, PROMPTS, pngColour, received, playedSteps };
