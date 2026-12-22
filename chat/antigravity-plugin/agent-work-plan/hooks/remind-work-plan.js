// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/remind-work-plan.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Say so, once, when a turn starts working and no row of the work plan is `doing`.
 *
 * The injection asks for `doing` at the start of every turn, and a turn that keeps the plan only as bookkeeping before
 * its closing summary leaves the tree beside the conversation showing nothing being worked on for the whole time the work
 * runs - the one time the state is any use. So this speaks at the moment the work starts rather than at either end of the
 * turn.
 *
 * Claude Code runs this after each batch of tool calls (PostToolBatch). Codex has no such event, so there it runs after
 * every call (PostToolUse). Either way it keeps its count in the turn mark the injection hook left (see plan_path.js), and
 * it speaks only when all of these hold:
 *   - this is the main thread, not a sub-agent;
 *   - the turn has made at least remindMinCalls calls or changed at least nudgeMinChanges things, not counting the
 *     plan's own;
 *   - no row is `doing`;
 *   - it has not already spoken in this turn.
 *
 * It refuses nothing and does not guess which row is being worked on: that is a judgement about the work, which a script
 * cannot make. Without the turn mark there is nothing to go on, and it stays silent.
 */
const fs = require('fs');
const nodePath = require('path');

const { PyFloat, json_dumps, run_cli } = require('./pycompat');

const planPath = require('./plan_path');

const IMPORTED = ['REMIND_EVENT', 'TURN_FIELD', 'any_in', 'event_calls', 'keeps_plan', 'plan_file', 'read_payload',
  'read_turn', 'remind_how', 'settings', 'write_turn'];
/* A name the module does not have fails the require, as a missing name fails a Python import, rather than as a
   TypeError at its first call - which, for read_payload, main() would catch and take for an event it cannot read. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  REMIND_EVENT, TURN_FIELD, any_in, event_calls, keeps_plan, plan_file, read_payload, read_turn, remind_how, settings,
  write_turn,
} = planPath;
/* The plan is read as json.load reads it - strict UTF-8, NaN and Infinity taken, a fraction kept as a float - by the
   reader plan_common keeps for its own files; plan_path passes on only the names without an underscore. */
const { _read_object } = require('./plan_common');

const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* Whether dict `d` has `key` of its own. */
const has = (d, key) => isDict(d) && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key): its value at `key`, or null. */
const get = (d, key) => (has(d, key) && d[key] !== undefined ? d[key] : null);

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}

/* A count kept in the turn mark: an int as it was written, anything else (a float, a flag, text) as none. The mark's
   reader gives a number written with a fraction or an exponent as PyFloat, so a plain number here is an int. */
function count(value) {
  return typeof value === 'number' && Number.isInteger(value) ? value : 0;
}

function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload) || truthy(get(payload, 'agent_id'))) return 0;
  const calls = event_calls(payload);
  const path = calls.length ? plan_file(payload) : null;
  if (!truthy(path)) return 0;
  const name = nodePath.basename(path);
  // A call that goes to the plan is the plan being kept, not the work it describes.
  const work = calls.filter(([tool, given]) => !truthy(keeps_plan(tool, given, name)));
  if (!work.length) return 0;
  const prompt = get(payload, TURN_FIELD);
  if (typeof prompt !== 'string' || !prompt) return 0;
  const turn = read_turn(path);
  // A steward looking into a notice has no row of its own to mark doing.
  if (!truthy(turn) || get(turn, 'prompt') !== prompt || truthy(get(turn, 'reminded')) || truthy(get(turn, 'settled'))
      || get(turn, 'notice') === true) {
    return 0;
  }
  const limits = settings();
  if (!truthy(limits.enabled)) return 0;
  // Most batches return above, so the require waits until here.
  const { changes } = require('./changes');
  turn.calls = count(get(turn, 'calls')) + work.length;
  turn.changes = count(get(turn, 'changes')) + work.filter(([tool, given]) => truthy(changes(tool, given))).length;
  // Reading what another session sent is not work on a row; changing things is.
  const fewCalls = turn.calls < limits.remindMinCalls || get(turn, 'peer') === true;
  if (fewCalls && turn.changes < limits.nudgeMinChanges) {
    write_turn(path, turn);
    return 0;
  }
  let plan;
  try {
    plan = _read_object(path);
  } catch (_) {
    return 0;
  }
  // _read_object gives null for a file that cannot be read, is not JSON, or holds something other than a dict, and
  // raises anything else (a nesting deeper than the stack); either way there is no plan to go on, as for json.load.
  if (!isDict(plan)) return 0;
  if (any_in(get(plan, 'nodes'), 'doing')) {
    turn.settled = true;
    write_turn(path, turn);
    return 0;
  }
  turn.reminded = true;
  // A mark that cannot be written would make this speak after every call for the rest of the turn, which is the one
  // outcome worth avoiding; silence is the safe side.
  if (!write_turn(path, turn)) return 0;
  io.out(`${json_dumps({ hookSpecificOutput: {
    hookEventName: has(payload, 'hook_event_name') ? payload.hook_event_name : REMIND_EVENT,
    additionalContext: 'This turn has started working, and no row of the work plan is `doing`. Mark the one you are working on '
      + `before going on ${remind_how(path)}The tree beside this conversation shows \`doing\` while the work runs, which is the only `
      + 'time it is any use. This is said once per turn.',
  } })}\n`);
  return 0;
}

module.exports = { count, main };

if (require.main === module) run_cli(main);
