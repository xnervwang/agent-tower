// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fake backend of the window tests, with AGENT_TOWER_CHAT_FAKE_DEMO=1 as test/vscode/chat/run.js starts it: what it
 * answers the prompts run.js sends, what it says a message carried, and rewinding the files a turn wrote.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-backend-test-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
const { createOpenCode, pngColour, received, playedSteps } = require('../../../chat/test/vscode/fake-backend');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

/* A PNG of one colour whose rows use PNG filter `filter`; Sub and the others leave the first pixel as it is. */
function png(r, g, b, { filter = 0, alpha = false } = {}) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, sum]);
  };
  const size = 4, px = alpha ? [r, g, b, 255] : [r, g, b];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  /* Sub stores each byte less the one a pixel before it: the first pixel whole, then zeros. */
  const row = filter === 1 ? [1, ...px, ...Array(px.length * (size - 1)).fill(0)] : [0, ...Array.from({ length: size }, () => px).flat()];
  const raw = Buffer.from(Array.from({ length: size }, () => row).flat());
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
};
const folder = () => {
  const d = fs.mkdtempSync(path.join(HOME, 'ws-'));
  fs.writeFileSync(path.join(d, 'notes.txt'), 'Some notes.\n');
  return d;
};
const texts = (c) => c.events.filter((e) => e.type === 'text').map((e) => e.delta).join('');
const db = () => JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8'));
/* `fn()` with the chat pages' folder at a new folder of its own, which the backends it makes keep their sessions in,
   away from the timers the other tests leave; resolves to what `fn(home)` resolves to. */
async function apart(fn) {
  const home = fs.mkdtempSync(path.join(HOME, 'apart-'));
  process.env.AGENT_TOWER_CHAT_HOME = home;
  try { return await fn(home); } finally { process.env.AGENT_TOWER_CHAT_HOME = HOME; }
}

test('a turn stopped by closing its window is ended in the history a new window loads, as OpenCode\'s history does', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  await c.send('Run the command `echo held` with the shell tool, then reply with only the word held.');
  assert.ok(await until(() => c.events.some((e) => e.type === 'permission')), 'the turn waits on its request');
  c.abort();
  c.dispose();
  await new Promise((r) => setTimeout(r, 200));
  const again = await createOpenCode().openSession(c.id);
  const history = await again.history();
  assert.deepEqual(history.filter((e) => e.type === 'turnStart' || e.type === 'turnEnd').map((e) => e.type), ['turnStart', 'turnEnd']);
  assert.equal(history[history.length - 1].type, 'turnEnd');
  again.dispose();
  await oc.dispose();
});

test('names the colour of a PNG\'s first pixel, whatever filter its rows use', () => {
  assert.equal(pngColour(png(30, 80, 230)), 'blue');
  assert.equal(pngColour(png(220, 40, 40, { filter: 1 })), 'red');
  assert.equal(pngColour(png(40, 200, 60, { alpha: true })), 'green');
  assert.equal(pngColour(png(250, 250, 250)), 'white');
  assert.equal(pngColour(Buffer.from('not a png')), '');
});

test('replies with what a message carried and shows the attachments on it, as the real backend does', () => {
  const d = folder();
  const got = received({ images: [{ mediaType: 'image/png', data: png(30, 80, 230).toString('base64'), name: 'square.png' }],
    files: [{ path: path.join(d, 'notes.txt'), name: 'notes.txt' }, { path: path.join(d, 'c.txt'), name: 'c.txt', text: 'The colour is MAGENTA.', startLine: 2, endLine: 2 }] });
  assert.deepEqual(got.attachments.map((a) => [a.kind, a.name]), [['image', 'square.png'], ['file', 'notes.txt'], ['selection', 'c.txt:2']]);
  assert.match(got.lines.join('\n'), /square\.png \(image\/png\) is a blue image/);
  assert.match(got.lines.join('\n'), /notes\.txt reads: Some notes\./);
  assert.match(got.lines.join('\n'), /The selection c\.txt:2 reads: The colour is MAGENTA\./);
  const docs = received({ documents: [{ kind: 'pdf', name: 'r.pdf', data: Buffer.from('%PDF-1.4').toString('base64') },
    { kind: 'text', name: 'NOTES', data: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Plain notes.', 'utf16le')]).toString('base64') }] });
  assert.deepEqual(docs.attachments, [{ kind: 'document', name: 'r.pdf', mediaType: 'application/pdf', size: 8 }, { kind: 'document', name: 'NOTES', mediaType: 'text/plain', size: 26 }]);
  assert.deepEqual(docs.lines, ['r.pdf is a PDF of 8 bytes.', 'NOTES reads: Plain notes.'], 'a PDF by its size, a text file by its words, read by its byte order mark');
});

test('a picture sent behind a running turn is held with its data, as the real backend holds one, and goes with the message its turn takes up', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  const data = png(30, 80, 230).toString('base64');
  await c.send('Wait 1 seconds, then reply with only the word first.');
  await c.send('what colours are in this picture', { images: [{ mediaType: 'image/png', data, name: 'image.png' }] });
  const picture = { kind: 'image', name: 'image.png', mediaType: 'image/png', data };
  const held = c.events.find((e) => e.type === 'userMessage' && e.held === true);
  assert.ok(held, 'the message is held behind the turn');
  assert.deepEqual(held.attachments, [picture], 'the held message names its picture with the picture\'s data');
  assert.deepEqual(c.queued(), [{ messageId: held.messageId, text: 'what colours are in this picture', attachments: [picture] }]);
  const taken = await until(() => c.events.find((e) => e.type === 'userMessage' && !e.held && e.messageId === held.messageId));
  assert.ok(taken, 'its turn gives the message again under the id it was held by');
  assert.deepEqual(taken.attachments, [picture], 'with the picture and its data');
  c.dispose();
  await oc.dispose();
});

test('a turn writes files once allowed; rewinding stages the earlier contents, Cancel puts back what the turn wrote, and Rewind drops the turn', async () => {
  const oc = createOpenCode();
  const d = folder();
  const c = await oc.createSession(d);
  await c.send('Say: first');
  await until(() => c.events.some((e) => e.type === 'turnEnd'));
  const ask = 'Use the write tool to create a file named rewind-me.txt containing exactly v1, then use the edit tool to change notes.txt so that it contains exactly: Changed notes. Then reply with only the word done.';
  await c.send(ask);
  for (let i = 0; i < 2; i++) {
    const p = await until(() => c.events.filter((e) => e.type === 'permission')[i]);
    assert.ok(p && p.request.diff, 'each change comes as a permission request with a diff');
    c.respondPermission(p.requestId, 'allowOnce');
  }
  await c.idle();
  assert.equal(fs.readFileSync(path.join(d, 'rewind-me.txt'), 'utf8'), 'v1');
  assert.equal(fs.readFileSync(path.join(d, 'notes.txt'), 'utf8'), 'Changed notes.');
  assert.match(texts(c), /done$/);
  const users = await oc.userMessages(c.id);
  assert.deepEqual(users.map((u) => u.text), ['Say: first', ask]);
  const staged = await oc.rewindStage(c.id, users[1].id);
  assert.deepEqual(staged.files.map((f) => [f.file, f.status]), [['rewind-me.txt', 'deleted'], ['notes.txt', 'modified']]);
  assert.equal(fs.existsSync(path.join(d, 'rewind-me.txt')), false);
  assert.equal(fs.readFileSync(path.join(d, 'notes.txt'), 'utf8'), 'Some notes.\n');
  await oc.rewindClear(c.id);
  assert.equal(fs.readFileSync(path.join(d, 'rewind-me.txt'), 'utf8'), 'v1', 'Cancel restores the files as the turn left them');
  await oc.rewindStage(c.id, users[1].id);
  await oc.rewindCommit(c.id);
  assert.deepEqual((await oc.userMessages(c.id)).map((u) => u.text), ['Say: first']);
  assert.equal((await c.reload()).some((e) => e.type === 'toolCall'), false, 'the rewound turn is gone from the history');
  assert.equal(fs.existsSync(path.join(d, 'rewind-me.txt')), false);
  await oc.dispose();
});

test('a staging with files false leaves the files, and puts back what the staging before it restored, as OpenCode\'s does; committed, it drops the turn and keeps the files', async () => {
  const oc = createOpenCode();
  const d = folder();
  const c = await oc.createSession(d);
  await c.send('Say: first');
  await until(() => c.events.some((e) => e.type === 'turnEnd'));
  await c.send('Use the write tool to create a file named rewind-me.txt containing exactly v1, then use the edit tool to change notes.txt so that it contains exactly: Changed notes. Then reply with only the word done.');
  for (let i = 0; i < 2; i++) c.respondPermission((await until(() => c.events.filter((e) => e.type === 'permission')[i])).requestId, 'allowOnce');
  await c.idle();
  const users = await oc.userMessages(c.id);
  const asTheTurnLeftThem = () => [fs.readFileSync(path.join(d, 'rewind-me.txt'), 'utf8'), fs.readFileSync(path.join(d, 'notes.txt'), 'utf8')];
  assert.deepEqual(await oc.rewindStage(c.id, users[1].id, { files: false }), { messageId: users[1].id, tracked: false, files: [] });
  assert.deepEqual(asTheTurnLeftThem(), ['v1', 'Changed notes.'], 'nothing put back');
  assert.equal((await oc.rewindStage(c.id, users[1].id)).files.length, 2);
  assert.equal(fs.existsSync(path.join(d, 'rewind-me.txt')), false, 'without files false the files go back');
  await oc.rewindStage(c.id, users[1].id, { files: false });
  assert.deepEqual(asTheTurnLeftThem(), ['v1', 'Changed notes.'], 'staging again with files false puts back what that staging restored');
  await oc.rewindCommit(c.id);
  assert.deepEqual((await oc.userMessages(c.id)).map((u) => u.text), ['Say: first']);
  assert.deepEqual(asTheTurnLeftThem(), ['v1', 'Changed notes.'], 'the turn is gone and the files are as it left them');
  await oc.dispose();
});

test('the files a rewind would put back are listed without touching them, as OpenCode\'s export gives them; each rewind call is kept in the session', async () => {
  const oc = createOpenCode();
  const d = folder();
  const c = await oc.createSession(d);
  await c.send('Say: first');
  await until(() => c.events.some((e) => e.type === 'turnEnd'));
  await c.send('Use the write tool to create a file named rewind-me.txt containing exactly v1, then use the edit tool to change notes.txt so that it contains exactly: Changed notes. Then reply with only the word done.');
  for (let i = 0; i < 2; i++) c.respondPermission((await until(() => c.events.filter((e) => e.type === 'permission')[i])).requestId, 'allowOnce');
  await c.idle();
  const users = await oc.userMessages(c.id);
  const stamp = () => ['rewind-me.txt', 'notes.txt'].map((f) => fs.statSync(path.join(d, f)).mtimeMs);
  const before = stamp();
  assert.deepEqual(await oc.rewindFiles(c.id, users[1].id), { messageId: users[1].id, tracked: true, files: [{ file: 'rewind-me.txt' }, { file: 'notes.txt' }] });
  assert.deepEqual([fs.readFileSync(path.join(d, 'rewind-me.txt'), 'utf8'), stamp()], ['v1', before], 'the files are not written');
  assert.deepEqual((await oc.rewindFiles(c.id, users[0].id)).files.map((f) => f.file), ['rewind-me.txt', 'notes.txt'], 'from an earlier message too');
  await oc.rewindStage(c.id, users[1].id);
  assert.equal(fs.existsSync(path.join(d, 'rewind-me.txt')), false, 'a staging with the files does put them back');
  await oc.rewindClear(c.id);
  assert.deepEqual(db().sessions[c.id].rewindCalls, ['files', 'files', 'stage', 'clear']);
  await oc.dispose();
});

test('a subagent\'s session stays out of the list; it asks for a permission, and the agent starts a turn of its own that ends after the subagent has finished', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  await c.send('Use the subagent tool to start one subagent whose task is: use the shell tool to run the command sleep 8, then reply finished. After launching it, end your response at once without waiting.');
  const sub = await until(() => c.events.find((e) => e.type === 'subagent'));
  assert.equal(oc.isChild(sub.childId), true);
  assert.equal((await oc.listSessions()).some((s) => s.id === sub.childId), false);
  assert.equal(db().sessions[sub.childId].parent, c.id);
  const ask = await until(() => c.events.find((e) => e.type === 'permission'), 10000);
  assert.equal(ask.subagent.childId, sub.childId, 'the request comes from the subagent');
  const own = c.events.filter((e) => e.type === 'turnStart').pop();
  assert.equal(own.unsolicited, true);
  c.respondPermission(ask.requestId, 'allowOnce');
  await until(() => c.events.some((e) => e.type === 'subagent' && e.status === 'done'), 10000);
  await c.idle();
  assert.match(texts(c), /The subagent has finished\.$/);
  await oc.dispose();
});

test("a turn's usage adds up in the cost and tokens of the session store", async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  await c.send('Demo: conversation');
  await c.idle();
  const row = (await oc.sessionStore().rows()).find((r) => r.id === c.id);
  assert.ok(row.cost > 0.018 && row.cost < 0.019, String(row.cost));
  assert.deepEqual([row.tokens.input, row.tokens.output], [5200, 160]);
  await oc.dispose();
});

test('the mode and effort picked show in the turns: Plan writes nothing, Low goes on turnStart and in the record', async () => {
  const oc = createOpenCode();
  const d = folder();
  const c = await oc.createSession(d);
  c.setOption('mode', 'plan');
  await c.send('Use the write tool to create a file named plan-test.txt containing the word hi. Then tell me in one line whether you could.');
  await c.idle();
  assert.equal(fs.existsSync(path.join(d, 'plan-test.txt')), false);
  assert.equal(db().sessions[c.id].agent, 'plan');
  c.setOption('mode', 'build');
  c.setOption('effort', 'low');
  await c.send('Reply with only the word four.');
  await c.idle();
  assert.equal(c.events.filter((e) => e.type === 'turnStart').pop().effort, 'low');
  assert.deepEqual([db().sessions[c.id].agent, db().sessions[c.id].variant], ['build', 'low']);
  assert.match(texts(c), /four$/);
  await oc.dispose();
});

test('the question prompt shows a form and replies with the choice', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  await c.send('Use the question tool to ask me whether I prefer red or blue (two options). Then reply with only the colour I chose.');
  const q = await until(() => c.events.find((e) => e.type === 'question'));
  assert.deepEqual(q.schema.properties.q0.oneOf.map((o) => o.title), ['Red', 'Blue'], "OpenCode's form for its question tool");
  assert.equal(c.waitingKind, 'question');
  c.respondQuestion(q.requestId, { action: 'accept', content: { q0: 'Blue' } });
  await c.idle();
  assert.match(texts(c), /Blue$/);
  await oc.dispose();
});

test('a new window gets answered and dismissed questions back from their calls, settled, as OpenCode replays them', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  const ask = async (answer) => {
    const from = c.events.length;
    await c.send('Use the question tool to ask me whether I prefer red or blue (two options). Then reply with only the colour I chose.');
    const q = await until(() => c.events.slice(from).find((e) => e.type === 'question'));
    c.respondQuestion(q.requestId, answer);
    await c.idle();
  };
  await ask({ action: 'accept', content: { q0: 'Blue' } });
  await ask({ action: 'cancel' });
  c.dispose();
  const again = await createOpenCode().openSession(c.id);
  const history = await again.history();
  const calls = history.filter((e) => e.type === 'toolCall' && e.name === 'question').map((e) => e.id);
  const asked = history.filter((e) => e.type === 'question');
  assert.deepEqual(asked.map((e) => [e.toolId, e.settled, e.answer]), [[calls[0], 'accept', { q0: 'Blue' }], [calls[1], 'cancel', undefined]]);
  for (const e of asked) {
    const i = history.indexOf(e);
    assert.deepEqual([history[i - 1].type, history[i + 1].type, history[i + 1].id], ['toolCall', 'toolResult', e.toolId], 'between the call and its result');
  }
  assert.ok(!history.some((e) => e.type === 'questionSettled'), 'nothing to answer');
  again.dispose();
  await oc.dispose();
});

test('a turn the model begins by itself calls supervise_manage and supervise_peek with the parameters from its prompt, and each call gets the plugin script\'s answer', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  const own = globalThis.__agentTowerChatFakeOwnTurn.get(c.id);
  const asked = [['Use the supervise_manage tool to drop codex:th-1.', 'supervise_manage', { op: 'drop', key: 'codex:th-1' }],
    ['Use the supervise_manage tool to turn all on.', 'supervise_manage', { op: 'all', value: 'on' }],
    ['Use the supervise_peek tool to read claude-code:0199d000-1111-4222-8333-444455556666.', 'supervise_peek', { key: 'claude-code:0199d000-1111-4222-8333-444455556666' }]];
  for (const [prompt, name, input] of asked) {
    const from = c.events.length;
    assert.equal(own(prompt), true, prompt);
    const result = await until(() => c.events.slice(from).find((e) => e.type === 'toolResult'), 15000);
    await c.idle();
    const call = c.events.slice(from).find((e) => e.type === 'toolCall');
    assert.deepEqual([call.name, call.input], [name, input]);
    /* No plugin is installed under this HOME, so the script cannot run and its answer is an error. */
    assert.match(String(result.content), /^Not done: /);
    assert.equal(result.isError, true);
  }
  assert.equal(own('Use the supervise_manage tool to rename codex:th-1.'), false);
  await oc.dispose();
});

test('"Play: <steps>" plays the JSON list of steps a window test made, its permission request waiting for the answer', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  const steps = [{ type: 'toolCall', id: 'pl-1', name: 'read', input: { filePath: '/w/a.txt', limit: 5 }, replyId: 'msg_pl_a' },
    { type: 'toolResult', id: 'pl-1', content: '1\talpha', isError: false },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.01 },
    { type: 'toolCall', id: 'pl-2', name: 'edit', input: { filePath: '/w/b.txt', oldString: 'x', newString: 'y' } },
    { type: 'permission', requestId: 'pl-ask', toolId: 'pl-2', request: { kind: 'edit', tool: 'edit', summary: 'Edit b.txt', path: 'b.txt', diff: { path: 'b.txt', before: 'x\n', after: 'y\n' } } },
    { type: 'toolResult', id: 'pl-2', content: 'Edit applied successfully.', isError: false },
    { type: 'text', delta: 'Played.' }];
  await c.send(`Play: ${JSON.stringify(steps)}`);
  const asked = await until(() => c.events.find((e) => e.type === 'permission'));
  assert.equal(asked.requestId, 'pl-ask');
  assert.equal(c.events.some((e) => e.type === 'toolResult' && e.id === 'pl-2'), false, 'the turn waits for the answer');
  c.respondPermission('pl-ask', 'allowOnce');
  await c.idle();
  const played = c.events.filter((e) => !['turnStart', 'userMessage', 'turnEnd', 'permissionSettled'].includes(e.type)).map(({ at, turnId, ...e }) => e);
  assert.deepEqual(played, steps);
  assert.equal(texts(c), 'Played.');
  assert.deepEqual(playedSteps('Read the notes.\nPlay: [{"type": "text", "delta": "x"}]'), [{ type: 'text', delta: 'x' }], 'words on the lines before it');
  for (const text of ['Play: [1, 2]', 'Play: []', 'Play: [{"type": "text", "delta": "x"}', 'Play: {"type": "text"}', 'Say: Play: []', 'Play: [{"type": "text"}]\nmore']) assert.equal(playedSteps(text), null, text);
  await oc.dispose();
});

test('a message from another conversation whose last line is "Demo: <name>" gets that demo turn', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  await c.send('Message from "Release work" (claude-code:fa4efa4e-1111-4000-8000-000000000001), not from the user:\nThe release notes have a plan.\nDemo: page-long');
  await c.idle();
  assert.match(texts(c), /^Step 1 of the plan: [\s\S]*\n\nStep 40 of the plan: [^\n]*$/);
  assert.deepEqual(c.events.filter((e) => e.type === 'toolCall' || e.type === 'permission'), []);
  await oc.dispose();
});

test('with AGENT_TOWER_CHAT_FAKE_PLAIN=1 a new session has no demo turn, so an unmatched message gets one short reply', async () => {
  process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
  try {
    const oc = createOpenCode();
    const c = await oc.createSession(folder());
    await c.send('Typed by the user directly: look at the slow test as well.');
    await c.idle();
    assert.deepEqual(c.events.filter((e) => e.type === 'toolCall' || e.type === 'permission'), []);
    assert.equal(c.events.filter((e) => e.type === 'turnEnd').length, 1);
    assert.ok(texts(c).length > 0);
    await oc.dispose();
  } finally {
    delete process.env.AGENT_TOWER_CHAT_FAKE_PLAIN;
  }
});

test('a message shows a text an editor command attached under its whole name and a file under its last part, as the real backend names them, and a Pasted text with its words', () => {
  const b64 = (s) => Buffer.from(s).toString('base64');
  const got = received({ documents: [{ kind: 'text', name: 'Problem: expected a/b here', context: 'editor', data: b64('Error at x.js:1:1\nexpected a/b here') },
    { kind: 'text', name: 'logs/run.txt', data: b64('ran') }, { kind: 'text', name: 'Pasted text', pasted: true, data: b64('Line one.\nLine two.') }] });
  assert.deepEqual(got.attachments.map((a) => a.name), ['Problem: expected a/b here', 'run.txt', 'Pasted text']);
  assert.equal(got.attachments[2].text, 'Line one.\nLine two.', 'the Pasted text carries its words');
  assert.ok(!('text' in got.attachments[0]) && !('text' in got.attachments[1]), 'other texts do not');
  assert.match(got.lines.join('\n'), /^Pasted text reads: Line one\./m);
});

test('the page demos play background commands that end each way, replies that name themselves, thinking rows and a subagent with no steps', async () => {
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  await c.send('Demo: page-bg-ends');
  await c.idle();
  const ends = c.events.filter((e) => e.type === 'background');
  assert.deepEqual(ends.filter((e) => e.status === 'done').map((e) => [e.id, e.outcome]), [['pb-2', 'failed'], ['pb-3', 'stopped'], ['pb-4', 'completed']]);
  assert.deepEqual(ends.filter((e) => e.status === 'running').map((e) => e.id), ['pb-1', 'pb-2', 'pb-3', 'pb-4']);
  await c.send('Demo: page-bg-last');
  await c.idle();
  const last = c.events.filter((e) => e.type === 'background' && e.status === 'done').pop();
  assert.deepEqual([last.id, last.kind, last.outcome], ['pb-1', 'shell', 'completed']);
  const from = c.events.length;
  await c.send('Demo: page-remarks');
  await c.idle();
  const parts = c.events.slice(from).filter((e) => e.type === 'text' || e.type === 'toolCall');
  assert.deepEqual([...new Set(parts.map((e) => `${e.type}:${e.replyId}`))], ['text:msg_pr_a', 'toolCall:msg_pr_a', 'text:msg_pr_b', 'toolCall:msg_pr_c', 'text:msg_pr_d']);
  const at = c.events.length;
  await c.send('Demo: page-think-rows');
  await c.idle();
  assert.deepEqual([...new Set(c.events.slice(at).filter((e) => ['text', 'reasoning', 'toolCall'].includes(e.type)).map((e) => `${e.type}:${e.replyId}`))],
    ['text:msg_pt_a', 'reasoning:msg_pt_b', 'toolCall:msg_pt_b', 'reasoning:msg_pt_c', 'text:msg_pt_c']);
  await c.send('Demo: page-sub-empty');
  await c.idle();
  const sub = c.events.filter((e) => e.type === 'subagent' && e.childId === 'ses_demo_empty');
  assert.deepEqual(sub.map((e) => [e.status, !!e.event, e.summary || '']), [['running', false, ''], ['done', false, 'notes.txt has one line.']]);
  await oc.dispose();
});

/* "Wait <n> seconds, then reply with only the word <w>." with AGENT_TOWER_CHAT_FAKE_RELEASE in the environment OpenCode
   starts with (agentTower.chat.opencode.environment): a window test ends the wait by changing that file. */
const RELEASE = 'AGENT_TOWER_CHAT_FAKE_RELEASE';
const turnEnds = (c, from = 0) => c.events.slice(from).filter((e) => e.type === 'turnEnd');

test('with AGENT_TOWER_CHAT_FAKE_RELEASE in its environment, a "Wait <n> seconds" turn ends once that file changes, long before n seconds, and replies with the word', async () => {
  const file = path.join(HOME, 'release-change');
  const oc = createOpenCode({ env: { [RELEASE]: file } });
  const c = await oc.createSession(folder());
  try {
    const sent = Date.now();
    await c.send('Wait 15 seconds, then reply with only the word freed.');
    assert.ok(await until(() => c.events.some((e) => e.type === 'turnStart')), 'the turn starts');
    assert.equal(turnEnds(c).length, 0, 'and waits');
    fs.writeFileSync(file, 'one');
    const at = Date.now();
    const end = await until(() => turnEnds(c)[0], 5000);
    assert.ok(end, 'the turn ends once the file changes');
    assert.equal(end.reason, 'endTurn');
    assert.ok(Date.now() - at < 3000 && Date.now() - sent < 10000, `${Date.now() - at} ms after the change, ${Date.now() - sent} ms after it was sent`);
    assert.equal(texts(c), 'freed');
    /* The next wait starts from what the file says then, and the next change ends it. */
    const from = c.events.length;
    await c.send('Wait 15 seconds, then reply with only the word again.');
    assert.ok(await until(() => c.events.slice(from).some((e) => e.type === 'turnStart')), 'the next turn starts');
    assert.equal(turnEnds(c, from).length, 0, 'and waits');
    fs.writeFileSync(file, 'two');
    const next = await until(() => turnEnds(c, from)[0], 5000);
    assert.ok(next && next.reason === 'endTurn', 'the next change ends it');
    assert.match(texts(c), /^freedagain$/);
  } finally {
    c.abort();
    await oc.dispose();
  }
});

test('restart() with that variable in its environment names the file the next waits watch, as a change of the setting restarts OpenCode', async () => {
  const file = path.join(HOME, 'release-restart');
  const oc = createOpenCode();
  await oc.restart({ binaryPath: '', env: { [RELEASE]: file } });
  const c = await oc.createSession(folder());
  try {
    await c.send('Wait 15 seconds, then reply with only the word restarted.');
    assert.ok(await until(() => c.events.some((e) => e.type === 'turnStart')), 'the turn starts');
    fs.writeFileSync(file, 'one');
    const end = await until(() => turnEnds(c)[0], 5000);
    assert.ok(end && end.reason === 'endTurn', 'the change ends the wait');
    assert.equal(texts(c), 'restarted');
  } finally {
    c.abort();
    await oc.dispose();
  }
});

test('without that file, or with one that does not change, a "Wait <n> seconds" turn waits all n seconds, then replies with the word', async () => {
  for (const opts of [{}, { env: {} }, { env: { [RELEASE]: path.join(HOME, 'release-never') } }]) {
    const oc = createOpenCode(opts);
    const c = await oc.createSession(folder());
    const sent = Date.now();
    await c.send('Wait 1 seconds, then reply with only the word full.');
    await c.idle();
    const took = Date.now() - sent;
    assert.ok(took >= 1000, `${JSON.stringify(opts)}: ${took} ms`);
    assert.deepEqual(turnEnds(c).map((e) => e.reason), ['endTurn']);
    assert.equal(texts(c), 'full');
    await oc.dispose();
  }
});

test('a stop ends a wait that waits for that file at once, as it ends any wait of the turn', async () => {
  const oc = createOpenCode({ env: { [RELEASE]: path.join(HOME, 'release-stop') } });
  const c = await oc.createSession(folder());
  await c.send('Wait 15 seconds, then reply with only the word stopped.');
  assert.ok(await until(() => c.events.some((e) => e.type === 'turnStart')), 'the turn starts');
  const at = Date.now();
  c.abort();
  const end = await until(() => turnEnds(c)[0], 3000);
  assert.ok(end && end.reason === 'aborted' && Date.now() - at < 2000, JSON.stringify(end));
  assert.equal(texts(c), '');
  await oc.dispose();
});

test('Send now on a message held behind a wait for that file stops the turn at once and plays the message, as it does behind any wait', async () => {
  const oc = createOpenCode({ env: { [RELEASE]: path.join(HOME, 'release-send-now') } });
  const c = await oc.createSession(folder());
  try {
    await c.send('Wait 15 seconds, then reply with only the word waited.');
    assert.ok(await until(() => c.events.some((e) => e.type === 'turnStart')), 'the turn starts');
    await c.send('Reply with only the word next.');
    const held = await until(() => c.queued()[0]);
    assert.ok(held, 'the message is held behind the turn');
    const at = Date.now();
    assert.equal(await c.sendNow(held.messageId), true);
    const ends = await until(() => (turnEnds(c).length === 2 ? turnEnds(c) : null), 5000);
    assert.ok(ends && Date.now() - at < 3000, `${Date.now() - at} ms`);
    assert.deepEqual(ends.map((e) => e.reason), ['aborted', 'endTurn']);
    assert.equal(texts(c), 'next');
  } finally {
    c.abort();
    await oc.dispose();
  }
});

test('the sessions are read from their file only once it has changed: listing them, isChild and the events of a turn read it no more, and a change another process makes is read once', () => apart(async (home) => {
  const file = path.join(home, 'fake-backend.json');
  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  /* Every read of the file, whichever call it goes through. */
  const real = { readFileSync: fs.readFileSync, openSync: fs.openSync };
  let reads = 0;
  fs.readFileSync = function readFileSync(p, ...rest) { if (p === file) reads++; return real.readFileSync.call(this, p, ...rest); };
  fs.openSync = function openSync(p, ...rest) { if (p === file) reads++; return real.openSync.call(this, p, ...rest); };
  let afterTurn = -1, afterChange = -1, child = null;
  try {
    for (let i = 0; i < 50; i++) oc.isChild(c.id);
    await oc.listSessions();
    await c.send('Say: kept in memory');
    await until(() => c.events.some((e) => e.type === 'turnEnd'));
    await oc.listSessions();
    afterTurn = reads;
    /* A window test writes the file in place, as one that sets up a session for a step does. */
    const d = JSON.parse(real.readFileSync(file, 'utf8'));
    d.sessions.ses_outside = { id: 'ses_outside', title: 'Written outside', cwd: home, parent: c.id, lastActiveAt: 1, lastUserAt: 0, lastReplyAt: 0, events: [] };
    fs.writeFileSync(file, JSON.stringify(d));
    child = [oc.isChild('ses_outside'), oc.isChild('ses_outside')];
    afterChange = reads;
  } finally {
    Object.assign(fs, real);
  }
  assert.equal(afterTurn, 0, 'nothing read the file while it stayed as this backend wrote it');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).sessions[c.id].events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'kept in memory', 'each event still went to the file');
  assert.deepEqual([child, afterChange], [[true, true], 1], 'the file another process changed was read once, and what it says counts');
  await oc.dispose();
}));

test('two backends on one file, as the window and the conversation host each have one: each reads what the other wrote, and neither write loses the other\'s', () => apart(async (home) => {
  const a = createOpenCode();
  const b = createOpenCode();
  const ca = await a.createSession(folder());
  assert.deepEqual((await b.listSessions()).map((r) => r.id), [ca.id], 'b lists the session a made');
  const cb = await b.createSession(folder());
  assert.deepEqual((await a.listSessions()).map((r) => r.id).sort(), [ca.id, cb.id].sort(), 'and a the one b made');
  await ca.send('Say: from a');
  await until(() => ca.events.some((e) => e.type === 'turnEnd'));
  await b.renameSession(ca.id, 'Renamed by b');
  await a.renameSession(cb.id, 'Renamed by a');
  await ca.send('Say: again');
  await until(() => ca.events.filter((e) => e.type === 'turnEnd').length === 2);
  const saved = JSON.parse(fs.readFileSync(path.join(home, 'fake-backend.json'), 'utf8')).sessions;
  assert.deepEqual([saved[ca.id].title, saved[cb.id].title], ['Renamed by b', 'Renamed by a'], "each rename is kept, whichever backend wrote last");
  assert.equal(saved[ca.id].events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'from aagain', "a's events are kept around b's rename");
  assert.deepEqual((await b.listSessions()).map((r) => r.title).sort(), ['Renamed by a', 'Renamed by b']);
  await a.dispose();
  await b.dispose();
}));

test('a conversation tells what it still waits for, as OpenCode does: a listener that comes while no turn runs at once, a change of its commands and subagents running, and the end of each turn', () => apart(async (home) => {
  const fake = require('../../../chat/test/vscode/fake-backend');
  assert.equal(fake.REPORTS_PENDING, true, 'the module says its conversations report it');
  const before = process.env.AGENT_TOWER_CHAT_TEST_BACKEND;
  process.env.AGENT_TOWER_CHAT_TEST_BACKEND = require.resolve('../../../chat/test/vscode/fake-backend');
  let engine;
  try { engine = require('../../../src/engines/opencode').createEngine({}); } finally { if (before === undefined) delete process.env.AGENT_TOWER_CHAT_TEST_BACKEND; else process.env.AGENT_TOWER_CHAT_TEST_BACKEND = before; }
  assert.equal(engine.reportsPending, true, 'so the conversation host closes one of them once it is idle (src/engines/contract.js reportsPending)');
  await engine.dispose();

  const oc = createOpenCode();
  const c = await oc.createSession(folder());
  const said = (x) => `${x.kind}:${x.label}`;
  const heard = [];
  c.on((ev) => { if (ev.type === 'pending') heard.push(ev.items.map(said)); });
  await until(() => heard.length);
  assert.deepEqual(heard, [[]], 'a listener that comes while no turn runs is told that nothing is left');
  await c.send('Demo: page-bg-ends');
  const during = [];
  const off = c.on((ev) => { if (ev.type === 'pending') during.push(ev.items.map(said)); });
  await c.idle();
  off();
  assert.deepEqual(heard.slice(1, 3), [['command:npm run watch'], ['command:npm run watch', 'command:npm test']], 'each command that goes to the background is told as it starts');
  assert.deepEqual(heard[heard.length - 1], ['command:npm run watch'], 'the end of the turn tells the one still running');
  assert.deepEqual(during[0], ['command:npm run watch'], 'a listener that comes while a turn runs hears of it with the next change, not at once');
  heard.length = 0;
  await c.send('Demo: page-bg-last');
  await c.idle();
  assert.deepEqual(heard, [[], []], 'its end, and the end of the turn, each say nothing is left');
  heard.length = 0;
  await c.send('Demo: helper');
  await c.idle();
  assert.deepEqual(heard[heard.length - 1], ['subagent:Look through the notes'], 'a subagent that runs is told by its title');
  assert.equal(c.events.some((e) => e.type === 'pending'), false, "it goes to the listeners alone, not among the conversation's own events");
  const saved = JSON.parse(fs.readFileSync(path.join(home, 'fake-backend.json'), 'utf8')).sessions[c.id];
  assert.equal(saved.events.some((e) => e.type === 'pending'), false, "nor into the session's record, as OpenCode's history has none");
  c.dispose();
  const again = await createOpenCode().openSession(c.id);
  const told = [];
  again.on((ev) => { if (ev.type === 'pending') told.push(ev.items.map(said)); });
  await until(() => told.length);
  assert.deepEqual(told, [['subagent:Look through the notes']], 'opened again, it tells the work its history left running');
  again.dispose();
  await oc.dispose();
}));
