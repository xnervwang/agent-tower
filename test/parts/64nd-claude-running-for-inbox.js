// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation that another process also runs, as the session list and the supervisors see it:
 *   - How long that process has run, in the session list's hover, said as of when the hover is drawn from the
 *     process's start (src/process-lines.js detailNow), for a row its source does not list again.
 *   - After Stop the old process, the message listing the background work that stopped with the old process: sent as
 *     before when the service delivers it, else written to the inbox socket of the process that still runs the
 *     conversation (the engine's stop answers its address, src/engines/claude/process-stop.js inboxOf), and the lead
 *     told when it reaches neither.
 * Made-up ids, folders and processes.
 */
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const ps = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
  const EP = require(path.join(root, 'src', 'engines', 'claude', 'process-stop.js'));
  const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const ID = '0b9e1c2d-3f40-4a51-8b62-7c83d94ea5f6';
  const LEAD = 'a7d10000-1111-4222-8333-444455550001';
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const HERE = fakePid(1), TERM = fakePid(2), HOST = fakePid(3), OTHER = fakePid(4), AWAY = fakePid(5), OLDER = fakePid(6), GONE = fakePid(7);

  /* ── How long another process has run, said as of when the hover is drawn ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
    const T0 = NOW - 3600e3;
    let clock = T0 + 1000;
    /* The engine's place for a claude -p run, worded one second after the run started (sessions.js placeOf), and the
       row as the chat pages' source gives it (engine-source.js toSession); the source lists that row again unchanged,
       as a source that does not read its processes again does. */
    const place = S.placeOf({ pid: TERM, entrypoint: 'sdk-cli', startedAt: T0, cwd: '/w/proj', status: 'busy' }, { now: () => clock, home: '/home/nobody' });
    eq([place.label, place.detail[0], place.startedAt], ['a claude -p run', `pid ${TERM}, running for 1s`, T0], 'the engine\'s place has the start of its process');
    const row = toSession({ id: ID, title: 'Port the parser', cwd: '/w', createdAt: T0 - 60000, lastActiveAt: T0, elsewhere: [place] }, null, { othersOnly: true });
    eq(row.elsewhere[0].startedAt, T0, 'and the chat pages\' source passes it on');
    const source = { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'shows'],
      listSessions: async () => ({ sessions: [Object.assign({ running: true, activity: 'working' }, row)], cursor: null }),
      onDidChangeSessions: () => ({ dispose() {} }), sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
      runSessionAction: async () => ({ results: [] }), shows: () => false };
    const entries = [{ id: 'claude-code', source }];
    const registry = { entries, get: (id) => (id === 'claude-code' ? source : null), entry: (id) => entries.find((e) => e.id === id) || null };
    const list = L.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(tmp('running-inbox-shared'), n), asksOf: () => false, open: async () => 'sent', settings: () => ({}) },
    { now: () => clock, since: T0 - 400 * 24 * 3600e3 });
    const ran = () => {
      const r = list.model().sections.flatMap((x) => x.rows).find((x) => x.id === ID);
      return r ? r.hover.split('\n').filter((l) => /running for/.test(l)) : [];
    };
    await list.refresh();
    eq(ran(), [`  pid ${TERM}, running for 1s`], 'the hover says how long the claude -p run has run');
    clock += 70000;
    await list.refresh();
    eq(ran(), [`  pid ${TERM}, running for 1m 11s`], 'and 70 seconds later says it has run 70 seconds longer, though its source words it as it did');
    clock += 2 * 3600e3;
    await list.refresh();
    eq(ran(), [`  pid ${TERM}, running for 2h 1m`], 'in hours once it has run that long');
    list.dispose();
  }

  /* ── The message about the background work that stopped with the old process ── */
  {
    const proc = { pid: HERE, startedAt: NOW - 3600e3, kind: 'here', label: 'Agent Tower', host: HOST };
    const work = [{ id: 'b7', type: 'shell', command: 'npm run watch' }];
    const REFUSED = 'This conversation is open in a terminal; close it there to continue it here.';
    const tell = async ({ send, inbox, post }) => {
      const told = [], sent = [], posted = [];
      await ps.tellAbout('button', { key: ID, title: 'Port the parser', proc, windows: [], work, inbox, leadOf: () => LEAD,
        tell: (l, t) => told.push([l, t]), send: (k, t) => { sent.push([k, t]); return send(); },
        post: (at, t) => { posted.push([at, t]); return post ? post() : true; } });
      return { told, sent, posted };
    };
    const NOTICE = /^Agent Tower notice, not a message from the user: another process was also running this conversation and has been stopped\.[\s\S]*\n- shell b7 - `npm run watch`\n\[End of this Agent Tower notice\. [^\n]+\]$/;

    const viaService = await tell({ send: () => ({ outcome: 'submitted' }), inbox: 'uds:/run/fake/inbox.sock' });
    eq([viaService.sent.length, viaService.posted.length, viaService.told.length], [1, 0, 1],
      'a message the service delivers goes no further, and the lead hears only of the stop');
    const viaInbox = await tell({ send: () => ({ outcome: 'refused', reason: REFUSED }), inbox: 'uds:/run/fake/inbox.sock' });
    eq([viaInbox.posted.length && viaInbox.posted[0][0], NOTICE.test(viaInbox.posted.length ? viaInbox.posted[0][1] : ''), viaInbox.told.length],
      ['uds:/run/fake/inbox.sock', true, 1], 'refused by the service, as the conversation is open in a terminal, it is written to the inbox of the process left running it');
    const thrown = await tell({ send: () => { throw new Error('no window delivers it'); }, inbox: 'uds:/run/fake/inbox.sock' });
    eq(thrown.posted.length, 1, 'as it is when the service fails to send it at all');
    const noAddress = await tell({ send: () => ({ outcome: 'refused', reason: REFUSED }), inbox: '' });
    eq([noAddress.posted.length, noAddress.told.length, noAddress.told[1] && noAddress.told[1][0],
      /^- "Port the parser" \([^)]+\): the message listing the background work that stopped with its old process \d+ did not reach it \(This conversation is open in a terminal; close it there to continue it here\.\)\. It may not know that work stopped:\nProcess \d+[^\n]*:\n- shell b7 - `npm run watch`$/.test(noAddress.told[1] ? noAddress.told[1][1] : '')],
    [0, 2, LEAD, true], 'with no inbox to write it to, the lead is told that it did not reach the conversation, with the work that stopped');
    const notTaken = await tell({ send: () => ({ outcome: 'refused', reason: REFUSED }), inbox: 'uds:/run/fake/inbox.sock', post: () => false });
    eq([notTaken.posted.length, /did not reach it \(its inbox did not take it\)/.test(notTaken.told[1] ? notTaken.told[1][1] : '')], [1, true],
      'and when the inbox does not take it');

    /* post() itself, against a socket that reads one connection. */
    eq(await ps.post('/run/fake/inbox.sock', 'hello', { platform: 'win32' }), false, 'nothing is posted on native Windows');
    if (process.platform !== 'win32') {
      let base = fs.mkdtempSync(path.join(os.tmpdir(), 'atib-'));
      if (base.length > 80) base = fs.mkdtempSync('/tmp/atib-');
      const at = path.join(base, 'in.sock');
      const got = [];
      const server = net.createServer((c) => { let b = ''; c.on('data', (d) => { b += d; }); c.on('end', () => got.push(b)); });
      await new Promise((r) => server.listen(at, r));
      const closed = new Promise((r) => server.on('connection', (c) => c.on('close', r)));
      const ok = await ps.post(`uds:${at}`, 'Agent Tower notice, not a message from the user: line one\nline two');
      await closed;
      await new Promise((r) => server.close(r));
      eq([ok, got.length, got[0] && got[0].endsWith('\n'), got[0] && got[0].trim().split('\n').length, got[0] ? JSON.parse(got[0]) : null],
        [true, 1, true, 1, { type: 'user', message: { content: 'Agent Tower notice, not a message from the user: line one\nline two' }, from: 'agent-tower' }],
        'post() writes the text as one line of a user message from Agent Tower and closes the connection');
      eq(await ps.post(path.join(base, 'none.sock'), 'hello'), false, 'and answers false where no session listens');
      fs.rmSync(base, { recursive: true, force: true });
    }
  }

  /* ── The engine's stop answers the inbox of the process left running the conversation ── */
  {
    const home = tmp('running-inbox-home');
    const dir = path.join(home, 'sessions');
    fs.mkdirSync(dir, { recursive: true });
    const write = (pid, o) => fs.writeFileSync(path.join(dir, `${pid}.json`), JSON.stringify({ pid, sessionId: ID, startedAt: NOW - 60000, ...o }));
    write(TERM, { messagingSocketPath: 'uds:/run/fake/term.sock', startedAt: NOW - 30000 });
    write(OLDER, { messagingSocketPath: 'uds:/run/fake/older.sock', startedAt: NOW - 600000 });
    write(HERE, { messagingSocketPath: 'uds:/run/fake/here.sock', startedAt: NOW - 10000 });
    write(GONE, { messagingSocketPath: 'uds:/run/fake/gone.sock', startedAt: NOW - 5000 });
    write(AWAY, { messagingSocketPath: 'uds:/run/fake/away.sock', startedAt: NOW - 1000, pidDomain: 'linux:0000fake' });
    write(OTHER, { sessionId: LEAD, messagingSocketPath: 'uds:/run/fake/other.sock', startedAt: NOW });
    const alive = (pid) => [TERM, OLDER, HERE, AWAY, OTHER].includes(pid);
    const opts = { homes: [{ dir: home }], own: [HERE], alive, platform: 'linux', proc: tmp('running-inbox-proc') };
    eq(EP.inboxOf(ID, GONE, opts), 'uds:/run/fake/term.sock',
      'the inbox is that of the process of this machine that still runs the conversation and started last, not the engine\'s own program, the stopped one or another conversation\'s');
    eq([EP.inboxOf(ID, GONE, { ...opts, alive: (pid) => pid === HERE }), EP.inboxOf(ID, GONE, { ...opts, homes: [] })], ['', ''],
      'none when no other process runs it');
  }
};
