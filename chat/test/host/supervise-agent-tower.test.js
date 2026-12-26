// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Supervisors across agents with an OpenCode conversation on one side (Agent Tower docs/protocol.md, "Supervisors in any
 * agent"), in four pairings: an OpenCode supervisor of a Codex and of a Claude Code conversation, and a Codex and a
 * Claude Code supervisor of an OpenCode conversation. The OpenCode side is this extension's own code: its source with
 * the supervisor checks (src/host/supervise.js), its session manager, reply file and steward module, and the plugin's
 * supervise-tool.js with the shared scripts it carries. Claude Code and Codex are stand-ins, each listing 'supervise'
 * and keeping a record of its conversations' supervise_* calls, which its madeRequest looks up field by field.
 * confirmRequest() is the real one, from Agent Tower's src/confirm-request.js, and so are the supervisors service and
 * its relay (src/supervisors/service.js, relay.js), which take each request, ask the supervisor's agent through
 * confirmRequest(), a Claude Code supervisor's too, change the supervisor's list, and deliver the message. The window's
 * session actions the relay calls for a close, resume, open, draft or archive are stand-ins that record what they were
 * asked; a move is the service's own.
 *
 * The core is the Agent Tower these pages are part of (the folder above chat/).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { supervisorsFolder } = require('../supervisors-folder');
const ids = require('../../../src/source-ids');

const { vscode } = fake.create();
fake.install(vscode);
const ap = require('../../src/host/agenttower-source');
const { createSuperviseChecks, CALL_BEFORE_MS } = require('../../src/host/supervise');
const { createSessionManager } = require('../../src/host/session-manager');
const { createReplyFiles } = require('../../src/host/reply-file');
const { createStewards, readLead } = require('../../src/host/steward');
const supervisorLine = require('../../../src/supervisor-line');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const CORE = path.join(ROOT, '..');
const confirm = require(path.join(CORE, 'src', 'confirm-request.js'));
const service = require(path.join(CORE, 'src', 'supervisors', 'service.js'));
const HOOKS = path.join(ROOT, 'opencode-plugin', 'agent-work-plan', 'hooks');

/* The supervisors, and the conversations they look after. */
const OC_SUP = 'ses_0000000000SUPERVISOR001';
const OC_KEY = `opencode:${OC_SUP}`;
const CX_SUP = 'codex:0199d000-1111-7222-8333-444455556666';
const CC_SUP = '11111111-0000-4000-8000-111111111111';
const CX1 = 'codex:0199e000-1111-7222-8333-444455556666';
const CC1 = '44444444-0000-4000-8000-444444444444';
const OC1 = 'ses_0000000000LOOKEDAFTER1';
const OC2 = 'ses_0000000000LOOKEDAFTER2';
/* A conversation on no supervisor's list. */
const OC3 = 'ses_0000000000LOOKEDAFTER3';
/* The Claude Code conversation an OpenCode supervisor's supervise_open starts. */
const OPENED = '55555555-0000-4000-8000-555555555555';
const TITLES = { [OC_KEY]: 'OpenCode supervisor', [CX_SUP]: 'Codex supervisor', [CC_SUP]: 'Claude Code supervisor' };
const CELLS = [
  { name: 'OpenCode supervisor of a Codex conversation', sup: OC_KEY, key: CX1, title: 'Port the parser', other: CC1 },
  { name: 'OpenCode supervisor of a Claude Code conversation', sup: OC_KEY, key: CC1, title: 'Review the tests', other: CX1 },
  { name: 'Codex supervisor of an OpenCode conversation', sup: CX_SUP, key: `opencode:${OC1}`, title: 'Docs pass', other: '' },
  { name: 'Claude Code supervisor of an OpenCode conversation', sup: CC_SUP, key: `opencode:${OC2}`, title: 'Fix CI', other: '' },
];
const REPLIES = { [CX1]: 'The parser is ported.', [CC1]: 'Two tests were flaky; both are fixed.' };
const TOOLS = { relay: 'supervise_relay', manage: 'supervise_manage', 'take-lead': 'supervise_take_lead', 'hand-over': 'supervise_hand_over' };
const NAMES = { relay: ['to', 'action', 'asked'], manage: ['op', 'key', 'value'], 'take-lead': ['key', 'ask'], 'hand-over': ['key'] };
const DEFAULTS = { relay: { action: 'send', asked: false }, manage: { key: '', value: '' }, 'take-lead': { ask: false }, 'hand-over': {} };
/* What Agent Tower's relay says of a request whose call the supervisor's agent does not confirm. */
const NOT_CONFIRMED = (label) => `${label} does not confirm that this conversation itself ran supervise_relay with these parameters in the 5 minutes `
  + 'before the request; only its own call counts, and its extension has to be one that confirms requests';
/* confirmRequest()'s arguments as the relay passed them, without `at`, and its answer. */
const asked = (x) => x && [...x.args.slice(0, 4), Object.fromEntries(Object.entries(x.args[4] || {}).filter(([k]) => k !== 'at')), x.yes];
const split = (key) => { const i = key.indexOf(':'); return i < 0 ? ['claude-code', key] : [key.slice(0, i), key.slice(i + 1)]; };
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

/* A stand-in for a Claude Code or Codex source, like those in Agent Tower's own cross-agent test. */
function standIn(id, label, sessions) {
  const calls = [], typed = [];
  const via = id === 'claude-code' ? 'command' : 'tool';
  const matches = (c, sid, kind, text, d) => c.sessionId === sid && c.tool === TOOLS[kind] && c.via === d.via && c.at < d.at && c.at >= d.at - CALL_BEFORE_MS
    && (kind === 'manage' || kind === 'take-lead' ? '' : c.params.text) === text
    && NAMES[kind].every((n) => (n in c.params ? c.params[n] : DEFAULTS[kind][n]) === d[n]);
  const source = { protocol: 1, id, label, features: ['messages', 'supervise', 'stewardList'],
    canDeliver: (sid) => sessions.includes(sid),
    deliverAnswer: async (sid, text) => { typed.push([sid, text]); return { outcome: 'submitted' }; },
    madeRequest: async (sid, kind, text, d) => {
      if (!TOOLS[kind] || !d || typeof d.at !== 'number') return false;
      if (Object.keys(d).filter((k) => k !== 'at' && k !== 'via').sort().join() !== NAMES[kind].slice().sort().join()) return false;
      return calls.some((c) => matches(c, sid, kind, text, d));
    } };
  return { source, typed, called: (sid, tool, params, ago = 1000) => calls.push({ sessionId: sid, tool, params, at: Date.now() - ago, via }) };
}

/* A stand-in conversation. send(text) plays a turn with that message and a reply; call() reports a tool call as
   OpenCode's events do. */
function conversation(reply) {
  const listeners = new Set();
  let t = Date.now();
  let n = 0;
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  const c = {
    events: [],
    sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send(text) {
      c.sent.push(text);
      t += 10;
      for (const ev of [{ type: 'turnStart', turnId: `t${t}`, at: t }, { type: 'userMessage', text, at: t + 1 }, { type: 'text', delta: reply, at: t + 2 },
        { type: 'turnEnd', turnId: `t${t}`, reason: 'endTurn', at: t + 5 }]) { c.events.push(ev); fire(ev); }
      return Promise.resolve({ reason: 'endTurn' });
    },
    call(name, input) { fire({ type: 'toolCall', id: `c${++n}`, name, input }); },
  };
  return c;
}

async function machine(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-sup-core-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'agent-tower');
  const plans = path.join(root, 'plans');
  const config = path.join(root, 'claude');
  const data = supervisorsFolder(home);
  const codexPlans = path.join(root, 'codex-plans');
  for (const d of [home, plans, codexPlans]) fs.mkdirSync(d, { recursive: true });
  /* As at activation (src/host/source-id.js): the shared folder names the id the chat pages register OpenCode under. */
  fs.writeFileSync(path.join(home, ids.FILE), JSON.stringify(ids.record(1)) + '\n');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: home, AGENT_TOWER_CHAT_HOME: root };
  const planOf = (key) => (split(key)[0] === 'codex' ? path.join(codexPlans, `${split(key)[1]}.json`) : path.join(plans, `${split(key)[1]}.json`));

  /* The supervisors' table: each supervisor leads the conversations of its pairings. */
  const table = { version: 5, stewards: {}, leads: {}, tickets: {} };
  CELLS.forEach((c, i) => {
    const e = table.stewards[c.sup] || (table.stewards[c.sup] = { manages: [], at: i + 1, title: TITLES[c.sup], names: {}, paths: {} });
    e.manages.push(c.key);
    e.names[c.key] = c.title;
    if (c.key.includes(':')) e.paths[c.key] = planOf(c.key);
    table.leads[c.key] = { lead: c.sup, term: 1, at: 1, why: 'first' };
  });
  fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify(table));
  /* What the stand-ins' conversations last said: a Claude Code transcript, a Codex reply file. */
  const project = path.join(config, 'projects', '-work');
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, `${CC1}.jsonl`), [
    { type: 'user', timestamp: '2026-12-01T10:00:00Z', message: { role: 'user', content: 'Review the tests, please.' } },
    { type: 'assistant', timestamp: '2026-12-01T10:05:00Z', message: { role: 'assistant', content: [{ type: 'text', text: REPLIES[CC1] }] } },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  fs.writeFileSync(planOf(CX1).replace(/\.json$/, '.reply.json'), JSON.stringify({ format: 1, at: Date.now(), lastUserAt: 1, said: [{ text: 'Port the parser, please.', at: 1 }], reply: REPLIES[CX1] }));

  /* This extension: the supervisor and the two conversations looked after, open in this window. */
  const convs = { [OC_SUP]: conversation('Looking.'), [OC1]: conversation('The docs pass is done.'), [OC2]: conversation('CI is green again.'),
    [OC3]: conversation('The notes are written.') };
  const titles = { [OC_SUP]: 'OpenCode supervisor', [OC1]: 'Docs pass', [OC2]: 'Fix CI', [OC3]: 'Write the notes' };
  const manager = createSessionManager({ makeConversation: ({ id }) => convs[id], info: (id) => ({ title: titles[id], cwd: '/w', status: 'idle' }), isLooking: () => false });
  /* The extension's clock, which a test sets back to make a call older than it is. */
  const clock = { skew: 0 };
  const checks = createSuperviseChecks({ isOpen: (id) => manager.has(id), confirmMs: 3000, pollMs: 25, now: () => Date.now() + clock.skew });
  const replies = createReplyFiles({ dir: () => plans });
  for (const id of Object.keys(convs)) { await manager.open(id); checks.track(id, convs[id]); replies.track(id, convs[id], []); }
  const state = { bypass: false };
  const oc = ap.createAgentTowerSource({
    manager, planDir: () => plans, reveal: async () => true, openHere: async () => true, trusted: () => true,
    deliver: (id, text) => convs[id].send(text),
    messages: { madeRequest: async () => false, bypasses: () => state.bypass, draft: async () => ({ outcome: 'drafted' }) },
    supervise: { madeRequest: (id, kind, text, details) => checks.madeRequest(id, kind, text, details) },
  });
  const sessionsOf = (id) => [...new Set([CX_SUP, CC_SUP, ...CELLS.map((c) => c.key)].filter((k) => split(k)[0] === id).map((k) => split(k)[1]))];
  const cc = standIn('claude-code', 'Claude Code', sessionsOf('claude-code'));
  const codex = standIn('codex', 'Codex', sessionsOf('codex'));
  const sources = { 'opencode': oc.source, 'claude-code': cc.source, codex: codex.source };
  const registry = { get: (id) => sources[id] || null };
  const confirmRequest = confirm.create({ registry, trusted: () => true, closing: () => false, verifyMs: 5000 });
  let n = 0;
  const deliver = ({ sourceId, sessionId, text }) => registry.get(sourceId).deliverAnswer(sessionId, text, { deliveryId: `d${++n}` });

  /* Agent Tower's supervisors service over the table (src/supervisors/service.js, relay.js), as a window runs it
     (src/supervisors/window.js): every conversation is open and the user has just typed in each; it acts for the three
     supervisors, confirms each request with the real confirmRequest(), recorded with its answer, and delivers through the
     sources. Only refresh() and take() run, so that it sends no notices of its own. Its keys follow the OpenCode id the
     shared folder names. */
  const sharedBefore = process.env.AGENT_WORK_PLAN_HOME;
  process.env.AGENT_WORK_PLAN_HOME = home;
  const sessions = [OC_KEY, CX_SUP, CC_SUP, ...CELLS.map((c) => c.key), `opencode:${OC3}`].map((key) => ({ key,
    title: TITLES[key] || (CELLS.find((c) => c.key === key) || {}).title || titles[split(key)[1]] || key,
    cwd: '/w', activity: 'stopped', running: true, open: true, lastUserAt: Date.now(), lastActiveAt: Date.now(), plan: key.includes(':') ? planOf(key) : '' }));
  const taker = { on: true, busy: false, checked: [] };
  /* What the service asked of this window's session actions: a close, resume, open, draft or archive, with its arguments.
     A new conversation is a Claude Code one with the agent, model and effort asked for, as window.js names them. */
  const acted = [];
  const act = (what, out) => async (...a) => { acted.push([what, ...a]); return typeof out === 'function' ? out(...a) : out; };
  const svc = service.create({ dir: data, pid: process.pid, now: () => Date.now(), sessions: () => sessions, actsFor: (k) => [OC_KEY, CX_SUP, CC_SUP].includes(k),
    deliver: (k, text) => { const [sourceId, sessionId] = split(k); return deliver({ sourceId, sessionId, text }); },
    rename: async () => ({ outcome: 'done', reason: '' }), close: act('close', { outcome: 'closed', reason: '' }),
    resume: act('resume', { outcome: 'opened', reason: '', opened: true }),
    open: act('open', (asker, folder, text, o) => Object.assign({ outcome: 'submitted', reason: '', sessionId: OPENED, sessionKey: OPENED },
      ...['agent', 'model', 'effort'].filter((k) => o[k]).map((k) => ({ [k]: o[k] })))),
    setModel: async () => ({ outcome: 'set', reason: '' }), draft: act('draft', { outcome: 'drafted', reason: '' }),
    archive: act('archive', (asker, ks) => ks.map((k) => ({ sessionId: k, outcome: 'archived' }))),
    confirm: async (...a) => { const yes = await confirmRequest(...a); taker.checked.push({ how: 'confirmRequest', yes, args: a }); return yes; } });

  /* stewardsOf() as Agent Tower gives it to this extension's steward module, from the service. */
  const stewardsOf = (sourceId, sessionId) => svc.stewardsOf(sourceId === 'claude-code' ? sessionId : `${sourceId}:${sessionId}`)
    .map((s) => ({ sourceId: split(s.key)[0], sessionId: split(s.key)[1], title: s.title, lead: s.lead, open: true }));
  const moved = new Set();
  const stewards = createStewards({ dir: () => plans, ids: () => manager.ids(), title: (id) => titles[id] || '', pollMs: 60000, watch: () => ({ close() {} }) });
  stewards.attach({ features: ['stewardList', 'stewardLead', 'deliver'], stewardsOf, onDidChangeStewards: (fn) => { moved.add(fn); return { dispose: () => moved.delete(fn) }; }, deliver });
  const changed = svc.onDidChange(() => { for (const fn of [...moved]) fn(); });

  const pump = async () => {
    if (!taker.on || taker.busy) return;
    taker.busy = true;
    try { svc.refresh(); await svc.take(); } finally { taker.busy = false; }
  };
  const timer = setInterval(() => { pump().catch(() => {}); }, 100);
  t.after(() => {
    clearInterval(timer); changed.dispose(); svc.dispose(); checks.dispose(); replies.dispose && replies.dispose(); stewards.dispose();
    if (sharedBefore === undefined) delete process.env.AGENT_WORK_PLAN_HOME; else process.env.AGENT_WORK_PLAN_HOME = sharedBefore;
  });

  /* Runs the plugin's supervise-tool.js as the OpenCode supervisor's tools do. */
  const tool = (asked) => new Promise((resolve) => {
    const child = cp.spawn(process.execPath, [path.join(HOOKS, 'supervise-tool.js'), plans], { env, windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', () => resolve(out.trim()));
    child.stdin.end(JSON.stringify({ session: OC_SUP, ...asked }));
  });
  /* The shared scripts called directly, as another agent's plugin calls the same files. */
  const js = (code, args = []) => new Promise((resolve) => {
    const child = cp.spawn(process.execPath, ['-e', `const path = require('path');\nconst HOOKS = ${JSON.stringify(HOOKS)};\n${code}`, ...args], { env, windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', () => { try { resolve(JSON.parse(out)); } catch (_) { resolve({ err: (err || out).slice(-600) }); } });
  });
  const REQUEST = `
const S = require(path.join(HOOKS, 'supervising.js'));
const FN = { relay: S.request_relay, manage: S.request_manage };
const [kind, args, kw] = JSON.parse(process.argv[1]);
const got = FN[kind](...args, kw);
process.stdout.write(JSON.stringify({ outcome: got.outcome, said: S.describe(got, kind), ok: S.succeeded(got, kind) }));`;
  const request = (kind, args, kw) => js(REQUEST, [JSON.stringify([kind, args, kw])]);
  const peek = (caller, key) => js("const P = require(path.join(HOOKS, 'peeking.js'));\nprocess.stdout.write(JSON.stringify(P.peek(process.argv[1], process.argv[2])));", [caller, key]);
  return { plans, data, convs, manager, oc, cc, codex, checks, clock, taker, svc, state, stewards, deliver, tool, request, peek, acted };
}

const last = (conv) => vm.reduceAll(conv.events).items.filter((i) => i.kind === 'user').pop();

/* ---------- an OpenCode supervisor ---------- */

for (const c of CELLS.filter((x) => x.sup === OC_KEY)) {
  test(`${c.name}: Agent Tower's notice reaches the OpenCode supervisor through deliver(), even when its tools run without asking, and is not the user's`, async (t) => {
    const m = await machine(t);
    m.state.bypass = true;
    await m.convs[OC_SUP].send('Keep an eye on them.');
    const before = m.manager.snapshot(OC_SUP).lastUserAt;
    const text = `Supervisor notice from Agent Tower, not a message from the user: "${c.title}" is waiting for you.`;
    const got = await m.deliver({ sourceId: 'opencode', sessionId: OC_SUP, text });
    const s = m.manager.snapshot(OC_SUP);
    assert.deepEqual([got.outcome, m.convs[OC_SUP].sent.slice(-1), s.lastUserAt, s.lastTurnByUser, vm.head(vm.reduceAll(m.convs[OC_SUP].events)).byMessage],
      ['submitted', [text], before, false, true]);
  });

  test(`${c.name}: supervise_relay is confirmed by the OpenCode conversation's own call through confirmRequest(), and a forged request is not`, async (t) => {
    const m = await machine(t);
    const said = 'Run the tests.';
    const none = await m.tool({ kind: 'relay', to: c.key, text: said });
    m.convs[OC_SUP].call('supervise_relay', { to: c.key, text: said });
    const ok = await m.tool({ kind: 'relay', to: c.key, text: said });
    m.convs[OC_SUP].call('supervise_relay', { to: c.key, text: said });
    const off = await m.tool({ kind: 'relay', to: c.key, text: 'Run the tests!' });
    const elsewhere = await m.tool({ kind: 'relay', to: c.other, text: said });
    const typed = c.key.includes(':') ? m.codex.typed : m.cc.typed;
    assert.deepEqual(asked(m.taker.checked[1]), ['opencode', OC_SUP, 'relay', said, { to: c.key, action: 'send', asked: false, via: 'tool' }, true],
      'the relay asks the supervisor\'s own source about the call as the tool made it');
    assert.deepEqual([none, ok, off, elsewhere], [`Not sent: ${NOT_CONFIRMED('OpenCode')}`, "Sent: it reached the conversation as the user's message.",
      `Not sent: ${NOT_CONFIRMED('OpenCode')}`, `Not sent: ${NOT_CONFIRMED('OpenCode')}`]);
    assert.deepEqual(m.taker.checked.map((x) => [x.how, x.yes]), [['confirmRequest', false], ['confirmRequest', true], ['confirmRequest', false], ['confirmRequest', false]]);
    assert.deepEqual(typed, [[split(c.key)[1], `Sent by the supervisor "OpenCode supervisor" (${OC_KEY}) for the user:\n${said}`]],
      'passed on once, its first line naming the supervisor by its opencode key');
    assert.deepEqual(supervisorLine.senderOf(typed[0][1]), { key: OC_KEY, title: 'OpenCode supervisor', sourceId: 'opencode', sessionId: OC_SUP });
  });

  test(`${c.name}: a call more than 5 minutes old confirms nothing`, async (t) => {
    const m = await machine(t);
    m.clock.skew = -(CALL_BEFORE_MS + 5000);
    m.convs[OC_SUP].call('supervise_relay', { to: c.key, text: 'Old words.' });
    m.clock.skew = 0;
    assert.equal(await m.tool({ kind: 'relay', to: c.key, text: 'Old words.' }), `Not sent: ${NOT_CONFIRMED('OpenCode')}`);
    assert.deepEqual(m.taker.checked.map((x) => [x.how, x.yes]), [['confirmRequest', false]]);
  });

  test(`${c.name}: supervise_peek reads the conversation's latest reply, and supervise_manage take and all on are confirmed and carried out`, async (t) => {
    const m = await machine(t);
    const lines = (await m.tool({ kind: 'peek', key: c.key })).split('\n');
    assert.equal(lines.slice(lines.indexOf('latest reply:') + 1).join('\n'), REPLIES[c.key]);
    assert.equal(lines[0], c.key.includes(':') ? 'source: Codex' : `title: "${c.title}"; who set it is not recorded.`);
    m.convs[OC_SUP].call('supervise_manage', { op: 'take', key: ` ${c.title} ` });
    m.convs[OC_SUP].call('supervise_manage', { op: 'all', value: 'on' });
    const took = await m.tool({ kind: 'manage', op: 'take', key: ` ${c.title} ` });
    const all = await m.tool({ kind: 'manage', op: 'all', value: 'on' });
    assert.deepEqual([took, all], [`Done: "${c.title}" (${c.key}) was already ticked for this supervisor.`,
      'Done: All, including new ones is now on for this supervisor in the Supervisor panel.']);
    assert.deepEqual(m.taker.checked.map(asked), [
      ['opencode', OC_SUP, 'manage', '', { op: 'take', key: ` ${c.title} `, value: '', via: 'tool' }, true],
      ['opencode', OC_SUP, 'manage', '', { op: 'all', key: '', value: 'on', via: 'tool' }, true]]);
    assert.equal(m.svc.state().table[OC_KEY].all, true, 'All is on in the table');
    m.taker.on = false;
    const alone = await m.request('manage', [OC_KEY, 'take'], { key: c.title, via: 'tool', wait: 1 });
    assert.deepEqual([alone.outcome, alone.ok], ['untaken', false]);
    assert.match(alone.said, /^Not done: nothing took the request within 1 second\. Agent Tower's background process carries out such requests only while agentTower\.chat\.runInBackground is on/);
  });

  test(`${c.name}: supervise_close, supervise_draft, supervise_resume, supervise_open, supervise_archive and supervise_transfer are confirmed by the OpenCode conversation's own call through confirmRequest() and carried out; a close it did not call is not`, async (t) => {
    const m = await machine(t);
    /* The model's call, then the tool's run of supervise-tool.js. */
    const both = async (tool, kind, input) => { m.convs[OC_SUP].call(tool, input); return m.tool({ kind, ...input }); };
    const forged = await m.tool({ kind: 'close', to: c.key, confirmed: true });
    const closed = await both('supervise_close', 'close', { to: c.key, confirmed: true });
    const drafted = await both('supervise_draft', 'draft', { to: c.key, row: '2.1', text: 'Yes, go on.' });
    const resumed = await both('supervise_resume', 'resume', { to: c.key, text: 'Go on with it.', tab: false });
    const made = await both('supervise_open', 'open', { folder: m.plans, text: 'Write the release notes.', agent: 'claude', model: 'opus', effort: 'high', worktree: 'notes', base: 'main' });
    const archived = await both('supervise_archive', 'archive', { ids: c.key });
    const moved = await both('supervise_transfer', 'transfer', { to: CC_SUP, ids: c.key });
    assert.equal(forged, 'Not done: OpenCode does not confirm that this conversation itself ran supervise_close with these parameters in the 5 minutes '
      + 'before the request; only its own call counts, and its extension has to be one that confirms requests.');
    assert.deepEqual([closed, drafted], ["Closed: the conversation's tab was closed; it is not deleted and can be opened again from the session list.",
      "Drafted: it is now the draft of that question in Agent Tower's Answer view, in the VS Code window that shows you. Nothing was sent; the user may "
        + 'change it and send it as their own answer. Tell the user in one line that it is there.']);
    assert.match(resumed, /^Opened: the conversation was opened with no tab, and the message was sent as the user's message\. It runs in the background/);
    assert.match(made, new RegExp('^Opened: a new conversation was started and its first message sent\\. It is a Claude Code conversation, started with opus, '
      + `effort high\\. No tab was opened for it: .+\\nSession id: ${OPENED}$`));
    assert.equal(archived, `Archived: "${c.title}" (${c.key}).`);
    assert.match(moved, new RegExp(`^Moved: "${c.title}" \\(${c.key}\\)\\.\\n"Claude Code supervisor" \\(${CC_SUP}\\) leads it`));
    const D = (kind, text, details) => ['opencode', OC_SUP, kind, text, Object.assign(details, { via: 'tool' })];
    assert.deepEqual(m.taker.checked.map(asked), [
      [...D('close', '', { to: c.key, confirmed: true }), false],
      [...D('close', '', { to: c.key, confirmed: true }), true],
      [...D('draft', 'Yes, go on.', { to: c.key, row: '2.1' }), true],
      [...D('resume', 'Go on with it.', { to: c.key }), true],
      [...D('open', 'Write the release notes.', { folder: m.plans, temp: false, agent: 'claude', model: 'opus', effort: 'high', worktree: 'notes', base: 'main' }), true],
      [...D('archive', '', { ids: c.key }), true],
      [...D('transfer', '', { to: CC_SUP, ids: c.key, auto: false }), true]],
    'the relay asks the OpenCode source about each call as the tool made it, with the tool\'s defaults, a false tab left out');
    const ofKind = (what) => m.acted.filter((a) => a[0] === what).map((a) => a.slice(1));
    assert.deepEqual([ofKind('close'), ofKind('draft').map((a) => a.slice(0, 3)), ofKind('archive')],
      [[[c.key, true]], [[c.key, '2.1', 'Yes, go on.']], [[OC_KEY, [c.key]]]], 'one close, one draft and one archive, of the conversation named');
    const open = ofKind('open');
    assert.deepEqual([open.length, open[0][0], open[0][1], open[0][3].agent, open[0][3].model, open[0][3].effort, open[0][3].worktree, open[0][3].base, open[0][3].open, open[0][3].temp],
      [1, OC_KEY, m.plans, 'claude', 'opus', 'high', 'notes', 'main', 'none', false], 'the new conversation of the agent, model and effort named, in the new worktree from the start named, with no tab');
    assert.equal(ofKind('resume').length, 1);
    assert.deepEqual(m.svc.stewardsOf(c.key).map((s) => [s.key, s.lead]), [[CC_SUP, true]], 'moved: the Claude Code supervisor leads it now');
  });
}

/* ---------- an OpenCode conversation looked after ---------- */

for (const c of CELLS.filter((x) => x.sup !== OC_KEY)) {
  const sid = split(c.key)[1];
  const [supSource, supSession] = split(c.sup);
  const via = supSource === 'claude-code' ? 'command' : 'tool';

  test(`${c.name}: its hand-off reaches the ${supSource === 'codex' ? 'Codex' : 'Claude Code'} supervisor through deliver(), named by its opencode key`, async (t) => {
    const m = await machine(t);
    m.stewards.refresh();
    assert.deepEqual(readLead(m.plans, sid), { sourceId: supSource, sessionId: supSession, title: TITLES[c.sup], open: true }, 'the lead beside its plan');
    fs.writeFileSync(path.join(m.plans, `${sid}.handoff-aaaaaaaa1111.json`), JSON.stringify({ format: 1, text: 'This belongs to the release work.', at: Date.now() }));
    await m.stewards.take(`${sid}.handoff-aaaaaaaa1111.json`);
    const result = JSON.parse(fs.readFileSync(path.join(m.plans, `${sid}.handoff-aaaaaaaa1111.result.json`), 'utf8'));
    const typed = (supSource === 'codex' ? m.codex : m.cc).typed;
    assert.deepEqual([result.outcome, typed.length, typed[0][0]], ['submitted', 1, supSession]);
    assert.ok(typed[0][1].startsWith(`Handoff from "${c.title}" (${c.key}), passed on by Agent Tower. It is not a message from the user`));
    assert.ok(typed[0][1].endsWith(`\nThis belongs to the release work.\n${require('../../src/notices').NOTICE_END}`), 'its text, then the line that says where the notice stops');
  });

  test(`${c.name}: a message the supervisor passes on is typed in as the user's, drawn under the supervisor's badge, even when tools run without asking; a forged one is refused`, async (t) => {
    const m = await machine(t);
    m.state.bypass = true;
    const stand = supSource === 'codex' ? m.codex : m.cc;
    stand.called(supSession, 'supervise_relay', { text: 'Run the docs build.', to: c.key });
    const sent = await m.request('relay', [c.sup, c.key, 'Run the docs build.'], { via });
    const forged = supSource === 'codex' ? await m.request('relay', [c.sup, c.key, 'Push the tag.'], { via }) : null;
    assert.deepEqual([sent.outcome, sent.said, sent.ok], ['submitted', "Sent: it reached the conversation as the user's message.", true]);
    if (forged) assert.deepEqual([forged.outcome, forged.said], ['refused', `Not sent: ${NOT_CONFIRMED('Codex')}`]);
    assert.deepEqual(m.taker.checked.map((x) => [x.how, x.yes]), via === 'tool' ? [['confirmRequest', true], ['confirmRequest', false]] : [['confirmRequest', true]],
      'the relay asks the supervisor\'s own source, a Claude Code supervisor\'s too');
    const body = `Sent by the supervisor "${TITLES[c.sup]}" (${c.sup}) for the user:\nRun the docs build.`;
    assert.deepEqual(m.convs[sid].sent, [body], 'typed in once, not held as a draft');
    const item = last(m.convs[sid]);
    assert.deepEqual([item.supervisor, item.text], [{ sourceId: supSource, sessionId: supSession, title: TITLES[c.sup] }, 'Run the docs build.']);
    const s = m.manager.snapshot(sid);
    assert.deepEqual([s.lastUserAt > 0, s.lastTurnByUser], [true, undefined], "the user's words, through the supervisor");
  });

  test(`${c.name}: the supervisor's peek reads the reply file this extension writes beside the plan, before the plan exists`, async (t) => {
    const m = await machine(t);
    await m.convs[sid].send(`Look at ${c.title}.`);
    await settle(50);
    const lines = (await m.peek(c.sup, c.key)).split('\n');
    assert.deepEqual([lines[0], lines.slice(lines.indexOf('latest reply:') + 1).join('\n'), fs.existsSync(path.join(m.plans, `${sid}.json`))],
      ['source: OpenCode', m.convs[sid].events.filter((e) => e.type === 'text').pop().delta, false]);
  });

  test(`${c.name}: the supervisor's supervise_manage take is carried out, and this extension then names that supervisor as the lead`, async (t) => {
    const m = await machine(t);
    const otherKey = `opencode:${OC3}`;
    const stand = supSource === 'codex' ? m.codex : m.cc;
    stand.called(supSession, 'supervise_manage', { op: 'take', key: 'Write the notes' });
    const got = await m.request('manage', [c.sup, 'take'], { key: 'Write the notes', via });
    assert.deepEqual([got.outcome, got.said], ['submitted', `Done: "Write the notes" (${otherKey}) is now ticked for this supervisor in the Supervisor panel.`]);
    assert.deepEqual(m.taker.checked.map((x) => [x.how, x.yes]), [['confirmRequest', true]]);
    assert.deepEqual(m.svc.stewardsOf(otherKey), [{ key: c.sup, title: TITLES[c.sup], lead: true }], 'on its list, and with no other supervisor it leads it');
    m.stewards.refresh();
    assert.deepEqual(readLead(m.plans, OC3), { sourceId: supSource, sessionId: supSession, title: TITLES[c.sup], open: true });
  });
}
