// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude engine gives the chat pages for four of their parts: the Plugins dialog's installed rows say which
 * plugin has options to set (program-dialogs.js listPlugins()); once a window signs the program in or out, a running
 * conversation's account no longer follows its process's answer to initialize (account.js accountChanged()); a
 * `claude --bg` session's events carry its own session id, and the process that runs it is kept with its launch so that
 * a replay names the session its messages came from after the process is gone (background.js, processes.js,
 * mapper.js, history.js, index.js); and the result of a session that ended comes whole in its last event, as the agent
 * map's row has it, not cut like its end notice (background.js). The program's output is made up in this process; ids,
 * paths and names are made up.
 */
const fs = require('fs');
const path = require('path');

const CONV = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const JOB_SESSION = '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f';
const JOB = 'c0ffee42';

module.exports = async ({ eq, bad, tmp, root }) => {
  const claude = (f) => path.join(root, 'src', 'engines', 'claude', f);
  const D = require(claude('program-dialogs.js'));
  const A = require(claude('account.js'));
  const B = require(claude('background.js'));
  const P = require(claude('processes.js'));
  const M = require(claude('mapper.js'));
  const H = require(claude('history.js'));
  const { createEngine } = require(claude('index.js'));
  const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  const engines = [];

  try {
    /* ---------- the installed rows say which plugin has options ---------- */
    {
      const rows = [
        { id: 'cfg@market', version: '1.0.0', scope: 'user', enabled: true, hasUserConfig: true },
        { id: 'plain@market', version: '1.0.0', scope: 'user', enabled: true },
        { id: 'cc-plugin-privacy@builtin', version: 'unknown', scope: 'user', enabled: true, hasUserConfig: true, displayName: 'Privacy' },
        { id: 'cc-plugin-locked@builtin', version: 'unknown', scope: 'user', enabled: false, hasUserConfig: true, lock: 'off' },
        { id: 'odd@market', version: '1.0.0', scope: 'user', enabled: true, hasUserConfig: 'yes' },
      ];
      const run = async (command, args) => ({ stdout: args.includes('marketplace') ? '[]' : JSON.stringify(rows) });
      const r = await D.listPlugins({ launch: (args) => ({ command: 'claude', args, env: {} }), cwd: '/w', marketplaces: false, run });
      eq(r.installed.map((p) => [p.id, p.hasUserConfig]), [['cfg@market', true], ['plain@market', undefined], ['cc-plugin-privacy@builtin', true],
        ['cc-plugin-locked@builtin', undefined], ['odd@market', undefined]],
      'an installed plugin the program lists with hasUserConfig has it on its row; one without, a built-in one locked off and a value that is not true do not');
      eq(Object.prototype.hasOwnProperty.call(r.installed[1], 'hasUserConfig'), false, 'a row without options leaves the field out');
    }

    /* ---------- a sign-in or sign-out makes the running conversation's answer to initialize out of date ---------- */
    {
      const home = tmp('asks-account-home');
      const listeners = new Set();
      let info = { pid: 0, claude_code_version: '2.1.346', account: { tokenSource: 'claude.ai', subscriptionType: 'max', email: 'someone@example.com', organization: 'Example Org' } };
      const conv = {
        id: CONV, cwd: '', title: 'Work', channel: () => 'Claude Code', running: () => true, programInfo: () => info,
        on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
        usage: async () => ({ session: { total_cost_usd: 0.5, total_api_duration_ms: 1000, total_duration_ms: 2000, total_lines_added: 3, total_lines_removed: 1, model_usage: {} },
          subscription_type: 'max', rate_limits_available: true, rate_limits: { five_hour: { utilization: 40, resets_at: '2026-12-15T05:00:00Z' } } }),
      };
      const account = A.createAccount({ channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], env: {}, home, platform: 'linux', managed: '',
        managedSources: { peek: () => [], onChange: () => ({ dispose() {} }) } });
      account.track(conv);
      await settle();
      const before = account.accountInfo(CONV);
      eq([before.rows.length, before.links.map((l) => l.label), before.details.signIn.method, before.details.account.email, before.details.limits.length],
        [0, ['View details', 'Log out'], 'claudeAi', 'someone@example.com', 1], 'while the process\'s answer stands, the account is the claude.ai one it reported, with its plan\'s limits');
      let heard = 0;
      account.onDidChangeAccountInfo(() => { heard += 1; });
      account.accountChanged();
      const after = account.accountInfo(CONV);
      eq([heard, after.rows[0].label, after.rows[0].value, after.links.map((l) => l.label)], [1, 'Sign-in', 'Not signed in', ['View details', 'Sign in']],
        'after a sign-out the Sign-in row is read from the files, though the same process still runs');
      eq([after.details.signIn.method, after.details.account.email, after.details.subscription, after.details.limits, after.conversation.rows.length > 0],
        ['none', '', '', [], true], 'View details no longer names the old account, its plan or its limits; the conversation\'s figures stay');
      fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'someone@example.com' } }));
      const signedIn = account.accountInfo(CONV);
      eq([signedIn.rows.length, signedIn.links.map((l) => l.label)], [0, ['View details', 'Log out']], 'a sign-in the files show is shown as they show it');
      info = { pid: 0, claude_code_version: '2.1.346', account: { apiKeySource: 'ANTHROPIC_API_KEY' } };
      for (const fn of [...listeners]) fn({ type: 'options', options: [] });
      const restarted = account.accountInfo(CONV);
      eq([restarted.rows[0].value, /Reported by this conversation's Claude Code process/.test(restarted.rows[0].tooltip)], ['API key', true],
        'once a new process answers initialize, its answer says how the program signs in again');
      account.dispose();
    }

    /* ---------- a claude --bg session's events carry its session id; its process is kept with its launch ---------- */
    const config = tmp('asks-jobs-config');
    const store = tmp('asks-jobs-store');
    const jobDir = path.join(config, 'jobs', JOB);
    fs.mkdirSync(jobDir, { recursive: true });
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const state = (o) => fs.writeFileSync(path.join(jobDir, 'state.json'), JSON.stringify({ name: 'Deploy check', intent: 'Check the deploy.', sessionId: JOB_SESSION,
      createdAt: '2026-12-14T10:00:00.000Z', updatedAt: new Date().toISOString(), ...o }));
    state({ state: 'working', detail: 'Reading the logs' });
    const procFile = path.join(config, 'sessions', '7001.json');
    fs.writeFileSync(procFile, JSON.stringify({ pid: 7001, sessionId: JOB_SESSION, procStart: '424242', kind: 'bg', jobId: JOB, status: 'busy' }));
    {
      const heard = [];
      const jobs = B.createJobs({ dir: config, isAlive: (pid) => pid === 7001, onProcess: (p) => heard.push(p) });
      const first = jobs.add(JOB, { toolId: 'tu-bg' });
      eq([first.kind, first.sessionId, first.status], ['session', JOB_SESSION, 'running'], 'a claude --bg session\'s event carries the session\'s own id');
      jobs.check();
      eq(heard, [{ jobId: JOB, pid: 7001, procStart: '424242', sessionId: JOB_SESSION }], 'the process that runs it is heard once, with its start and the session id');
      const plain = B.createJobs({ dir: config, isAlive: () => true });
      eq(plain.add(JOB).sessionId, JOB_SESSION, 'and without a listener the event is the same');

      const launches = P.createLaunches({ dir: store });
      eq([launches.add(JOB, CONV, heard[0]), launches.add(JOB, CONV), launches.add(JOB, CONV, heard[0])], [true, false, false],
        'the launch keeps the process; noting the launch again, or the same process, changes nothing');
      eq([launches.starterOf(JOB), launches.peerOf(7001, '424242'), launches.peerOf(7001, '1'), launches.peerOf(7002, '424242'), launches.peerOf(7001, '')],
        [CONV, JOB_SESSION, '', '', ''], 'the session is found by the pid and start time of its process, not by the pid alone');
      eq(P.createLaunches({ dir: store }).peerOf(7001, '424242'), JOB_SESSION, 'and is read back from the storage folder by another window');
      eq(P.createLaunches({ dir: store }).add(JOB, CONV, { pid: 7001, procStart: '424242', sessionId: 'not-a-session' }), false, 'a process without a session id is not kept');
    }

    /* ---------- a replay names the session a message came from once its process is gone ---------- */
    const peerOrigin = (body) => ({ kind: 'peer', from: 'uds:/tmp/fake-run/cc-socks/7001.sock', verifiedPeerPid: 7001, verifiedPeerProcStart: '424242', msg_id: `m-${body}`,
      name: 'Deploy check', fromMode: 'prompting', body, verifiedLocal: true });
    const envelope = (body) => `<cross-session-message from="uds:/tmp/fake-run/cc-socks/7001.sock" from-name="Deploy check" from-mode="prompting">\n${body}\n</cross-session-message>`;
    {
      const launches = P.createLaunches({ dir: store });
      eq(M.peerSession(peerOrigin('a'), config, launches.peerOf), JOB_SESSION, 'while the process runs, its record names the session');
      fs.writeFileSync(procFile, JSON.stringify({ pid: 7001, sessionId: CONV, procStart: '999', kind: 'interactive' }));
      eq([M.peerSession(peerOrigin('a'), config), M.peerSession(peerOrigin('a'), config, launches.peerOf)], ['', JOB_SESSION],
        'a record of another process with that pid is not taken; the kept launch still names the session');
      fs.unlinkSync(procFile);
      eq([M.peerSession(peerOrigin('a'), config), M.peerSession(peerOrigin('a'), config, launches.peerOf), M.peerSession({ ...peerOrigin('a'), verifiedPeerProcStart: '' }, config, launches.peerOf)],
        ['', JOB_SESSION, ''], 'once the record is gone the kept launch names it; a message whose process start is not known is not matched');
    }
    const cwd = tmp('asks-work');
    const project = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
    fs.mkdirSync(project, { recursive: true });
    const transcript = path.join(project, `${CONV}.jsonl`);
    {
      let parent = null;
      const rec = (ms, uuid, o) => { const r = { parentUuid: parent, isSidechain: false, sessionId: CONV, cwd, version: '2.1.346', timestamp: new Date(Date.parse('2026-12-14T10:00:00.000Z') + ms).toISOString(), uuid, ...o }; parent = uuid; return JSON.stringify(r); };
      fs.writeFileSync(transcript, [
        rec(0, '8b000000-0000-4000-8000-000000000001', { type: 'user', message: { role: 'user', content: 'Start the deploy check in the background.' }, origin: { kind: 'human' } }),
        rec(1000, '8b000000-0000-4000-8000-000000000002', { type: 'assistant', message: { id: 'm1', model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'Started it.' }], stop_reason: 'end_turn' } }),
        rec(60000, '8b000000-0000-4000-8000-000000000003', { type: 'user', message: { role: 'user', content: `Another Claude session sent a message:\n${envelope('The deploy is fine.')}` },
          isMeta: true, origin: peerOrigin('The deploy is fine.'), promptSource: 'system', turnOrigin: 'peer' }),
        rec(61000, '8b000000-0000-4000-8000-000000000004', { type: 'assistant', message: { id: 'm2', model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'Good.' }], stop_reason: 'end_turn' } }),
      ].join('\n') + '\n');
      const peers = (evs) => evs.filter((e) => e.type === 'userMessage' && e.origin === 'peer').map((e) => [e.from, e.fromSession || '']);
      eq([peers(await H.historyOf(transcript)), peers(await H.historyOf(transcript, { peerOf: P.createLaunches({ dir: store }).peerOf }))],
        [[['Deploy check', '']], [['Deploy check', JOB_SESSION]]], 'replayed after the session ended, its message names its session only with the kept launches');

      const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: store, log: () => {},
        channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], spawn: () => { throw new Error('no program in this check'); } });
      engines.push(engine);
      const c = await engine.session(CONV, { cwd });
      eq(peers(await c.history()), [['Deploy check', JOB_SESSION]], 'a conversation the engine opens again replays the message with the session that sent it');
      c.dispose();
    }

    /* ---------- the result of a session that ended comes whole in its last event ---------- */
    {
      const result = `The deploy is fine.\n\n${'Every check passed on every host. '.repeat(40).trim()}\nNothing to do.`;
      state({ state: 'done', output: { result }, lastTerminalAt: '2026-12-14T10:05:00.000Z' });
      const jobs = B.createJobs({ dir: config, isAlive: () => false });
      const ev = jobs.add(JOB);
      eq([ev.status, ev.outcome, ev.result === result, ev.result.length > 300, ev.result.includes('\n\n')], ['done', 'done', true, true, true],
        'an ended session\'s event has its whole result, line breaks kept, longer than the end notice tells');
      state({ state: 'done', output: { result: 'x'.repeat(5000) }, lastTerminalAt: '2026-12-14T10:05:00.000Z' });
      const long = B.createJobs({ dir: config, isAlive: () => false }).add(JOB);
      eq([long.result.length, long.result.endsWith('…')], [4000, true], 'a result longer than 4000 characters is cut there');
    }
  } catch (e) {
    bad(`the page asks checks threw: ${(e && e.stack) || e}`);
  } finally {
    for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
  }
};
