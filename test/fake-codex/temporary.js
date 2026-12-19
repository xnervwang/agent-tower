// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the stand-in app-server (test/fake-codex-app-server.js) answers for the checks of
 * src/engines/codex/temporary.js: thread/delete and the sub-agents thread/list gives, as the real app-server answers
 * them.
 *
 *   FAKE_CODEX_FAMILY     "<parent>:<child>,<child>;<parent>:<child>": the sub-agents thread/list gives for
 *                         ancestorThreadId <parent>, each one only until it is deleted
 *   FAKE_CODEX_GONE       thread ids, separated by commas, that Codex has no record of: thread/delete fails for them
 *                         with "no rollout found", as for a conversation deleted already or started by an earlier
 *                         app-server and sent no message
 *   FAKE_CODEX_EPHEMERAL  thread ids that thread/delete refuses as not persisted, as Codex does for an ephemeral thread
 *   FAKE_CODEX_WRITER     thread ids that thread/delete refuses because another process holds their writer lock
 *   FAKE_CODEX_ACTIVE     sub-agent thread ids thread/list gives as active until thread/backgroundTerminals/clean of
 *                         them, as for a sub-agent still running when its parent is deleted
 * A thread deleted once has no record afterwards.
 */
const list = (name) => new Set((process.env[name] || '').split(',').map((s) => s.trim()).filter(Boolean));
const gone = list('FAKE_CODEX_GONE');
const ephemeral = list('FAKE_CODEX_EPHEMERAL');
const writer = list('FAKE_CODEX_WRITER');
const active = list('FAKE_CODEX_ACTIVE');
const family = new Map((process.env.FAKE_CODEX_FAMILY || '').split(';').filter(Boolean).map((part) => {
  const [parent, children] = part.split(':');
  return [parent, (children || '').split(',').filter(Boolean)];
}));

function handle(method, params, fake) {
  if (method === 'thread/backgroundTerminals/clean' && active.has(String(params.threadId || ''))) {
    active.delete(String(params.threadId || ''));
    fake.reply({});
    return true;
  }
  if (method === 'thread/delete') {
    const id = String(params.threadId || '');
    if (writer.has(id)) { fake.fail(`failed to acquire thread writer lock: thread ${id} already has an active writer`); return true; }
    if (ephemeral.has(id)) { fake.fail(`thread is not persisted and cannot be deleted: ${id}`); return true; }
    if (gone.has(id)) { fake.fail(`no rollout found for thread id ${id}`); return true; }
    gone.add(id);
    fake.reply({});
    return true;
  }
  if (method === 'thread/list' && params.ancestorThreadId && family.has(params.ancestorThreadId)) {
    const kids = family.get(params.ancestorThreadId).filter((id) => !gone.has(id));
    fake.reply({ data: kids.map((id) => ({ ...fake.thread(id, '/w'), source: 'subAgent', parentThreadId: params.ancestorThreadId, ...(active.has(id) ? { status: { type: 'active' } } : {}) })), nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle };
