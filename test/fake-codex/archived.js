// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations in Codex's archive, for the checks of opening and renaming one: FAKE_CODEX_ARCHIVED names them,
 * separated by commas. Until thread/unarchive takes one out, thread/resume and thread/name/set answer for it as Codex
 * 0.177.4 does; after that the fake's own handling answers, and thread/archive puts one back.
 */
const archived = new Set((process.env.FAKE_CODEX_ARCHIVED || '').split(',').filter(Boolean));

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  if (method === 'thread/archive') {
    archived.add(id);
    fake.reply({});
    return true;
  }
  if (method === 'thread/unarchive') {
    if (!archived.has(id)) return false;
    archived.delete(id);
    fake.reply({});
    return true;
  }
  if (!archived.has(id)) return false;
  if (method === 'thread/resume') { fake.fail(`session ${id} is archived. Run \`codex unarchive ${id}\` to unarchive it first.`); return true; }
  if (method === 'thread/name/set') { fake.fail(`no rollout found for thread id ${id}`); return true; }
  return false;
}

module.exports = { handle };
