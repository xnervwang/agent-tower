// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record beside a Claude Code conversation's plan of who gave it its title (chat/src/host/title-record.js), kept up
 * to date from the Claude Code engine's list (chat/src/host/claude-titles.js) by where each row's title came from: the
 * name Claude Code gives a new conversation is the extension's, a rename is the user's, a record just written by a
 * rename here is left alone, a user's record is not replaced by a name Claude Code gives, and rows without a source,
 * sub-agents and older conversations with no record get none.
 */
const path = require('path');

const NEW = 'c1a0d000-1111-4222-8333-4444555500a1';
const OLD = 'c1a0d000-1111-4222-8333-4444555500a2';
const KEPT = 'c1a0d000-1111-4222-8333-4444555500a3';

module.exports = async ({ eq, root, tmp }) => {
  const { createTitleRecords, PLACEHOLDER } = require(path.join(root, 'chat', 'src', 'host', 'title-record.js'));
  const { noteClaudeTitles, NAMED_WITHIN_MS, SETTLE_MS } = require(path.join(root, 'chat', 'src', 'host', 'claude-titles.js'));
  const dir = tmp('claude-titles');
  let now = 1_000_000_000_000;
  const records = createTitleRecords({ dir: () => dir, now: () => now });
  const t0 = now;
  records.noteCreated(NEW);
  const row = (id, title, titleFrom, more = {}) => ({ id, title, titleFrom, cwd: '/w', createdAt: t0, lastActiveAt: now, ...more });
  now += 5000;
  noteClaudeTitles(records, [row(NEW, 'Fix the parser bug in budget.py', 'prompt')], { now });
  eq([records.read(NEW).title, records.read(NEW).by], ['Fix the parser bug in budget.py', 'extension'], 'a new conversation\'s first message, until Claude Code names it, is recorded as the extension\'s');
  now += 20000;
  noteClaudeTitles(records, [row(NEW, 'Budget parser fix', 'ai')], { now });
  eq([records.read(NEW).title, records.read(NEW).by], ['Budget parser fix', 'extension'], 'the name Claude Code gives it is the extension\'s too');
  now += SETTLE_MS + 1000;
  noteClaudeTitles(records, [row(NEW, 'Totals test plan', 'custom')], { now });
  eq([records.read(NEW).title, records.read(NEW).by], ['Totals test plan', 'user'], 'a rename made elsewhere is the user\'s');
  now += 1000;
  noteClaudeTitles(records, [row(NEW, 'A later generated name', 'ai')], { now });
  eq(records.read(NEW).title, 'Totals test plan', 'a name Claude Code gives does not replace the user\'s');

  records.write(KEPT, { title: 'Renamed here', by: 'user', at: now });
  noteClaudeTitles(records, [row(KEPT, 'Renamed here again', 'custom')], { now: now + 1000 });
  eq(records.read(KEPT).title, 'Renamed here', 'a record a rename here wrote a moment ago is left alone while the list catches up');

  const old = t0 - NAMED_WITHIN_MS - 60e3;
  const n = noteClaudeTitles(records, [row(OLD, 'An old one', 'ai', { createdAt: old }), row(NEW, 'Totals test plan', 'custom'), { id: 'x', title: 'No source', createdAt: now }, row('c1a0d000-1111-4222-8333-4444555500a4', 'A subagent', 'ai', { parentId: NEW })], { now });
  eq([n, records.read(OLD), records.read('c1a0d000-1111-4222-8333-4444555500a4')], [0, null, null], 'an older conversation with no record, a row without a source and a sub-agent get none');
  eq(PLACEHOLDER.length > 0, true, 'the placeholder is the one title-record.js writes');
};
