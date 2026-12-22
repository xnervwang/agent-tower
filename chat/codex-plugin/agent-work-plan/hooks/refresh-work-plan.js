#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Before an automatic compaction, ask for the descriptions of the `doing` rows to be brought up to date.
 *
 * A compaction replaces the conversation with a summary, and a summary keeps coverage rather than emphasis. What the next
 * turn needs in order to carry on is narrower than that and has to be written for that moment: for each row being
 * worked on, the exact next step, what not to do, and the user's own words that are written nowhere else. The `detail`
 * of the row is where that goes, and the plan is what gets read after the compaction (see resume-work-plan).
 *
 * How full the context is never reaches the model, so this measures it from the rollout: every model call ends with a
 * token_count event carrying the input tokens it sent and the model's context window. Codex compacts on its own once a
 * call would pass 90% of the model's full window, and the window it reports has 5% already held back, so the compaction
 * line is 0.9 / 0.95 of the reported window, or the user's own model_auto_compact_token_limit when that is lower. The
 * marks are fractions of that line.
 *
 * It speaks once per mark per stretch between compactions: after each tool call (PostToolUse, as added context) or at
 * the end of a turn (Stop, which keeps the turn going for one more step). A drop in context well below the lowest mark
 * means a compaction happened, and the marks are armed again.
 *
 * The Node form of refresh-work-plan.py: the same answers and the same state file for the same input
 * (test/py-js/cases/codex-refresh-work-plan-*.json).
 */
const fs = require('fs');
const { json_dumps, run_cli } = require('./pycompat');
const { MCP_TOOLS, WATERMARK_SUFFIX, children, context_window, current_context, latest_reply_matches, listed, open_tail,
  plan_file, read_payload, settings, side_file, write_quietly } = require('./plan_path');

/* The share of the compaction line at which each request is made. Two, so that a turn that blows past the first in one
   long tool call still gets the second before the line. */
const MARKS = Object.freeze([0.70, 0.85]);
const COMPACT_SHARE = 0.9 / 0.95;

const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const get = (d, key, fallback = null) => (Object.prototype.hasOwnProperty.call(d, key) && d[key] !== undefined ? d[key] : fallback);
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : Boolean(v && (typeof v !== 'object' || Number(v) !== 0)));
/* str() of a row's title: a str as it is, anything else as Python writes it. */
const str = (v) => (typeof v === 'string' ? v : v === true ? 'True' : v === false ? 'False' : v === null ? 'None'
  : typeof v === 'object' && !Array.isArray(v) && !isDict(v) ? json_dumps(v) : typeof v === 'object' ? json_dumps(v).replace(/"/g, "'") : String(v));
/* round(x) as Python rounds a float to an int: a half goes to the even neighbour. */
const pyRound = (x) => (Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x));
/* isinstance(m, (int, float)): a bool counts, as it is an int in Python. */
const isNumber = (m) => typeof m === 'number' || typeof m === 'boolean';

/* Where Codex compacts: 90% of the full window, or the user's own limit when that is lower. */
function compaction_line(window, limit = 0) {
  const line = Math.trunc(window * COMPACT_SHARE);
  return truthy(limit) && limit > 0 ? Math.min(line, Math.trunc(Number(limit))) : line;
}

function doing_rows(nodes, prefix = '') {
  const out = [];
  listed(nodes).forEach((node, i) => {
    if (!isDict(node)) return;
    const num = `${prefix ? `${prefix}.` : ''}${i + 1}`;
    if (get(node, 'state') === 'doing') out.push([num, truthy(get(node, 'title')) ? str(get(node, 'title')) : '']);
    out.push(...doing_rows(children(node), num));
  });
  return out;
}

function read_state(path) {
  try {
    const state = JSON.parse(fs.readFileSync(side_file(path, WATERMARK_SUFFIX), 'utf8'));
    return isDict(state) ? state : {};
  } catch (_) {
    return {};
  }
}

/* The highest mark `context` has passed that has not been spoken about since the last compaction, or null; and the state
   to keep. */
function due_mark(state, context, line) {
  const given = get(state, 'spoken', []);
  let spoken = (Array.isArray(given) ? given : typeof given === 'string' ? [...given] : isDict(given) ? Object.keys(given) : [])
    .filter(isNumber);
  if (context < MARKS[0] * line * 0.5) spoken = [];
  const passed = MARKS.filter((m) => context >= m * line);
  const fresh = passed.filter((m) => !spoken.some((s) => Number(s) === m));
  const union = [];
  for (const m of [...spoken, ...passed]) if (!union.some((u) => Number(u) === Number(m))) union.push(m);
  const keep = { spoken: union.sort((a, b) => Number(a) - Number(b)), context };
  return [fresh.length ? Math.max(...fresh) : null, keep];
}

function message(mark, context, line, rows, path) {
  const shown = rows.slice(0, 6).map(([num, title]) => `${num}. ${[...title].slice(0, 60).join('')}`).join('; ') + (rows.length > 6 ? '; ...' : '');
  return `The context is at ${pyRound((100 * context) / line)}% of the point where Codex compacts it on its own (${context} of about ${line} tokens). Before `
    + 'that happens, give every row that is `doing` a description written for whoever picks it up after the '
    + 'compaction: the exact next step, anything not to do, and the user\'s own words that are written nowhere '
    + `else. Use set_row with detail (${MCP_TOOLS}, plan=${path}). Rows now \`doing\`: ${shown}. Then carry on with the work.`;
}

/* Whether two lists of marks are equal as Python compares them. */
const sameMarks = (a, b) => Array.isArray(b) && a.length === b.length && a.every((m, i) => isNumber(b[i]) && Number(m) === Number(b[i]));

function main(argv, io) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload) || truthy(get(payload, 'agent_id')) || truthy(get(payload, 'stop_hook_active'))) return 0;
  const event = get(payload, 'hook_event_name');
  if (!['PostToolUse', 'Stop'].includes(event)) return 0;
  const limits = settings();
  if (!limits.enabled) return 0;
  const path = plan_file(payload);
  if (!truthy(path)) return 0;
  let plan;
  try {
    plan = JSON.parse(fs.readFileSync(path, 'utf8'));
  } catch (_) {
    return 0;
  }
  const rows = doing_rows(isDict(plan) ? get(plan, 'nodes') : null);
  const tail = open_tail(get(payload, 'transcript_path'));
  const context = current_context(tail);
  const window = context_window(tail);
  if (!truthy(context) || !truthy(window)) return 0;
  const line = compaction_line(window, limits.compactTokenLimit);
  const state = read_state(path);
  const [mark, keep] = due_mark(state, context, line);
  /* The state is written whether or not anything is said, so a mark passed while no row was `doing` is not raised later
     about rows that started after it; and if it cannot be written, nothing is said, so this never repeats. With the
     marks passed unchanged nothing is due, and the file is not written again. */
  if (sameMarks(keep.spoken, get(state, 'spoken', []))) return 0;
  if (!write_quietly(side_file(path, WATERMARK_SUFFIX), json_dumps(keep))) return 0;
  if (mark === null || !rows.length) return 0;
  if (latest_reply_matches(tail, limits.quietWhenReplyMatches, get(payload, 'last_assistant_message'))) return 0;
  const text = message(mark, context, line, rows, path);
  if (event === 'Stop') io.out(`${json_dumps({ decision: 'block', reason: text })}\n`);
  else io.out(`${json_dumps({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } })}\n`);
  return 0;
}

function selftest(io) {
  const bad = [];
  const line = compaction_line(258400);
  const check = (label, cond) => { if (!cond) bad.push(label); io.out(`${(cond ? 'PASS' : 'FAIL').padEnd(4)} ${label}\n`); };
  check('the line is 90% of the full window', line === Math.trunc((258400 / 0.95) * 0.9));
  check('a lower limit the user set is where Codex compacts', compaction_line(258400, 150000) === 150000);
  check('and a higher one changes nothing', compaction_line(258400, 400000) === line);
  let [m, keep] = due_mark({}, Math.trunc(0.5 * line), line);
  check('below the first mark nothing is due', m === null && keep.spoken.length === 0);
  [m, keep] = due_mark(keep, Math.trunc(0.72 * line), line);
  check('passing the first mark makes it due', m === 0.70);
  [m, keep] = due_mark(keep, Math.trunc(0.80 * line), line);
  check('and it is not due again', m === null);
  [m, keep] = due_mark(keep, Math.trunc(0.90 * line), line);
  check('the second mark is due once passed', m === 0.85);
  [m, keep] = due_mark(keep, Math.trunc(0.10 * line), line);
  check('a compaction re-arms the marks', m === null && keep.spoken.length === 0);
  [m, keep] = due_mark(keep, Math.trunc(0.95 * line), line);
  check('one jump past both marks says the higher one', m === 0.85 && JSON.stringify(keep.spoken) === JSON.stringify([0.70, 0.85]));
  io.out(`${bad.length ? `${bad.length} checks FAILED` : 'all checks pass'}\n`);
  return bad.length ? 1 : 0;
}

module.exports = { MARKS, COMPACT_SHARE, compaction_line, doing_rows, read_state, due_mark, message, main, selftest };

if (require.main === module) run_cli((argv, io) => (argv.includes('--selftest') ? selftest(io) : main(argv, io)));
