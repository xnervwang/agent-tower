// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code supervisor moves conversations to another Claude Code conversation (steward-relay.js --transfer;
 * src/supervisors/relay.js, service.js transferFor, table.js transfer): those it leads move, one
 * being handed over to another supervisor is refused with why; the target becomes a supervisor and leads them, gets one notice that
 * lists them, and its first message to each says it was handed over at the user's request; they leave the first
 * supervisor's list. A move with --auto takes one conversation New conversations brought, to a supervisor; a request
 * made with a tool has to name supervise_transfer. The command line is read back for the check that the supervisor made the call
 * (chat/src/host/shell-calls.js). Both lists are right after a move to a conversation that is a supervisor already, and
 * after a move to the conversation the supervisor has just opened with --open, which is on its own list. The script
 * the Claude Code plugin ships moves a conversation through the service end to end and prints what moved.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const id = (c) => `64${c.repeat(6)}-0000-4000-8000-0000000000${c}${c}`;
const SUP = id('a'), OBS = id('b'), T = id('c'), M1 = id('d'), M2 = id('e');

module.exports = async ({ eq, tmp, root, wait, claudeData }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const { relayRequest } = require(path.join(root, 'chat', 'src', 'host', 'shell-calls.js'));
  let clock = 2.1e12;
  const dir = tmp('sup-transfer');
  const rows = [SUP, OBS, T, M1, M2].map((k) => ({ key: k, title: { [SUP]: 'Day', [OBS]: 'Night', [T]: 'Weekend', [M1]: 'Build', [M2]: 'Docs' }[k],
    activity: 'stopped', running: true, open: true, lastUserAt: clock }));
  const delivered = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: () => true,
    deliver: async (k, text) => { delivered.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  const ask = async (req) => {
    const rid = crypto.randomUUID();
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: clock, seq: 1, steward: SUP, caller: SUP, via: 'command' }, req)));
    await svc.take();
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
  };
  const move = (ids, extra = {}) => ask(Object.assign({ action: 'transfer', to: T, ids, named: ids, text: '', saidAt: clock - 60000,
    call: Object.assign({ tool: 'steward-relay.py', text: '', to: T, ids: ids.join(' '), auto: false }, extra.call || {}) }, extra.req || {}));
  try {
    table.setManaged(SUP, [M1, M2], {}, { dir, title: 'Day', now: clock });
    await svc.pass();
    table.setManaged(OBS, [M2], {}, { dir, title: 'Night', now: clock });
    await svc.pass();
    table.takeLead(dir, M2, OBS, { by: 'panel', now: clock });
    clock += 1000; await svc.pass();
    eq((table.state(dir).leads[M2].pending || {}).to, OBS, 'Docs is being handed over to Night');
    const r = await move([M1, M2]);
    eq([r && r.outcome, (r && r.results || []).map((x) => [x.key, x.outcome]), /being handed over to "Night"/.test(((r && r.results) || [])[1] && r.results[1].reason)],
      ['submitted', [[M1, 'moved'], [M2, 'refused']], true], 'the conversations it leads move; one being handed over to another supervisor is refused, saying to whom');
    const t = table.read(dir);
    eq([!!t[T], t[T] && t[T].manages, t[SUP].manages, table.state(dir).leads[M1].lead, table.state(dir).leads[M1].intro], [true, [M1], [M2], T, 'moved'],
      'the target is a supervisor now and leads it; it left the first supervisor\'s list');
    eq([/you now lead "Build" \(.*\), as the user asked "Day" \(.*\) to move it to you/.test((delivered.find(([k, x]) => k === T && /you now lead/.test(x)) || [])[1] || ''),
      delivered.filter(([k, x]) => k === T && /you now lead/.test(x)).length, /Agent Tower sent it one notice/.test((r && r.targetLine) || '')], [true, 1, true],
    'the target gets one notice that lists what it now leads, and the answer says so');

    const a = await ask({ action: 'transfer', to: T, ids: [M2], named: [M2], text: 'It belongs with the weekend work.', auto: true,
      call: { tool: 'steward-relay.py', text: 'It belongs with the weekend work.', to: T, ids: M2, auto: true } });
    eq([a && a.outcome, ((a && a.results) || [])[0] && a.results[0].outcome], ['submitted', 'refused'], 'a move with --auto of one New conversations did not bring is refused');
    const codex = await ask({ action: 'transfer', to: T, ids: [M2], named: [M2], text: '', via: 'tool', call: { tool: 'steward-relay.py', text: '', to: T, ids: M2, auto: false } });
    eq([codex && codex.outcome, codex && codex.reason], ['refused', 'the call the request carries does not ask for what the request says'],
      'a request made with a tool whose call names the relay script rather than supervise_transfer is refused');
  } finally { svc.dispose(); }

  eq(relayRequest(['--transfer', T, M1, M2, '--said-at', '2026-12-01 09:30:00 UTC'], undefined), { kind: 'transfer', text: '', fields: { to: T, ids: `${M1} ${M2}`, auto: false } },
    'the command line is read back as the call the request carries');
  eq(relayRequest(['--transfer', T, '--auto', M1], 'It belongs there.\n'), { kind: 'transfer', text: 'It belongs there.', fields: { to: T, ids: M1, auto: true } },
    'with --auto, its reason from standard input');
  eq(relayRequest(['--transfer', T, '--auto', M1, M2], 'x'), null, 'and --auto with more than one is not a request the script writes');
  /* --tab and --show, as steward-relay.py writes them into the call: only when given, and only for --open and --resume. */
  const abs = path.join(path.sep, 'w');
  eq([relayRequest(['--resume', M1], 'Go on.\n'), relayRequest(['--resume', M1, '--tab'], 'Go on.\n'), relayRequest(['--open', abs, '--show'], 'Start.\n'), relayRequest(['--close', M1, '--tab'], undefined)],
    [{ kind: 'resume', text: 'Go on.', fields: { to: M1 } }, { kind: 'resume', text: 'Go on.', fields: { to: M1, tab: true } },
      { kind: 'open', text: 'Start.', fields: { folder: abs, temp: false, show: true } }, null],
    'a resume or an open read back from its command names --tab and --show only when given, and --tab on a close is not a request the script writes');

  /* A world of its own for each move below: the five conversations, the supervisors' table in `name`, the service on the
     clock `now`, and request(), which writes a request as the script does and returns the service's answer. */
  const TITLES = { [SUP]: 'Day', [OBS]: 'Night', [T]: 'Weekend', [M1]: 'Build', [M2]: 'Docs' };
  const world = (name, now, more = () => ({})) => {
    const d = tmp(name);
    const sessions = Object.keys(TITLES).map((k) => ({ key: k, title: TITLES[k], activity: 'stopped', running: true, open: true, lastUserAt: now() - 60000 }));
    const told = [];
    const svc = service.create(Object.assign({ dir: d, pid: process.pid, now, sessions: () => sessions, actsFor: () => true,
      deliver: async (k, text) => { told.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true }, more(sessions)));
    const request = async (req) => {
      const rid = crypto.randomUUID();
      fs.mkdirSync(path.join(d, 'relay'), { recursive: true });
      fs.writeFileSync(path.join(d, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: now(), seq: 1, steward: SUP, caller: SUP, via: 'command' }, req)));
      await svc.take();
      try { return JSON.parse(fs.readFileSync(path.join(d, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
    };
    const transfer = (to, ids) => request({ action: 'transfer', to, ids, named: ids, text: '', saidAt: now() - 60000,
      call: { tool: 'steward-relay.py', text: '', to, ids: ids.join(' '), auto: false } });
    return { d, svc, told, sessions, request, transfer };
  };
  const outcomes = (r) => ((r && r.results) || []).map((x) => [x.key, x.outcome]);
  const listOf = (d, k) => (table.read(d)[k] || { manages: [] }).manages;

  /* To a conversation that is a supervisor already. */
  {
    const w = world('sup-transfer-to-supervisor', () => clock);
    try {
      table.setManaged(SUP, [M1, M2], {}, { dir: w.d, title: 'Day', now: clock });
      await w.svc.pass();
      table.setManaged(OBS, [T], {}, { dir: w.d, title: 'Night', now: clock });
      await w.svc.pass();
      const r = await w.transfer(OBS, [M1]);
      eq([r && r.outcome, outcomes(r), listOf(w.d, SUP), listOf(w.d, OBS), table.state(w.d).leads[M1].lead,
        w.told.filter(([k, x]) => k === OBS && /you now lead "Build"/.test(x)).length, /^"Night" \(.*\) leads it; Agent Tower sent it one notice/.test((r && r.targetLine) || '')],
      ['submitted', [[M1, 'moved']], [M2], [T, M1], OBS, 1, true],
      'a move to a supervisor: the conversation leaves the first list and joins the target\'s, which leads it and is told once');
    } finally { w.svc.dispose(); }
  }

  /* To the conversation the supervisor has just opened in a project's folder, which --open ticked for it. */
  {
    const NEW = id('f');
    const folder = tmp('sup-transfer-folder');
    const w = world('sup-transfer-opened', () => clock, (sessions) => ({ open: async () => {
      sessions.push({ key: NEW, title: 'Weekend supervisor', activity: 'stopped', running: true, open: true, lastUserAt: clock });
      return { outcome: 'submitted', reason: '', sessionId: NEW, sessionKey: NEW };
    } }));
    try {
      table.setManaged(SUP, [M1, M2], {}, { dir: w.d, title: 'Day', now: clock });
      await w.svc.pass();
      const o = await w.request({ action: 'open', to: folder, text: 'Supervise these.', temp: false,
        call: { tool: 'steward-relay.py', text: 'Supervise these.', folder, temp: false } });
      const opened = listOf(w.d, SUP);
      clock += 1000;
      const r = await w.transfer(NEW, [M1, M2]);
      eq([o && o.outcome, o && o.sessionId, opened.includes(NEW), r && r.outcome, outcomes(r), listOf(w.d, NEW), listOf(w.d, SUP),
        [M1, M2].map((k) => table.state(w.d).leads[k].lead), /is a supervisor now and leads them/.test((r && r.targetLine) || '')],
      ['submitted', NEW, true, 'submitted', [[M1, 'moved'], [M2, 'moved']], [M1, M2], [], [NEW, NEW], true],
      'a move to the conversation it opened: that one becomes a supervisor, leaves the first list and leads both, and the first list is empty');
    } finally { w.svc.dispose(); }
  }

  /* The answer names the user's message that asked for it, for the supervisor to check: the one --said-at names, else
     the latest the user typed there; a rename the user asked for does the same. A move with --auto names none. */
  {
    const typed = [{ at: clock - 120000, text: 'Move the build to the weekend supervisor' }, { at: clock - 60000, text: 'And look at the docs after' }];
    const w = world('sup-transfer-said', () => clock, () => ({ lastTyped: (k) => (k === SUP ? typed[1] : null),
      typedAt: (k, at) => (k === SUP ? typed.find((m) => Math.abs(m.at - at) < 1000) || null : null), knows: () => true,
      rename: async () => ({ outcome: 'done', reason: '' }) }));
    try {
      table.setManaged(SUP, [M1, M2], {}, { dir: w.d, title: 'Day', now: clock });
      await w.svc.pass();
      const renamed = await w.request({ action: 'rename', to: M1, text: 'Weekend build', asked: true, saidAt: typed[0].at,
        call: { tool: 'steward-relay.py', text: 'Weekend build', to: M1, action: 'rename', asked: true } });
      clock += 1000;
      const named = await w.request({ action: 'transfer', to: T, ids: [M1], named: [M1], text: '', saidAt: typed[0].at,
        call: { tool: 'steward-relay.py', text: '', to: T, ids: M1, auto: false } });
      clock += 1000;
      const latest = await w.request({ action: 'transfer', to: T, ids: [M2], named: [M2], text: '', saidAt: 0,
        call: { tool: 'steward-relay.py', text: '', to: T, ids: M2, auto: false } });
      eq([renamed && renamed.outcome, renamed && renamed.said, named && named.outcome, named && named.said, outcomes(named),
        latest && latest.said, outcomes(latest)],
      ['submitted', typed[0], 'submitted', typed[0], [[M1, 'moved']], typed[1], [[M2, 'moved']]],
      'a move names the message --said-at names, and without --said-at the latest one the user typed there; a rename the user asked for names it too');
    } finally { w.svc.dispose(); }
  }

  /* The shipped script, run as the supervisor runs it, moves a conversation through the service and prints what moved. */
  {
    const now = () => Date.now();
    const w = world('sup-transfer-script', now);
    const config = tmp('sup-transfer-config');
    const data = claudeData(config);
    try {
      table.setManaged(SUP, [M1, M2], {}, { dir: w.d, title: 'Day', now: now() });
      await w.svc.pass();
      table.setManaged(OBS, [T], {}, { dir: w.d, title: 'Night', now: now() });
      await w.svc.pass();
      const script = path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'steward-relay.js');
      const kid = cp.spawn(process.execPath, [script, '--transfer', OBS, M2, data], { stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_TOWER_SUPERVISORS: w.d, CLAUDE_CODE_SESSION_ID: SUP } });
      let out = '', ended = false;
      kid.stdout.on('data', (x) => { out += x; });
      kid.stderr.on('data', (x) => { out += x; });
      const code = new Promise((resolve) => kid.on('close', (c) => { ended = true; resolve(c); }));
      while (!ended) { await w.svc.take(); await wait(100); }
      const lines = String(out).replace(/\r\n/g, '\n').trim().split('\n');
      eq([await code, lines.includes(`Moved: "Docs" (${M2}).`), lines.includes(`"Night" (${OBS}) leads it; Agent Tower sent it one notice that lists it.`),
        listOf(w.d, SUP), listOf(w.d, OBS), table.state(w.d).leads[M2].lead],
      [0, true, true, [M1], [T, M2], OBS],
      `steward-relay.js --transfer moves the conversation, prints Moved: and the target's line, and exits 0; both lists are right after it (${lines.join(' | ').slice(0, 300)})`);
    } finally { w.svc.dispose(); }
  }
};
