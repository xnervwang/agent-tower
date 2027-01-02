// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a conversation open in Claude Code's own panel is, for its list row (src/engines/claude/sessions.js placeOf,
 * index.js placesOf): the panel of this window, whose process descends from the window's extension host, is told apart
 * from the panel of another window, so that the session list can offer to move the conversation over. Against
 * stand-in session records and stand-in parents, and against the processes of the check itself, with made-up ids, in a
 * Claude Code folder of the check's own.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

module.exports = async ({ eq, note, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-6666-4777-8888-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';

  /* ---------- placeOf() with stand-in parents ---------- */
  {
    const home = path.join(path.sep, 'h');
    const panel = { pid: 7101, kind: 'interactive', entrypoint: 'claude-vscode', cwd: path.join(path.sep, 'srv', 'p') };
    const host = 500;
    const parents = { 7101: 7000, 7000: host, 7202: 7200, 7200: 600 };
    const descends = (pid, pids) => { for (let p = pid, i = 0; p > 1 && i < 9; p = parents[p] || 0, i++) if (pids.includes(p)) return true; return false; };
    eq(S.placeOf(panel, { home, hostPids: [host], descends }),
      { kind: 'other', label: 'Claude Code\'s panel in this window', detail: ['pid 7101', `in ${panel.cwd}`], running: false, pid: 7101, official: 'claude', thisWindow: true },
      'a Claude Code panel process under this window\'s extension host is Claude Code\'s panel in this window, with its pid');
    eq(S.placeOf({ ...panel, pid: 7202 }, { home, hostPids: [host], descends }),
      { kind: 'vscode', label: `another VS Code window in ${panel.cwd}`, detail: ['pid 7202'], running: false, pid: 7202, official: 'claude' },
      'one under another extension host is another window\'s official panel, shown as open in that VS Code window rather than in this one');
    eq([S.placeOf(panel, { home }), S.placeOf(panel, { home, hostPids: [], descends: () => true })].map((e) => [e.label, e.official, 'thisWindow' in e, 'pid' in e]),
      [[`another VS Code window in ${panel.cwd}`, 'claude', false, true], [`another VS Code window in ${panel.cwd}`, 'claude', false, true]],
      'without the extension host\'s pid no panel is taken for this window\'s');
    eq(['cli', 'sdk-cli', 'claude-desktop'].map((e) => { const x = S.placeOf({ ...panel, entrypoint: e }, { home, hostPids: [host], descends, tty: () => '' }); return ['official' in x, 'thisWindow' in x]; }),
      [[false, false], [false, false], [false, false]],
      'a terminal, a claude -p run or Claude Desktop under the same extension host is not the official panel');
  }

  /* ---------- the engine's list rows, with the check's own processes ---------- */
  if (process.platform !== 'linux' && process.platform !== 'darwin') {
    note('the list rows of a Claude Code panel in this window need the parents of processes, which only Linux and macOS give');
    return;
  }
  const kids = [];
  const kid = () => { const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' }); kids.push(k); return k; };
  const config = tmp('op-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const cwd = tmp('op-cwd');
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  /* The engine lists the Claude Code folders of its channels; this one's program is never started. */
  const chan = { name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} };
  const engine = createEngine({ env, storageDir: tmp('op-storage'), channels: () => [chan], log: () => {} });
  const write = (id, at) => {
    const u = `${id.slice(0, 8)}-bbbb-4bbb-8bbb-000000000001`, a = `${id.slice(0, 8)}-bbbb-4bbb-8bbb-000000000002`;
    fs.writeFileSync(path.join(pdir, `${id}.jsonl`), line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'claude-vscode', type: 'user',
      message: { role: 'user', content: 'Hello' }, uuid: u, timestamp: at, origin: { kind: 'human' } })
      + line({ parentUuid: u, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'claude-vscode', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: a, timestamp: at }));
  };
  const record = (pid, id) => fs.writeFileSync(path.join(config, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: id, kind: 'interactive', entrypoint: 'claude-vscode', cwd }));
  try {
    const here = ID(1), other = ID(2);
    write(here, '2026-12-15T10:00:00.000Z');
    write(other, '2026-12-15T10:01:00.000Z');
    /* A child of this process stands for the panel's claude under the extension host the engine runs in; this process's
       parent, which is not under it, for a panel of another window. */
    const k = kid();
    record(k.pid, here);
    record(process.ppid, other);
    const placeIn = (rows, id) => ((rows.find((r) => r.id === id) || {}).elsewhere || []).map((e) => ({ label: e.label, official: e.official, thisWindow: e.thisWindow === true, pid: e.pid || 0 }));
    const rows = await engine.listSessions({ folders: [cwd] });
    const otherWindow = `another VS Code window in ${cwd}`.length <= 80 ? `another VS Code window in ${cwd}` : 'another VS Code window';
    eq([placeIn(rows, here), placeIn(rows, other)],
      [[{ label: 'Claude Code\'s panel in this window', official: 'claude', thisWindow: true, pid: k.pid }], [{ label: otherWindow, official: 'claude', thisWindow: false, pid: process.ppid }]],
      'a row open in the panel of the window the engine runs in says so and carries the panel\'s pid; for one open in another window\'s panel, the label names that window');
    /* In the conversation host the engine does not run in a window's extension host: the window names its own. */
    const named = await engine.listSessions({ folders: [cwd], hostPid: process.ppid });
    eq(placeIn(named, other), [{ label: 'Claude Code\'s panel in this window', official: 'claude', thisWindow: true, pid: process.ppid }],
      'the extension host a listing names in hostPid counts as this window\'s too');
    eq((await engine.runningElsewhere(here)), 'Claude Code\'s panel in this window', 'a refusal to open it here names the panel of this window');

    /* A conversation held there: its tab reads its history without opening it, and hears once nothing holds it. */
    eq(engine.remoteCalls.includes('readHistory'), true, 'a window reaches readHistory through the conversation host');
    const heard = [];
    const sub = engine.onDidChangeSessions((e) => { if (e && e.sessionId === other) heard.push(e.released === true); });
    try {
      eq(await engine.runningElsewhere(other), otherWindow, 'a refusal to open it here names the other window');
      const replay = await engine.readHistory(other);
      eq(replay.filter((e) => e.type === 'userMessage' || e.type === 'text').map((e) => [e.type, e.type === 'text' ? e.delta : e.text]), [['userMessage', 'Hello'], ['text', 'Done.']],
        'its history is the replay of its transcript, read without opening it');
      eq(heard.includes(true), false, 'while the other window holds it, it is not said to be let go');
      fs.rmSync(path.join(config, 'sessions', `${process.ppid}.json`), { force: true });
      const until = Date.now() + 15000;
      while (!heard.includes(true) && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
      eq([heard.includes(true), await engine.runningElsewhere(other)], [true, ''],
        'once the other window\'s process no longer has it, the engine tells its listeners that it is let go, and no longer refuses it');
    } finally { sub.dispose(); }
  } finally {
    try { await engine.dispose(); } catch (_) { /* gone */ }
    for (const x of kids) { try { x.kill(); } catch (_) { /* gone */ } }
  }
};
