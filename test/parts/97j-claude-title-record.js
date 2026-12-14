// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record beside a Claude Code conversation's plan of who gave it its title (chat/src/host/title-record.js), kept up
 * to date from Claude Code's list (chat/src/host/claude-titles.js): a conversation started here goes from the
 * placeholder to each title Claude Code gives it, as Claude Code's own; a rename's record stays while the list shows
 * it, and a title the list shows in its place once it has settled is the user's; a conversation with no record gets one
 * as Claude Code's. Sub-agents and background runs get none.
 */
const path = require('path');

const NEW = 'c1a0d000-1111-4222-8333-4444555500a1';
const RENAMED = 'c1a0d000-1111-4222-8333-4444555500a2';
const LISTED = 'c1a0d000-1111-4222-8333-4444555500a3';
const CHILD = 'c1a0d000-1111-4222-8333-4444555500a4';
const BG = 'c1a0d000-1111-4222-8333-4444555500a5';

module.exports = async ({ eq, root, tmp }) => {
  const { createTitleRecords, PLACEHOLDER } = require(path.join(root, 'chat', 'src', 'host', 'title-record.js'));
  const { noteClaudeTitles, SETTLE_MS } = require(path.join(root, 'chat', 'src', 'host', 'claude-titles.js'));
  const dir = tmp('claude-titles');
  let now = 1_000_000_000_000;
  const records = createTitleRecords({ dir: () => dir, now: () => now });
  const row = (id, title, more = {}) => ({ id, title, cwd: '/w', createdAt: now, lastActiveAt: now, ...more });
  const got = (id) => { const r = records.read(id); return r ? [r.title, r.by] : null; };

  records.noteCreated(NEW);
  now += 5000;
  noteClaudeTitles(records, [row(NEW, 'Reply with one short sentence saying hello.')], { now });
  eq(got(NEW), ['Reply with one short sentence saying hello.', 'extension'], 'the title Claude Code lists after the first message replaces the placeholder, as Claude Code\'s');
  now += 5000;
  noteClaudeTitles(records, [row(NEW, 'Hello greeting')], { now });
  eq(got(NEW), ['Hello greeting', 'extension'], 'and the name it gives later replaces that, still as Claude Code\'s');

  records.noteCreated(RENAMED);
  records.write(RENAMED, { title: 'Release checks', by: 'supervisor', steward: 'codex:th-1', at: now });
  noteClaudeTitles(records, [row(RENAMED, 'Something Claude Code named it')], { now: now + 1000 });
  eq(got(RENAMED), ['Release checks', 'supervisor'], 'a rename\'s record just written is left alone while the list catches up');
  noteClaudeTitles(records, [row(RENAMED, 'Release checks')], { now: now + 2000 });
  eq(got(RENAMED), ['Release checks', 'supervisor'], 'and stays while the list shows it');
  noteClaudeTitles(records, [row(RENAMED, 'Renamed in a terminal')], { now: now + SETTLE_MS + 5000 });
  eq(got(RENAMED), ['Renamed in a terminal', 'user'], 'another title once the record has settled was set outside this extension: the user\'s');

  noteClaudeTitles(records, [row(LISTED, 'Started in a terminal'), row(CHILD, 'A helper', { parentId: LISTED }),
    row(BG, 'claude --bg run', { background: true }), row(PLACEHOLDER, '')], { now });
  eq([got(LISTED), got(CHILD), got(BG)], [['Started in a terminal', 'extension'], null, null],
    'one with no record gets the listed title as Claude Code\'s; sub-agents and background runs get no record');
  eq([PLACEHOLDER === got(NEW)[0]], [false], 'the placeholder is gone once Claude Code has named it');
};
