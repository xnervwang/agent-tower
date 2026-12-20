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
 *     out at the next pass that notices.js lets send, GAP_MS after the last try at the soonest, with every change
 *     gathered so far.
 *   - Any other change that may ask something of the supervisor (a turn that its message started ended, background
 *     work ended with no turn since, a stall, a row waiting outside with nothing watching, a message limit) waits for a
 *     batch. The first such change starts the batch, and the batch goes out once it is the batch's length old, with
 *     everything gathered meanwhile, unless a change the user has to act on takes it along sooner. A notice that did not
 *     reach the supervisor woke no one, so it is tried again GAP_MS later.
 *   - Changes that ask nothing of the supervisor or the user, rows the conversation closed (`closed`) and questions no
 *     longer asked (`answered`), start no batch and wake no one: they wait for the next notice that goes out for
 *     another reason.
 *
 * The batch's length is agentTower.supervisors.noticeBatchMinutes. Each window writes it in FILE beside the
 * supervisors' table when it starts keeping them and whenever the setting changes, so that the conversation host, which
 * reads no setting, sends on the same schedule; BATCH_MS while no window has written it. 0 sends each change at the
 * next pass, as the notices went before they were batched.
 *
 *   due(items, { at, since, batchMs })   whether a notice of `items` ({ what } each) goes out at `at`, the batch having
 *                                        begun at `since`
 *   waits(items)                         whether `items` hold a change that waits for a batch
 *   batchOf(deps, dir)                   deps.batchMs; else, for a window test, AGENT_TOWER_CHAT_TEST_NOTICE_BATCH_MS beside
 *                                        AGENT_TOWER_CHAT_TEST_CONTROL; else the minutes in FILE in `dir`; else BATCH_MS
 *   minutesOf(v)                         the setting's value as whole minutes, DEFAULT_MINUTES for one that is not 0 to
 *                                        MAX_MINUTES
 *   write(dir, minutes)                  writes FILE in `dir` unless it already holds those minutes; returns whether it
 *                                        wrote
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
const QUIET = Object.freeze(['closed', 'answered']);

const listOf = (items) => (Array.isArray(items) ? items : []).filter((c) => c && typeof c === 'object');
const waits = (items) => listOf(items).some((c) => !URGENT.includes(c.what) && !QUIET.includes(c.what));

function due(items, { at, since = at, batchMs = BATCH_MS } = {}) {
  const list = listOf(items);
  if (list.some((c) => URGENT.includes(c.what))) return true;
  if (!waits(list)) return false;
  return Number(at) - Number(since) >= batchMs;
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

module.exports = { due, waits, batchOf, minutesOf, write, BATCH_MS, DEFAULT_MINUTES, MAX_MINUTES, FILE, URGENT, QUIET };
