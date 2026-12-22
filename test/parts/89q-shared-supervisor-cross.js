// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Supervisors and the conversations they look after across Claude Code, Codex and OpenCode (docs/protocol.md,
 * "Supervisors in any agent"), in five pairings of supervisor and conversation: Codex and Claude Code, Codex and
 * OpenCode, OpenCode and Codex, OpenCode and Claude Code, and Claude Code and Codex. Three stand-ins register as the
 * agents' extensions do, each listing
 * 'supervise' and keeping a record of its conversations' supervise_* tool calls, which its madeRequest looks up field
 * by field. The shared scripts run as each agent's plugin carries them (shared/plugin/hooks/supervising.js, peeking.js),
 * and Agent Tower's supervisors service (src/supervisors/service.js, relay.js) takes each request from the relay folder,
 * with the core's own confirmRequest(), which asks the supervisor's agent, a Claude Code supervisor's too, and deliver().
 * The test runs the service's refresh() and take() only, so that it sends no notices of its own.
 *
 * For each pairing: a notice reaches the supervisor's agent alone, a message passed on is confirmed and a forged one is
 * not, peek() reads the conversation's latest reply, and a change of the supervisor's list goes through.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
/* Codex names a thread by a UUID, so a Codex key holds one, as a Claude Code key does on its own. */
const CX = 'codex:0199d000-1111-7222-8333-444455556666', OC = 'opencode-plus:ses_SupervisorOpen1', CC = S(1);
const CC1 = S(4), OC1 = 'opencode-plus:ses_LookedAfter01', CX1 = 'codex:0199e000-1111-7222-8333-444455556666', CC2 = S(5);
const CX2 = 'codex:0199f000-1111-7222-8333-444455556666';
const TITLES = { [CX]: 'Codex supervisor', [OC]: 'OpenCode supervisor', [CC]: 'Claude Code supervisor' };
/* One pairing each: the supervisor, the conversation, its title, and another conversation the same supervisor leads. */
const CELLS = [
  { name: 'Codex supervisor of a Claude Code conversation', sup: CX, key: CC1, title: 'Fix the build', other: OC1 },
  { name: 'Codex supervisor of an OpenCode conversation', sup: CX, key: OC1, title: 'Docs pass', other: CC1 },
  { name: 'OpenCode supervisor of a Codex conversation', sup: OC, key: CX1, title: 'Port the parser', other: CC2 },
  { name: 'OpenCode supervisor of a Claude Code conversation', sup: OC, key: CC2, title: 'Review the tests', other: CX1 },
  { name: 'Claude Code supervisor of a Codex conversation', sup: CC, key: CX2, title: 'Port the writer', other: '' },
];
const REPLIES = { [CC1]: 'The build is green again.', [OC1]: 'The docs pass is done.', [CX1]: 'The parser is ported.',
  [CC2]: 'Two tests were flaky; both are fixed.', [CX2]: 'The writer is half done.' };

/* The tool for each kind, its parameters besides text, and the defaults of those a call may leave out
   (docs/protocol.md, "Supervisor request kinds"). */
const TOOLS = { relay: 'supervise_relay', manage: 'supervise_manage', 'take-lead': 'supervise_take_lead', 'hand-over': 'supervise_hand_over' };
const NAMES = { relay: ['to', 'action', 'asked'], manage: ['op', 'key', 'value'], 'take-lead': ['key', 'ask'], 'hand-over': ['key'] };
const DEFAULTS = { relay: { action: 'send', asked: false }, manage: { key: '', value: '' }, 'take-lead': { ask: false }, 'hand-over': {} };
const NO_TEXT = ['manage', 'take-lead'];
const FIVE_MINUTES = 5 * 60e3;

const split = (key) => { const i = key.indexOf(':'); return i < 0 ? ['claude-code', key] : [key.slice(0, i), key.slice(i + 1)]; };
const plugin = (key) => ({ 'claude-code': 'claude', codex: 'codex', 'opencode-plus': 'opencode' })[split(key)[0]];

/*
 * A stand-in for one agent's extension: what deliver() typed into each of its conversations, and the supervise_* tool
 * calls they made. madeRequest looks for a call of the kind's tool by that conversation, by the same means, in the 5
 * minutes before the request, whose text and other parameters equal the request's once defaults are filled in; a
 * request with a field that is not one of the tool's parameters matches nothing.
 */
const agent = (id, label, sessions) => {
  const calls = [], typed = [], asked = [];
  const via = id === 'claude-code' ? 'command' : 'tool';
  const matches = (c, sid, kind, text, d) => c.sessionId === sid && c.tool === TOOLS[kind] && c.via === d.via && c.at < d.at && c.at >= d.at - FIVE_MINUTES
    && (NO_TEXT.includes(kind) ? '' : c.params.text) === text
    && NAMES[kind].every((n) => (n in c.params ? c.params[n] : DEFAULTS[kind][n]) === d[n]);
  const source = { protocol: 1, id, label, features: ['messages', 'supervise'], messaging: { generic: true, channels: [] },
    listConversations: async () => sessions.map((sessionId) => ({ sessionId, title: sessionId, state: 'idle', activity: 'stopped', running: true,
      lastActiveAt: Date.now(), cwd: '/' })),
    canDeliver: (sid) => sessions.includes(sid),
    deliverAnswer: async (sid, text) => { typed.push([sid, text]); return { outcome: 'submitted' }; },
    madeRequest: async (sid, kind, text, d) => {
      asked.push([sid, kind]);
      if (!TOOLS[kind] || !d || typeof d.at !== 'number') return false;
      if (Object.keys(d).filter((k) => k !== 'at' && k !== 'via').sort().join() !== NAMES[kind].slice().sort().join()) return false;
      return calls.some((c) => matches(c, sid, kind, text, d));
    } };
  const called = (sid, tool, params, ago = 1000) => { calls.push({ sessionId: sid, tool, params, at: Date.now() - ago, via }); };
  return { source, typed, asked, called, forget: () => { calls.length = 0; } };
};

module.exports = async ({ eq, tmp, root, wait, claudeData }) => {
  const line = require(path.join(root, 'src', 'supervisor-line.js'));
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const shared = path.join(root, 'shared', 'plugin');
  const hooksOf = {};
  for (const name of ['claude', 'codex', 'opencode']) {
    const dir = path.join(tmp(`cross-${name}`), 'hooks');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(dir, f));
    /* Every agent's plugin has the table reader its supervisor tools need, and its own plan_agent.js. */
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(dir, f));
    fs.copyFileSync(path.join(shared, name, 'plan_agent.js'), path.join(dir, 'plan_agent.js'));
    fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(dir, 'text-width.js'));
    hooksOf[name] = dir;
  }

  /* Claude Code's plugin data folder, for the Claude Code conversations' transcripts, and the supervisors' table in a
     folder of its own, which the scripts are told with AGENT_TOWER_SUPERVISORS: each supervisor leads the conversations
     of its pairings. */
  const config = tmp('cross-config');
  claudeData(config);
  const dir = tmp('cross-supervisors');
  const relayDir = path.join(dir, 'relay');
  const plans = tmp('cross-plans');
  const planOf = (key) => path.join(plans, `${split(key)[1]}.json`);
  const table = { version: 5, stewards: {}, leads: {}, tickets: {} };
  CELLS.forEach((c, i) => {
    const e = table.stewards[c.sup] || (table.stewards[c.sup] = { manages: [], at: i + 1, title: TITLES[c.sup], names: {}, paths: {} });
    e.manages.push(c.key);
    e.names[c.key] = c.title;
    if (c.key.includes(':')) e.paths[c.key] = planOf(c.key);
    table.leads[c.key] = { lead: c.sup, term: 1, at: 1, why: 'first' };
  });
  fs.writeFileSync(path.join(dir, 'stewards.json'), JSON.stringify(table));
  /* What each conversation last said: a Claude Code conversation in its transcript, another agent's in the reply file
     next to its plan path, before the plan exists. */
  const project = path.join(config, 'projects', '-work');
  fs.mkdirSync(project, { recursive: true });
  for (const c of CELLS) {
    if (!c.key.includes(':')) {
      fs.writeFileSync(path.join(project, `${c.key}.jsonl`), [
        { type: 'user', timestamp: '2026-12-01T10:00:00Z', message: { role: 'user', content: `${c.title}, please.` } },
        { type: 'assistant', timestamp: '2026-12-01T10:05:00Z', message: { role: 'assistant', content: [{ type: 'text', text: REPLIES[c.key] }] } },
      ].map((r) => JSON.stringify(r)).join('\n') + '\n');
    } else {
      fs.writeFileSync(planOf(c.key).replace(/\.json$/, '.reply.json'), JSON.stringify({ format: 1, at: Date.now(), lastUserAt: Date.now() - 60000,
        said: [{ text: `${c.title}, please.`, at: Date.now() - 60000 }], reply: REPLIES[c.key] }));
    }
  }

  const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9, answerPollMs: 25, supervisors: false } });
  const sessionsOf = (id) => [...new Set([CX, OC, CC, ...CELLS.map((c) => c.key)].filter((k) => split(k)[0] === id).map((k) => split(k)[1]))];
  const agents = { 'claude-code': agent('claude-code', 'Claude Code', sessionsOf('claude-code')), codex: agent('codex', 'Codex', sessionsOf('codex')),
    'opencode-plus': agent('opencode-plus', 'OpenCode', sessionsOf('opencode-plus')) };
  for (const a of Object.values(agents)) b.api.registerSource(a.source);
  await wait(150);
  const typedCount = () => Object.fromEntries(Object.entries(agents).map(([id, a]) => [id, a.typed.length]));

  /*
   * Agent Tower's supervisors service over that table, as a window runs it (src/supervisors/window.js): the session
   * table names every conversation open, the user having typed in each just now, and the service acts for the three
   * supervisors. Its confirm() is the core's confirmRequest(), recorded with its answer, and its deliver() the core's.
   */
  const confirmed = [];
  const sessions = [CX, OC, CC, ...CELLS.map((c) => c.key)].map((key) => ({ key, title: TITLES[key] || (CELLS.find((c) => c.key === key) || {}).title || key,
    cwd: '/', activity: 'stopped', running: true, open: true, lastUserAt: Date.now(), lastActiveAt: Date.now(), plan: key.includes(':') ? planOf(key) : '' }));
  const target = (key) => { const [sourceId, sessionId] = split(key); return { sourceId, sessionId }; };
  const svc = service.create({ dir, pid: process.pid, now: () => Date.now(), sessions: () => sessions, actsFor: (k) => [CX, OC, CC].includes(k),
    deliver: (k, text) => b.api.deliver(Object.assign(target(k), { text })),
    rename: async () => ({ outcome: 'done', reason: '' }), close: async () => ({ outcome: 'closed', reason: '' }),
    resume: async () => ({ outcome: 'opened', reason: '', opened: true }), open: async () => ({ outcome: 'submitted', reason: '' }),
    setModel: async () => ({ outcome: 'set', reason: '' }), draft: async () => ({ outcome: 'drafted', reason: '' }), archive: async () => [],
    confirm: async (...a) => { const yes = await b.api.confirmRequest(...a); confirmed.push({ to: a.slice(0, 4), details: a[4], yes }); return yes; } });
  const taker = { on: true, busy: false };
  const pump = async () => {
    if (!taker.on || taker.busy) return;
    taker.busy = true;
    try { svc.refresh(); await svc.take(); } finally { taker.busy = false; }
  };
  const timer = setInterval(() => { pump().catch(() => {}); }, 30);
  /* What the relay passed confirmRequest(): the caller's ids, the kind and the text, and the details less `at`. */
  const asConfirmed = (c) => c && [...c.to, Object.fromEntries(Object.entries(c.details || {}).filter(([k]) => k !== 'at')), c.yes];

  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: b.home, AGENT_TOWER_SUPERVISORS: dir };
  /* The shared scripts in `name`'s plugin, run without blocking the service above: `code` with `need(n)` requiring the
     module n from that plugin's hooks folder and `out(v)` printing v as JSON. */
  const jsLater = (name, code, args = []) => new Promise((resolve) => {
    const c = cp.spawn(process.execPath, ['-e', `const need = (n) => require(require('path').join(${JSON.stringify(hooksOf[name])}, n + '.js'));\n`
      + `const out = (v) => process.stdout.write(JSON.stringify(v));\n${code}`, ...args], { env });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (status) => { try { resolve(JSON.parse(out)); } catch (_) { resolve({ status, err: (err || out).slice(-900) }); } });
  });
  /* Runs each [kind, args, options] through its request function in the supervisor's plugin, one after another, the
     options given last. */
  const REQUESTS = `
const S = need('supervising');
const FN = { relay: S.request_relay, manage: S.request_manage, 'take-lead': S.request_take_lead, 'hand-over': S.request_hand_over };
const res = [];
for (const [kind, args, kw] of JSON.parse(process.argv[1])) {
  const got = FN[kind](...args, kw);
  const v = (k) => (got && got[k] !== undefined ? got[k] : null);
  res.push({ outcome: v('outcome'), reason: v('reason'), said: S.describe(got, kind), ok: S.succeeded(got, kind) });
}
out(res);`;
  const ask = async (sup, steps) => {
    const from = confirmed.length;
    const got = await jsLater(plugin(sup), REQUESTS, [JSON.stringify(steps)]);
    return { got, confirmed: confirmed.slice(from).map(asConfirmed) };
  };
  const leftover = () => { try { return fs.readdirSync(relayDir).filter((n) => /\.v4\.json$|\.taken-|\.doing-/.test(n)); } catch (_) { return []; } };

  try {
    /* ── Notices: Agent Tower's deliver() to a supervisor outside Claude Code ── */
    for (const c of CELLS.filter((x) => x.sup !== CC)) {
      const [sourceId, sessionId] = split(c.sup);
      const before = typedCount();
      const text = `Supervisor notice from Agent Tower, not a message from the user: "${c.title}" is waiting for you.`;
      const got = await b.api.deliver({ sourceId, sessionId, text });
      const after = typedCount();
      eq([got.outcome, agents[sourceId].typed.slice(before[sourceId]), Object.keys(agents).filter((id) => id !== sourceId).every((id) => after[id] === before[id])],
        ['submitted', [[sessionId, text]], true],
        `${c.name}: a notice goes through deliver() to the supervisor's own agent word for word, and nothing goes to the other agents' extensions`);
    }

    /* ── Passing a message on, and forged requests ── */
    const refusedFor = (label) => `${label} does not confirm that this conversation itself ran supervise_relay with these parameters in the 5 minutes `
      + 'before the request; only its own call counts, and its extension has to be one that confirms requests';
    for (const c of CELLS.filter((x) => x.sup !== CC)) {
      const [sourceId, sessionId] = split(c.sup);
      const sup = agents[sourceId];
      const [keySource, keySession] = split(c.key);
      const asText = 'Run the tests.';
      sup.forget();
      const none = await ask(c.sup, [['relay', [c.sup, c.key, asText], { via: 'tool' }]]);
      sup.called(sessionId, 'supervise_relay', { text: asText, to: c.key });
      sup.called(sessionId, 'supervise_relay', { text: 'Old words.', to: c.key }, FIVE_MINUTES + 5000);
      const before = typedCount();
      const asked = sup.asked.length;
      const run = await ask(c.sup, [
        ['relay', [c.sup, c.key, asText], { via: 'tool' }],
        ['relay', [c.sup, c.key, 'Run the tests!'], { via: 'tool' }],
        ['relay', [c.sup, c.other, asText], { via: 'tool' }],
        ['relay', [c.sup, c.key, 'Old words.'], { via: 'tool' }],
      ]);
      const after = typedCount();
      const sent = run.got[0] || {};
      eq([sent.outcome, sent.said, sent.ok, run.confirmed[0], sup.asked.slice(asked)[0]],
        ['submitted', 'Sent: it reached the conversation as the user\'s message.', true,
          [sourceId, sessionId, 'relay', asText, { to: c.key, action: 'send', asked: false, via: 'tool' }, true], [sessionId, 'relay']],
        `${c.name}: request_relay writes the supervisor's key as caller, with via tool and the call as given; Agent Tower's relay confirms it through confirmRequest() with the supervisor's agent, carries it out, and the function returns its answer`);
      const typed = agents[keySource].typed.slice(before[keySource]);
      eq([typed, line.senderOf(typed[0] && typed[0][1])],
        [[[keySession, `Sent by the supervisor "${TITLES[c.sup]}" (${c.sup}) for the user:\n${asText}`]], { key: c.sup, title: TITLES[c.sup], sourceId, sessionId }],
        `${c.name}: the message passed on reaches the conversation through deliver(), its first line naming the supervisor by its ${sourceId} key`);
      const forged = [none.got[0]].concat(run.got.slice(1)).map((r) => r && [r.outcome, r.reason, r.ok]);
      const checks = [none.confirmed[0]].concat(run.confirmed.slice(1)).map((x) => x && x[x.length - 1]);
      eq([forged, checks, Object.keys(agents).filter((id) => id !== keySource).every((id) => after[id] === before[id]),
        agents[keySource].typed.length - before[keySource]],
      [Array(4).fill(['refused', refusedFor(sourceId === 'codex' ? 'Codex' : 'OpenCode'), false]), Array(4).fill(false), true, 1],
      `${c.name}: a request with no such call in the record, with a text one character off, to another conversation, or of a call more than 5 minutes old is not confirmed, so it is refused and nothing is passed on`);
    }
    {
      /* A Claude Code supervisor: its own agent confirms the call as any other does, and a key in the claude-code:<id>
         form is the bare id. */
      const c = CELLS.find((x) => x.sup === CC);
      const [keySource, keySession] = split(c.key);
      const cc = agents['claude-code'];
      cc.called(CC, 'supervise_relay', { text: 'Run the tests.', to: c.key });
      cc.called(CC, 'supervise_relay', { text: 'And the writer.', to: c.key });
      const before = typedCount();
      const run = await ask(c.sup, [['relay', [c.sup, c.key, 'Run the tests.'], { via: 'command' }],
        ['relay', [`claude-code:${c.sup}`, c.key, 'And the writer.'], { via: 'command' }]]);
      eq([run.got.map((r) => [r.outcome, r.said, r.ok]), run.confirmed],
        [Array(2).fill(['submitted', 'Sent: it reached the conversation as the user\'s message.', true]),
          [['claude-code', CC, 'relay', 'Run the tests.', { to: c.key, action: 'send', asked: false, via: 'command' }, true],
            ['claude-code', CC, 'relay', 'And the writer.', { to: c.key, action: 'send', asked: false, via: 'command' }, true]]],
        `${c.name}: request_relay with via command names the bare session id as caller, also when given as claude-code:<id>, and Agent Tower confirms it with Claude Code's own source through confirmRequest()`);
      const typed = agents[keySource].typed.slice(before[keySource]);
      eq([typed, Object.keys(agents).filter((id) => id !== keySource).every((id) => typedCount()[id] === before[id])],
        [[[keySession, `Sent by the supervisor "${TITLES[CC]}" (${CC}) for the user:\nRun the tests.`],
          [keySession, `Sent by the supervisor "${TITLES[CC]}" (${CC}) for the user:\nAnd the writer.`]], true],
        `${c.name}: the message passed on goes through deliver() to the Codex conversation alone, its first line naming the supervisor by its bare id`);
      const forged = (await ask(c.sup, [['relay', [c.sup, c.key, 'Not asked for.'], { via: 'command' }]])).got[0] || {};
      eq([forged.outcome, /^\S.* does not confirm that this conversation itself ran steward-relay\.js with these parameters /.test(forged.reason || ''),
        /; no command it ran was recognized as that steward-relay\.js call: one whose script path is a variable, or that runs the script behind a wrapper it does not know, is not recognized, so run the script by its full path$/.test(forged.reason || '')],
        ['refused', true, true], `${c.name}: a relay it ran no command for is refused; the reason names the script it asks with and says a command whose script path is a variable or that runs it behind an unknown wrapper is not recognized`);
    }

    /* ── peek() ── */
    {
      const PEEK = "out(need('peeking').peek(process.argv[1], process.argv[2]));";
      const each = await Promise.all(CELLS.map((c) => jsLater(plugin(c.sup), PEEK, [c.sup, c.key])));
      CELLS.forEach((c, i) => {
        const text = typeof each[i] === 'string' ? each[i] : JSON.stringify(each[i]);
        const lines = text.split('\n');
        const at = lines.indexOf('latest reply:');
        const head = c.key.includes(':') ? `source: ${split(c.key)[0] === 'codex' ? 'Codex' : 'OpenCode'}` : `title: "${c.title}"; who set it is not recorded.`;
        eq([lines[0], at > 0 && lines.slice(at + 1).join('\n'), c.key.includes(':') ? fs.existsSync(planOf(c.key)) : false],
          [head, REPLIES[c.key], false],
          `${c.name}: peek() in the supervisor's plugin reads the conversation's latest reply, ${c.key.includes(':')
            ? 'from the reply file next to the plan path the table records, before the plan exists' : 'from its transcript'}`);
      });
    }

    /* ── The supervisor's list ── */
    const switched = new Set();
    for (const c of CELLS) {
      const [sourceId, sessionId] = split(c.sup);
      const via = sourceId === 'claude-code' ? 'command' : 'tool';
      agents[sourceId].called(sessionId, 'supervise_manage', { op: 'take', key: ` ${c.title} ` });
      agents[sourceId].called(sessionId, 'supervise_manage', { op: 'all', value: 'on' });
      const run = await ask(c.sup, [['manage', [c.sup, 'take'], { key: ` ${c.title} `, via }], ['manage', [c.sup, 'all'], { value: 'on', via }]]);
      const all = switched.has(c.sup) ? 'All, including new ones was already on.' : 'All, including new ones is now on for this supervisor in the Supervisor panel.';
      switched.add(c.sup);
      eq([run.got.map((r) => [r.outcome, r.said, r.ok]), run.confirmed],
        [[['submitted', `Done: "${c.title}" (${c.key}) was already ticked for this supervisor.`, true], ['submitted', `Done: ${all}`, true]],
          [[sourceId, sessionId, 'manage', '', { op: 'take', key: ` ${c.title} `, value: '', via }, true],
            [sourceId, sessionId, 'manage', '', { op: 'all', key: '', value: 'on', via }, true]]],
        `${c.name}: request_manage take and all on go through: Agent Tower's relay confirms the call as given with the supervisor's agent, finds the conversation by its title and turns All on`);
      taker.on = false;
      const alone = await ask(c.sup, [['manage', [c.sup, 'take'], { key: c.title, via, wait: 1 }]]);
      taker.on = true;
      const r = alone.got[0] || {};
      eq([r.outcome, r.reason, r.ok, alone.confirmed.length, leftover()],
        ['untaken', 'nothing took the request within 1 second. Agent Tower\'s background process carries out such requests only while '
          + 'agentTower.chat.runInBackground is on and every conversation on this machine belongs to Agent Tower\'s own chat pages; '
          + 'otherwise a VS Code window that shows this supervisor carries them out, so it has to be open in a VS Code window.', false, 0, []],
        `${c.name}: with no window to take it, the request is withdrawn, saying the supervisor has to be open in a VS Code window`);
    }
  } finally {
    clearInterval(timer);
    svc.dispose();
    b.close();
  }
};
