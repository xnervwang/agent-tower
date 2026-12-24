// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a notice of the changes gathered for a supervisor goes out (src/supervisors/notices.js), so that the notices wake
 * a supervisor at most about once per batch:
 *
 *   - A change the user has to act on, a conversation that starts to wait for the user (`waiting`: a permission, a
 *     question form, its plan's approval, a held message) or a new question for the user in its plan (`question`), goes
 *     out at the next pass that notices.js lets send, GAP_MS after the last try at the soonest, as it did before.
 *   - Any other change that may ask something of the supervisor (a turn that its message started ended, background
 *     work ended with no turn since, a stall, a turn that ended with an error with no turn since, a row waiting outside
 *     with nothing watching, a long turn with no change to its plan, a message limit, top-level rows the conversation
 *     closed) goes out once a batch's length has passed
 *     since the last notice that reached the supervisor, with everything gathered meanwhile. The first one after a
 *     quiet batch's length goes out at once. A notice that did not reach the supervisor woke no one, so it is tried
 *     again GAP_MS later.
 *   - Questions no longer asked (`answered`) ask nothing of the supervisor or the user and wake no one: they wait for
 *     the next notice that goes out for another reason.
 *
 * A batch's length is agentTower.supervisors.noticeBatchMinutes. Each window writes it in FILE beside the supervisors'
 * table when it starts keeping them and whenever the setting changes, so that the conversation host, which reads no
 * setting, sends on the same schedule; BATCH_MS while no window has written it. 0 sends each change at the next pass,
 * as the notices went before they were batched.
 *
 *   due(items, { at, reachedAt, batchMs })     whether a notice of `items` ({ what } each) goes out at `at`, the last
 *                                              notice that reached the supervisor having gone out at `reachedAt`
 *                                              (0 for none)
 *   batchOf(deps, dir)                         deps.batchMs; else, for a window test, AGENT_TOWER_CHAT_TEST_NOTICE_BATCH_MS
 *                                              beside AGENT_TOWER_CHAT_TEST_CONTROL; else the minutes in FILE in `dir`;
 *                                              else BATCH_MS
 *   minutesOf(v)                               the setting's value as whole minutes, DEFAULT_MINUTES for one that is
 *                                              not 0 to MAX_MINUTES
 *   write(dir, minutes)                        writes FILE in `dir` unless it already holds those minutes; returns
 *                                              whether it wrote
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../files');

const DEFAULT_MINUTES = 10;
const MAX_MINUTES = 60;
const BATCH_MS = DEFAULT_MINUTES * 60000;
const FILE = 'notice-batch.json';
const URGENT = Object.freeze(['waiting', 'question']);
const QUIET = Object.freeze(['answered']);

function due(items, { at, reachedAt = 0, batchMs = BATCH_MS } = {}) {
  const list = (Array.isArray(items) ? items : []).filter((c) => c && typeof c === 'object');
  if (list.some((c) => URGENT.includes(c.what))) return true;
  if (!list.some((c) => !QUIET.includes(c.what))) return false;
  return Number(at) - (Number(reachedAt) || 0) >= batchMs;
}

const minutesOf = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX_MINUTES ? v : DEFAULT_MINUTES);

/* FILE's minutes as milliseconds, read again only once the file has changed; NaN while there is none to read. */
const seen = new Map();
function fileMs(dir) {
  if (!dir) return NaN;
  const file = path.join(dir, FILE);
  let sig = '';
  try { const st = fs.statSync(file); sig = `${st.mtimeMs}:${st.ino}:${st.size}`; } catch (_) { seen.delete(file); return NaN; }
  const was = seen.get(file);
  if (was && was.sig === sig) return was.ms;
  let ms = NaN;
  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (d && Number.isInteger(d.minutes) && d.minutes >= 0 && d.minutes <= MAX_MINUTES) ms = d.minutes * 60000;
  } catch (_) { ms = NaN; }
  seen.set(file, { sig, ms });
  return ms;
}

function batchOf(deps = {}, dir = deps.dir) {
  if (Number.isFinite(deps.batchMs) && deps.batchMs >= 0) return deps.batchMs;
  const n = process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? Number(process.env.AGENT_TOWER_CHAT_TEST_NOTICE_BATCH_MS) : NaN;
  if (Number.isFinite(n) && n >= 0) return n;
  const ms = fileMs(dir);
  return Number.isFinite(ms) ? ms : BATCH_MS;
}

function write(dir, minutes) {
  const v = minutesOf(minutes), file = path.join(dir, FILE);
  try { if (JSON.parse(fs.readFileSync(file, 'utf8')).minutes === v) return false; } catch (_) { /* written below */ }
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(file, JSON.stringify({ minutes: v }) + '\n');
  return true;
}

module.exports = { due, batchOf, minutesOf, write, BATCH_MS, DEFAULT_MINUTES, MAX_MINUTES, FILE, URGENT, QUIET };
