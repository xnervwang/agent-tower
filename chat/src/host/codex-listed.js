// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation that is not open here counts as, from the row Codex's session list gives for it
 * (src/engines/codex/session-list.js), as Codex's own list counts it: running while another process runs a turn of it
 * or waits on its user, while something it started still runs, or while it was active in the last RECENT_MS; stopped
 * otherwise. Only the conversations a person started count (kind 'user'): a sub-agent or a background run belongs to
 * the conversation that started it.
 *
 * Two lists take it: the Conversations view, through the Codex source's listConversations() (engine-source.js), which
 * shows a running one whether or not it keeps a work plan; and the conversations a conversation may message, in the
 * conversation host (src/agent-host/module-api.js sessions()), where one running and not open says that a message may
 * not reach it.
 *
 *   activityOfRow(row, now)   { running, activity, waitingFor? }, or null for a row that is not a person's conversation;
 *                             activity 'working', 'waiting', 'background' or 'stopped'
 *   RECENT_MS
 */
const RECENT_MS = 15 * 60 * 1000;

const lastOf = (row) => Math.max(Number(row.lastActiveAt) || 0, Number(row.lastUserAt) || 0, Number(row.lastReplyAt) || 0);

function leftCount(v) {
  if (!v || typeof v !== 'object') return 0;
  return Math.max(0, Math.floor(Number(v.detached) || 0)) + Math.max(0, Math.floor(Number(v.codexExec) || 0));
}

function activityOfRow(row, now = Date.now()) {
  if (!row || typeof row !== 'object' || (row.kind && row.kind !== 'user') || row.parentId) return null;
  if (row.status === 'waiting') {
    const w = row.waitingFor && typeof row.waitingFor === 'object' ? row.waitingFor : {};
    /* An approval keeps the tool it is for, which the notices name ("…to approve Bash"). */
    const tool = typeof w.tool === 'string' && w.tool ? w.tool.slice(0, 200) : '';
    return { running: true, activity: 'waiting', waitingFor: w.kind === 'question' ? { kind: 'question' } : { kind: 'permission', ...(tool ? { tool } : {}) } };
  }
  if (row.status === 'working') return { running: true, activity: 'working' };
  if (leftCount(row.leftRunning) > 0) return { running: true, activity: 'background' };
  const last = lastOf(row);
  return { running: last > 0 && now - last < RECENT_MS, activity: 'stopped' };
}

module.exports = { activityOfRow, RECENT_MS };
