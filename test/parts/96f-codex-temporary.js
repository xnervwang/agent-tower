// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Temporary Codex conversations, the engine's part (src/engines/codex/temporary.js), against the stand-in app-server
 * (test/fake-codex-app-server.js) with test/fake-codex/temporary.js answering thread/delete as Codex does.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { HOST_ENV } = require(path.join(dir, 'holders.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'temporary.js');
  /* This window's extension host, the processes holding a conversation's lock, and the other window's extension host:
     made up, so that none is this process, its app-servers or anything else that runs here (test/lib/fake-pids.js). */
  const HERE = fakePid(4000), HOLDER = fakePid(4242), KID_HOLDER = fakePid(4343), OTHER_HOST = fakePid(4100);

  const codexHome = tmp('codex-temp-home');
  const proc = tmp('codex-temp-proc');
  fs.writeFileSync(path.join(proc, 'locks'), '');
  const store = tmp('codex-temp-store');
  const log = path.join(tmp('codex-temp-log'), 'requests.jsonl');
  const requests = () => { try { return readJsonLines(log); } catch (_) { return []; } };
  const deletes = () => requests().filter((r) => r.method === 'thread/delete').map((r) => r.params.threadId);
  /* A /proc/locks line for a write lock process `pid` holds on conversation `id`'s writer lock file. */
  const lockLine = (n, pid, id) => {
    const f = path.join(codexHome, 'thread-writer-locks', `${id}.lock`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, '');
    const st = fs.statSync(f, { bigint: true });
    const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
    const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
    return `${n}: FLOCK  ADVISORY  WRITE ${pid} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF`;
  };
  const engineWith = (env = {}) => createEngine({
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra, CODEX_HOME: codexHome, ...env } }],
    env: { ...process.env, CODEX_HOME: codexHome }, storageDir: store, proc, hostPid: HERE, version: '9.9.9',
  });
  /* The work plan plugin's folder for conversation `id` in folder `cwd`, with a file in it. */
  const scratchOf = (cwd, id) => {
    const d = path.join(codexHome, 'scratch', cwd.replace(/[^A-Za-z0-9]/g, '-'), id);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'reply.png'), 'x');
    return d;
  };
  const exists = (p) => { try { fs.lstatSync(p); return true; } catch (_) { return false; } };
  const unsentIds = () => { try { return Object.keys(JSON.parse(fs.readFileSync(path.join(store, 'unsent.json'), 'utf8'))); } catch (_) { return []; } };

  /* ── starting one ── */
  let startedId = '';
  {
    const engine = engineWith();
    try {
      eq(typeof engine.canTemporary === 'function' && engine.canTemporary(), true, 'the Codex engine says it can delete temporary conversations');
      const conv = await engine.createSession('/w', { temporary: true });
      startedId = conv.id;
      const start = requests().filter((r) => r.method === 'thread/start').pop();
      eq([!!start, start && 'ephemeral' in start.params], [true, false],
        'a temporary conversation starts as an ordinary thread, which Codex keeps from its first message, so that Keep can keep it and a reload does not lose it');
      conv.dispose();
    } finally { await engine.dispose(); }
    const again = engineWith({ FAKE_CODEX_UNKEPT: startedId });
    try {
      const refused = await again.session(startedId, { cwd: '/w' }).then(() => null, (e) => e);
      eq(refused && [refused.code, refused.temporary], ['notKept', true],
        'after a restart, opening one that was sent no message says Codex never kept it and that it was started as a temporary one');
    } finally { await again.dispose(); }
  }

  /* ── deleting one ── */
  {
    const id = '01a2c0de-0000-7000-8000-000000000001';
    const other = '01a2c0de-0000-7000-8000-0000000000ff';
    const engine = engineWith();
    const fired = [];
    engine.onDidChangeSessions((e) => fired.push(e));
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const open = await engine.deleteTemporary(id);
      eq([open.outcome, open.reason, deletes().includes(id)], ['refused', 'Not deleted: it is open in this window. Close its tab first.', false],
        'one this window has open is not deleted, and Codex is not asked');
      conv.dispose();

      const here = scratchOf('/w', id);
      const moved = scratchOf('/w/sub dir', id);
      const kept = scratchOf('/w', other);
      const outside = path.join(tmp('codex-temp-outside'), 'keep.txt');
      fs.writeFileSync(outside, 'x');
      const linked = path.join(codexHome, 'scratch', '-elsewhere', id);
      fs.mkdirSync(path.dirname(linked), { recursive: true });
      fs.symlinkSync(path.dirname(outside), linked, 'junction');
      const r = await engine.deleteTemporary(id);
      eq([r.sessionId, r.outcome, r.gone, r.children, deletes().filter((x) => x === id).length], [id, 'done', false, [], 1],
        'once its tab is closed it is deleted: Codex is asked once');
      eq([exists(here), exists(moved), exists(linked), exists(outside), exists(kept), [...r.removed].sort()],
        [false, false, false, true, true, ['-elsewhere', '-w-sub-dir', '-w'].map((p) => path.join('scratch', p, id)).sort()],
        'and its scratch folders go under whatever folder name they have, a link there is removed and not followed, and another conversation\'s folder stays');
      eq(fired.some((e) => e && !e.sessionId), true, 'and the session list is told the list changed');
      const keep = await engine.deleteTemporary(other, { keepScratch: true });
      eq([keep.outcome, keep.removed, exists(kept)], ['done', [], true], 'with keepScratch its scratch folders stay, for Agent Tower to remove');
      eq(await engine.deleteTemporary('not-a-thread'), { sessionId: 'not-a-thread', outcome: 'refused', reason: 'Not deleted: it is not a Codex conversation.', gone: false, children: [], removed: [] },
        'an id that is not a Codex thread\'s is refused');
    } finally { await engine.dispose(); }
  }

  /* ── one never sent a message, one already deleted, one ephemeral ── */
  {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { temporary: true });
      const id = conv.id;
      conv.dispose();
      eq(unsentIds().includes(id), true, 'a temporary conversation sent no message is in the record of those');
      const r = await engine.deleteTemporary(id);
      eq([r.outcome, deletes().includes(id), unsentIds().includes(id)], ['done', true, false],
        'deleting it asks Codex, which deletes one it still has loaded, and drops it from that record');
    } finally { await engine.dispose(); }
    const goneId = '01a2c0de-0000-7000-8000-000000000002', eph = '01a2c0de-0000-7000-8000-000000000003';
    const later = engineWith({ FAKE_CODEX_GONE: goneId, FAKE_CODEX_EPHEMERAL: eph });
    try {
      const folder = scratchOf('/w', goneId);
      const a = await later.deleteTemporary(goneId);
      const b = await later.deleteTemporary(eph);
      eq([a.outcome, a.gone, exists(folder), b.outcome, b.gone], ['done', true, false, 'done', true],
        'one Codex has no record of, deleted already or never kept, counts as deleted and its folders still go, as does an ephemeral one Codex keeps nowhere');
    } finally { await later.dispose(); }
  }

  /* ── its sub-agents ── */
  {
    const parent = '01a2c0de-0000-7000-8000-0000000000a0';
    const kids = ['01a2c0de-0000-7000-8000-0000000000a1', '01a2c0de-0000-7000-8000-0000000000a2'];
    const engine = engineWith({ FAKE_CODEX_FAMILY: `${parent}:${kids.join(',')}` });
    try {
      const kid = await engine.session(kids[1], { cwd: '/w' });
      const open = await engine.deleteTemporary(parent);
      eq([open.outcome, open.reason, open.children], ['refused', 'Not deleted: its sub-agent is open in this window. Close its tab first.', kids],
        'one whose sub-agent this window has open is not deleted');
      kid.dispose();
      const before = deletes().length;
      const folders = kids.map((k) => scratchOf('/w', k));
      const r = await engine.deleteTemporary(parent);
      eq([r.outcome, r.children, deletes().slice(before), folders.map(exists)], ['done', kids, [kids[1], kids[0], parent], [false, false]],
        'otherwise its sub-agents are deleted first, then it, and their scratch folders go with it');
    } finally { await engine.dispose(); }
  }

  /* ── a sub-agent still running ── */
  {
    const parent = '01a2c0de-0000-7000-8000-0000000000e0', kid = '01a2c0de-0000-7000-8000-0000000000e1';
    const engine = engineWith({ FAKE_CODEX_FAMILY: `${parent}:${kid}`, FAKE_CODEX_ACTIVE: kid });
    try {
      const before = requests().length;
      const r = await engine.deleteTemporary(parent);
      const after = requests().slice(before).map((x) => [x.method, (x.params || {}).threadId]).filter(([m]) => m === 'thread/backgroundTerminals/clean' || m === 'thread/delete');
      eq([r.outcome, after[0], after.filter(([m]) => m === 'thread/delete').map(([, t]) => t)], ['done', ['thread/backgroundTerminals/clean', kid], [kid, parent]],
        'a sub-agent that still runs is stopped first, as Codex\'s panel does, and deleted with its parent');
    } finally { await engine.dispose(); }
  }

  /* ── held by another process ── */
  {
    const id = '01a2c0de-0000-7000-8000-0000000000b0', kid = '01a2c0de-0000-7000-8000-0000000000b1';
    const engine = engineWith({ FAKE_CODEX_FAMILY: `${id}:${kid}` });
    try {
      fs.writeFileSync(path.join(proc, 'locks'), `${lockLine(1, HOLDER, id)}\n`);
      const a = await engine.deleteTemporary(id);
      fs.writeFileSync(path.join(proc, 'locks'), `${lockLine(1, KID_HOLDER, kid)}\n`);
      fs.mkdirSync(path.join(proc, String(KID_HOLDER)), { recursive: true });
      fs.writeFileSync(path.join(proc, String(KID_HOLDER), 'cmdline'), '/usr/bin/codex\0app-server\0');
      fs.writeFileSync(path.join(proc, String(KID_HOLDER), 'environ'), `${HOST_ENV}=${OTHER_HOST}\0`);
      /* The other window's extension host runs: one that has gone is letting go, not holding (96h). */
      fs.mkdirSync(path.join(proc, String(OTHER_HOST)), { recursive: true });
      fs.writeFileSync(path.join(proc, String(OTHER_HOST), 'cmdline'), '/opt/code/code\0--type=extensionHost\0');
      fs.writeFileSync(path.join(proc, String(OTHER_HOST), 'stat'), `${OTHER_HOST} (code) S 1 0 0`);
      const b = await engine.deleteTemporary(id);
      eq([a.outcome, a.reason, b.outcome, b.reason, deletes().some((x) => x === id || x === kid)],
        ['refused', `Not deleted: it is open in another Codex process (pid ${HOLDER}). Close it there first.`,
          'refused', 'Not deleted: its sub-agent is open in Agent Tower in another window. Close it there first.', false],
        'one another process has loaded, or whose sub-agent another process has loaded, is not deleted, the refusal says where, and Codex is not asked');
    } finally {
      fs.writeFileSync(path.join(proc, 'locks'), '');
      await engine.dispose();
    }
    const busy = '01a2c0de-0000-7000-8000-0000000000c0';
    const late = engineWith({ FAKE_CODEX_WRITER: busy });
    try {
      const r = await late.deleteTemporary(busy);
      eq([r.outcome, r.reason], ['refused', 'Not deleted: it is open in another Codex process. Close it there first.'],
        'when Codex itself refuses because another process took its writer lock since, that is a refusal too');
    } finally { await late.dispose(); }
  }

  /* ── no app-server ── */
  {
    const none = createEngine({ channels: () => [{ name: 'Test', program: path.join(tmp('codex-temp-none'), 'no-codex'), args: [], env: {} }], env: process.env, storageDir: store, hostPid: HERE });
    try {
      const r = await none.deleteTemporary('01a2c0de-0000-7000-8000-0000000000d0').then((x) => x, (e) => ({ rejected: String(e) }));
      eq([r.outcome, typeof r.reason === 'string' && r.reason.length > 0], ['failed', true], 'without an app-server it fails, and says why, rather than rejecting');
    } catch (e) { bad(`deleteTemporary without an app-server threw: ${e}`); } finally { await none.dispose(); }
  }
};
