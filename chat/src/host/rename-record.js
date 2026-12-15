// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A rename that records who set the title (src/host/title-record.js) before the agent renames the conversation: the
 * session list's rename of a Claude Code or Codex conversation (src/host/engine-source.js), and a supervisor's rename
 * in the conversation host (src/agent-host/module-api.js). `by` is 'user', for the user's own rename or one a
 * supervisor passed on for the user, or 'supervisor', with that supervisor's key in `steward`. A supervisor's rename
 * must meet the rules of title-record.js, as OpenCode's session source holds it to: not wider than the limit, not
 * over a title the user set, not within a day of the last rename by the conversation or a supervisor.
 *
 * No editor API here: the conversation host loads this file too.
 */
const titles = require('./title-record');

/*
 * records: createTitleRecords(); doRename(id, title): the agent's rename, a Promise. Resolves to { outcome, reason }:
 * 'done', or 'refused' with the reason. Rejects when the agent's rename fails, the record being put back first, or
 * when a supervisor's record cannot be written.
 */
async function renameRecorded(records, id, title, { by = 'user', steward = '' } = {}, doRename, now = Date.now) {
  if (by !== 'user' && by !== 'supervisor') return { outcome: 'refused', reason: `Not renamed: by is user or supervisor, not ${JSON.stringify(String(by).slice(0, 40))}.` };
  const t = titles.cleanTitle(title);
  if (!t) return { outcome: 'refused', reason: 'A title cannot be empty.' };
  if (by === 'supervisor') {
    /* As Claude Code Plus checks them (title-record.js refusal, then the width), its reason given as it is: the
       supervisor's own tool says that nothing was done. */
    const why = titles.checkSource(records.read(id), now()).reason || titles.checkWidth(t);
    if (why) return { outcome: 'refused', reason: why };
  }
  await records.rename(id, t, { by, steward: typeof steward === 'string' ? steward.trim() : '' }, doRename);
  return { outcome: 'done', reason: '' };
}

module.exports = { renameRecorded };
