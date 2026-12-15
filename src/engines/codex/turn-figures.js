// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Auto-review stats of the turns this process saw end, for their turnEnd when the conversation is read back.
 *
 * Codex reports a review of an approval only as it happens (item/autoApprovalReview/started and /completed): neither
 * thread/read nor the rollout keeps it. Codex's own panel counts a turn's reviews from the review items it built from
 * those notices, which it holds for as long as its window runs, so a turn it saw keeps its stats when the conversation
 * is read again, and one from before has none. The same goes here: keep(threadId, turnEnd) remembers the
 * autoReviewStats of a turn that ended live (native.js figures), and filled(threadId, ev) gives a replayed turnEnd of
 * that turn the same stats. The memory citations of a turn come back with its replay itself (mapper.js historyEvents),
 * since Codex keeps them on the reply.
 */

/* The most conversations, and turns of each, remembered. */
const THREADS_KEPT = 200;
const TURNS_KEPT = 200;

/* Thread id -> Map of turn id -> autoReviewStats, oldest first. */
const kept = new Map();

function keep(threadId, ev) {
  if (!ev || ev.type !== 'turnEnd' || !ev.turnId || !ev.autoReviewStats || !threadId) return;
  const key = String(threadId);
  let turns = kept.get(key);
  if (turns) kept.delete(key);
  else turns = new Map();
  kept.set(key, turns);
  turns.delete(String(ev.turnId));
  turns.set(String(ev.turnId), ev.autoReviewStats);
  while (turns.size > TURNS_KEPT) turns.delete(turns.keys().next().value);
  while (kept.size > THREADS_KEPT) kept.delete(kept.keys().next().value);
}

/* `ev`, or a turnEnd with the stats its turn had when it ended live in this process. */
function filled(threadId, ev) {
  if (!ev || ev.type !== 'turnEnd' || !ev.turnId || ev.autoReviewStats) return ev;
  const turns = kept.get(String(threadId || ''));
  const stats = turns && turns.get(String(ev.turnId));
  return stats ? { ...ev, autoReviewStats: stats } : ev;
}

module.exports = { keep, filled, THREADS_KEPT, TURNS_KEPT };
