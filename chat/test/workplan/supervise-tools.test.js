// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode conversation as a supervisor, through the plugin against a fake OpenCode 2 context, with the real
 * supervise-tool.js, the shared supervising.js, peeking.js and steward.js, started with this Node through Agent Tower's
 * Node launcher in the test's home folder (launcher-home.js). The supervisors'
 * table is written in the form the Supervisor panel uses, and the test stands in for the window: it takes each
 * request from the relay folder, has the extension's checks (src/host/supervise.js) confirm it from the call the
 * request carries, and answers. The tests cover which tools are in the set, what each passes and returns, and what each
 * turn of a supervisor carries: its list, and the supervisor skill when it has not had it since its last compaction.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { nodeLauncher } = require('./launcher-home');
const { createSuperviseChecks } = require('../../src/host/supervise');
const { supervisorsFolder } = require('../supervisors-folder');
const { stoppedRuns } = require('./stopped-runs');

const plugin = require('../../opencode-plugin/agent-work-plan/index.js');

const ROOT = path.join(__dirname, '..', '..');
const HOOKS = path.join(ROOT, 'opencode-plugin', 'agent-work-plan', 'hooks');
const SKILL = path.join(ROOT, 'opencode-plugin', 'skills', 'supervisor', 'SKILL.md');
const SUP = 'ses_0000000000SUPERVISOR001';
const OTHER = 'ses_0000000000NOTASUPERVSR';
const LOOKED = 'ses_0000000000LOOKEDAFTER1';
const OC = `opencode-plus:${LOOKED}`;
const CX = 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
const CC_LEAD = 'aaaaaaaa-1111-4222-8333-444444444444';
const CX_LEAD = 'codex:0199ffff-1111-7222-8333-444455556666';
const TOOLS = ['supervise_list', 'supervise_peek', 'supervise_relay', 'supervise_manage', 'supervise_take_lead', 'supervise_hand_over', 'supervise_model',
  'supervise_open', 'supervise_resume', 'supervise_close', 'supervise_archive', 'supervise_transfer', 'supervise_draft'];

/* The plugin as the extension installs it, beside its skills, and Agent Tower's supervisors folder with the table that
   makes SUP a supervisor: it leads an OpenCode and a Codex conversation and observes a Claude Code one. */
function makeEnv(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-suptool-'));
  const hooks = path.join(root, 'opencode-plugin', 'agent-work-plan', 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const n of fs.readdirSync(HOOKS)) if (n.endsWith('.js')) fs.copyFileSync(path.join(HOOKS, n), path.join(hooks, n));
  fs.mkdirSync(path.join(root, 'opencode-plugin', 'skills', 'supervisor'), { recursive: true });
  fs.copyFileSync(SKILL, path.join(root, 'opencode-plugin', 'skills', 'supervisor', 'SKILL.md'));
  const home = path.join(root, 'home');
  const plans = path.join(home, 'plans');
  fs.mkdirSync(plans, { recursive: true });
  const claude = path.join(root, 'claude');
  const data = supervisorsFolder(path.join(root, 'agent-tower'));
  const codexPlans = path.join(root, 'codex-plans');
  fs.mkdirSync(codexPlans);
  const log = path.join(root, 'plugin.jsonl');
  const saved = {};
  const env = { AGENT_TOWER_CHAT_HOOKS_DIR: hooks, AGENT_TOWER_CHAT_HOME: home, CLAUDE_CONFIG_DIR: claude,
    AGENT_WORK_PLAN_HOME: path.join(root, 'agent-tower'), AGENT_TOWER_CHAT_PLAN_LOG: log, HOME: home, USERPROFILE: home };
  for (const [k, v] of Object.entries(env)) { saved[k] = process.env[k]; process.env[k] = v; }
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  nodeLauncher.write({ home, execPath: process.execPath, electron: false });
  const cxPlan = path.join(codexPlans, `${CX.slice(6)}.json`);
  const table = (stewards) => fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify({ version: 5, stewards,
    leads: { [OC]: { lead: `opencode-plus:${SUP}`, term: 1, at: 1, why: 'first' }, [CX]: { lead: `opencode-plus:${SUP}`, term: 1, at: 1, why: 'first' },
      [CC]: { lead: CC_LEAD, term: 1, at: 1, why: 'first' } }, tickets: {} }));
  /* The three joined the list just now, so each is active and gets its line in the list (steward.py active_of). */
  const joined = Date.now();
  const supervising = {
    [`opencode-plus:${SUP}`]: { manages: [OC, CX, CC], at: 2, title: 'OpenCode lead', names: { [OC]: 'Docs pass', [CX]: 'Port the parser', [CC]: 'Release work' },
      paths: { [OC]: path.join(plans, `${LOOKED}.json`), [CX]: cxPlan }, since: { [OC]: joined, [CX]: joined, [CC]: joined } },
    [CC_LEAD]: { manages: [CC], at: 1, title: 'Release lead', names: { [CC]: 'Release work' } },
  };
  table(supervising);
  fs.writeFileSync(path.join(plans, `${LOOKED}.reply.json`), JSON.stringify({ format: 1, at: Date.now(), lastUserAt: Date.UTC(2026, 11, 1, 10),
    said: [{ text: 'Write the docs for the flag.', at: Date.UTC(2026, 11, 1, 10) }], reply: 'The docs pass is done.' }));
  fs.writeFileSync(cxPlan.replace(/\.json$/, '.reply.json'), JSON.stringify({ format: 1, at: Date.now(), lastUserAt: 1, said: [], reply: 'The parser is ported.' }));
  return { root, hooks, home, plans, data, relay: path.join(data, 'relay'), table, supervising,
    config: (value) => fs.writeFileSync(path.join(plans, 'config.json'), JSON.stringify(value)),
    logged: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []) };
}

function fakeCtx() {
  const hooks = {};
  const toolRegs = [];
  const ctx = {
    app: { version: '2.4.1' },
    location: { directory: '/work/repo' },
    session: {
      async hook(name, cb) { hooks[name] = cb; return { dispose: async () => { delete hooks[name]; } }; },
      async context() { return []; },
      async synthetic() { return { id: 'x' }; },
    },
    tool: {
      async transform(cb) {
        const added = [];
        cb({ add: (t) => added.push(t) });
        const reg = { added, disposed: false, dispose: async () => { reg.disposed = true; } };
        toolRegs.push(reg);
        return reg;
      },
    },
    event: { subscribe: ({ signal }) => (async function* idle() { await new Promise((r) => signal.addEventListener('abort', r)); })() },
  };
  const live = () => toolRegs.filter((r) => !r.disposed).flatMap((r) => r.added);
  return { ctx, hooks, live, tool: (name) => live().find((x) => x.name === name) };
}

let turns = 0;
/* One user message in `sessionID`; returns what the plugin added to it. */
async function turn(f, sessionID, text = 'How are they doing?') {
  const ev = { sessionID, messageID: `msg_${++turns}`, prompt: { text, files: [] }, metadata: {} };
  await f.hooks.prompt(ev);
  return String((ev.metadata || {}).agentWorkPlan || '');
}

/*
 * Stands in for Agent Tower's window: it takes each request by renaming it, asks `checks` (the extension's,
 * through madeRequest as Agent Tower's confirmRequest() would) with the fields of the request's call other than tool and
 * text, together with the request's at and via, and answers with `answer(request)` when confirmed.
 */
function window(env, checks, answer) {
  const seen = [];
  let busy = false;
  const KIND = { send: 'relay', rename: 'relay', take: 'manage', drop: 'manage', all: 'manage', new: 'manage', 'take-lead': 'take-lead', 'hand-over': 'hand-over', model: 'model',
    open: 'open', resume: 'resume', close: 'close', archive: 'archive', transfer: 'transfer', draft: 'draft' };
  const pump = async () => {
    if (busy) return;
    busy = true;
    try {
      let names = [];
      try { names = fs.readdirSync(env.relay); } catch (_) { return; }
      for (const n of names) {
        const m = /^([0-9a-f-]{36})\.v4\.json$/.exec(n);
        if (!m) continue;
        const held = path.join(env.relay, `${m[1]}.taken-${process.pid}`);
        try { fs.renameSync(path.join(env.relay, n), held); } catch (_) { continue; }
        const r = JSON.parse(fs.readFileSync(held, 'utf8'));
        const { tool, text, ...rest } = r.call || {};
        const [sourceId, sessionId] = [r.caller.slice(0, r.caller.indexOf(':')), r.caller.slice(r.caller.indexOf(':') + 1)];
        const yes = sourceId === 'opencode-plus' && await checks.madeRequest(sessionId, KIND[r.action], text, { ...rest, at: r.at, via: r.via });
        seen.push({ request: r, tool, confirmed: yes });
        const out = path.join(env.relay, `${m[1]}.result.json`);
        fs.writeFileSync(`${out}.tmp`, JSON.stringify(yes ? answer(r) : { outcome: 'refused', reason: 'Agent Tower has no record of that call.' }));
        fs.renameSync(`${out}.tmp`, out);
        fs.unlinkSync(held);
      }
    } finally { busy = false; }
  };
  const timer = setInterval(() => { pump().catch(() => {}); }, 30);
  return { seen, stop: () => clearInterval(timer) };
}

function conversation() {
  const listeners = new Set();
  let n = 0;
  return { on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    call(name, input) { for (const fn of [...listeners]) fn({ type: 'toolCall', id: `c${++n}`, name, input }); } };
}

test('the thirteen tools are registered only while a session seen here supervises, whether plans are on or off, and a session that does not supervise is refused', async (t) => {
  const env = makeEnv(t);
  env.table({});
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  await turn(f, OTHER);
  await turn(f, SUP);
  assert.deepEqual(f.live().map((x) => x.name).filter((n) => n.startsWith('supervise_')), [], 'nobody supervises yet');
  env.table(env.supervising);
  await turn(f, SUP);
  assert.deepEqual(f.live().map((x) => x.name).filter((n) => n.startsWith('supervise_')), TOOLS);
  const props = Object.fromEntries(TOOLS.map((n) => [n, Object.keys(f.tool(n).input.properties)]));
  assert.deepEqual(props, { supervise_list: [], supervise_peek: ['key', 'said'], supervise_relay: ['to', 'text', 'action', 'asked'],
    supervise_manage: ['op', 'key', 'value'], supervise_take_lead: ['key', 'ask'], supervise_hand_over: ['key', 'text'], supervise_model: ['key', 'model', 'effort'],
    supervise_open: ['folder', 'text', 'agent', 'model', 'effort', 'temp', 'tab', 'show', 'worktree', 'base'], supervise_resume: ['to', 'text', 'tab', 'show'],
    supervise_close: ['to', 'confirmed'], supervise_archive: ['ids'], supervise_transfer: ['to', 'ids', 'auto', 'text'], supervise_draft: ['to', 'row', 'text'] });
  const six = TOOLS.slice(7);
  assert.deepEqual(Object.fromEntries(six.map((n) => [n, f.tool(n).input.required])), { supervise_open: ['folder', 'text'], supervise_resume: ['to'],
    supervise_close: ['to'], supervise_archive: ['ids'], supervise_transfer: ['to', 'ids'], supervise_draft: ['to', 'row', 'text'] }, 'the parameters each requires');
  assert.deepEqual(six.map((n) => f.tool(n).input.additionalProperties), six.map(() => false));
  assert.deepEqual(f.tool('supervise_open').input.properties.agent.enum,
    Object.keys(require('../../opencode-plugin/agent-work-plan/hooks/supervising.js').AGENTS), 'the agents an open names: those of the plugin\'s own supervising.js');
  const types = Object.fromEntries(six.map((n) => [n, Object.values(f.tool(n).input.properties).map((p) => p.type)]));
  assert.deepEqual(types, { supervise_open: ['string', 'string', 'string', 'string', 'string', 'boolean', 'boolean', 'boolean', 'string', 'string'], supervise_resume: ['string', 'string', 'boolean', 'boolean'],
    supervise_close: ['string', 'boolean'], supervise_archive: ['string'], supervise_transfer: ['string', 'string', 'boolean', 'string'], supervise_draft: ['string', 'string', 'string'] });
  for (const n of TOOLS) {
    const out = await f.tool(n).execute({ key: OC, to: OC, text: 'x', op: 'take', folder: env.root, ids: OC, row: '1' }, { sessionID: OTHER });
    assert.match(out.content, /^Not done: this conversation is not a supervisor now\. To make it one, the user picks it as the supervisor in Agent Tower's Supervisor panel/, n);
  }
  assert.equal(fs.existsSync(env.relay), false, 'a session that does not supervise writes no request');
  env.config({ enabled: false });
  await turn(f, SUP);
  assert.deepEqual(f.live().map((x) => x.name), ['set_title', 'resources', ...TOOLS], 'plans off: the plan tools go, the supervisor tools stay');
  env.table({});
  await turn(f, SUP);
  assert.deepEqual(f.live().map((x) => x.name), ['set_title', 'resources'], 'no longer a supervisor');
});

test('supervise_list and supervise_peek run the shared scripts, and supervise_list does not change what the next turn\'s list is compared with', async (t) => {
  const env = makeEnv(t);
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  await turn(f, SUP);
  const ctx = { sessionID: SUP };
  const seenFile = path.join(env.data, `opencode-plus__${SUP}.steward-seen`);
  fs.rmSync(seenFile, { force: true });
  const list = (await f.tool('supervise_list').execute({}, ctx)).content;
  assert.match(list, /^You are the supervisor of 3 conversations the user picked for you in the Supervisor panel \(1 Claude Code, 1 Codex, 1 OpenCode\)/, 'Claude Code first, then the other agents by name');
  assert.match(list, /supervise_relay/);
  for (const line of [`- "Docs pass" (${OC}, OpenCode): lead;`, `- "Port the parser" (${CX}, Codex): lead;`, `- "Release work" (${CC}): observer (lead: "Release lead");`]) {
    assert.ok(list.includes(line), line);
  }
  assert.equal(fs.existsSync(seenFile), false, 'supervise_list records nothing');
  const peek = (await f.tool('supervise_peek').execute({ key: OC }, ctx)).content.split('\n');
  assert.deepEqual([peek[0], peek[1], peek.slice(peek.indexOf('latest reply:') + 1).join('\n')],
    ['source: OpenCode', 'title: "Docs pass"; who set it is not recorded.', 'The docs pass is done.']);
  assert.equal((await f.tool('supervise_peek').execute({ key: CX }, ctx)).content.split('\n').pop(), 'The parser is ported.');
  assert.deepEqual((await f.tool('supervise_peek').execute({ key: OC, said: true }, ctx)).content.split('\n'), ['2026-12-01 10:00:00 UTC:', '  Write the docs for the flag.']);
  assert.match((await f.tool('supervise_peek').execute({ key: 'not a key' }, ctx)).content, /^Not done: not a key is neither a Claude Code session id nor a key/);
});

test('supervise_list and supervise_peek, with no time limit of their own, get the plugin\'s 15 seconds or the shorter one AGENT_TOWER_CHAT_SCRIPT_TIMEOUT_MS gives; a tool with its own limit keeps it', async (t) => {
  makeEnv(t);
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  await turn(f, SUP);
  const ctx = { sessionID: SUP };
  const reads = async () => [(await f.tool('supervise_list').execute({}, ctx)).content, (await f.tool('supervise_peek').execute({ key: OC }, ctx)).content];
  for (const [given, ms] of [[undefined, 15000], [2000, 2000], ['60000', 15000], ['abc', 15000]]) {
    const said = `Not done: the tool did not finish within ${ms / 1000} seconds.`;
    assert.deepEqual(await stoppedRuns(given, reads), { result: [said, said], limits: [ms, ms] }, `AGENT_TOWER_CHAT_SCRIPT_TIMEOUT_MS=${given}`);
  }
  const relay = await stoppedRuns(2000, async () => (await f.tool('supervise_relay').execute({ to: OC, text: 'Go on.' }, ctx)).content);
  assert.deepEqual(relay, { result: 'Unclear whether it was done: the tool did not finish within 75 seconds. Do not call it again for the same thing.', limits: [75000] });
});

test('with no Node to run supervise-tool.js the tools say so and write no request', async (t) => {
  const env = makeEnv(t);
  fs.rmSync(path.join(env.home, '.agent-tower'), { recursive: true, force: true });
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  await turn(f, SUP);
  const NOT = 'Not done: the supervisor tools found no Node.js to run on this machine. Open VS Code with Agent Tower on this machine once, or put node on PATH.';
  assert.deepEqual([(await f.tool('supervise_list').execute({}, { sessionID: SUP })).content,
    (await f.tool('supervise_relay').execute({ to: OC, text: 'Go on.' }, { sessionID: SUP })).content], [NOT, NOT]);
  assert.equal(fs.existsSync(env.relay), false, 'no request');
});

test('each request tool writes the shared functions\' request with the caller\'s key, via tool and the call as given, and the extension confirms it', async (t) => {
  const env = makeEnv(t);
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  await turn(f, SUP);
  const checks = createSuperviseChecks({ confirmMs: 2000, pollMs: 20 });
  const conv = conversation();
  checks.track(SUP, conv);
  t.after(() => checks.dispose());
  const w = window(env, checks, (r) => ({
    send: { outcome: 'submitted', reason: '' },
    rename: { outcome: 'submitted', reason: '' },
    take: { outcome: 'submitted', reason: 'Ticked.' },
    'take-lead': { outcome: 'ask', reason: '', question: 'Shall OpenCode lead take over "Release work" from "Release lead"?' },
    'hand-over': { outcome: 'submitted', reason: '', lead: CX_LEAD, leadTitle: 'Codex lead' },
    model: { outcome: 'set', reason: '', model: 'amazon-bedrock/model-b', effort: 'high', label: 'Model B', from: { model: 'amazon-bedrock/model-a', effort: 'low' } },
  })[r.action]);
  t.after(() => w.stop());
  const ctx = { sessionID: SUP };
  /* The model's call: OpenCode reports it to the extension as the tool starts. */
  const run = async (name, input) => { conv.call(name, input); return (await f.tool(name).execute(input, ctx)).content; };
  const CALLS = [
    ['supervise_relay', { to: OC, text: 'Run the docs build.' }, { action: 'send', to: OC, text: 'Run the docs build.' },
      { tool: 'supervise_relay', text: 'Run the docs build.', to: OC, action: 'send', asked: false }, "Sent: it reached the conversation as the user's message."],
    ['supervise_relay', { to: CX, text: 'Parser port', action: 'rename', asked: true }, { action: 'rename', to: CX, text: 'Parser port', asked: true, source: 'codex' },
      { tool: 'supervise_relay', text: 'Parser port', to: CX, action: 'rename', asked: true }, 'Renamed.'],
    ['supervise_manage', { op: 'take', key: ' Docs pass ' }, { action: 'take', to: 'Docs pass', text: '' },
      { tool: 'supervise_manage', text: '', op: 'take', key: ' Docs pass ', value: '' }, 'Done: Ticked.'],
    ['supervise_take_lead', { key: CC, ask: true }, { action: 'take-lead', to: CC, text: '', ask: true },
      { tool: 'supervise_take_lead', text: '', key: CC, ask: true }, /^Ask the user this, word for word, and end your turn without acting on the conversation:\n\nShall OpenCode lead take over/],
    ['supervise_hand_over', { key: CX, text: 'Over to the Codex lead.' }, { action: 'hand-over', to: CX, text: 'Over to the Codex lead.' },
      { tool: 'supervise_hand_over', text: 'Over to the Codex lead.', key: CX }, `Handed over: the note was sent to "Port the parser", and "Codex lead" (${CX_LEAD}) leads it now; you observe it.`],
    ['supervise_model', { key: OC, model: 'amazon-bedrock/model-b', effort: 'high' }, { action: 'model', to: OC, text: '', model: 'amazon-bedrock/model-b', effort: 'high', source: 'opencode-plus' },
      { tool: 'supervise_model', text: '', key: OC, model: 'amazon-bedrock/model-b', effort: 'high' },
      'Set: "Docs pass" uses Model B, effort high, from its next message (it used amazon-bedrock/model-a, effort low). A turn running now keeps the old one.'],
  ];
  for (const [name, input, fields, call, said] of CALLS) {
    const before = w.seen.length;
    const out = await run(name, input);
    const got = w.seen.slice(before);
    assert.equal(got.length, 1, `${name}: one request`);
    const r = got[0].request;
    for (const [k, v] of Object.entries(fields)) assert.deepEqual(r[k], v, `${name}: ${k}`);
    assert.deepEqual([r.caller, r.steward, r.via, r.call, got[0].confirmed], [`opencode-plus:${SUP}`, `opencode-plus:${SUP}`, 'tool', call, true], name);
    if (said instanceof RegExp) assert.match(out, said, name); else assert.equal(out, said, name);
  }
  /* A forged request: no call of this conversation matches it, so the window refuses it and asks nothing else. */
  const before = w.seen.length;
  const forged = (await f.tool('supervise_relay').execute({ to: OC, text: 'Push the tag.' }, ctx)).content;
  assert.deepEqual([forged, w.seen.slice(before).map((s) => s.confirmed)], ['Not sent: Agent Tower has no record of that call.', [false]]);
  const refused = (await f.tool('supervise_relay').execute({ to: OC, text: 'x', action: 'close' }, ctx)).content;
  assert.equal(refused, "Not done: there is no action 'close'; use send or rename.", 'checked before a request is written');
  assert.equal(w.seen.length, before + 1);
});

test('open, resume, close, archive, transfer and draft write the shared functions\' requests with the call as given, which the extension confirms, and say what the window answered', async (t) => {
  const env = makeEnv(t);
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  await turn(f, SUP);
  const checks = createSuperviseChecks({ confirmMs: 2000, pollMs: 20 });
  const conv = conversation();
  checks.track(SUP, conv);
  t.after(() => checks.dispose());
  const NEW_CX = '0199bbbb-1111-7222-8333-444455556666';
  const NEW_OC = 'ses_0000000000OPENEDHERE01';
  /* The window's answer to each request, by its action and, for an open, whether it named an agent. */
  const answers = {
    open: (r) => (r.agent ? { outcome: 'submitted', reason: '', sessionId: NEW_CX, key: `codex:${NEW_CX}`, shown: 'front', ticked: true, temporary: true,
      agent: 'codex', model: 'gpt-5.1-codex', effort: 'high' }
      : { outcome: 'submitted', reason: '', sessionId: NEW_OC, key: `opencode:${NEW_OC}`, shown: 'none', ticked: true }),
    /* With show, no window opened the tab asked for: the conversation host says so and why. */
    resume: (r) => (r.show ? { outcome: 'submitted', reason: '', opened: true, shown: 'none', shownWhy: 'no VS Code window has /work/notes as its first folder' }
      : { outcome: 'submitted', reason: '', opened: true, shown: r.tab ? 'background' : 'none' }),
    close: (r) => (r.confirmed ? { outcome: 'submitted', reason: '' }
      : { outcome: 'refused', reason: 'busy: it is at work; ask the user, and call supervise_close again with confirmed true if they still want it closed' }),
    archive: () => ({ outcome: 'submitted', reason: '', results: [{ sessionId: OC, outcome: 'archived', title: 'Docs pass' }] }),
    transfer: () => ({ outcome: 'submitted', reason: '', results: [{ key: CX, title: 'Port the parser', outcome: 'moved' }],
      said: { at: Date.UTC(2026, 11, 1, 10), text: 'Move the parser work to the release lead.' },
      targetLine: `"Release lead" (${CC_LEAD}) leads it; Agent Tower sent it one notice that lists it.` }),
    draft: () => ({ outcome: 'drafted', reason: '' }),
  };
  const w = window(env, checks, (r) => answers[r.action](r));
  t.after(() => w.stop());
  const ctx = { sessionID: SUP };
  const run = async (name, input) => { conv.call(name, input); return (await f.tool(name).execute(input, ctx)).content; };
  const folder = env.root;
  const TICKED = ' It is now ticked for you in the Supervisor panel. You are its lead supervisor.';
  const OBSERVED = `"Release work" is led by "Release lead" (${CC_LEAD}); you observe it. To act on it, call supervise_take_lead with key ${CC} and ask true.`;
  const CALLS = [
    ['supervise_open', { folder, text: 'Port the lexer.', agent: 'codex', model: 'gpt-5.1-codex', effort: 'high', temp: true, show: true },
      { action: 'open', to: folder, text: 'Port the lexer.', agent: 'codex', model: 'gpt-5.1-codex', effort: 'high', temp: true, show: true, tab: undefined },
      { tool: 'supervise_open', text: 'Port the lexer.', folder, temp: true, agent: 'codex', model: 'gpt-5.1-codex', effort: 'high', show: true },
      'Opened: a new conversation was started and its first message sent. It is a Codex conversation, started with gpt-5.1-codex, effort high. Its tab '
        + `opened in front, and its window was brought to the front.${TICKED} It is a temporary conversation: the session list does not show it, and it is `
        + `deleted from disk a while after it is closed.\nIts key: codex:${NEW_CX}`],
    /* False booleans and an empty agent, model and effort are left out of the request and its call, and still match the call. */
    ['supervise_open', { folder, text: ' Write the notes. ', agent: '', model: '', effort: '', temp: false, tab: false, show: false },
      { action: 'open', to: folder, text: 'Write the notes.', agent: undefined, model: undefined, effort: undefined, temp: undefined, tab: undefined, show: undefined },
      { tool: 'supervise_open', text: ' Write the notes. ', folder, temp: false },
      `Opened: a new conversation was started and its first message sent. No tab was opened for it: it runs in the background, and the user sees it when they open it.${TICKED}\nIts key: opencode:${NEW_OC}`],
    ['supervise_resume', { to: CX, text: 'Go on with the port.', tab: true },
      { action: 'resume', to: CX, text: 'Go on with the port.', tab: true, show: undefined, term: 1, source: 'codex' },
      { tool: 'supervise_resume', text: 'Go on with the port.', to: CX, tab: true },
      "Opened: the conversation was opened in a VS Code window, and the message was sent as the user's message. Its tab opened in the background, so the "
        + "user's window and tab did not change; Agent Tower told the user where it opened, with a Show button."],
    ['supervise_resume', { to: CX, text: 'Show the notes.', show: true },
      { action: 'resume', to: CX, text: 'Show the notes.', tab: undefined, show: true, term: 1, source: 'codex' },
      { tool: 'supervise_resume', text: 'Show the notes.', to: CX, show: true },
      "Opened: the conversation was opened with no tab, and the message was sent as the user's message. No tab was opened for it, though one was asked for: "
        + 'no VS Code window has /work/notes as its first folder. It runs in the background, and the user sees it when they open it.'],
    ['supervise_resume', { to: CX }, { action: 'resume', to: CX, text: '', tab: undefined, term: 1, source: 'codex' }, { tool: 'supervise_resume', text: '', to: CX },
      'Opened: the conversation was opened with no tab. It runs in the background, and the user sees it when they open it.'],
    ['supervise_close', { to: OC }, { action: 'close', to: OC, text: '', confirmed: undefined, term: 1, source: 'opencode-plus' },
      { tool: 'supervise_close', text: '', to: OC, confirmed: false },
      'Not done: busy: it is at work; ask the user, and call supervise_close again with confirmed true if they still want it closed.'],
    ['supervise_close', { to: OC, confirmed: true }, { action: 'close', to: OC, text: '', confirmed: true, term: 1, source: 'opencode-plus' },
      { tool: 'supervise_close', text: '', to: OC, confirmed: true },
      "Closed: the conversation's tab was closed; it is not deleted and can be opened again from the session list."],
    /* The one it observes is named and reported, and left out of the request's ids. */
    ['supervise_archive', { ids: `${OC}  ${CC}` }, { action: 'archive', to: OC, text: '', ids: [OC], named: [OC, CC], terms: { [OC]: 1 } },
      { tool: 'supervise_archive', text: '', ids: `${OC}  ${CC}` },
      `Archived: "Docs pass" (${OC}).\nNot archived: "Release work" (${CC}): ${OBSERVED}`],
    ['supervise_transfer', { to: CC_LEAD, ids: CX }, { action: 'transfer', to: CC_LEAD, text: '', ids: [CX], named: [CX], terms: { [CX]: 1 }, saidAt: 0, auto: undefined },
      { tool: 'supervise_transfer', text: '', to: CC_LEAD, ids: CX, auto: false },
      `The user's message that asked for it: 2026-12-01 10:00:00 UTC, "Move the parser work to the release lead."\nMoved: "Port the parser" (${CX}).\n`
        + `"Release lead" (${CC_LEAD}) leads it; Agent Tower sent it one notice that lists it.`],
    ['supervise_draft', { to: OC, row: '2.1', text: 'Yes, ship it.' }, { action: 'draft', to: OC, text: 'Yes, ship it.', row: '2.1', term: 1 },
      { tool: 'supervise_draft', text: 'Yes, ship it.', to: OC, row: '2.1' },
      "Drafted: it is now the draft of that question in Agent Tower's Answer view, in the VS Code window that shows you. Nothing was sent; the user may "
        + 'change it and send it as their own answer. Tell the user in one line that it is there.'],
  ];
  for (const [name, input, fields, call, said] of CALLS) {
    const before = w.seen.length;
    const out = await run(name, input);
    const got = w.seen.slice(before);
    assert.equal(got.length, 1, `${name}: one request`);
    const r = got[0].request;
    for (const [k, v] of Object.entries(fields)) assert.deepEqual(r[k], v, `${name}: ${k}`);
    assert.deepEqual([r.caller, r.steward, r.via, r.call, got[0].confirmed], [`opencode-plus:${SUP}`, `opencode-plus:${SUP}`, 'tool', call, true], name);
    if (said instanceof RegExp) assert.match(out, said, name); else assert.equal(out, said, name);
  }
  /* The shared functions' checks refuse these before a request is written. */
  const before = w.seen.length;
  const REFUSED = [
    ['supervise_open', { folder, text: 'x', effort: 'high' }, 'Not done: an effort needs a model: the efforts depend on the model.'],
    ['supervise_open', { folder, text: 'x', agent: 'gemini' }, "Not done: there is no agent 'gemini'; name one of claude, codex, antigravity, opencode."],
    ['supervise_open', { folder, text: 'x', tab: true, show: true }, 'Not done: give tab or show, not both.'],
    ['supervise_open', { folder: 'docs', text: 'x' }, "Not done: the folder is an absolute path, not 'docs'."],
    ['supervise_open', { folder, text: '  ' }, 'Not done: the first message is empty.'],
    ['supervise_draft', { to: OC, row: 'two', text: 'x' }, "Not done: the row is a row number such as 3 or 2.1, not 'two'."],
    ['supervise_transfer', { to: OC, ids: CX }, `Not done: ${OC} is not a Claude Code session id; conversations move only to a Claude Code conversation.`],
    ['supervise_transfer', { to: CC_LEAD, ids: CX, auto: true, text: 'It is release work.' },
      `Not moved: "Port the parser" (${CX}): it did not join your list through New conversations, or the user ticked, unticked or moved it since; `
        + "move it only at the user's request.\nNot done: none of them can be moved."],
    ['supervise_archive', { ids: CC }, `Not archived: "Release work" (${CC}): ${OBSERVED}\nNot done: you lead none of them.`],
    ['supervise_close', { to: CC }, `Not done: ${OBSERVED}`],
    ['supervise_draft', { to: CC, row: '1', text: 'Yes.' }, `Not done: ${OBSERVED}`],
  ];
  for (const [name, input, said] of REFUSED) {
    const out = await run(name, input);
    if (said instanceof RegExp) assert.match(out, said, `${name} ${JSON.stringify(input)}`); else assert.equal(out, said, `${name} ${JSON.stringify(input)}`);
  }
  assert.equal(w.seen.length, before, 'no request written');
});

test("each turn of a supervisor carries its list, and the supervisor skill on its first turn, after a compaction and after the skill changes", async (t) => {
  const env = makeEnv(t);
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  const skill = fs.readFileSync(SKILL, 'utf8');
  const version = require('crypto').createHash('sha1').update(fs.readFileSync(SKILL)).digest('hex').slice(0, 8);
  const HEAD = `You are a supervisor: follow the supervisor skill below (version ${version}).`;
  const body = skill.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^<!--[^\n]*-->\n/m, '').trim();
  const first = await turn(f, SUP);
  assert.match(first, /^<system-update>\n/);
  assert.match(first, /You are the supervisor of 3 conversations the user picked for you in the Supervisor panel/);
  assert.ok(first.includes(`${HEAD}\n\n${body}\n</system-update>`), 'the skill, whole, last');
  assert.ok(body.startsWith('# Acting as the user\'s supervisor') && !first.includes('name: supervisor'), 'without its frontmatter');
  const second = await turn(f, SUP);
  assert.match(second, /You are the supervisor of 3 conversations .* Nothing has changed since your previous turn\./);
  assert.ok(!second.includes(HEAD), 'not again on the next turn');
  fs.writeFileSync(path.join(env.plans, `${SUP}.compacted`), 'after-compaction-1');
  const after = await turn(f, SUP);
  assert.ok(after.includes(HEAD) && after.includes('Where they stand now:'), 'after a compaction: the skill and the whole list');
  assert.ok(!(await turn(f, SUP)).includes(HEAD));
  fs.writeFileSync(path.join(env.plans, 'stewards-told', `${SUP}.supervisor.json`), JSON.stringify({ skill: '00000000', compacted: 'after-compaction-1' }));
  assert.ok((await turn(f, SUP)).includes(HEAD), 'a version it was not given');
  const other = await turn(f, OTHER);
  assert.ok(!/supervisor/i.test(other), 'a session that does not supervise gets neither');
  env.config({ enabled: false });
  assert.match(await turn(f, SUP), /You are the supervisor of 3 conversations/, 'plans off, the list still comes');
  const ran = env.logged().filter((l) => l.kind === 'hook' && l.script === 'steward.js');
  assert.ok(ran.length >= 5 && ran.every((l) => l.via === 'run-hooks.js'), 'in the one Node run of the turn');
});

test('the supervisor skill of a copy of the plugin newer than the one the OpenCode process loaded comes with word that its tools are the earlier ones', async (t) => {
  const env = makeEnv(t);
  /* A copy of the plugin of its own, which the check replaces as Agent Tower's update does. */
  const copy = path.join(env.root, 'opencode-plugin', 'agent-work-plan', 'index.js');
  fs.copyFileSync(require.resolve('../../opencode-plugin/agent-work-plan/index.js'), copy);
  const loaded = require(copy);
  const f = fakeCtx();
  const stop = await loaded.setup(f.ctx);
  t.after(stop);
  const OLD = /This OpenCode process loaded an earlier copy of the work plan plugin than the one installed now, so its supervise_\* tools are that copy's/;
  const first = await turn(f, SUP);
  assert.match(first, /You are a supervisor: follow the supervisor skill below \(version [0-9a-f]{8}\)\.\n\n/);
  assert.doesNotMatch(first, OLD, 'the copy it loaded is the one on disk');
  fs.appendFileSync(copy, '\n// a later build\n');
  fs.appendFileSync(path.join(env.root, 'opencode-plugin', 'skills', 'supervisor', 'SKILL.md'), '\nA later skill.\n');
  const after = await turn(f, SUP);
  assert.match(after, /You are a supervisor: follow the supervisor skill below \(version [0-9a-f]{8}\)\. This OpenCode process loaded an earlier copy/);
  assert.match(after, /this conversation's OpenCode process has to be started again for the new tools/);
  assert.ok(after.includes('A later skill.'), 'with the new skill');
});

test('without run-hooks.js the list comes from steward.js run on its own', async (t) => {
  const env = makeEnv(t);
  fs.unlinkSync(path.join(env.hooks, 'run-hooks.js'));
  const f = fakeCtx();
  const stop = await plugin.setup(f.ctx);
  t.after(stop);
  assert.match(await turn(f, SUP), /You are the supervisor of 3 conversations/);
  assert.ok(env.logged().some((l) => l.kind === 'hook' && l.script === 'steward.js' && l.code === 0 && !l.via));
});
