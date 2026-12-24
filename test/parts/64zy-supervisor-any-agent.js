// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor of any agent opens, resumes, closes, archives, moves and drafts for (src/supervisors/relay.js): a Codex
 * supervisor's requests, made with its supervise_* tools (`via` 'tool', the call naming the tool), are carried out as a
 * Claude Code supervisor's are, and one whose call names another tool is refused. An open names the agent of the new
 * conversation, its model and its effort, which reach the place that opens it; an effort without a model, or an agent
 * that is not one of the four, is refused before anything starts. Archiving and moving still need the user's words in
 * the supervisor conversation. The conversation host opens a conversation of the agent asked for
 * (src/agent-host/host-supervisors.js open), with the model and effort when that agent lists them, and refuses one it
 * does not list, naming the choices (chat/src/host/open-choice.js); the module API's models() gives each model's efforts.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const CXS = 'codex:01a2abcd-0000-7000-8000-00000000aaaa';
const CC = '64ac0000-0000-4000-8000-0000000000bb';
const CX = 'codex:01a2abcd-0000-7000-8000-0000000000cc';
const T = '64ac0000-0000-4000-8000-0000000000dd';
const SUP = '64ac0000-0000-4000-8000-0000000000ee';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let clock = 2e12;
  const dir = tmp('sup-any-agent');
  const folder = tmp('sup-any-agent-folder');
  const rows = [{ key: CXS, title: 'Lead', activity: 'stopped', running: true, open: true, lastUserAt: clock - 60000 },
    { key: CC, title: 'Docs', activity: 'stopped', running: true, open: true }, { key: CX, title: 'Codex docs', activity: 'stopped', running: true, open: true },
    { key: T, title: 'Weekend', activity: 'stopped', running: true, open: true }];
  const asked = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === CXS,
    deliver: async () => ({ outcome: 'submitted', reason: '' }), confirm: async () => true,
    close: async (k, confirmed) => { asked.push(['close', k, confirmed]); return { outcome: 'closed', reason: '' }; },
    resume: async (k, text, o) => { asked.push(['resume', k, o.open]); return { outcome: 'opened', reason: '' }; },
    draft: async (k, row, text) => { asked.push(['draft', k, row, text]); return { outcome: 'drafted', reason: '' }; },
    archive: async (a, list) => { asked.push(['archive', list]); return list.map((k) => ({ sessionId: k, outcome: 'archived', reason: '' })); },
    open: async (a, f, text, o) => {
      asked.push(['open', a, o.agent, o.model, o.effort, o.open]);
      const sid = crypto.randomUUID();
      return { outcome: 'submitted', reason: '', sessionId: sid, sessionKey: sid, agent: o.agent || 'codex', model: o.model, effort: o.effort };
    } });
  const ask = async (req) => {
    const rid = crypto.randomUUID();
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    const term = (table.state(dir).leads[req.to] || {}).term;
    fs.writeFileSync(path.join(dir, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: clock, seq: 1, steward: CXS, caller: CXS, via: 'tool', term }, req)));
    await svc.take();
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
  };
  const said = (r) => r && [r.outcome, r.reason];
  try {
    table.setManaged(CXS, [CC, CX], {}, { dir, title: 'Lead', now: clock - 3600000 });
    await svc.pass();

    /* Open: the agent, model and effort the tool named reach the opener, and the answer says what it started with. */
    const opened = await ask({ action: 'open', to: folder, text: 'Start.', agent: 'claude', model: 'opus', effort: 'high',
      call: { tool: 'supervise_open', text: 'Start.', folder, temp: false, agent: 'claude', model: 'opus', effort: 'high' } });
    eq([opened && opened.outcome, opened && [opened.agent, opened.model, opened.effort], asked], ['submitted', ['claude', 'opus', 'high'], [['open', CXS, 'claude', 'opus', 'high', 'none']]],
      'a Codex supervisor opens a Claude Code conversation with the model and effort it named, and the answer says so');
    asked.length = 0;
    const own = await ask({ action: 'open', to: folder, text: 'Start.', call: { tool: 'supervise_open', text: 'Start.', folder, temp: false } });
    eq([own && own.outcome, asked.map((a) => a.slice(0, 5))], ['submitted', [['open', CXS, '', '', '']]], 'with no agent named, the opener is given none: the supervisor\'s own');
    asked.length = 0;
    const script = await ask({ action: 'open', to: folder, text: 'Start.', call: { tool: 'steward-relay.js', text: 'Start.', folder, temp: false } });
    const unmatched = await ask({ action: 'open', to: folder, text: 'Start.', agent: 'codex', call: { tool: 'supervise_open', text: 'Start.', folder, temp: false } });
    eq([said(script), said(unmatched), asked.length], [['refused', 'the call the request carries does not ask for what the request says'],
      ['refused', 'the call the request carries does not ask for what the request says'], 0],
    'a tool request whose call names the script, or leaves out the agent the request names, is refused');
    const effortAlone = await ask({ action: 'open', to: folder, text: 'Start.', effort: 'high', call: { tool: 'supervise_open', text: 'Start.', folder, temp: false, effort: 'high' } });
    const nobody = await ask({ action: 'open', to: folder, text: 'Start.', agent: 'nobody', call: { tool: 'supervise_open', text: 'Start.', folder, temp: false, agent: 'nobody' } });
    eq([effortAlone && effortAlone.outcome, /an effort needs a model/.test((effortAlone && effortAlone.reason) || ''), nobody && nobody.outcome,
      /there is no agent "nobody"; name one of claude, codex, antigravity or opencode/.test((nobody && nobody.reason) || ''), asked.length], ['refused', true, 'refused', true, 0],
    'an effort without a model, and an agent that is not one of the four, are refused before anything starts');

    /* Resume, close and draft of a conversation it leads. */
    const resumed = await ask({ action: 'resume', to: CX, text: 'Go on.', source: 'codex', tab: true, call: { tool: 'supervise_resume', text: 'Go on.', to: CX, tab: true } });
    const closed = await ask({ action: 'close', to: CC, text: '', call: { tool: 'supervise_close', text: '', to: CC, confirmed: false } });
    const drafted = await ask({ action: 'draft', to: CX, text: 'Yes, go on.', row: '2', call: { tool: 'supervise_draft', text: 'Yes, go on.', to: CX, row: '2' } });
    eq([resumed && resumed.outcome, closed && closed.outcome, drafted && drafted.outcome, asked], ['submitted', 'submitted', 'drafted',
      [['resume', CX, 'tab'], ['close', CC, false], ['draft', CX, '2', 'Yes, go on.']]], 'a Codex supervisor resumes, closes and drafts for the conversations it leads');
    asked.length = 0;

    /* Archive and move need the user's words there, within 30 minutes. */
    const archived = await ask({ action: 'archive', to: CC, ids: [CC], named: [CC], terms: {}, text: '', call: { tool: 'supervise_archive', text: '', ids: CC } });
    eq([archived && archived.outcome, (archived && archived.results || []).map((x) => [x.sessionId, x.outcome]), asked], ['submitted', [[CC, 'archived']], [['archive', [CC]]]],
      'a Codex supervisor archives a conversation it leads');
    asked.length = 0;
    const moved = await ask({ action: 'transfer', to: T, ids: [CX], named: [CX], terms: {}, text: '', call: { tool: 'supervise_transfer', text: '', to: T, ids: CX, auto: false } });
    eq([moved && moved.outcome, (moved && moved.results || []).map((x) => [x.key, x.outcome]), (table.read(dir)[T] || {}).manages], ['submitted', [[CX, 'moved']], [CX]],
      'and moves one it leads to a Claude Code conversation, which then leads it');
    rows[0].lastUserAt = clock - 31 * 60000;
    const late = await ask({ action: 'archive', to: CC, ids: [CC], named: [CC], terms: {}, text: '', call: { tool: 'supervise_archive', text: '', ids: CC } });
    eq([late && late.outcome, /only the user, typing in this supervisor conversation in the last 30 minutes, can archive conversations/.test((late && late.reason) || ''), asked.length],
      ['refused', true, 0], 'with no message from the user in the last 30 minutes, an archive is refused');
    clock += 1000;
  } finally { svc.dispose(); }

  /* steward-relay.js --open with --agent, --model and --effort, read back from its command line for the check that the
     supervisor ran it (chat/src/host/shell-calls.js): each only when given, and --model there is not a model request. */
  const { relayRequest } = require(path.join(root, 'chat', 'src', 'host', 'shell-calls.js'));
  const abs = path.join(path.sep, 'w');
  eq([relayRequest(['--open', abs, '--agent', 'codex', '--model', 'gpt-5.1', '--effort', 'high'], 'Start.\n'), relayRequest(['--open', abs, '--model', '', '--tab'], 'Start.\n'),
    relayRequest(['--open', abs, '--agent'], 'Start.\n'), relayRequest(['--open', abs, '--agent', 'codex', '--agent', 'claude'], 'Start.\n')],
  [{ kind: 'open', text: 'Start.', fields: { folder: abs, temp: false, agent: 'codex', model: 'gpt-5.1', effort: 'high' } },
    { kind: 'open', text: 'Start.', fields: { folder: abs, temp: false, tab: true } }, null, null],
  'an open names its agent, model and effort only when given, each once and with a value');

  /* The choice of model and effort, against what the agent lists. */
  const choice = require(path.join(root, 'chat', 'src', 'host', 'open-choice.js'));
  const every = [{ id: 'codex/gpt-5.1', name: 'GPT-5.1', efforts: ['low', 'medium', 'high'] }, { id: 'codex/gpt-5.1-mini', name: 'GPT-5.1 mini' },
    { id: 'claude/opus', name: 'Opus', invokeId: 'opus', efforts: ['low', 'high'] }];
  const listed = choice.ofEngine(every, 'codex');
  eq([listed.length, choice.ofEngine(every, 'claude').map((m) => m.id)], [2, ['claude/opus']], "the models of one agent among every agent's");
  eq([choice.pick(listed, 'codex', { model: 'gpt-5.1', effort: 'high' }), choice.pick(listed, 'codex', { model: 'codex/gpt-5.1' }),
    choice.pick(listed, 'codex', { model: 'GPT-5.1 mini', effort: 'xhigh' }), choice.pick(listed, 'codex', {})],
  [{ model: 'codex/gpt-5.1', effort: 'high' }, { model: 'codex/gpt-5.1', effort: '' }, { model: 'codex/gpt-5.1-mini', effort: 'xhigh' }, { model: '', effort: '' }],
  'a model by its id with or without the prefix, or by its name; an effort the model lists, or any for a model listed without efforts; none: the default');
  const wrong = choice.pick(listed, 'codex', { model: 'gpt-9' });
  const bad = choice.pick(listed, 'codex', { model: 'gpt-5.1', effort: 'ultra' });
  const empty = choice.pick([], 'opencode', { model: 'anthropic/x' });
  eq([wrong.why, bad.why, /OpenCode lists no models here now, so it cannot start with anthropic\/x/.test(empty.why || '')],
    ['Codex cannot start a conversation with gpt-9; it can start with: GPT-5.1 (gpt-5.1; low/medium/high), GPT-5.1 mini (gpt-5.1-mini)',
      'GPT-5.1 takes low, medium, high, not ultra; Codex can start with: GPT-5.1 (gpt-5.1; low/medium/high), GPT-5.1 mini (gpt-5.1-mini)', true],
    'a model or effort the agent does not list is refused, naming what it can start with');

  /* The conversation host opens a conversation of the agent asked for. */
  const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
  const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
  const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const shared = tmp('host-sup-any-agent');
  const hostFolder = tmp('host-sup-any-agent-folder');
  fs.mkdirSync(path.join(shared, 'supervisors'), { recursive: true });
  windowEntries.publisher(path.join(shared, 'supervisors'), () => ({ name: 'Window', folders: [hostFolder], sessions: [] }), { pid: process.ppid, domain: ownDomain() })();
  const created = [];
  const SOURCES = { 'claude-code': 'claude', codex: 'codex' };
  const api = {
    programHere: async () => true, onEvent: () => ({ dispose() {} }), handle: () => ({ dispose() {} }), sessions: () => [],
    hostKeyOf: (s, id) => `${SOURCES[s]}:${id}`, engineOfSource: (s) => SOURCES[s] || '', sourceIdOf: (e) => (e === 'claude' ? 'claude-code' : e),
    record: () => null, models: async (e) => (e === 'codex' ? [{ id: 'gpt-5.1', name: 'GPT-5.1', efforts: ['low', 'medium', 'high'] }] : []),
    create: async (cwd, o) => { created.push(o); return { key: `${o.engine}:01a2abcd-0000-7000-8000-0000000000ff`, id: '01a2abcd-0000-7000-8000-0000000000ff', engine: o.engine }; },
    deliver: async () => ({ outcome: 'submitted' }), windowAction: async () => ({ outcome: 'noWindow' }),
  };
  const hs = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude', 'codex'], shared, passMs: 1e9 });
  try {
    const { open } = hs.requests;
    const made = await open(SUP, hostFolder, 'Go.', { agent: 'codex', model: 'gpt-5.1', effort: 'high' });
    eq([made.outcome, made.sessionKey, made.agent, made.model, made.effort, created], ['submitted', 'codex:01a2abcd-0000-7000-8000-0000000000ff', 'codex', 'gpt-5.1', 'high',
      [{ engine: 'codex', model: 'gpt-5.1', effort: 'high' }]], 'a Claude Code supervisor opens a Codex conversation in the host with the model and effort it named');
    created.length = 0;
    const notListed = await open(SUP, hostFolder, 'Go.', { agent: 'codex', model: 'gpt-9' });
    const notTaken = await open(SUP, hostFolder, 'Go.', { agent: 'codex', model: 'gpt-5.1', effort: 'ultra' });
    const away = await open(SUP, hostFolder, 'Go.', { agent: 'opencode' });
    eq([said(notListed), notTaken.outcome, /GPT-5.1 takes low, medium, high, not ultra/.test(notTaken.reason), away.outcome, /OpenCode does not run in the conversation host/.test(away.reason), created.length],
      [['refused', 'Codex cannot start a conversation with gpt-9; it can start with: GPT-5.1 (gpt-5.1; low/medium/high)'], 'refused', true, 'notReceived', true, 0],
      'a model or effort Codex does not list is refused with its choices, and an agent the host does not run is not received, before anything starts');
    const mine = await open(SUP, hostFolder, 'Go.', {});
    eq([mine.outcome, created], ['submitted', [{ engine: 'claude' }]], 'with no agent named, one of the supervisor\'s own agent, as before');
  } finally { hs.dispose(); }

  /* The module API's models(): each model's efforts as its agent lists them. */
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const { api: m } = createModuleApi({ records: new Map(), log: () => {},
    backend: () => ({ listModels: async () => [{ id: 'codex/gpt-5.1', name: 'GPT-5.1', efforts: ['low', 'high'] }, { id: 'claude/opus', name: 'Opus' }] }) });
  eq(await m.models('codex'), [{ id: 'gpt-5.1', name: 'GPT-5.1', efforts: ['low', 'high'] }], 'models() carries the efforts a model lists');
};
