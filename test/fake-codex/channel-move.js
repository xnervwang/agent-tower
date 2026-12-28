// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's writer lock and its record on disk as several app-servers of one CODEX_HOME see them, for the checks of a
 * conversation moving between channels (src/engines/codex/index.js moveTo), answered as Codex 0.177.4 answers:
 *
 * - the app-server that starts or resumes a thread holds its lock; another app-server's thread/resume of it fails "thread
 *   <id> already has an active writer" while a live process holds it;
 * - thread/unsubscribe lets go of the lock FAKE_MOVE_LET_GO_MS later (Codex: about a minute), never when it is -1, and
 *   a thread/resume of it by the same app-server before then keeps it;
 * - a thread is on disk once a turn starts in it or it is named (thread/name/set, which Codex answers with
 *   thread/name/updated); a thread/resume of one that is not fails "no rollout found for thread id <id>".
 *
 * The app-servers share the folder FAKE_MOVE_DIR: <id>.holder holds the pid of the holder, <id>.saved marks a thread on
 * disk. Thread ids carry the pid, so that two app-servers never start the same one.
 */
const fs = require('fs');
const path = require('path');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');

const ASKING = Object.freeze({ approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
let made = 0;
const timers = new Map();

const dir = () => process.env.FAKE_MOVE_DIR || '';
const file = (id, ext) => path.join(dir(), `${id}.${ext}`);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };
const holder = (id) => { try { return Number(fs.readFileSync(file(id, 'holder'), 'utf8')) || 0; } catch (_) { return 0; } };
/* The holder file is written whole through a file of its own beside it: another stand-in reading it mid-write would
   otherwise find it empty, as held by no one. */
const setHolder = (id, pid) => { const tmp = `${file(id, 'holder')}.${process.pid}.tmp`; fs.writeFileSync(tmp, String(pid)); fs.renameSync(tmp, file(id, 'holder')); };
const hold = (id) => {
  if (timers.has(id)) { clearTimeout(timers.get(id)); timers.delete(id); }
  setHolder(id, process.pid);
};
const save = (id) => fs.writeFileSync(file(id, 'saved'), '1');
const saved = (id) => fs.existsSync(file(id, 'saved'));

function handle(method, params, fake) {
  if (!dir()) return false;
  const id = params && params.threadId ? String(params.threadId) : '';
  switch (method) {
    case 'thread/start': {
      const tid = `01a2${(process.pid % 0x10000).toString(16).padStart(4, '0')}-0000-7000-8000-${String(++made).padStart(12, '0')}`;
      const t = fake.thread(tid, params.cwd || '/w');
      fake.threads.set(tid, t);
      hold(tid);
      fake.reply({ thread: t, model: params.model || 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', ...ASKING });
      return true;
    }
    case 'thread/resume': {
      const h = holder(id);
      if (h && h !== process.pid && alive(h)) { fake.fail(`failed to acquire thread writer lock: thread ${id} already has an active writer`); return true; }
      if (!saved(id)) { fake.fail(`no rollout found for thread id ${id}`); return true; }
      hold(id);
      return false;
    }
    case 'thread/unsubscribe': {
      if (holder(id) === process.pid) {
        const ms = Number(process.env.FAKE_MOVE_LET_GO_MS);
        if (ms >= 0) {
          const t = setTimeout(() => { timers.delete(id); if (holder(id) === process.pid) setHolder(id, 0); }, ms);
          timers.set(id, t);
        }
      }
      fake.reply({ status: 'unsubscribed' });
      return true;
    }
    case 'thread/name/set':
      save(id);
      fake.reply({});
      fake.send({ method: 'thread/name/updated', params: { threadId: id, threadName: String(params.name || '') } });
      return true;
    case 'turn/start':
      save(id);
      return false;
    default:
      return false;
  }
}

module.exports = { handle };
