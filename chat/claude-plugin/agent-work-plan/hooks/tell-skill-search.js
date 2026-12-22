// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/tell-skill-search.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * While skill search is on, tell the model how to run skill-search.js.
 *
 * An agent shows the model its skills in a list that can leave some out or cut their descriptions short. skill-search.js
 * covers all of them. A model cannot find out the launcher that runs this hook, the script's absolute path or the
 * conversation's session id, so the note gives it the whole command line.
 *
 * config.json's `skillSearch` sets where skill search is on: "on" in every conversation, "auto" only where the
 * conversation's skill list (plan_common.read_skills) says the agent's own listing does not fit. With no skill list,
 * "auto" stays off until the extension has written one.
 *
 * While it is on, the note is given on a message where the model has not yet been told this command, and at every
 * session start, including the one after a compaction, since the summary drops it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const { json_dumps, py_float, PyFloat, shlex_quote, run_cli } = require('./pycompat');

const planPath = require('./plan_path');
const { _read_object } = require('./plan_common');

const IMPORTED = ['SKILL_SEARCH_LOAD', 'SKILL_SEARCH_RUN', 'SKILL_SEARCH_SKILL', 'SKILL_SEARCH_TOLD_SUFFIX',
  'latest_reply_matches', 'open_tail', 'plan_file', 'read_payload', 'read_skills', 'settings', 'side_file', 'write_quietly',
  'launcher', 'launcher_quoted'];
/* A name the module does not have fails the require, as a missing name fails a Python import, rather than surfacing as
   a TypeError later. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  SKILL_SEARCH_LOAD, SKILL_SEARCH_RUN, SKILL_SEARCH_SKILL, SKILL_SEARCH_TOLD_SUFFIX, latest_reply_matches, open_tail,
  plan_file, read_payload, read_skills, settings, side_file, write_quietly, launcher, launcher_quoted,
} = planPath;

/* --- The few Python semantics the code below relies on ------------------------------------------------------------ */

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* Whether dict `d` has `key` of its own. */
const has = (d, key) => isDict(d) && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key, fallback). */
const dget = (d, key, fallback = null) => (has(d, key) && d[key] !== undefined ? d[key] : fallback);

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false, NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}

/* The characters str.isspace() is true of, which strip() takes away. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';

/* s.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && SPACE.includes(s[i])) i += 1;
  while (j > i && SPACE.includes(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* str(v) of the values that can reach a session id or a note here: a str, None, a bool, an int or a float. */
function pyStr(v) {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  const n = v instanceof PyFloat ? v.value : v;
  if (typeof n === 'number') {
    if (Number.isNaN(n)) return 'nan';
    if (n === Infinity) return 'inf';
    if (n === -Infinity) return '-inf';
    if (Number.isInteger(n) && !(v instanceof PyFloat)) return Math.abs(n) < 1e21 ? String(n) : BigInt(n).toString();
    return json_dumps(py_float(n));
  }
  return String(v);
}

/* shlex.quote(s): '' for a false `s` of any kind, and for any other that is not a str the TypeError Python's re module
   raised on it. */
function quote(s) {
  if (!truthy(s)) return "''";
  if (typeof s !== 'string') throw new TypeError('expected string or bytes-like object');
  return shlex_quote(s);
}

class KeyError extends Error {
  constructor(message) { super(message); this.name = 'KeyError'; }
}

/* The TypeError Python raises for a call to `name` with a number of positional arguments outside [least, most]. */
function arity(name, given, least, most) {
  const plural = (n) => (n === 1 ? '' : 's');
  const lacking = least - given;
  if (lacking > 0) throw new TypeError(`${name}() missing ${lacking} required positional argument${plural(lacking)}`);
  if (given > most) throw new TypeError(`${name}() takes ${most} positional argument${plural(most)} but ${given} were given`);
}

/* limits[key] on the settings dict: the KeyError or TypeError Python raised when it is missing or not a dict. */
function item(d, key) {
  if (!isDict(d)) throw new TypeError(`'${d === null || d === undefined ? 'NoneType' : typeof d}' object is not subscriptable`);
  if (!has(d, key)) throw new KeyError(`'${key}'`);
  return d[key];
}

/* --- The hook ------------------------------------------------------------------------------------------------------ */

const SEARCH_TOOL = path.join(__dirname, 'skill-search.js');

/* Whether skill search is on for the conversation whose plan is at `plan`. */
function search_on(limits, plan) {
  arity('search_on', arguments.length, 2, 2);
  const value = item(limits, 'skillSearch');
  if (value === 'on') return true;
  if (value !== 'auto') return false;
  const listed = read_skills(plan);
  return truthy(listed) && dget(listed, 'fits') === false;
}

/* The command line that searches the skills of `session`, every word quoted for the shell, and whether its first word
   needed quoting (PowerShell then wants & in front of it). The first word is the launcher (plan_common.launcher()).
   On Windows, an agent whose plan_agent starts the Node recorded for the machine (Claude Code's, as for its row command)
   gets that line instead: the launcher is a batch file, and the keywords the model adds would go through cmd.exe. */
function command_for(session) {
  arity('command_for', arguments.length, 1, 1);
  if (process.platform === 'win32') {
    const A = require('./plan_agent');
    const node = typeof A.recorded_node === 'function' && typeof A.bash_line === 'function' ? A.recorded_node() : null;
    if (node) return [`${A.bash_line([node.program, SEARCH_TOOL], node.electron)} ${quote(session)}`, false];
  }
  const words = [...launcher().map(shlex_quote), shlex_quote(SEARCH_TOOL), quote(session)];
  return [words.join(' '), launcher_quoted()];
}

function note(command, quoted) {
  arity('note', arguments.length, 2, 2);
  return `To find a skill for a new task, or for a procedure you do not know well, run \`${pyStr(command)} <keywords>\` `
    + `${SKILL_SEARCH_RUN}: it lists the skills here that match best; pick the one that fits and ${SKILL_SEARCH_LOAD}.`
    + `${truthy(quoted) ? ' In PowerShell, put & and a space in front of the command.' : ''} The ${SKILL_SEARCH_SKILL} skill `
    + 'says how to pick keywords.';
}

function told_file(plan) {
  arity('told_file', arguments.length, 1, 1);
  return side_file(plan, SKILL_SEARCH_TOLD_SUFFIX);
}

/* The told file as json.load reads it, or null when it is missing, unreadable or not a JSON object. */
function read_told(file) {
  arity('read_told', arguments.length, 1, 1);
  try {
    return _read_object(file);
  } catch (_) {
    return null;
  }
}

/* What to say for this event, recording it; empty when nothing is to be said. `directory` may also be given as
   { directory }. */
function respond(payload, directory = null) {
  arity('respond', arguments.length, 1, 2);
  if (arguments.length === 2 && isDict(directory)) directory = dget(directory, 'directory');
  const plan = plan_file(payload, directory);
  if (!truthy(plan)) return '';
  const limits = settings(directory);
  const event = dget(payload, 'hook_event_name', 'UserPromptSubmit');
  const file = told_file(plan);
  const told = read_told(file);
  const was_told = truthy(told) && truthy(dget(told, 'told'));
  if (!search_on(limits, plan)) {
    // A session start begins a context the earlier note may not be in, so the next time search is on it is said.
    if (event === 'SessionStart' && was_told) write_quietly(file, json_dumps({ told: false }));
    return '';
  }
  const [command, quoted] = command_for(strip(pyStr(dget(payload, 'session_id'))));
  if (event === 'SessionStart') {
    // See tell-time-zone.js: a conversation relaying another model word for word is left alone after a compaction.
    if (latest_reply_matches(open_tail(dget(payload, 'transcript_path')), item(limits, 'quietWhenReplyMatches'))) return '';
  } else if (was_told && dget(told, 'command') === command) {
    return '';
  }
  write_quietly(file, json_dumps({ told: true, command }));
  return note(command, quoted);
}

function main(argv, io) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload)) return 0;
  const text = respond(payload);
  if (text) {
    io.out(`${json_dumps({ hookSpecificOutput: {
      hookEventName: dget(payload, 'hook_event_name', 'UserPromptSubmit'), additionalContext: text } })}\n`);
  }
  return 0;
}

function selftest(io) {
  const { EXAMPLE_SESSION_ID, SKILLS_SUFFIX, fixture_reply } = planPath;

  const failures = [];

  const check = (label, cond) => {
    io.out(`${cond ? 'PASS ' : 'FAIL '}${label}\n`);
    if (!cond) failures.push(label);
  };

  const example_id = (n) => EXAMPLE_SESSION_ID.slice(0, -1) + String(n);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp'));
  try {
    const setting = (value, more = {}) => {
      const given = { ...(value !== null ? { skillSearch: value } : {}), ...more };
      fs.writeFileSync(path.join(tmp, 'config.json'), json_dumps(given), 'utf8');
    };

    const skills = (session, fits) => {
      const file = path.join(tmp, session + SKILLS_SUFFIX);
      if (fits === null) {
        if (fs.existsSync(file)) fs.unlinkSync(file);
        return;
      }
      fs.writeFileSync(file, json_dumps({ format: 1, agent: 'claude-code', writtenAt: '2026-01-01T00:00:00Z', fits,
        why: 'self-test', skills: [] }), 'utf8');
    };

    const ask = (session, event = 'UserPromptSubmit', more = {}) => {
      const payload = { hook_event_name: event, session_id: session, ...more };
      if (event === 'SessionStart' && !has(payload, 'source')) payload.source = 'compact';
      return respond(payload, tmp);
    };

    const a = example_id(0);
    setting(null);
    check('with no settings written, auto and no skill list say nothing', ask(a) === '');
    setting('on');
    const said = ask(a);
    check('on: the first message is told', said.startsWith('To find a skill for a new task'));
    check("  with the whole command: the launcher, the script's absolute path and the session id",
      said.includes(command_for(a)[0]) && path.isAbsolute(SEARCH_TOOL) && said.includes(SEARCH_TOOL) && said.includes(a)
      && said.includes(shlex_quote(launcher()[0])));
    check('  how this agent runs it and loads a skill, and where to read how to pick keywords',
      said.includes(SKILL_SEARCH_RUN) && said.includes(SKILL_SEARCH_LOAD)
      && said.includes(`The ${SKILL_SEARCH_SKILL} skill says how to pick keywords.`));
    check('the next message is not told again', ask(a) === '');
    check('a compaction tells it again', ask(a, 'SessionStart') === said);
    check('and the message after it is not told a third time', ask(a) === '');
    setting('off');
    check('off: nothing is said, not even that it is off', ask(a) === '');
    setting('on');
    check('turned on again before any compaction, nothing is said: the note is still in the conversation',
      ask(a) === '');
    setting('off');
    check('off at a compaction says nothing', ask(a, 'SessionStart') === '');
    setting('on');
    check('turned on after that compaction, the next message is told once', ask(a) === said);
    check('  and only once', ask(a) === '');
    setting('off');
    setting('on');
    check('  however often it is turned off and on again', ask(a) === '');

    const b = example_id(1);
    setting('auto');
    check('auto with no skill list says nothing', ask(b) === '' && ask(b, 'SessionStart') === '');
    skills(b, true);
    check('auto with a list that fits says nothing', ask(b) === '');
    skills(b, false);
    check('auto: the first message after the list stops fitting is told', ask(b).startsWith('To find a skill'));
    check('  once', ask(b) === '');
    check('  and again after a compaction', ask(b, 'SessionStart') !== '');
    skills(b, true);
    check('auto: once the list fits again nothing more is said', ask(b) === '' && ask(b, 'SessionStart') === '');
    skills(b, false);
    check('  until it stops fitting again after that compaction', ask(b) !== '');

    const c = example_id(2);
    setting('on');
    check('on: a session start that finds it on tells it', ask(c, 'SessionStart', { source: 'startup' }) !== '');
    check('  and the first message after it is not told again', ask(c) === '');
    setting('sometimes');
    check('a value other than auto, on and off counts as auto', ask(example_id(3)) === '');
    setting('on', { extensionMarkers: [path.join(tmp, 'gone')] });
    check('with the extension uninstalled from every editor nothing is said', ask(example_id(4)) === '');
    setting('on');
    check('a message with no session id says nothing', ask('') === '');
    const transcript = path.join(tmp, 't.jsonl');
    fs.writeFileSync(transcript, `${fixture_reply('Done.')}\n`, 'utf8');
    setting('on', { quietWhenReplyMatches: '^Done' });
    const d = example_id(5);
    ask(d);
    check('a compaction in a conversation that relays another model says nothing',
      ask(d, 'SessionStart', { transcript_path: transcript }) === '');
    setting('on');
    fs.writeFileSync(told_file(plan_file({ session_id: a }, tmp)),
      json_dumps({ told: true, command: `python3 /old/place/skill-search.py ${a}` }), 'utf8');
    check('a conversation told an older command is told the new one', ask(a) === said);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  if (failures.length) {
    io.out(`${failures.length} checks failed\n`);
    return 1;
  }
  io.out('all checks pass\n');
  return 0;
}

module.exports = { SEARCH_TOOL, search_on, command_for, note, told_file, read_told, respond, main, selftest };

if (require.main === module) run_cli((argv, io) => (argv[0] === '--selftest' ? selftest(io) : main(argv, io)));
