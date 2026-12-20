// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * steward-relay.py and steward-peek.py run by a conversation of an agent other than Claude Code, which names itself in
 * plan_agent.SELF_ENV under plan_agent.SOURCE_ID: here a stand-in for Antigravity's plan_agent (Claude Code's with
 * AGENT, SOURCE_ID, SELF_ENV and FALLBACK of Antigravity's). Its requests carry its key, antigravity:<session id>, as
 * the supervisor (`steward`, `caller`) or as the conversation handing off (`from`); its own titling record is kept in
 * its plugin data directory; and a plugin data directory it names is not taken for the folder of Claude Code's plans,
 * where a Claude Code conversation it manages keeps its plan. Without that variable each request is refused in its
 * agent's words. Last, what a Claude Code conversation's runs print and write is pinned. A small stand-in for a window
 * answers the requests.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
/* The lead's session id has letters, so that one given in upper case shows whether it is put in lower case. */
const LEAD = S('b'), M = S(4), M2 = S(5);
const AGID = 'c3d4e5f6-0a1b-4c2d-8e3f-4a5b6c7d8e9f', AG = `antigravity:${AGID}`;
const AGMID = 'd4e5f6a7-1b2c-4d3e-9f4a-5b6c7d8e9f0a', AGM = `antigravity:${AGMID}`;
const AGENV = 'ANTIGRAVITY_CONVERSATION_ID';
const UNSET = (name) => `Not done: ${name} is not set, so this was not run from the supervisor conversation.`;

module.exports = async ({ eq, note, tmp, root, claudeData }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  if (!python) { note('no Python 3.7 or later here, so steward-relay.py and steward-peek.py run by an Antigravity conversation were not checked'); return; }
  const shared = path.join(root, 'shared', 'plugin');
  const agyData = tmp('agy-caller-agy-data');
  /* A plugin's hooks folder with the shared scripts and Claude Code's, and `extra` added to its plan_agent.py. */
  const plugin = (name, extra = '') => {
    const hooks = path.join(tmp(`agy-caller-${name}`), 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
    if (extra) fs.appendFileSync(path.join(hooks, 'plan_agent.py'), extra);
    return hooks;
  };
  const of = {
    claude: plugin('claude'),
    agy: plugin('agy', `\nAGENT = "Antigravity"\nSOURCE_ID = "antigravity"\nSELF_ENV = "${AGENV}"\nFALLBACK = ${JSON.stringify(agyData)}\n`),
  };
  const config = tmp('agy-caller-config');
  const plans = claudeData(config);
  const sup = tmp('agy-caller-supervisors');
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: config, AGENT_TOWER_SUPERVISORS: sup,
    CLAUDE_CODE_SESSION_ID: '', [AGENV]: '', CLAUDE_PLUGIN_DATA: '', PLUGIN_DATA: '' };
  fs.writeFileSync(path.join(sup, 'stewards.json'), JSON.stringify({ version: 5,
    stewards: {
      [AG]: { manages: [M, M2], at: 1, title: 'Antigravity lead', names: { [M]: 'Fix the build', [M2]: 'Docs pass' } },
      [LEAD]: { manages: [AGM], at: 2, title: 'Claude lead', names: { [AGM]: 'Port the parser' } },
    },
    leads: { [M]: { lead: AG, term: 3, at: 1, why: 'first' }, [M2]: { lead: AG, term: 2, at: 1, why: 'first' },
      [AGM]: { lead: LEAD, term: 4, at: 1, why: 'first' } } }));
  fs.mkdirSync(path.join(sup, 'windows'), { recursive: true });
  fs.writeFileSync(path.join(sup, 'windows', `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [], sessions: [LEAD, AG, M, M2] }));
  const dir = path.join(sup, 'relay');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(plans, `${M}.json`), JSON.stringify({ nodes: [{ title: 'Fix the flaky test', state: 'doing' }] }));

  /* Runs `script` of plugin `agent` with `vars` over env; with `answer`, a window takes each request and answers with
     what it returns. */
  const run = async (agent, script, args, { vars = {}, input = '', answer } = {}) => {
    const f = path.join(tmp('agy-caller-input'), 'input.txt');
    fs.writeFileSync(f, input);
    const fd = fs.openSync(f, 'r');
    const kid = cp.spawn(python, ['-B', path.join(of[agent], script), ...args], { env: { ...env, ...vars }, stdio: [fd, 'pipe', 'pipe'] });
    fs.closeSync(fd);
    let out = '', err = '';
    kid.stdout.on('data', (d) => { out += d; });
    kid.stderr.on('data', (d) => { err += d; });
    const asked = [];
    const timer = setInterval(() => {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { return; }
      for (const n of names) {
        const m = /^([0-9a-f-]{36})\.v4\.json$/.exec(n);
        if (!m || !answer) continue;
        let req;
        try { req = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { continue; }
        fs.unlinkSync(path.join(dir, n));
        asked.push(req);
        fs.writeFileSync(path.join(dir, m[1] + '.result.json'), JSON.stringify(answer(req)));
      }
    }, 40);
    const code = await new Promise((r) => kid.on('close', r));
    clearInterval(timer);
    return { code, out: lf(out).trim(), err: lf(err), asked };
  };
  const relay = (agent, args, o) => run(agent, 'steward-relay.py', args, o);
  const asAgy = { [AGENV]: AGID };
  const submitted = () => ({ outcome: 'submitted', reason: '' });
  const who = (r) => { const q = r.asked[0] || {}; return [q.steward, q.caller, q.via]; };

  /* ── An Antigravity supervisor's requests ── */
  {
    const sent = await relay('agy', [M], { vars: asAgy, input: 'Run the tests.', answer: submitted });
    const q = sent.asked[0] || {};
    eq([sent.code, sent.out.split('\n')[0], q.to, q.text, q.term, ...who(sent)],
      [0, 'Sent: it reached the conversation as the user\'s message.', M, 'Run the tests.', 3, AG, AG, 'command'],
      'an Antigravity supervisor\'s message goes out as antigravity:<its session id>, by command, under the conversation\'s lead term');
  }
  {
    const closed = await relay('agy', ['--close', M], { vars: asAgy, answer: submitted });
    const q = closed.asked[0] || {};
    eq([closed.code, closed.out, q.action, q.source, ...who(closed), q.call],
      [0, 'Closed: the conversation\'s tab was closed; it is not deleted and can be opened again from the session list.', 'close', 'claude-code',
        AG, AG, 'command', { tool: 'steward-relay.py', text: '', to: M, confirmed: false }],
      'so does its close, with the call the window confirms');
  }
  {
    const archived = await relay('agy', ['--archive', M2], { vars: asAgy,
      answer: (r) => ({ outcome: 'archived', reason: '', results: r.ids.map((id) => ({ sessionId: id, outcome: 'archived', reason: '' })) }) });
    const q = archived.asked[0] || {};
    eq([archived.code, q.action, q.ids, ...who(archived)], [0, 'archive', [M2], AG, AG, 'command'], 'and its archive');
  }
  {
    const moved = await relay('agy', ['--transfer', LEAD, M], { vars: asAgy,
      answer: () => ({ outcome: 'done', reason: '', results: [{ key: M, title: 'Fix the build', outcome: 'moved' }] }) });
    const q = moved.asked[0] || {};
    eq([moved.code, moved.out, q.action, q.to, q.ids, ...who(moved)], [0, `Moved: "Fix the build" (${M}).`, 'transfer', LEAD, [M], AG, AG, 'command'],
      'and its move of a conversation to a Claude Code supervisor');
  }
  {
    const handed = await relay('agy', ['--handoff'], { vars: { [AGENV]: AGMID }, input: 'The user asked for a release note; that is the lead\'s call.',
      answer: () => ({ outcome: 'submitted', reason: '', steward: LEAD, stewardTitle: 'Claude lead' }) });
    const q = handed.asked[0] || {};
    eq([handed.code, handed.out.split(',')[0], q.from, q.to, q.term, q.caller, q.via],
      [0, `Handed off to your lead supervisor "Claude lead" (${LEAD})`, AGM, LEAD, 4, AGM, 'command'],
      'an Antigravity conversation hands off to its lead as antigravity:<its session id>');
  }
  {
    const given = await relay('agy', ['--suggest-title', M, agyData], { vars: asAgy, input: 'Fix the flaky build test\nIt names the test.' });
    const record = path.join(sup, `antigravity__${AGID}.titling.json`);
    let suggested = null;
    try { suggested = JSON.parse(fs.readFileSync(record, 'utf8')).suggested.map((s) => [s.key, s.to]); } catch (_) { suggested = null; }
    const elsewhere = [agyData, plans].flatMap((d) => fs.readdirSync(d).filter((n) => n.endsWith('.titling.json')));
    eq([given.code, suggested, elsewhere], [0, [[M, 'Fix the flaky build test']], []],
      'its title suggestion goes into its own titling record where a rename through supervising.py keeps it, beside the supervisors\' table '
        + 'and named by its key, not into its plugin data directory or Claude Code\'s plans');
  }

  /* ── Without its variable ── */
  {
    const runs = await Promise.all([
      relay('agy', [M], { input: 'Run the tests.', vars: { CLAUDE_CODE_SESSION_ID: LEAD } }),
      relay('agy', ['--close', M]),
      relay('agy', ['--archive', M2]),
      relay('agy', ['--transfer', LEAD, M]),
      relay('agy', ['--suggest-title', M], { input: 'A title\nA reason.' }),
      relay('agy', ['--model', M, 'gpt-5', '--said-at', '1700000000000']),
      relay('agy', ['--handoff'], { input: 'Where does this go?' }),
    ]);
    eq(runs.map((r) => [r.code, r.out]), [...Array(6).fill([1, UNSET(AGENV)]),
      [1, `Not done: ${AGENV} is not set, so this was not run from an Antigravity conversation.`]],
    'without ANTIGRAVITY_CONVERSATION_ID each request is refused naming that variable, Claude Code\'s own not standing in for it');
  }

  /* ── steward-peek.py ── */
  {
    const peek = (agent, args, vars) => run(agent, 'steward-peek.py', args, { vars });
    const fromClaude = await peek('claude', [M], { CLAUDE_CODE_SESSION_ID: LEAD });
    const fromAgy = await peek('agy', [M, agyData], asAgy);
    eq([fromAgy.code, fromAgy.out, fromClaude.out.includes('Fix the flaky test')], [0, fromClaude.out, true],
      'an Antigravity supervisor peeking at a Claude Code conversation with its own plugin data directory reads that conversation\'s plan where '
        + 'Claude Code keeps it, as a Claude Code supervisor does');
  }

  /* ── Claude Code's, pinned ── */
  {
    const sent = await relay('claude', [M2], { vars: { CLAUDE_CODE_SESSION_ID: LEAD.toUpperCase() }, input: 'Hello.',
      answer: () => ({ outcome: 'refused', reason: 'that conversation is not one this supervisor manages' }) });
    const unset = await relay('claude', [M], { vars: { [AGENV]: AGID }, input: 'Run the tests.' });
    const handoff = await relay('claude', ['--handoff'], { input: 'Where does this go?' });
    const model = await relay('claude', ['--model', M, 'gpt-5', '--said-at', '1700000000000']);
    eq([who(sent), unset.code, unset.out, handoff.out, model.out],
      [[LEAD, LEAD, 'command'], 1, UNSET('CLAUDE_CODE_SESSION_ID'),
        'Not done: CLAUDE_CODE_SESSION_ID is not set, so this was not run from a Claude Code conversation.', UNSET('CLAUDE_CODE_SESSION_ID')],
      'a Claude Code supervisor still asks as its session id in lower case, and without CLAUDE_CODE_SESSION_ID is refused as before');
  }
};
