// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window tests' fake backend (test/vscode/fake-backend.js) playing an engine whose copies say what they were made
 * of, as Claude Code's engine does (src/engines/claude/index.js copyOf): a copy made by forkSession, forkBefore or a
 * rewind's commit gives its user messages ids of their own and names them in `copiedFrom.records`, and carries
 * FORK_COPY_NOTICE as its `copyNotice` when that is set. With FORK_COPY_BUSY=1 forkSession refuses as Claude Code's
 * engine does while a turn runs (code 'busy'); with FORK_COPY_FAIL=1 it fails with any other error.
 */
const fs = require('fs');
const path = require('path');
const fake = require('../vscode/fake-backend');

const BUSY = 'Claude is still working. Fork the session once it has finished.';

function createOpenCode(opts) {
  const b = fake.createOpenCode(opts);
  const file = path.join(process.env.AGENT_TOWER_CHAT_HOME || '/tmp', 'fake-backend.json');
  /* The copy `id`'s user messages, given new ids: { original id: copy's id }. */
  const renamed = (id) => {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const s = db.sessions[id];
    const records = {};
    for (const e of (s && s.events) || []) {
      if (e.type !== 'userMessage' || !e.messageId) continue;
      const next = `${e.messageId}c`;
      records[e.messageId] = next;
      e.messageId = next;
    }
    for (const w of (s && s.writes) || []) if (records[w.msg]) w.msg = records[w.msg];
    fs.writeFileSync(`${file}.copy`, JSON.stringify(db));
    fs.renameSync(`${file}.copy`, file);
    return records;
  };
  const made = (from, f) => {
    if (!f || typeof f !== 'object' || !f.id) return f;
    const notice = process.env.FORK_COPY_NOTICE || '';
    return { ...f, copiedFrom: { sessionId: from, records: renamed(f.id) }, ...(notice ? { copyNotice: notice } : {}) };
  };
  const forkSession = b.forkSession, forkBefore = b.forkBefore, rewindCommit = b.rewindCommit;
  b.forkSession = async (id) => {
    if (process.env.FORK_COPY_BUSY === '1') throw Object.assign(new Error(BUSY), { code: 'busy' });
    if (process.env.FORK_COPY_FAIL === '1') throw new Error('the transcript could not be read');
    return made(id, await forkSession.call(b, id));
  };
  if (typeof forkBefore === 'function') b.forkBefore = async (id, messageId, o) => made(id, await forkBefore.call(b, id, messageId, o));
  if (typeof rewindCommit === 'function') b.rewindCommit = async (id, o) => made(id, await rewindCommit.call(b, id, o));
  return b;
}

module.exports = { ...fake, createOpenCode, BUSY };
