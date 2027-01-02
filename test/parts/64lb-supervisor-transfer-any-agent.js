// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor moves conversations to a conversation of any of the four agents (steward-relay.js --transfer,
 * supervise_transfer; src/supervisors/relay.js, service.js transferFor, table.js transfer): to a Codex, an OpenCode and
 * an Antigravity conversation as to a Claude Code one. The target becomes a supervisor and leads what moved, gets one
 * notice that lists it and names the way its own agent sends a message (the supervise_relay tool for Codex and OpenCode,
 * steward-relay.js for Antigravity), and its first message to a moved conversation starts with the line saying it was
 * handed over at the user's request. A move with auto still needs the target to be a supervisor already, and a key of a
 * source no supervisor can be is refused. The script the Claude Code plugin ships takes the target's key, or an OpenCode
 * session id alone, and moves a conversation through the service end to end.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const id = (c) => `64${c.repeat(6)}-0000-4000-8000-0000000000${c}${c}`;
const SUP = id('a'), M1 = id('d'), M2 = id('e');
const CXT = 'codex:0199ab64-0000-7000-8000-00000000c0de';
const AGT = 'antigravity:64abcdef-0000-4000-8000-0000000000a9';
const OC_SID = 'ses_64TransferTargetOpenCode';

module.exports = async ({ eq, tmp, root, wait, claudeData }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const sourceIds = require(path.join(root, 'src', 'source-ids.js'));
  const OCT = keys.managedId(`${sourceIds.OPENCODE}:${OC_SID}`);
  let clock = 2.2e12;
  const TITLES = { [SUP]: 'Day', [M1]: 'Build', [M2]: 'Docs', [CXT]: 'Codex night', [OCT]: 'OpenCode night', [AGT]: 'Antigravity night' };

  /* A world of its own for each target: the conversations, the supervisors' table, the service on `now`, and
     request(), which writes a request as the script or the shared function does and returns the service's answer. */
  const world = (name, now = () => clock) => {
    const d = tmp(name);
    const sessions = Object.keys(TITLES).map((k) => ({ key: k, title: TITLES[k], activity: 'stopped', running: true, open: true, lastUserAt: now() - 60000 }));
    const told = [];
    const svc = service.create({ dir: d, pid: process.pid, now, sessions: () => sessions, actsFor: () => true,
      deliver: async (k, text) => { told.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
    const request = async (req) => {
      const rid = crypto.randomUUID();
      fs.mkdirSync(path.join(d, 'relay'), { recursive: true });
      fs.writeFileSync(path.join(d, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: now(), seq: 1, steward: SUP, caller: SUP, via: 'command' }, req)));
      await svc.take();
      try { return JSON.parse(fs.readFileSync(path.join(d, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
    };
    return { d, svc, told, request };
  };
  const outcomes = (r) => ((r && r.results) || []).map((x) => [x.key, x.outcome]);
  const listOf = (d, k) => (table.read(d)[k] || { manages: [] }).manages;
  const leadOf = (d, k) => (table.state(d).leads[k] || {}).lead;
  /* How a supervisor of the agent of `key` sends a message: its tool, or the script from its shell. */
  const sendWith = (key) => (keys.usesTools(key) ? 'supervise_relay' : 'steward-relay.js');

  for (const T of [CXT, OCT, AGT]) {
    const label = keys.labelOf(T), a = /^[AEIOU]/.test(label) ? 'an' : 'a';
    const w = world(`sup-transfer-to-${label.toLowerCase()}`);
    try {
      table.setManaged(SUP, [M1], {}, { dir: w.d, title: 'Day', now: clock });
      await w.svc.pass();
      table.tick(w.d, SUP, M2, { byNew: true, now: clock });
      await w.svc.pass();

      /* With auto, the target must be a supervisor already, whatever its agent. */
      const early = await w.request({ action: 'transfer', to: T, ids: [M2], named: [M2], text: 'It is night work.', auto: true,
        call: { tool: 'steward-relay.js', text: 'It is night work.', to: T, ids: M2, auto: true } });
      eq([early && early.outcome, /is not a supervisor, and a move without the user's request does not make one/.test((early && early.reason) || ''), !!table.read(w.d)[T]],
        ['refused', true, false], `a move with --auto to ${a} ${label} conversation that is not a supervisor yet is refused`);

      /* At the user's request: the target becomes a supervisor, leads it, and is told once, with its own way to send. */
      clock += 1000;
      const r = await w.request({ action: 'transfer', to: T, ids: [M1], named: [M1], text: '', saidAt: clock - 60000,
        call: { tool: 'steward-relay.js', text: '', to: T, ids: M1, auto: false } });
      const notices = w.told.filter(([k, x]) => k === T && /you now lead "Build"/.test(x));
      eq([r && r.outcome, r && r.reason, outcomes(r), listOf(w.d, SUP), listOf(w.d, T), leadOf(w.d, M1),
        /is a supervisor now and leads it; Agent Tower sent it one notice/.test((r && r.targetLine) || ''), notices.length,
        notices.length === 1 && new RegExp(`as the user asked "Day" \\(.*\\) to move it to you\\. Before you go on with what the user asked, send each a message with ${sendWith(T).replace('.', '\\.')};`).test(notices[0][1])],
      ['submitted', '', [[M1, 'moved']], [M2], [M1], T, true, 1, true],
      `a move to ${a} ${label} conversation: it becomes a supervisor and leads the conversation, which leaves the first list, and its one notice says to send with ${sendWith(T)}`);

      /* Its first message to the conversation starts with the line saying it was handed over at the user's request. */
      clock += 1000;
      const tools = keys.usesTools(T);
      const sent = await w.request({ steward: T, caller: T, via: tools ? 'tool' : 'command', to: M1, text: 'Carry on with the build.',
        call: Object.assign({ tool: tools ? 'supervise_relay' : 'steward-relay.js', to: M1, text: 'Carry on with the build.' }) });
      const toM1 = w.told.filter(([k]) => k === M1).map(([, x]) => x);
      eq([sent && sent.outcome, toM1.length, new RegExp(`\\nFrom your new lead supervisor "${TITLES[T]}": "Day" handed you over at the user's request\\.\\n`).test(toM1[0] || ''),
        /Carry on with the build\./.test(toM1[0] || '')],
      ['submitted', 1, true, true], `the ${label} supervisor's first message to it reaches it, starting with how it came to lead it`);

      /* Once it is a supervisor, a move with auto of one New conversations brought goes to it, giving the reason. */
      clock += 1000;
      const later = await w.request({ action: 'transfer', to: T, ids: [M2], named: [M2], text: 'It is night work.', auto: true,
        call: { tool: 'steward-relay.js', text: 'It is night work.', to: T, ids: M2, auto: true } });
      eq([later && later.outcome, outcomes(later), listOf(w.d, T), leadOf(w.d, M2), (table.state(w.d).leads[M2] || {}).reason,
        w.told.some(([k, x]) => k === T && /you now lead "Docs" \(.*\), as "Day" \(.*\) moved it to you without the user's request, giving its reason: It is night work\./.test(x))],
      ['submitted', [[M2, 'moved']], [M1, M2], T, 'It is night work.', true], `and once the ${label} conversation is a supervisor, a move with --auto goes to it`);
    } finally { w.svc.dispose(); }
  }

  /* A key of a source that no supervisor can be. */
  {
    const w = world('sup-transfer-to-unknown');
    try {
      table.setManaged(SUP, [M1], {}, { dir: w.d, title: 'Day', now: clock });
      await w.svc.pass();
      const UNK = 'gemini-cli:64abc';
      const r = await w.request({ action: 'transfer', to: UNK, ids: [M1], named: [M1], text: '', saidAt: clock - 60000,
        call: { tool: 'steward-relay.js', text: '', to: UNK, ids: M1, auto: false } });
      eq([r && r.outcome, r && r.reason, listOf(w.d, SUP), !!table.read(w.d)[UNK]], ['refused', 'a gemini-cli conversation cannot be a supervisor', [M1], false],
        'a move to a conversation of a source no supervisor can be is refused, and nothing moves');
    } finally { w.svc.dispose(); }
  }

  /* The shipped script, as a Claude Code supervisor runs it: the target named by its key, or by an OpenCode session id
     alone. */
  for (const [T, given] of [[CXT, CXT], [OCT, OC_SID]]) {
    const now = () => Date.now();
    const w = world(`sup-transfer-script-${keys.labelOf(T).toLowerCase()}`, now);
    const config = tmp(`sup-transfer-config-${keys.labelOf(T).toLowerCase()}`);
    const data = claudeData(config);
    try {
      table.setManaged(SUP, [M1, M2], {}, { dir: w.d, title: 'Day', now: now() });
      await w.svc.pass();
      const script = path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'steward-relay.js');
      const kid = cp.spawn(process.execPath, [script, '--transfer', given, M2, data], { stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_TOWER_SUPERVISORS: w.d, CLAUDE_CODE_SESSION_ID: SUP } });
      let out = '', ended = false;
      kid.stdout.on('data', (x) => { out += x; });
      kid.stderr.on('data', (x) => { out += x; });
      const code = new Promise((resolve) => kid.on('close', (c) => { ended = true; resolve(c); }));
      while (!ended) { await w.svc.take(); await wait(100); }
      const lines = String(out).replace(/\r\n/g, '\n').trim().split('\n');
      eq([await code, lines.includes(`Moved: "Docs" (${M2}).`), lines.some((l) => /^"[^"]+ night" \(.*\) is a supervisor now and leads it; Agent Tower sent it one notice that lists it\.$/.test(l)),
        listOf(w.d, SUP), listOf(w.d, T), leadOf(w.d, M2)],
      [0, true, true, [M1], [M2], T],
      `steward-relay.js --transfer ${given === T ? 'with the key of' : 'with the session id alone of'} ${/^[AEIOU]/.test(keys.labelOf(T)) ? 'an' : 'a'} ${keys.labelOf(T)} conversation moves the conversation to it and exits 0 (${lines.join(' | ').slice(0, 300)})`);
    } finally { w.svc.dispose(); }
  }
};
