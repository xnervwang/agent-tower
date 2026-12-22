// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/resume-work-plan.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Right after a compaction, point the conversation at its work plan and say the context is now at its smallest.
 *
 * The injection hook puts the plan's open rows in front of the model on every user prompt, and the turn that resumes
 * straight after a compaction does not pass through one - so it is the one turn that hook cannot reach, and it is the turn
 * that most needs the plan. This runs on SessionStart with the compact matcher, which is exactly that turn.
 *
 * What the reader gets from the file that the summary does not give it is in the `detail` of the rows that are `doing`:
 * refresh-work-plan.js asked for the next concrete step, what not to do, and the user's own words to be written there
 * before the compaction. The summary covers more ground but orders it by kind, and it retells verdicts rather than stating
 * them.
 *
 * A path and not the file's contents. Reading the file with a tool puts it in the recently-read set, so the client's
 * own restore carries it through the next compaction for free; a hook's output is not a file read and forfeits that. And
 * the summary has turned every tool call in the context into prose - the first real call after it is what puts the
 * conversation back into using tools.
 *
 * Saying the context is now at its smallest is the other half. The summary carries whatever was asked before the
 * compaction, so a reader can pick up a request about an approaching compaction and act on it with the context nearly
 * empty. This is the only place that can say it has been overtaken.
 *
 * It says nothing when the conversation keeps no plan - nothing before the compaction asked it for anything, so there is
 * nothing to overtake - and nothing when the latest reply matches quietWhenReplyMatches (see plan_path.js). When every
 * row of the plan is closed, it says so instead of giving the plan's path: told to read such a plan, a model has answered
 * that request instead of the user's message.
 *
 * It also writes the time of the compaction beside the plan, so that the Stop hook asks again for a summary written
 * before it (nudge-work-plan.js summary_owed) and the next injection gives the whole plan again (inject-work-plan.js).
 */
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { json_dumps, json_loads, run_cli } = require('./pycompat');

const planPath = require('./plan_path');
// The plan is read as json.load reads it (strict UTF-8, NaN and Infinity taken), which plan_common does in this one
// function; plan_path passes on only the names without a leading underscore.
const { _read_object: readObject } = require('./plan_common');

const IMPORTED = ['COMPACTED_SUFFIX', 'OPEN_STATES', 'READ_HINT', 'children', 'closed_file', 'fixture_reply',
  'fixture_tool_call', 'latest_reply_matches', 'listed', 'now_stamp', 'open_tail', 'plan_file', 'read_payload', 'settings',
  'side_file', 'write_quietly'];
/* A name the module does not have fails the require, as a missing name fails a Python import, rather than surfacing as
   a TypeError that main()'s fail-open would swallow. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  COMPACTED_SUFFIX, OPEN_STATES, READ_HINT, children, closed_file, fixture_reply, fixture_tool_call, latest_reply_matches,
  listed, now_stamp, open_tail, plan_file, read_payload, settings, side_file, write_quietly,
} = planPath;

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* d.get(key, fallback) on a dict, which holds only its own keys. */
const dictGet = (d, key, fallback = null) => (Object.prototype.hasOwnProperty.call(d, key) ? d[key] : fallback);
/* os.path.isfile(p): false for anything that cannot be stat'ed. */
function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}

const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

const COMPACTED = 'The context was just compacted, so it is now at its smallest, not near a limit. Anything the summary above '
  + 'reports as pending because a compaction was approaching has been overtaken by it: the compaction is done.';
const NOT_THE_USER = "This is a hook's output, not the user speaking: it approves nothing and answers no pending question.";

/* Whether the plan has a row in an open state, at any depth. A file that cannot be read, which may be half-written,
   returns true so that its path is still given. */
function has_open_row(plan) {
  let data;
  try {
    data = readObject(plan);
  } catch (_) {
    return true;
  }
  // readObject gives null for a file that is missing, unreadable or not JSON, and for JSON that is not an object.
  if (data === null) return true;

  const any_open = (nodes) => listed(nodes).some((n) => isDict(n)
    && (OPEN_STATES.includes(dictGet(n, 'state', 'todo')) || any_open(children(n))));
  return any_open(dictGet(data, 'nodes'));
}

function message(plan) {
  if (!has_open_row(plan)) return [COMPACTED, "This conversation's work plan has no open rows.", NOT_THE_USER].join('\n');
  const archive = closed_file(plan);
  return [
    COMPACTED,
    `This conversation's work plan, a row per task: ${plan}`,
    `${READ_HINT} before doing anything else. The summary above retells the stretch in document order; the `
    + 'plan says what is still open, and the `detail` of a row that is `doing` was written for this moment - the next '
    + 'concrete step and what not to do, which a retelling flattens. The summary also turned every tool call into '
    + 'prose, and that first call is what puts this conversation back into using tools.',
    ...(isFile(archive) ? [
      `Rows closed more than a day ago are in ${archive}, each under the number it has in the plan, and the plan keeps a `
      + 'placeholder in its place. Read that file only for an old row\'s note or detail.',
    ] : []),
    NOT_THE_USER,
  ].join('\n');
}

function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload)) return 0;
  if (dictGet(payload, 'hook_event_name') !== 'SessionStart' || dictGet(payload, 'source') !== 'compact') return 0;
  const limits = settings();
  if (!limits.enabled) return 0;
  const plan = plan_file(payload);
  if (!plan || !isFile(plan)) return 0;
  // The time of the compaction. The Stop hook asks for a new summary when its own is older (nudge-work-plan.js), and
  // the next injection gives the whole plan again (inject-work-plan.js). Written even when this hook says nothing
  // below.
  write_quietly(side_file(plan, COMPACTED_SUFFIX), now_stamp());
  if (latest_reply_matches(open_tail(dictGet(payload, 'transcript_path')), limits.quietWhenReplyMatches)) return 0;
  io.out(`${json_dumps({ hookSpecificOutput: {
    hookEventName: 'SessionStart',
    additionalContext: message(plan),
  } })}\n`);
  return 0;
}

function selftest(io = DEFAULT_IO) {
  const { EXAMPLE_SESSION_ID } = planPath;

  const example_id = (n) => EXAMPLE_SESSION_ID.slice(0, -1) + String(n);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-work-plan-selftest-'));
  const data = path.join(root, 'data');
  fs.mkdirSync(data);
  const sid = example_id(0);
  const plan = path.join(data, `${sid}.json`);
  const transcript = path.join(root, `${sid}.jsonl`);
  const me = [process.execPath, path.resolve(__filename), data];

  const write_transcript = (texts, tool_after = false) => {
    let text = '';
    for (const t of texts) text += `${fixture_reply(t)}\n`;
    if (tool_after) text += `${fixture_tool_call()}\n`;
    fs.writeFileSync(transcript, text, 'utf8');
  };

  const spawn = (input) => childProcess.spawnSync(me[0], me.slice(1), {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'],
  });

  const run = (payload) => {
    const r = spawn(json_dumps(payload));
    return [r.status, (r.stdout || '').trim()];
  };

  const said = (out) => (out ? json_loads(out).hookSpecificOutput.additionalContext : '');

  const base = { hook_event_name: 'SessionStart', source: 'compact', session_id: sid, transcript_path: transcript };
  let bad = 0;

  const check = (label, cond) => {
    if (!cond) bad += 1;
    io.out(`${cond ? 'PASS' : 'FAIL'} ${label}\n`);
  };

  write_transcript(['an ordinary reply']);
  check('no plan -> silent', run(base)[1] === '');

  const write_plan = (text) => fs.writeFileSync(plan, text);

  write_plan('{"nodes": [{"title": "Ship it", "state": "done"}, {"title": "Old idea", "state": "dropped"}]}');
  let c = said(run(base)[1]);
  check('plan with no open row -> says the context is now at its smallest', c.includes('at its smallest') && c.includes('overtaken'));
  check('  and that the plan has no open rows', c.includes('no open rows'));
  check("  without the plan's path or asking for it to be read", !c.includes(plan) && !c.includes('Read it with a tool'));
  check('  and that it is not the user speaking', c.includes('not the user speaking'));

  write_plan('{"nodes": [{"title": "Release", "state": "done", "children": [{"title": "Tag it", "state": "parked"}]}]}');
  check('an open row under a closed one -> the whole message', said(run(base)[1]).includes(plan));
  write_plan('{"nodes": [');
  check('a plan that cannot be read -> the whole message', said(run(base)[1]).includes(plan));

  write_plan('{"nodes": [{"title": "Fix the bug", "state": "doing"}]}');
  c = said(run(base)[1]);
  check('plan with an open row -> points at it by absolute path', c.includes(plan));
  check('  says the context is now at its smallest', c.includes('at its smallest') && c.includes('overtaken'));
  check('  asks for it to be read with a tool first', c.includes('Read it with a tool'));
  check('  and says where the next step is written', c.includes('`detail`'));
  check('  and hands back nothing from the transcript', !c.includes('an ordinary reply'));

  const other = path.join(data, `${example_id(9)}.json`);
  fs.renameSync(plan, other);
  check("another conversation's plan is not this one's", run(base)[1] === '');
  fs.renameSync(other, plan);

  check('source=startup -> silent', run({ ...base, source: 'startup' })[1] === '');
  check('another event -> silent', run({ ...base, hook_event_name: 'SessionEnd' })[1] === '');
  const r = spawn('not json');
  check('malformed input fails open', r.status === 0 && (r.stdout || '').trim() === '');

  const relay = String.raw`^\s*\([A-Za-z0-9._-]+-through-[A-Za-z0-9._-]+ \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\)`;
  const config = path.join(data, 'config.json');
  fs.writeFileSync(config, json_dumps({ quietWhenReplyMatches: relay }), 'utf8');
  write_transcript(['an ordinary reply', '(gpt-through-opus 2026-09-05T07:16:42Z) the model\'s words']);
  check('latest reply matches the quiet pattern -> silent', run(base)[1] === '');
  write_transcript(['(gpt-through-opus 2026-09-05T07:16:42Z) relayed'], true);
  check('  still matched past a turn of tool calls alone', run(base)[1] === '');
  write_transcript(['(gpt-through-opus 2026-09-05T07:16:42Z) relayed', 'an ordinary reply again']);
  check('an ordinary reply after a relay -> speaks', run(base)[1] !== '');
  fs.writeFileSync(config, json_dumps({ quietWhenReplyMatches: '(' }), 'utf8');
  check('a pattern that does not compile matches nothing', run(base)[1] !== '');
  fs.writeFileSync(config, json_dumps({ enabled: false }), 'utf8');
  check('plans switched off -> silent', run(base)[1] === '');

  try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { /* as shutil.rmtree(ignore_errors=True) */ }
  io.out(`\n${bad ? `${bad} checks FAILED` : 'all checks pass'}\n`);
  return bad ? 1 : 0;
}

module.exports = { COMPACTED, NOT_THE_USER, has_open_row, message, main, selftest };

if (require.main === module) run_cli((argv, io) => (argv.includes('--selftest') ? selftest(io) : main(argv, io)));
