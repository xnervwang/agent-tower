// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open here anyway, as Claude Code's panel offers it for a session open somewhere else (src/engines/claude/
 * conversation.js openHereAnyway()): a message that would start the program while another process has the conversation
 * open waits, its line says where at once, and once it has waited as long as the panel waits before its notice the
 * line offers Open here anyway (sendWait's `openHere`). Chosen, the turns that process added are given and the program
 * starts here anyway, with the message, though that process still has the conversation open; the program starts so
 * again until a start finds no other process has it open. A Claude Code page passes the button on to the agent, a
 * Codex or an OpenCode page does not, and the view keeps the offer in head().sendWait. The programs are stand-ins in
 * this process; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7c2d9e41-5a6b-4c8d-9e0f-1a2b3c4d5e6f';
const MODEL = 'claude-fake-1';
const NOTICE_MS = 150;

/* Stand-in programs: each spawn() starts a new one, which answers the control requests the conversation sends, and
   ends its output and exits when its input ends or when it is killed. */
function programs() {
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.pid = 75000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
    const exit = (code, signal) => { if (c.gone) return; c.gone = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, signal)); };
    c.say = (m) => { if (!c.gone) c.stdout.write(`${JSON.stringify(m)}\n`); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        c.input.push(m);
        if (m.type !== 'control_request') continue;
        const sub = m.request && m.request.subtype;
        const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
          : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
        c.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      }
    });
    c.stdin.on('finish', () => exit(0, null));
    c.kill = () => exit(null, 'SIGTERM');
    kids.push(c);
    return c;
  };
  return { kids, spawn };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(10); } };
  let clock = Date.parse('2026-04-07T09:00:00.000Z');
  const at = () => new Date(clock += 1000).toISOString();
  const id = () => crypto.randomUUID();
  const user = (parent, content, more = {}) => ({ parentUuid: parent, isSidechain: false, type: 'user', message: { role: 'user', content }, uuid: id(), timestamp: at(), sessionId: SID, ...more });
  const reply = (parent, text) => ({ parentUuid: parent, isSidechain: false, type: 'assistant', uuid: id(), timestamp: at(), sessionId: SID,
    message: { model: MODEL, id: `msg_${id().slice(0, 8)}`, role: 'assistant', type: 'message', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 2 } } });
  const leafAt = (r, words) => ({ type: 'last-prompt', lastPrompt: words, leafUuid: r.uuid, sessionId: SID });
  const PANEL = { pid: 4377, kind: 'interactive', entrypoint: 'claude-vscode' };

  const config = tmp('open-here-config');
  const cwd = fs.realpathSync(tmp('open-here-cwd'));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const pdir = path.join(S.projectsDir(env), S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const file = path.join(pdir, `${SID}.jsonl`);
  const add = (...recs) => { for (const r of recs) fs.appendFileSync(file, `${JSON.stringify({ cwd, ...r })}\n`); return recs[recs.length - 1]; };
  const first = add(user(null, 'First here'));
  const firstReply = add(reply(first.uuid, 'First reply'), leafAt(first, 'First here'));
  let open = PANEL;
  const prog = programs();
  const events = [];
  const conv = C.createConversation({
    ctx: { env, log: () => {}, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
    cwd, sessionId: SID, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => open,
    exitWaitMs: 200, relaunchSettleMs: 50, switchWaitMs: 400, elsewhereLookMs: 60000, heldNoticeMs: NOTICE_MS,
  });
  conv.on((ev) => events.push(ev));
  await conv.history();
  /* Program `k` takes its latest message after `parent`: it writes and prints it and its reply, and the turn ends. */
  const turn = (k, parent, text) => {
    const m = k.input.filter((x) => x.type === 'user').pop();
    const rec = add({ ...user(parent, m.message.content), uuid: m.uuid });
    k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd, session_id: SID });
    k.say({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: SID, uuid: m.uuid, isReplay: true });
    const a = add(reply(rec.uuid, text));
    add(leafAt(a, text));
    k.say({ type: 'assistant', message: a.message, parent_tool_use_id: null, session_id: SID, uuid: a.uuid });
    k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    return a;
  };
  const wrote = (k, words) => !!k && k.input.some((m) => m.type === 'user' && JSON.stringify(m.message).includes(words));
  const waits = () => events.filter((e) => e.type === 'sendWait');

  eq(conv.openHereAnyway(), false, 'with no message waiting, Open here anyway does nothing');
  const t0 = Date.now();
  const sent = conv.send('Second here');
  await until(() => waits().length);
  eq([waits().map((e) => [e.reason, e.where, e.openHere === true]), prog.kids.length], [[['elsewhere', "Claude Code's panel", false]], 0],
    'the message waits while the panel has the conversation open, its line saying where at once, with no Open here anyway yet');
  const offered = await until(() => waits().find((e) => e.openHere === true), 2000);
  /* A timer may fire a millisecond or so before its time by the clock. */
  eq([!!offered, !!offered && offered.where, Date.now() - t0 >= NOTICE_MS - 5, prog.kids.length], [true, "Claude Code's panel", true, 0],
    'once it has waited as long as the panel waits before its notice, the line offers Open here anyway, and still no program starts');
  const { at: _at, ...last } = (await conv.history()).filter((e) => e.type === 'sendWait').pop() || {};
  eq(last, { type: 'sendWait', reason: 'elsewhere', where: "Claude Code's panel", openHere: true }, 'a page that opens now gets the offer at the end of the history');
  const elsewhere = () => waits().filter((e) => e.reason === 'elsewhere').length;
  const before = elsewhere();
  /* The panel wrote a turn meanwhile. */
  const theirs = add(user(firstReply.uuid, 'From the panel'));
  const theirReply = add(reply(theirs.uuid, 'Panel reply'));
  add(leafAt(theirReply, 'From the panel'));
  eq(conv.openHereAnyway(), true, 'Open here anyway takes the messages that wait');
  const k1 = await until(() => prog.kids[0] && wrote(prog.kids[0], 'Second here') && prog.kids[0], 3000);
  const given = events.findIndex((e) => e.type === 'userMessage' && String(e.text).includes('From the panel'));
  const goes = events.findIndex((e) => e.type === 'userMessage' && !e.held && String(e.text).includes('Second here'));
  eq([!!k1, given >= 0 && given < goes, waits().pop().reason], [true, true, ''],
    "the panel's turn is given, then the program starts here, the panel still having the conversation open, and the message goes; the line goes");
  if (k1) turn(k1, theirReply.uuid, 'Second reply');
  await sent;
  conv.stop('the check stops it');
  await until(() => k1 && k1.gone);
  const again = conv.send('Third here');
  const k2 = await until(() => prog.kids[1] && wrote(prog.kids[1], 'Third here') && prog.kids[1], 3000);
  eq([!!k2, elsewhere()], [true, before],
    'while the panel keeps it open, the next program starts here too, as it did once Open here anyway was chosen, with no wait');
  if (k2) turn(k2, null, 'Third reply');
  await again;
  conv.stop('the check stops it');
  await until(() => k2 && k2.gone);
  open = null;
  const free = conv.send('Fourth here');
  const k3 = await until(() => prog.kids[2] && wrote(prog.kids[2], 'Fourth here') && prog.kids[2], 3000);
  if (k3) turn(k3, null, 'Fourth reply');
  await free;
  conv.stop('the check stops it');
  await until(() => k3 && k3.gone);
  open = PANEL;
  const later = conv.send('Fifth here');
  await until(() => elsewhere() > before);
  eq([elsewhere(), prog.kids.length], [before + 1, 3],
    'once a start found no other process with the conversation open, a message waits for the panel again');
  conv.dispose();
  await later.catch(() => {});

  /* The page and the view. */
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  let s = vm.reduce(vm.initialState(), { type: 'sendWait', reason: 'elsewhere', where: "Claude Code's panel", at: 1 });
  const plain = vm.head(s).sendWait;
  s = vm.reduce(s, { type: 'sendWait', reason: 'elsewhere', where: "Claude Code's panel", openHere: true, at: 2 });
  eq([plain.openHere, vm.head(s).sendWait.openHere, vm.head(vm.reduce(s, { type: 'sendWait', reason: 'stale', waitsFor: 'turn', openHere: true, at: 3 })).sendWait.openHere],
    [undefined, true, undefined], "the view keeps the offer in head().sendWait, for a wait for another process only");
  const PAGE = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
  const line = PAGE.slice(PAGE.indexOf('function sendWaitLine(w)'), PAGE.indexOf('function paintQueued(h)'));
  eq([/w\.openHere === true/.test(line), /type: 'openHereAnyway'/.test(line), PAGE.includes("openHere: 'Open here anyway'"),
    PAGE.includes('Using it in two places at once can mix up its messages.')], [true, true, true, true],
    "the page draws the offer as Claude Code's notice: the panel's caution and its Open here anyway, which it passes on");
  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const { createFakeVscode, createFakePanel, Uri } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const { createFakeConversation } = require(path.join(root, 'chat', 'test', 'ui', 'fake-conversation.js'));
  const asked = {};
  for (const engine of ['claude', 'codex', 'opencode']) {
    const c = createFakeConversation({ turns: [] });
    c.engine = engine;
    asked[engine] = 0;
    c.openHereAnyway = () => { asked[engine]++; return true; };
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(path.join(root, 'chat')), conversation: c, listModels: async () => [], respond() {} });
    try {
      panel.fromPage({ type: 'ready' });
      panel.fromPage({ type: 'openHereAnyway' });
      await wait(20);
    } finally { chat.dispose(); }
  }
  eq(asked, { claude: 1, codex: 0, opencode: 0 }, 'a Claude Code page passes Open here anyway on to the agent, a Codex or an OpenCode page does not');
};
