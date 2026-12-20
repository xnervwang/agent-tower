// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation of another agent named to steward-relay.py by its bare id (shared/plugin/claude/steward-relay.py,
 * steward_table.key_for): an OpenCode session id, which starts with ses_, is read as an OpenCode conversation's key;
 * an id shaped like a Claude Code session id that the supervisor's list holds only as a Codex conversation is read as
 * that one's key, since Codex's thread ids have the same shape. One the list holds both ways is refused before anything
 * is written, and when the window refuses one read as a Claude Code session id because the supervisor does not manage
 * it, the line says how to name a Codex, Antigravity or OpenCode conversation. A small stand-in for a window answers
 * the requests.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), M = S(4), BOTH = S(6), STRAY = S(7);
const CXID = '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c6d', CX = `codex:${CXID}`;
const OCID = 'ses_d84ed0000ffeFakeSession007', OC = `opencode:${OCID}`;
const NOT_MANAGED = 'that conversation is not one this supervisor manages';

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  if (!python) { note('no Python 3.7 or later here, so a supervisor\'s requests for conversations named by bare ids were not checked'); return; }
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('bare-ids-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  /* OpenCode's conversations go by the id "opencode" here. */
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: tmp('bare-ids-config'), AGENT_TOWER_OPENCODE_ID: 'opencode' };
  const data = tmp('bare-ids-data');
  env.AGENT_TOWER_SUPERVISORS = data;
  fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify({ version: 5,
    stewards: {
      [LEAD]: { manages: [M, CX, OC, BOTH, `codex:${BOTH}`], at: 1, title: 'Release supervisor',
        names: { [M]: 'Fix the build', [CX]: 'Port the parser', [OC]: 'Docs pass' } },
    },
    leads: { [M]: { lead: LEAD, term: 1, at: 1, why: 'first' }, [CX]: { lead: LEAD, term: 3, at: 1, why: 'first' },
      [OC]: { lead: LEAD, term: 2, at: 1, why: 'first' } } }));
  fs.mkdirSync(path.join(data, 'windows'), { recursive: true });
  fs.writeFileSync(path.join(data, 'windows', `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [], sessions: [LEAD, M] }));
  const dir = path.join(data, 'relay');
  fs.mkdirSync(dir, { recursive: true });

  /* Runs steward-relay.py as supervisor `as`; with `answer`, a window takes each request and answers with what it
     returns. Without it, no window takes any request, and the script waits one second. */
  const relay = async (as, args, { input = '', answer } = {}) => {
    const f = path.join(tmp('bare-ids-input'), 'input.txt');
    fs.writeFileSync(f, input);
    const fd = fs.openSync(f, 'r');
    const quick = ['import importlib.util, sys',
      'spec = importlib.util.spec_from_file_location("relay", sys.argv[1])',
      'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
      'm.WAIT_SECONDS = m.OTHER_WAIT_SECONDS = m.RESUME_WAIT_SECONDS = 1',
      'sys.exit(m.main(["steward-relay.py"] + sys.argv[2:]))'].join('\n');
    const kid = cp.spawn(python, answer ? ['-B', path.join(hooks, 'steward-relay.py'), ...args, data] : ['-B', '-c', quick, path.join(hooks, 'steward-relay.py'), ...args, data],
      { env: { ...env, CLAUDE_CODE_SESSION_ID: as }, stdio: [fd, 'pipe', 'pipe'] });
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
        if (!m) continue;
        let req;
        try { req = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { continue; }
        if (!answer) { if (!asked.some((x) => x.id === req.id)) asked.push(req); continue; }
        fs.unlinkSync(path.join(dir, n));
        asked.push(req);
        fs.writeFileSync(path.join(dir, m[1] + '.result.json'), JSON.stringify(answer(req)));
      }
    }, 40);
    const code = await new Promise((r) => kid.on('close', r));
    clearInterval(timer);
    return { code, out: lf(out).trim(), err: lf(err), asked };
  };
  const ok = () => ({ outcome: 'submitted', reason: '' });
  const to = (r) => (r.asked[0] || {}).to;

  /* An OpenCode session id alone. */
  {
    const sent = await relay(LEAD, [OCID], { input: 'Check the docs build.', answer: ok });
    const closed = await relay(LEAD, ['--close', OCID], { answer: ok });
    eq([sent.code, to(sent), closed.code, to(closed), (closed.asked[0] || {}).source], [0, OC, 0, OC, 'opencode'],
      'a message and a close for an OpenCode session id given alone go to that conversation\'s key, opencode:<session id>');
  }

  /* An id of Claude Code's shape that the list holds only as a Codex conversation. */
  {
    const sent = await relay(LEAD, [CXID], { input: 'Run the parser tests.', answer: ok });
    const archived = await relay(LEAD, ['--archive', CXID], { answer: (r) => ({ outcome: 'archived', reason: '',
      results: r.ids.map((id) => ({ sessionId: id, outcome: 'archived', reason: '' })) }) });
    eq([sent.code, to(sent), archived.code, (archived.asked[0] || {}).ids], [0, CX, 0, [CX]],
      'a message and an archive for a bare Codex thread id on the list go to codex:<thread id>');
    const own = await relay(LEAD, [M], { input: 'Rebuild.', answer: ok });
    eq([own.code, to(own)], [0, M], 'a Claude Code session id on the list is still read as one');
  }

  /* On the list both ways: refused before anything is written. */
  {
    const both = await relay(LEAD, [BOTH], { input: 'Which one?' });
    eq([both.code, both.out, both.asked.length],
      [1, `Not done: ${BOTH} is on your list both as a Claude Code conversation and as codex:${BOTH}; name the Codex one codex:${BOTH}.`, 0],
      'an id the list holds both as a Claude Code and as a Codex conversation is refused, saying how to name the Codex one');
  }

  /* Not on the list: the window's refusal says how to name another agent's conversation. */
  {
    const stray = await relay(LEAD, [STRAY], { input: 'Hello.', answer: () => ({ outcome: 'refused', reason: NOT_MANAGED }) });
    const closed = await relay(LEAD, ['--close', STRAY], { answer: () => ({ outcome: 'refused', reason: NOT_MANAGED }) });
    const keyed = await relay(LEAD, [`codex:${STRAY}`], { input: 'Hello.', answer: () => ({ outcome: 'refused', reason: NOT_MANAGED }) });
    const hint = `${STRAY} was read as a Claude Code session id; name a Codex conversation codex:<thread id>, an Antigravity one antigravity:<session id> `
      + 'and an OpenCode one opencode:<session id>.';
    eq([stray.code, to(stray), stray.out.endsWith(hint), closed.code, closed.out.endsWith(hint), keyed.code, keyed.out.includes('was read as')],
      [1, STRAY, true, 1, true, 1, false],
      'when the window refuses a bare id read as a Claude Code session id as not one this supervisor manages, the line says how to name a Codex, Antigravity or OpenCode conversation; a key gets no such line');
  }
};
