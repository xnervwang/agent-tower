// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a notice of the changes gathered for a supervisor goes out (src/supervisors/notices.js), so that the notices wake
 * a supervisor at most about once per BATCH_MS:
 *
 *   - A change the user has to act on, a conversation that starts to wait for the user (`waiting`: a permission, a
 *     question form, its plan's approval, a held message) or a new question for the user in its plan (`question`), goes
 *     out at the next pass that notices.js lets send, GAP_MS after the last try at the soonest, as it did before.
 *   - Any other change that may ask something of the supervisor (a turn that its message started ended, background
 *     work ended with no turn since, a stall, a row waiting outside with nothing watching, a message limit) goes out
 *     once BATCH_MS have passed since the last notice that reached the supervisor, with everything gathered meanwhile.
 *     The first one after a quiet BATCH_MS goes out at once. A notice that did not reach the supervisor woke no one, so
 *     it is tried again GAP_MS later.
 *   - Changes that ask nothing of the supervisor or the user, rows the conversation closed (`closed`) and questions no
 *     longer asked (`answered`), wake no one: they wait for the next notice that goes out for another reason.
 *
 *   due(items, { at, reachedAt, batchMs })     whether a notice of `items` ({ what } each) goes out at `at`, the last
 *                                              notice that reached the supervisor having gone out at `reachedAt`
 *                                              (0 for none)
 *   batchOf(deps)                              deps.batchMs, else BATCH_MS; a window test shortens it with
 *                                              AGENT_TOWER_CHAT_TEST_NOTICE_BATCH_MS beside AGENT_TOWER_CHAT_TEST_CONTROL
 *
 * No editor API here.
 */
const BATCH_MS = 10 * 60000;
const URGENT = Object.freeze(['waiting', 'question']);
const QUIET = Object.freeze(['closed', 'answered']);

function due(items, { at, reachedAt = 0, batchMs = BATCH_MS } = {}) {
  const list = (Array.isArray(items) ? items : []).filter((c) => c && typeof c === 'object');
  if (list.some((c) => URGENT.includes(c.what))) return true;
  if (!list.some((c) => !QUIET.includes(c.what))) return false;
  return Number(at) - (Number(reachedAt) || 0) >= batchMs;
}

function batchOf(deps = {}) {
  if (Number.isFinite(deps.batchMs) && deps.batchMs >= 0) return deps.batchMs;
  const n = process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? Number(process.env.AGENT_TOWER_CHAT_TEST_NOTICE_BATCH_MS) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : BATCH_MS;
}

module.exports = { due, batchOf, BATCH_MS, URGENT, QUIET };
