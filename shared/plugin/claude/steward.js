// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/steward.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * UserPromptSubmit hook: for a steward, list the conversations it manages, whether it leads or observes each, and the
 * state of each; for a managed conversation, name its lead, the one steward that acts on it.
 *
 *     <launcher> steward.js [<plugin data directory>] < hook input
 *     <launcher> steward.js --key <key> [--list] [<plugin data directory>]
 *
 * Claude Code runs it as a hook: it takes the conversation's session id from the hook's input and prints the hook's
 * output, or nothing while the plugin's config.json says `unloaded` (the token mode's Interface features). The plugins of
 * Codex, OpenCode and Antigravity run it with --key, the key of their conversation ("codex:<thread>", "opencode:<session
 * id>", "antigravity:<conversation id>"; a Claude Code session id works too), and it prints the text alone, or nothing,
 * for them to add to the turn. The table is read from Agent Tower's supervisors folder (steward_table.claude_data_dir()),
 * and the directory given is that agent's own, where its plans and their compaction marks are. A Claude Code
 * conversation's plan is where the table recorded it, else in the folder of Claude Code's plans
 * (steward_table.claude_plans()). The words that name what a supervisor runs name steward-relay.js for a supervisor that
 * runs it, a Claude Code or an Antigravity conversation (steward_table.SCRIPT_SOURCES), and the supervise_* tools for a
 * Codex or an OpenCode one (steward_table.uses_tools). With --list it gives the whole list whatever the last turn saw and
 * records nothing: every conversation on it gets its line, the active ones first and then the others, each of those
 * marked inactive, with no MAX_LISTED and no sentence that counts them. steward-relay.js --list prints the same text for
 * a supervisor that runs it, as supervise_list does for one with the supervise_* tools.
 *
 * Agent Tower's Supervisor panel keeps who manages whom in stewards.json in its supervisors folder
 * (src/supervisors/table.js).
 *
 * Each active conversation on the list gets one line, in the list's order and at most MAX_LISTED of them: its state from
 * Claude Code's session records, what its plan has in progress, whether it has background work running, how many
 * questions it has for the user, and how many of the scheduled tasks it asked for wait for the user's approval
 * (APPROVALS, agent_states.approvals_waiting(); such a conversation is active too). The line ends with the model and
 * effort it uses next. Background work is what a window
 * last wrote in WORKING_FILE, used only while that window still runs. The others, and the active ones past MAX_LISTED, are
 * counted in one sentence (unlisted()), which says how to see the whole list. Which are active follows Agent Tower's src/supervisors/service.js isActive() with what
 * this hook can see (active_of()). Then what changed since the steward's previous turn, kept in <steward>.steward-seen in
 * the plugin's data directory, the steward named by steward_table.file_name().
 *
 * Another agent's conversation (a key "<source id>:<session id>", steward_table) gets its state from Agent Tower's
 * attention files (agent_states) and its plan from the path the table recorded for it. It has no background work
 * here.
 *
 * If nothing in the list changed since the steward's previous turn, it gets one sentence saying so: the list is already
 * in its context, and a steward wakes many times with nothing new. After each compaction the whole list is sent again
 * (COMPACTED_SUFFIX, written by resume-work-plan).
 *
 * For a conversation the steward observes, the line also names its lead (steward_table). The seen file keeps each
 * conversation's role too, so the turn after one changes says so once, with the whole list, also for a conversation the
 * list leaves out: a steward that loses a lead is told nowhere else.
 *
 * Both forms start with lead(), which also gives RELAYED: a message the lead passes on with steward-relay.js (or, for a
 * steward with the supervise_* tools, with supervise_relay) is the user's own in that conversation.
 *
 * A managed conversation is told about its lead (watched()); the stewards that observe it are not mentioned. The whole
 * note comes on its first turn, after its lead or the lead's term changed, and after each compaction; any other turn gets
 * the one line of still_led(). A hand-off (steward-relay.js --handoff) is offered only to a conversation whose plugin
 * runs steward-relay.js, a Claude Code or an Antigravity one, led by a steward that runs it too; other conversations are
 * told to say where a message seems to belong. The command starts Python as launcher() finds it in that plugin; on
 * Windows an Antigravity conversation is told to pipe the words into it in a here-string, with $OutputEncoding set to
 * UTF-8, not a here-document, and gets the command as PowerShell reads it: quoted words in its single quotes, and & in
 * front of a quoted program. What it was last told is kept in TOLD_DIR/<file name>.json in the plugin's data directory,
 * replaced with an atomic rename. It holds the lead and its title (the line about a change of lead names that title as the
 * one before), the lead's term, the note under "tell" in stewards.json last shown, and the compaction it followed.
 *
 * A running steward keeps following the steward skill it loaded, even after an update of Agent Tower brings a new one.
 * The seen file keeps a short hash of the skill the steward was last told about (`skill`; with Antigravity's, the files
 * in references/ beside it count too). When the hash differs, or the seen file is from a build that kept none, the turn
 * also gives SKILL_CHANGED with the skill file's path, which tells it to read the file again. Claude Code's Skill tool
 * gives back the copy a conversation loaded before, and compaction keeps that copy, so a Claude Code steward is told
 * to read the file with its Read tool. The seen file also keeps the hash of the skill a Claude Code steward loaded
 * (`skillHeld`: the one it was first told about, or for a seen file from a build that kept none the one in `skill`);
 * on the turn after a compaction, while that one is not the skill installed now, the turn gives SKILL_BEHIND, which
 * tells it to read the file again. A Codex steward read the skill with its shell, which a compaction drops from its
 * context: the turn after one gives SKILL_COMPACTED, which names the file to read again.
 *
 * Something the steward did not see may have stopped its conversations since its previous turn: Agent Tower's
 * conversation host moved to a newer build and stopped what the earlier build ran (agent_states.stopped_earlier()), or
 * this machine restarted (agent_states.boot_at()). The list then starts with one line that says so, once (stop_line(),
 * RESTARTED). The previous turn is when the seen file was last written (seen_time()), and the seen file keeps the move
 * and the boot it last knew of (`stopSeen`, `bootSeen`). A steward's first turn, a move or a boot before its previous
 * turn, a move that stopped none of its conversations and not the steward, and a boot time later than the start of a
 * host that still runs (the clock was set; the machine did not restart) say nothing. Claude Code also runs this hook as
 * a session starts or resumes (SessionStart): a steward such a stop stopped is told so (start_text()), and nothing is
 * recorded then.
 *
 * The note about conversations the New conversations switch added names each other steward with its folder and its
 * plan's summary: another agent's steward has no plan recorded in the table, so it is looked for by its session id in
 * the folders that agent's plans are in (supervisor_plan()).
 *
 * The files it reads are read as Python's json.load() read them: a number written with a fraction or an exponent is a
 * float (pycompat.PyFloat), NaN and Infinity are read, and a file that is not UTF-8 or starts with a byte order mark does
 * not parse. A folder's names come in the order the system lists them, as os.listdir() gives them.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

// The check below needs claude_data alone, so the other modules are required only once it has passed.
const claude_data = require('./claude_data');

/* os.path.join() and os.path.isabs(). */
const { join, isabs } = require('./pycompat').os_path;
const { isdigit, hex, repr_str } = require('./pycompat');

/**
 * True for the hook form (no --key) when it is given an absolute data directory with no supervisors' table: then no
 * conversation is managed and the turn gets nothing, so nothing else is required. A table being written for the first
 * time is read on the next turn; looking for its lock would mean listing a directory that holds every plan. `argv` is
 * the whole command line, the script first, as Python's sys.argv.
 */
function nothing_to_say(argv) {
  const given = argv.length > 1 ? argv[1] : '';
  if (argv.includes('--key') || !given || given.includes('$') || !isabs(given)) return false;
  return !fs.existsSync(join(claude_data.supervisors(given), 'stewards.json'));
}

const EARLY = require.main === module && nothing_to_say([process.argv[1], ...process.argv.slice(2)]);

let crypto;
let P;
let C;
let proc_alive;
let agent_states;
let A;
let steward_table;
let source_ids;
function load() {
  crypto = require('crypto');
  P = require('./pycompat');
  C = require('./plan_common');
  proc_alive = require('./proc_alive');
  agent_states = require('./agent_states');
  A = require('./plan_agent');
  steward_table = require('./steward_table');
  source_ids = require('./source_ids');
}

const SEEN_SUFFIX = '.steward-seen';
const MAX_LISTED = 30;
// A conversation on a list is active for this long after it joined it and after its last activity (Agent Tower's
// src/supervisors/service.js JUST_TICKED_MS and RECENT_MS).
const ACTIVE_MS = 3600 * 1000;
// How Claude Code names the project folder of a conversation's folder: what it puts between a folder's project name and
// a worktree's name, and the length past which it cuts the name and adds a hash (src/engines/claude/sessions.js
// WORKTREES_NAME and NAME_MAX).
const WORKTREES_NAME = '--claude-worktrees-';
const PROJECT_NAME_MAX = 200;
// How much of a Claude Code transcript is read for the time of its last message, as Agent Tower's session list reads
// it (src/engines/claude/sessions.js HEAD_BYTES, TAIL_BYTES and LONG_TAIL_BYTES).
const HEAD_BYTES = 65536;
const TAIL_BYTES = 256 * 1024;
const LONG_TAIL_BYTES = 4 << 20;
// The states() words of a Claude Code conversation at work or waiting for the user, and the activities of another
// agent's in agent_states.read().
const BUSY_WORDS = ['working', 'running a command', 'waiting for the user', 'running'];
const BUSY_ACTIVITIES = ['working', 'waiting', 'background'];
const INACTIVE = 'not open, with nothing running, no question for the user and no activity in the last hour';
// The part of a conversation's line that counts the scheduled tasks it asked for that wait for the user's approval.
const APPROVALS = "%d scheduled task%s waiting for the user's approval in Agent Tower's Scheduled tasks view";
// How the sentence that counts what the list leaves out says where to see the whole list: with the relay script, or with
// the supervise_* tools (steward_table.uses_tools).
const SEE_ALL = 'run %s --list to see the whole list';
const SEE_ALL_TOOLS = 'supervise_list gives the whole list';
// The part of a line that marks a conversation that is not active, in the whole list.
const IDLE_PART = 'inactive';
const MAX_DOING = 2;
const TITLE_CHARS = 80;
const STATE_WORDS = { busy: 'working', shell: 'running a command', waiting: 'waiting for the user', idle: 'idle' };
const STOPPED = 'not running';
const HOOKS = __dirname;
const RELAY = join(HOOKS, 'steward-relay.js');
// Where each agent's plugin keeps the supervisor skill: Claude Code's and Codex's beside the hooks folder
// (<plugin>/skills/), OpenCode's one folder further up, beside the folder that holds the hooks. A skill is
// named after its folder, and an older plugin shipped this one as "steward".
const SKILLS = ['supervisor', 'steward'].map((name) => join(path.dirname(HOOKS), 'skills', name, 'SKILL.md'))
  .concat([join(path.dirname(path.dirname(HOOKS)), 'skills', 'supervisor', 'SKILL.md')]);
// The skill-changed lines name the file to read (skill_where()). Claude Code's Skill tool gives back the copy the
// conversation loaded before, so a Claude Code supervisor is told to read the file with its Read tool.
const SKILL_CHANGED = 'The supervisor skill has changed since your previous turn (it is now version %s). The Skill '
  + 'tool gives back the copy this conversation loaded before, so read %s with the Read tool before you act, and follow '
  + 'the new one where the two differ.';
const SKILL_CHANGED_ELSEWHERE = 'The supervisor skill has changed since your previous turn (it is now version %s): read %s '
  + 'again before you act, and follow the new one where the two differ.';
// After a compaction, the copy a Claude Code supervisor loaded is the one in its context again (skillHeld).
const SKILL_BEHIND = 'The supervisor skill this conversation loaded is older than the one installed now (version %s), and '
  + 'after the compaction that older copy is what your context and the Skill tool hold: read %s with the Read tool before '
  + 'you act, and follow the new one where the two differ.';
// After a compaction of a Codex supervisor, which read the skill with its shell: the compaction drops what it read.
// OpenCode's plugin puts the whole skill back into the context after a compaction itself.
const SKILL_COMPACTED = 'Your context was compacted since your previous turn, and the supervisor skill (version %s) you read '
  + 'before is no longer in it: read %s again before you act.';
// skill_where() for a skill with a references/ folder beside it, as Antigravity's has.
const SKILL_WITH_REFERENCES = '%s and the files in %s that you read from it';
const WORKING_FILE = 'working.json';
const OTHERS_HINT = 'While one of the conversations of other agents above waits at a prompt for tool approval or an answer to a '
  + 'question, no message reaches it. Ask the user to answer that prompt in that window; nobody else can.';
const RELAYED = 'A message you pass on with steward-relay.js to a conversation you lead is the user\'s own message there, '
  + 'approvals included. Do not ask the user to say it there themselves.';
// RELAYED and BY_TOOLS for a supervisor that asks with the supervise_* tools (steward_table.uses_tools): BY_TOOLS as
// docs/protocol.md, "Any supervisor", has it.
const RELAYED_ELSEWHERE = 'A message you pass on with supervise_relay to a conversation you lead is the user\'s own message '
  + 'there, approvals included. Do not ask the user to say it there themselves.';
const BY_TOOLS = 'From here you also open, resume, close and archive conversations, move them to another supervisor and suggest '
  + 'answers, each with its supervise_* tool, as the supervisor skill says.';
const NO_PROMPT = 'While one of these conversations outside Claude Code waits at a prompt for tool approval or an answer to a '
  + 'question, no message reaches it. Ask the user to answer that prompt in that window; nobody else can.';
const OBSERVED = 'Read and report on a conversation you observe; do not act on it until the user agrees that you take it '
  + 'over, as the skill says.';
const TOLD_DIR = 'stewards-told';
const NO_LEAD = 'No supervisor watches this conversation now; put questions for the user in your plan.';
const DECISIONS = 'Release, push a tag, approve, merge or speak for the user in public only on the user\'s own words: what the user '
  + 'types here, or what your lead supervisor\'s messages say apart from sentences marked as the supervisor\'s '
  + 'arrangement.';
// How a managed conversation hands work back to its lead, in the whole note (watched()) and while the lead is open in
// the one-line note (still_led()).
const HAND_BACK = 'When you have done what a message of its asked, send it one message between conversations through Agent '
  + 'Tower (the agent-work-plan messages skill, or your message tool) saying what you did and what came of it: that hands '
  + 'the work back. Send it no other progress, apart from the reports on external requests (code reviews, pull requests, '
  + 'issues, tickets) that the messages skill asks for.';
const FIRST_LINE ='`Sent by the supervisor "<title>" (<session id>) for the user:`';
const FIRST_LINE_KEY = '`Sent by the supervisor "<title>" (<source id>:<session id>) for the user:`';
const TOLD_NOTE = 'This note was left for you while no window had this conversation open:';
const JOINED = 'joined through New conversations';
const ROUTE_NEW = 'The New conversations switch added these to your list since your previous turn: %s. Check whether each belongs to one of '
  + 'the other supervisors below, as the supervisor skill\'s "Conversations added by the New conversations switch" says.';
const NO_OTHERS = 'No other supervisor is in the Supervisor panel, so these stay with you.';
const NO_SUMMARY = 'its plan has no summary';
const MAX_SUMMARY = 400;
const MAX_ROUTED = 200;
// What a supervisor is told of a stop it did not see (stop_news(), restart_news()): the line that starts its list, and
// what a Claude Code supervisor is told as its session starts again (start_text()).
const MOVED = 'Agent Tower moved to a newer build%s at %s and stopped the turns and background commands of %s.';
const SELF_STOPPED = 'This conversation was stopped too.';
const RESTARTED = 'This machine restarted at %s, after your previous turn. The restart stopped every conversation that was running, this '
  + 'one too.';
const RESUME_STOPPED = 'Resume the ones whose work was cut off, as the supervisor skill says.';
const MOVED_START = 'Agent Tower opened this conversation again after it moved to a newer build%s at %s. The move stopped this '
  + 'conversation and the others the earlier build ran.';
const RESTARTED_START = 'This conversation opened again after this machine restarted at %s. The restart stopped every conversation.';
const FIRST_TURN = 'In your first turn, look at the list of the conversations you supervise and resume the ones that were stopped, as '
  + 'the supervisor skill says.';
// How far a boot time may be from another and still be the same boot, and before a previous turn and still count as
// after it: os.uptime() and the clock are read at different moments.
const BOOT_SLACK_MS = 10000;

/* ── Python's semantics for the values read from files ── */

/* The errors Python raises where a caller tells them apart. ValueError covers what does not decode or parse, which the
   reads below catch together with OSError (an error from fs, which carries the system call). */
class ValueError extends Error {
  constructor(message) { super(message); this.name = 'ValueError'; }
}
class JSONDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'JSONDecodeError'; }
}
class UnicodeDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'UnicodeDecodeError'; }
}
class UnicodeEncodeError extends ValueError {
  constructor(message) { super(message); this.name = 'UnicodeEncodeError'; }
}
class AttributeError extends Error {
  constructor(message) { super(message); this.name = 'AttributeError'; }
}
class KeyError extends Error {
  constructor(message) { super(message); this.name = 'KeyError'; }
}

const os_error = (e) => !!e && typeof e.syscall === 'string';
/* A path with a NUL in it is Python's ValueError ("embedded null byte"). */
const value_error = (e) => e instanceof ValueError || (!!e && e.code === 'ERR_INVALID_ARG_VALUE');

const isPyFloat = (v) => v instanceof P.PyFloat;
/* isinstance(v, dict) for a value read from JSON: any object but a list, a PyFloat, a set, a pattern or a Map (bytes,
   an Error too), where pycompat's is_dict takes only a plain object. */
const is_dict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !isPyFloat(v) && !(v instanceof Set) && !(v instanceof RegExp)
  && !(v instanceof Map);
/* isinstance(v, int) for a value read from JSON: a bool is an int, and a number read with a fraction or an exponent is a
   PyFloat. */
const is_int = (v) => typeof v === 'boolean' || (typeof v === 'number' && (Number.isInteger(v) || Math.abs(v) === Infinity));

const own = Object.prototype.hasOwnProperty;
/* d.get(k, fallback). */
function get(d, k, fallback = null) {
  if (d instanceof Map) return d.has(k) ? d.get(k) : fallback;
  return d !== null && d !== undefined && typeof d === 'object' && own.call(d, k) ? d[k] : fallback;
}
/* d[k]: KeyError when `d` has no `k`. */
function item(d, k) {
  const has = d instanceof Map ? d.has(k) : d !== null && d !== undefined && typeof d === 'object' && own.call(d, k);
  if (!has) throw new KeyError(repr_str(String(k)));
  return d instanceof Map ? d.get(k) : d[k];
}
/* k in d, for a dict, a set or a list. */
function contains(d, k) {
  if (d instanceof Set || d instanceof Map) return d.has(k);
  if (Array.isArray(d)) return d.some((x) => py_eq(x, k));
  return d !== null && d !== undefined && typeof d === 'object' && own.call(d, k);
}
/* The items of a dict. */
const items = (d) => (d instanceof Map ? [...d.entries()] : Object.entries(d || {}));

/* bool(v). */
function py_truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (v === true) return true;
  if (typeof v === 'number') return v !== 0;
  if (isPyFloat(v)) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (v instanceof Set || v instanceof Map) return v.size > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}
/* `a or b`. */
const or = (a, b) => (py_truthy(a) ? a : b);

/* The number Python compares `v` as (a bool is 0 or 1), or undefined for anything else, where pycompat's numeric()
   gives null. */
function numeric(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isPyFloat(v)) return v.value;
  return undefined;
}
/* a == b. */
function py_eq(a, b) {
  const x = numeric(a);
  const y = numeric(b);
  if (x !== undefined || y !== undefined) return x !== undefined && y !== undefined && x === y;
  if (a === null || a === undefined || b === null || b === undefined) return (a === null || a === undefined) && (b === null || b === undefined);
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => py_eq(v, b[i]));
  if (is_dict(a) && is_dict(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => own.call(b, k) && py_eq(a[k], b[k]));
  }
  return a === b;
}

/* d[k] for a dict that may be given any value read from JSON as `k`: a list or a dict cannot be a key. */
function lookup(d, k, fallback) {
  if (Array.isArray(k) || is_dict(k)) throw new TypeError(`unhashable type: '${Array.isArray(k) ? 'list' : 'dict'}'`);
  return typeof k === 'string' && own.call(d, k) ? d[k] : fallback;
}
/* set(values). */
function py_set(values) {
  for (const v of values) if (Array.isArray(v) || is_dict(v)) throw new TypeError(`unhashable type: '${Array.isArray(v) ? 'list' : 'dict'}'`);
  return new Set(values);
}

/* repr() of a float. */
function float_repr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  if (Object.is(n, -0)) return '-0.0';
  return P.json_dumps(P.py_float(n));
}
/* repr() of a value read from JSON. A number that is not a PyFloat is an int unless it has a fraction. */
function py_repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return Number.isInteger(v) ? BigInt(v).toString() : float_repr(v);
  if (isPyFloat(v)) return float_repr(v.value);
  if (typeof v === 'string') return repr_str(v);
  if (Array.isArray(v)) return `[${v.map(py_repr).join(', ')}]`;
  if (v instanceof Set) return v.size ? `{${[...v].map(py_repr).join(', ')}}` : 'set()';
  return `{${Object.keys(v).map((k) => `${repr_str(k)}: ${py_repr(v[k])}`).join(', ')}}`;
}
/* str(v). */
const py_str = (v) => (typeof v === 'string' ? v : py_repr(v));

// The characters str.isspace() takes as whitespace, which str.split() and str.strip() split on and strip.
const SPACE = '\t\n\x0b\x0c\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000';
const SPACES = new RegExp(`[${SPACE}]+`, 'u');
const EDGES = new RegExp(`^[${SPACE}]+|[${SPACE}]+$`, 'gu');
/* s.split(). */
const py_split = (s) => s.split(SPACES).filter((w) => w !== '');
/* s.strip(). */
const py_strip = (s) => s.replace(EDGES, '');
/* s[:n], counted in code points. */
const cut = (s, n) => (s.length <= n ? s : [...s].slice(0, n).join(''));

/* `s`, which is to be written as UTF-8: a lone surrogate in it raises UnicodeEncodeError, as Python's encoder does. */
function encodable(s) {
  if (!/[\ud800-\udfff]/.test(s)) return s;
  const chars = [...s];
  const lone = (ch) => ch.length === 1 && ch.charCodeAt(0) >= 0xd800 && ch.charCodeAt(0) <= 0xdfff;
  const at = chars.findIndex(lone);
  if (at < 0) return s;
  let end = at + 1;
  while (end < chars.length && lone(chars[end])) end += 1;
  throw new UnicodeEncodeError(end - at === 1
    ? `'utf-8' codec can't encode character '\\u${hex(chars[at].charCodeAt(0), 4)}' in position ${at}: surrogates not allowed`
    : `'utf-8' codec can't encode characters in position ${at}-${end - 1}: surrogates not allowed`);
}
/* hashlib.sha1(text.encode("utf-8")).hexdigest(). */
const sha1 = (text) => crypto.createHash('sha1').update(encodable(text), 'utf8').digest('hex');

/* `bytes` decoded as UTF-8 strictly, a byte order mark kept as a character. */
function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (_) {
    throw new UnicodeDecodeError("'utf-8' codec can't decode the bytes read");
  }
}
const read_text = (file) => decode(fs.readFileSync(file));

const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const ESCAPES = new Map([['"', '"'], ['\\', '\\'], ['/', '/'], ['b', '\b'], ['f', '\f'], ['n', '\n'], ['r', '\r'], ['t', '\t']]);
/* json.loads(text). Not pycompat's json_loads (JSON.parse, which tells no float from an int): each module's loads()
   gives a large int, a dict and a refusal its own way. */
function loads(text) {
  const s = String(text);
  const n = s.length;
  let i = 0;
  const fail = (what) => { throw new JSONDecodeError(`${what}: char ${i}`); };
  const space = () => {
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c !== 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) break;
      i += 1;
    }
  };
  const string = () => {
    i += 1;
    let out = '';
    let start = i;
    for (;;) {
      if (i >= n) fail('Unterminated string');
      const c = s.charCodeAt(i);
      if (c === 0x22) {
        out += s.slice(start, i);
        i += 1;
        return out;
      }
      if (c < 0x20) fail('Invalid control character');
      if (c === 0x5c) {
        out += s.slice(start, i);
        const e = s[i + 1];
        if (e === undefined) fail('Unterminated string');
        if (ESCAPES.has(e)) {
          out += ESCAPES.get(e);
          i += 2;
        } else if (e === 'u') {
          const digits = s.slice(i + 2, i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(digits)) fail('Invalid \\uXXXX escape');
          out += String.fromCharCode(parseInt(digits, 16));
          i += 6;
        } else fail('Invalid \\escape');
        start = i;
      } else i += 1;
    }
  };
  const value = () => {
    const c = s[i];
    if (c === '"') return string();
    if (c === '{') {
      i += 1;
      space();
      const o = {};
      if (s[i] === '}') {
        i += 1;
        return o;
      }
      for (;;) {
        if (s[i] !== '"') fail('Expecting property name enclosed in double quotes');
        const k = string();
        space();
        if (s[i] !== ':') fail("Expecting ':' delimiter");
        i += 1;
        space();
        const v = value();
        if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
        else o[k] = v;
        space();
        if (s[i] === '}') {
          i += 1;
          return o;
        }
        if (s[i] !== ',') fail("Expecting ',' delimiter");
        i += 1;
        space();
      }
    }
    if (c === '[') {
      i += 1;
      space();
      const a = [];
      if (s[i] === ']') {
        i += 1;
        return a;
      }
      for (;;) {
        a.push(value());
        space();
        if (s[i] === ']') {
          i += 1;
          return a;
        }
        if (s[i] !== ',') fail("Expecting ',' delimiter");
        i += 1;
        space();
      }
    }
    for (const [word, v] of [['null', null], ['true', true], ['false', false]]) {
      if (s.startsWith(word, i)) {
        i += word.length;
        return v;
      }
    }
    for (const [word, v] of [['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity]]) {
      if (s.startsWith(word, i)) {
        i += word.length;
        return P.py_float(v);
      }
    }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(s);
    if (!m) fail('Expecting value');
    i += m[0].length;
    return m[1] !== undefined || m[2] !== undefined ? P.py_float(Number(m[0])) : Number(m[0]);
  };
  space();
  const got = value();
  space();
  if (i !== n) fail('Extra data');
  return got;
}
/* json.load() of the file at `file`, opened with encoding="utf-8". */
const load_file = (file) => loads(read_text(file));

/* os.listdir(folder): the names in the order the system lists them. */
function listdir(folder) {
  const dir = fs.opendirSync(folder);
  const out = [];
  try {
    for (let e = dir.readSync(); e; e = dir.readSync()) out.push(e.name);
  } finally {
    dir.closeSync();
  }
  return out;
}

/* readline() on the file open as `fd`, as Python's text files read it with encoding="utf-8": 8192 bytes at a time, as
   they are needed, each line ending in "\n", with "\r\n" and "\r" read as "\n"; '' at the end. A chunk that is not
   UTF-8 raises UnicodeDecodeError when it is read. */
function line_reader(fd) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const chunk = Buffer.alloc(8192);
  let text = '';
  let cr = false;
  let eof = false;
  const more = () => {
    const got = fs.readSync(fd, chunk, 0, chunk.length, null);
    eof = got === 0;
    let s;
    try {
      s = decoder.decode(chunk.subarray(0, got), { stream: !eof });
    } catch (_) {
      throw new UnicodeDecodeError("'utf-8' codec can't decode the bytes read");
    }
    if (cr) {
      s = `\r${s}`;
      cr = false;
    }
    if (!eof && s.endsWith('\r')) {
      s = s.slice(0, -1);
      cr = true;
    }
    text += s.replace(/\r\n?/g, '\n');
  };
  return () => {
    for (;;) {
      const at = text.indexOf('\n');
      if (at >= 0) {
        const line = text.slice(0, at + 1);
        text = text.slice(at + 1);
        return line;
      }
      if (eof) {
        const line = text;
        text = '';
        return line;
      }
      more();
    }
  };
}

/**
 * The values of the parameters `names` that follow a function's required ones: the arguments `given` in order, and an
 * options object given last for those passed by name (pycompat's rule for keyword arguments), else `defaults`. A last
 * argument is that object when it is a non-empty object whose keys are all among `names`.
 */
function args_of(given, names, defaults) {
  const out = { ...defaults };
  let list = given;
  const last = list[list.length - 1];
  const named = is_dict(last) && Object.keys(last).length > 0 && Object.keys(last).every((k) => names.includes(k)) ? last : null;
  if (named) list = list.slice(0, -1);
  list.forEach((v, i) => { if (i < names.length && v !== undefined) out[names[i]] = v; });
  if (named) for (const k of Object.keys(named)) if (named[k] !== undefined) out[k] = named[k];
  return out;
}

/* The steward ids of `table`, a steward_table.Table, in its order. */
function steward_ids(table) {
  if (table instanceof Map) return [...table.keys()];
  return Object.keys(table || {}).filter((k) => !['leads', 'tickets', 'version'].includes(k));
}
/* The `template` with each %s and %d filled from `values` in turn. */
function fmt(template, ...values) {
  let at = 0;
  return template.replace(/%[sd]/g, () => String(values[at++]));
}
/* sorted() of strings. */
const sorted_strings = (list) => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/* ── The supervisor's list ── */

/* os.path.expanduser("~"): HOME as it is set, without a trailing "/", else the account's home; "/" for an empty one.
   Unlike pycompat's home(), Windows' is os.homedir(). */
function home() {
  if (process.platform === 'win32' || process.env.HOME === undefined) return os.homedir();
  return process.env.HOME.replace(/\/+$/, '') || '/';
}

function claude_dir() {
  return process.env.CLAUDE_CONFIG_DIR || join(home(), '.claude');
}

/* The names in Claude Code's sessions folder that are records of a process, <pid>.json; null when it cannot be listed. */
function session_records() {
  try {
    return listdir(join(claude_dir(), 'sessions')).filter((n) => n.endsWith('.json') && isdigit(n.slice(0, -5)));
  } catch (e) {
    if (os_error(e)) return null;
    throw e;
  }
}

/* isinstance(v, (int, float)) and not isinstance(v, bool) for a value read from JSON. */
const is_number = (v) => typeof v === 'number' || isPyFloat(v);

/**
 * states(times=null): session id -> state word, from the records of running claude processes. A record another machine
 * sharing this home folder wrote (its pidDomain) names a pid that cannot be checked here, so it counts as running, in
 * the state it gives. `times`, when given, gets for each session id the latest time a record says its state last
 * changed (statusUpdatedAt, else updatedAt): when a process that is idle now last worked.
 */
function states(...rest) {
  const { times } = args_of(rest, ['times'], { times: null });
  const out = {};
  const folder = join(claude_dir(), 'sessions');
  const names = session_records();
  if (names === null) return out;
  for (const name of names) {
    let rec;
    try {
      rec = load_file(join(folder, name));
    } catch (e) {
      if (os_error(e) || value_error(e)) continue;
      throw e;
    }
    const sid = is_dict(rec) ? py_str(or(get(rec, 'sessionId'), '')).toLowerCase() : '';
    const pid = is_dict(rec) ? get(rec, 'pid') : null;
    if (!P.match(C.SESSION_NAME, sid) || !is_int(pid)
      || !(proc_alive.claude_record_elsewhere(get(rec, 'pidDomain')) || proc_alive.alive(pid))) continue;
    const word = lookup(STATE_WORDS, get(rec, 'status'), 'running');
    // A conversation held by two processes reads as the busier of them.
    const had = get(out, sid);
    if (had === null || had === 'idle') out[sid] = word;
    if (times !== null && times !== undefined) {
      let at = get(rec, 'statusUpdatedAt');
      if (!is_number(at)) at = get(rec, 'updatedAt');
      if (is_number(at) && numeric(at) > numeric(get(times, sid, 0))) times[sid] = at;
    }
  }
  return out;
}

/**
 * Session ids with background work running, from the set a window wrote; empty when no running window wrote one. A
 * set kept with the pid domain of another machine (its "domain") is not checked here.
 */
function background(directory) {
  let d;
  try {
    d = load_file(join(directory, WORKING_FILE));
  } catch (e) {
    if (os_error(e) || value_error(e)) return new Set();
    throw e;
  }
  if (!is_dict(d) || !is_int(get(d, 'pid')) || (proc_alive.here(get(d, 'domain')) && !proc_alive.alive(d.pid))) return new Set();
  return new Set(C.listed(get(d, 'sessions')).filter((s) => typeof s === 'string' && P.match(C.SESSION_NAME, s)).map((s) => s.toLowerCase()));
}

/* [titles of rows in progress, questions waiting on the user] from the plan at `file`. */
function plan_summary(file) {
  let plan;
  try {
    plan = load_file(file);
  } catch (e) {
    if (os_error(e) || value_error(e)) return [[], 0];
    throw e;
  }
  const doing = [];
  let questions = 0;
  const walk = (nodes) => {
    for (const n of C.listed(nodes)) {
      if (!is_dict(n)) continue;
      if (get(n, 'state') === 'doing' && doing.length < MAX_DOING) doing.push(cut(py_str(or(get(n, 'title'), '')), TITLE_CHARS));
      if (get(n, 'waitingOn') === 'user' && ['waiting', 'discussing'].includes(get(n, 'state'))) questions += 1;
      walk(C.children(n));
    }
  };
  walk(is_dict(plan) ? get(plan, 'nodes') : null);
  return [doing, questions];
}

/* [keys, names, plan paths] of what this conversation manages. */
function managed_by(table, sid) {
  const entry = get(table, sid);
  if (!py_truthy(entry)) return [[], {}, {}];
  return [item(entry, 'manages'), item(entry, 'names'), item(entry, 'paths')];
}

/**
 * plan_of(m, directory, paths=null, claude=null): the plan file of conversation `m`: where the table recorded it, else,
 * for a Claude Code conversation, in `claude` (`directory` when not given); "" for another agent's conversation with
 * none recorded.
 */
function plan_of(m, directory, ...rest) {
  const { paths, claude } = args_of(rest, ['paths', 'claude'], { paths: null, claude: null });
  return or(get(or(paths, {}), m), steward_table.is_other(m) ? '' : join(or(claude, directory), `${m}.json`));
}

/* The folders of Claude Code's projects folder, where its transcripts are, in the order the system lists them; none when
   it cannot be listed. */
function project_dirs() {
  try {
    return listdir(join(claude_dir(), 'projects'));
  } catch (e) {
    if (os_error(e)) return [];
    throw e;
  }
}

/* A line of a transcript as a record, or null; the record's time in milliseconds, 0 when it has none that parses (to
   the second, by plan_common.epoch()); and whether it is a message, of the user or of Claude and not a sidechain's or a
   meta one: as Agent Tower's session list reads them (src/engines/claude/sessions.js parse, timeOf and isMessage). */
function transcript_record(line) {
  if (!line || line[0] !== '{') return null;
  try {
    return JSON.parse(line);
  } catch (_) {
    return null;
  }
}
const record_time = (r) => {
  const at = r && r.timestamp ? C.epoch(r.timestamp) : null;
  return at !== null && at > 0 ? at * 1000 : 0;
};
const is_message = (r) => !!r && (r.type === 'user' || r.type === 'assistant') && r.isSidechain !== true && !r.isMeta;

/* The time of the last message with a time in `lines` of a transcript, the newest last; 0 when there is none. */
function last_message(lines) {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const l = lines[i];
    if (!l || !(l.includes('"type":"user"') || l.includes('"type":"assistant"'))) continue;
    const r = transcript_record(l);
    if (is_message(r) && record_time(r)) return record_time(r);
  }
  return 0;
}

/**
 * folder_projects(folders, dirs): those of `dirs` (project_dirs()) in which Claude Code keeps the transcripts of a
 * conversation run in one of `folders` or in a worktree it made in one, as src/engines/claude/sessions.js
 * folderProjects() finds them: the one named after the folder, or after its real path, with each character but a letter
 * or a digit made a dash, and those whose names start with that name and WORKTREES_NAME. A name past PROJECT_NAME_MAX
 * is cut there and followed by a hash, so for such a folder each one whose name starts with the cut name and a dash is
 * taken. Where file names have no case (Windows and macOS), case does not count.
 */
function folder_projects(folders, dirs) {
  const fold = process.platform === 'win32' || process.platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
  const names = new Set();
  for (const f of folders) {
    if (typeof f !== 'string' || !f) continue;
    let real = f;
    try {
      real = fs.realpathSync(f);
    } catch (e) {
      if (!os_error(e)) throw e;
    }
    for (const form of [f, real]) {
      const name = fold(form.replace(/[^a-zA-Z0-9]/g, '-'));
      if (name && !/^-+$/.test(name)) names.add(name);
    }
  }
  if (!names.size) return [];
  const takes = (n, name) => (name.length > PROJECT_NAME_MAX ? n.startsWith(`${name.slice(0, PROJECT_NAME_MAX)}-`)
    : n === name || n.startsWith(name + WORKTREES_NAME));
  return dirs.filter((d) => {
    const n = fold(d);
    for (const name of names) if (takes(n, name)) return true;
    return false;
  });
}

/* Session id -> the folders the records of claude processes give for it (their cwd). */
function session_folders() {
  const out = new Map();
  const folder = join(claude_dir(), 'sessions');
  for (const name of session_records() || []) {
    let rec;
    try {
      rec = load_file(join(folder, name));
    } catch (e) {
      if (os_error(e) || value_error(e)) continue;
      throw e;
    }
    if (!is_dict(rec) || typeof get(rec, 'cwd') !== 'string') continue;
    const sid = py_str(or(get(rec, 'sessionId'), '')).toLowerCase();
    out.set(sid, (out.get(sid) || []).concat([rec.cwd]));
  }
  return out;
}

/**
 * message_at(sid, dirs, after, first=null): when Claude Code conversation `sid` last had a message, from its
 * transcripts in `dirs` (project_dirs()), as Agent Tower's session list gives a transcript's lastActiveAt, which
 * src/supervisors/service.js isActive() goes by once no process runs it (src/engines/claude/sessions.js readFacts): the
 * time of the last message in the last TAIL_BYTES of the transcript, or of LONG_TAIL_BYTES when those hold none; when
 * neither does, that of its first record with a time, if its first HEAD_BYTES hold a message; 0 for none. A transcript
 * written before `after` is not read, since none of its messages can be newer. Of a transcript in more than one of the
 * folders read, the latest counts. Only `first` (the folders folder_projects() gives for the folders it may run in) is
 * read when one of them holds a transcript of it.
 */
function message_at(sid, dirs, after, ...rest) {
  const { first } = args_of(rest, ['first'], { first: null });
  return message_where(sid, dirs, after, first)[0];
}

/* [message_at(sid, dirs, after, first), the folder that held the transcript it read the time from, or one that held a
   transcript of `sid` when none was read, "" when none held one]. */
function message_where(sid, dirs, after, first) {
  if (first && first.length) {
    const found = message_in(sid, first, after);
    if (found[1]) return found;
  }
  return message_in(sid, dirs, after);
}

/* message_where() for the folders of `dirs` alone. */
function message_in(sid, dirs, after) {
  const projects = join(claude_dir(), 'projects');
  let best = 0;
  let held = '';
  for (const d of dirs) {
    let fd = null;
    try {
      fd = fs.openSync(join(projects, d, `${sid}.jsonl`), 'r');
      const st = fs.fstatSync(fd);
      if (!st.isFile()) continue;
      if (!held) held = d;
      if (st.mtimeMs < after) continue;
      const read = (at, len) => {
        const b = Buffer.alloc(len);
        return b.toString('utf8', 0, fs.readSync(fd, b, 0, len, at));
      };
      const tail = (len) => {
        const lines = read(st.size - len, len).split('\n');
        if (len < st.size) lines.shift();
        return lines;
      };
      let at = last_message(tail(Math.min(st.size, TAIL_BYTES)));
      if (!at && TAIL_BYTES < st.size) at = last_message(tail(Math.min(st.size, LONG_TAIL_BYTES)));
      if (!at) {
        const head = read(0, Math.min(st.size, HEAD_BYTES)).split('\n');
        if (HEAD_BYTES < st.size) head.pop();
        const records = head.map(transcript_record);
        if (records.some(is_message)) at = record_time(records.find(record_time));
      }
      if (at > best) {
        best = at;
        held = d;
      }
    } catch (e) {
      if (!os_error(e)) throw e;
    } finally {
      if (fd !== null) fs.closeSync(fd);
    }
  }
  return [best, held];
}

/**
 * active_of(table, sid, ids, now, directory, paths=null, claude=null, found=null, times=null): the conversations of
 * `ids`, on steward `sid`'s list, that are active, in the order of `ids`, as Agent Tower's src/supervisors/service.js
 * isActive() has it, from what this hook can see: one is active while a window shows it or its agent goes on in the
 * conversation host, while it is at work, waiting for the user or running background work, while its plan asks the
 * user a question, for ACTIVE_MS after it joined the list, and for ACTIVE_MS after its last activity; and, beyond what
 * isActive() looks at, while a scheduled task it asked for waits for the user's approval. That is, for a
 * Claude Code conversation, the last change of state of its running process (`times`, from states()) or, later, the
 * last message in its transcript (message_at()), and for another agent's, the latest a window's attention file gives.
 * `now` maps a key to its words (states(), and agent_states.words() for another agent's), `found` is
 * agent_states.read(). A transcript is looked for first in the one project folder `where` gives and in those named
 * after the folders a claude process of the conversation runs in and those an open window has, and in every project
 * folder only when none of those holds one. `where` maps a session id to the project folder that last held its
 * transcript, and is kept up to date.
 */
function active_of(table, sid, ids, now, directory, ...rest) {
  const given = args_of(rest, ['paths', 'claude', 'found', 'times', 'where'], { paths: null, claude: null, found: null, times: null, where: null });
  const found = or(given.found, {});
  const times = or(given.times, {});
  const since = or(get(or(get(table, sid), {}), 'since'), {});
  const clock = Date.now();
  const windows = steward_table.open_windows(directory);
  const hosted = agent_states.hosted();
  const listed = ids.some((m) => steward_table.is_other(m)) ? agent_states.windows_of() : {};
  const running = background(directory);
  const waiting = agent_states.approvals_waiting();
  const where = given.where;
  let dirs = null;
  let names = null;
  let cwds = null;
  let shown_in = null;
  const out = [];
  for (const m of ids) {
    const other = steward_table.is_other(m);
    const seen = or(get(listed, m), {});
    const last = other ? get(seen, 'lastActiveAt', 0) : get(times, m, 0);
    if (clock - numeric(or(get(since, m), 0)) < ACTIVE_MS || contains(hosted, m) || clock - numeric(last) < ACTIVE_MS || get(waiting, m, 0) > 0) out.push(m);
    else if (other ? get(seen, 'here') === true : steward_table.shown(windows, m)) out.push(m);
    else if (other ? BUSY_ACTIVITIES.includes(get(or(get(found, m), {}), 'activity')) : BUSY_WORDS.includes(get(now, m)) || running.has(m)) out.push(m);
    else {
      const plan = plan_of(m, directory, given.paths, given.claude);
      if (py_truthy(plan) && plan_summary(plan)[1]) out.push(m);
      else if (!other) {
        if (dirs === null) {
          dirs = project_dirs();
          names = new Set(dirs);
          cwds = session_folders();
          shown_in = folder_projects(windows.flatMap((w) => C.listed(get(w, 'folders'))), dirs);
        }
        const kept = is_dict(where) && P.match(C.SESSION_NAME, m) ? get(where, m) : null;
        const first = [...new Set((typeof kept === 'string' && names.has(kept) ? [kept] : [])
          .concat(folder_projects(cwds.get(m) || [], dirs), shown_in))];
        const [at, held] = message_where(m, dirs, clock - ACTIVE_MS, first);
        if (is_dict(where) && P.match(C.SESSION_NAME, m)) {
          if (held) where[m] = held;
          else delete where[m];
        }
        if (clock - at < ACTIVE_MS) out.push(m);
      }
    }
  }
  return out;
}

/* unlisted(more, idle, see=''): the sentence that counts what the list leaves out: `more` active conversations past
   MAX_LISTED and `idle` inactive ones, ending with `see`, how to see the whole list; "" when there are none. */
function unlisted(more, idle, ...rest) {
  const { see } = args_of(rest, ['see'], { see: '' });
  const n = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  const tail = see ? `; ${see}.` : '.';
  if (more && idle) return `${n(more, 'more active conversation')} and ${n(idle, 'inactive one')} (${INACTIVE}) on your list are not listed${tail}`;
  if (more) return `${n(more, 'more active conversation')} on your list ${more === 1 ? 'is' : 'are'} not listed${tail}`;
  if (idle) return `${n(idle, 'other conversation')} on your list ${idle === 1 ? 'is' : 'are'} inactive (${INACTIVE}) and ${idle === 1 ? 'is' : 'are'} not listed${tail}`;
  return '';
}

/* How supervisor `sid` sees its whole list (unlisted()). */
function see_all(sid) {
  return steward_table.uses_tools(sid) ? SEE_ALL_TOOLS : fmt(SEE_ALL, path.basename(RELAY));
}

/**
 * Whether steward `lead` is open now: a VS Code window shows it, by Agent Tower's window entries for a Claude Code
 * conversation and by its attention files for another agent's, or its agent goes on in Agent Tower's conversation
 * host with no window showing it.
 */
function lead_open(directory, lead) {
  if (steward_table.is_other(lead)) return agent_states.open_now(lead);
  return steward_table.shown(steward_table.open_windows(directory), lead) || agent_states.in_host(lead);
}

// The characters PowerShell takes as a single quote; inside single quotes each is written twice (the Antigravity
// plugin's plan_agent.POWERSHELL_SINGLE).
const POWERSHELL_SINGLE = new RegExp("(['\u2018\u2019\u201a\u201b])");
const POWERSHELL_SINGLES = new RegExp(POWERSHELL_SINGLE.source, 'g');

/**
 * The handoff command line, each word that needs it quoted as shlex.quote() quotes it. For `powershell`, such a word is
 * in single quotes as PowerShell reads them, each single quote in it written twice, and & and a space go in front of a
 * quoted program (plan_common.launcher_quoted()), as the Antigravity plugin's windows_line() writes a line for
 * PowerShell.
 */
function handoff_command(...rest) {
  const { powershell } = args_of(rest, ['powershell'], { powershell: false });
  const words = [...C.launcher(), RELAY, '--handoff'];
  if (!py_truthy(powershell)) return words.map((w) => P.shlex_quote(w)).join(' ');
  const quoted = words.map((w) => (P.shlex_quote(w) === w ? w : `'${w.replace(POWERSHELL_SINGLES, '$1$1')}'`));
  return (C.launcher_quoted() ? '& ' : '') + quoted.join(' ');
}

/* The whole note for managed conversation `sid` about its lead: watched(lead, table, open_now=true, sid=''). */
function watched(lead, table, ...rest) {
  const { open_now, sid } = args_of(rest, ['open_now', 'sid'], { open_now: true, sid: '' });
  const scripted = !steward_table.uses_tools(sid);
  // An Antigravity conversation's run_command uses Windows PowerShell on Windows, which has no here-documents
  // (chat/src/host/shell-calls.js shellDialect()); its skills pipe a single-quoted here-string in there instead, with
  // $OutputEncoding set to UTF-8 first, since Windows PowerShell 5.1 pipes text to programs as ASCII by default.
  const powershell = process.platform === 'win32' && (steward_table.parse(sid) || [''])[0] === 'antigravity';
  const piped = powershell ? 'a single-quoted here-string piped into it (set $OutputEncoding = [Text.UTF8Encoding]::new($false) first; '
    + "the closing '@ in column 1)" : 'a here-document';
  const where = scripted && !steward_table.uses_tools(lead)
    ? `run ${handoff_command(powershell)} with ${piped} holding the user's words, where it should go (a session id, or a folder for a `
      + 'new conversation) and why; it goes to your lead supervisor. Say in one sentence what it answered.'
    : 'say in your reply where it seems to belong, so the user decides.';
  const questions = py_truthy(open_now)
    ? `Put questions for the user in your plan as rows waiting on the user, where it sees them. ${HAND_BACK}`
    : 'It is not open in a VS Code window now, so put questions for the user in your plan as rows waiting on the '
      + 'user for now.';
  return `Your lead supervisor is ${steward_table.name_of(table, lead)}. It watches this conversation for the user through Agent Tower: `
    + 'it reads your work plan and latest reply, and speaks for the user by sending messages here, which come as the user\'s own. Each '
    + `such message starts with the line ${steward_table.is_other(lead) ? FIRST_LINE_KEY : FIRST_LINE}. ${DECISIONS} ${questions} `
    + 'If a message plainly belongs elsewhere (meant for another conversation, unrelated to the work here, or better done by '
    + `another one), do not start background work for it here: ${where}`;
}

/* The one-line note for a conversation that has already had the whole note: still_led(lead, table, open_now=true).
   While the lead is open it repeats HAND_BACK, so that a conversation the whole note reached on another turn, or whose
   context no longer holds it, still hands its work back. */
function still_led(lead, table, ...rest) {
  const { open_now } = args_of(rest, ['open_now'], { open_now: true });
  return `Your lead supervisor is still ${steward_table.name_of(table, lead)}${py_truthy(open_now)
    ? '' : '; it is not open in a VS Code window now, so put questions for the user in your plan'}. ${DECISIONS}${py_truthy(open_now)
    ? ` ${HAND_BACK}` : ''}`;
}

function told_file(directory, sid) {
  return steward_table.kept_path(join(directory, TOLD_DIR), sid, '.json');
}

function tell_key(tell) {
  return `${py_str(item(tell, 'at'))}:${sha1(item(tell, 'text')).slice(0, 8)}`;
}

/**
 * What managed conversation `sid` is told this turn about its lead, or "": managed_note(directory, sid, table,
 * compacted, record=true). The told file in TOLD_DIR keeps a record of it, unless `record` is false.
 */
function managed_note(directory, sid, table, compacted, ...rest) {
  const { record } = args_of(rest, ['record'], { record: true });
  const entry = or(steward_table.lead_entry(table, sid), {});
  const over = steward_table.stewards_of(table, sid);
  const tell = get(entry, 'tell');
  if (!py_truthy(over) && !py_truthy(tell)) return '';
  const file = told_file(directory, sid);
  let told;
  let first;
  try {
    told = load_file(file);
    told = is_dict(told) ? told : {};
    first = false;
  } catch (e) {
    if (!os_error(e) && !value_error(e)) throw e;
    told = {};
    first = true;
  }
  const lead = steward_table.lead_of(table, sid);
  const term = steward_table.term_of(table, sid);
  const title = or(get(or(get(table, lead), {}), 'title'), lead);
  // The record may name the lead with OpenCode's other id (source_ids).
  const was_lead = or(steward_table.steward_key(get(told, 'lead')), get(told, 'lead'));
  const changed = !first && (!py_eq(was_lead, lead) || !py_eq(get(told, 'term'), term));
  const lines = [];
  if (changed && py_truthy(lead) && py_truthy(get(told, 'lead')) && !py_eq(was_lead, lead)) {
    lines.push(`Your lead supervisor is now "${py_str(title)}" (was "${py_str(or(get(told, 'title'), told.lead))}").`);
  }
  let shown = get(told, 'tell', '');
  if (py_truthy(tell) && !py_eq(tell_key(tell), shown)) {
    lines.push(`${TOLD_NOTE}\n${item(tell, 'text')}`);
    shown = tell_key(tell);
  }
  if (py_truthy(over) && !py_truthy(lead)) lines.push(NO_LEAD);
  else if (py_truthy(over)) {
    const open_now = lead_open(directory, lead);
    lines.push(first || changed || !py_eq(get(told, 'compacted', ''), compacted)
      ? watched(lead, table, open_now, sid) : still_led(lead, table, open_now));
  }
  const kept = { lead, term, title: py_truthy(lead) ? title : '', tell: shown, compacted };
  if (py_truthy(record) && !py_eq(kept, told)) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
    } catch (e) {
      if (!os_error(e)) throw e;
    }
    C.write_quietly(file, P.json_dumps(kept, { ensure_ascii: false }));
  }
  return lines.join('\n');
}

/* key -> [role, how its line names it]: "lead", or "observer" and the steward that leads it. */
function roles_of(table, sid, ids) {
  const out = {};
  for (const m of ids) {
    const head = steward_table.lead_of(table, m);
    if (head === sid) out[m] = ['lead', 'lead'];
    else {
      const who = py_truthy(head) && py_truthy(get(get(table, head, {}), 'title')) ? `"${py_str(get(table, head).title)}"` : head;
      out[m] = ['observer', py_truthy(head) ? `observer (lead: ${py_str(who)})` : 'observer (no lead now)'];
    }
  }
  return out;
}

/* The model part of a conversation's line: `<label>[ <effort>]`. */
function model_words(rec) {
  const effort = py_split(item(rec, 'effort')).join(' ');
  return cut(C.model_name(item(rec, 'label'), item(rec, 'model')), TITLE_CHARS) + (effort ? ` ${effort}` : '');
}

/**
 * lines_of(ids, names, now, directory, paths=null, roles=null, joined=[], models=null, claude=null, idle=[]). `models`,
 * when given, gets each conversation's [model, effort, words]. `claude` is the folder of Claude Code's plans,
 * `directory` when not given. The line of a conversation in `idle` says it is inactive.
 */
function lines_of(ids, names, now, directory, ...rest) {
  const given = args_of(rest, ['paths', 'roles', 'joined', 'models', 'claude', 'idle'],
    { paths: null, roles: null, joined: [], models: null, claude: null, idle: [] });
  const { joined, models, claude, idle } = given;
  const lines = [];
  const running = background(directory);
  const waiting = agent_states.approvals_waiting();
  const paths = or(given.paths, {});
  const roles = or(given.roles, {});
  for (const m of ids) {
    const name = cut(py_str(or(get(names, m), m)), TITLE_CHARS);
    const other = steward_table.is_other(m);
    const plan = plan_of(m, directory, paths, claude);
    const [doing, questions] = py_truthy(plan) ? plan_summary(plan) : [[], 0];
    const rec = py_truthy(plan) ? C.read_model(plan) : null;
    const parts = (contains(roles, m) ? [roles[m][1]] : []).concat([get(now, m, STOPPED)]);
    if (other && !py_truthy(plan)) parts.push('where its plan is was not recorded');
    if (running.has(m)) parts.push('background work running');
    if (doing.length) parts.push(`doing: ${doing.join(' / ')}`);
    if (questions) parts.push(`${questions} question${questions === 1 ? '' : 's'} for the user`);
    const tasks = get(waiting, m, 0);
    if (tasks) parts.push(fmt(APPROVALS, tasks, tasks === 1 ? '' : 's'));
    if (contains(joined, m)) parts.push(JOINED);
    if (contains(idle, m)) parts.push(IDLE_PART);
    const where = other ? `${m}, ${steward_table.label_of(m)}` : m;
    const said = py_truthy(rec) ? model_words(rec) : '';
    if (py_truthy(rec) && models !== null && models !== undefined) models[m] = [rec.model, rec.effort, said];
    lines.push(`- "${name}" (${where}): ${parts.join('; ')}${said ? ` \u00b7 model ${said}` : ''}`);
  }
  return lines;
}

/**
 * The folder conversation `sid` runs in: for a Claude Code conversation, from the record of a running claude process,
 * else from the first lines of its transcript; for another agent's, from a live window's attention file, else from the
 * conversation host's state file (agent_states.folder_of()); "" when none of them says.
 */
function folder_of(sid) {
  if (steward_table.is_other(sid)) return agent_states.folder_of(sid);
  const folder = join(claude_dir(), 'sessions');
  for (const name of session_records() || []) {
    let rec;
    try {
      rec = load_file(join(folder, name));
    } catch (e) {
      if (os_error(e) || value_error(e)) continue;
      throw e;
    }
    if (is_dict(rec) && py_str(or(get(rec, 'sessionId'), '')).toLowerCase() === sid && typeof get(rec, 'cwd') === 'string') return rec.cwd;
  }
  const projects = join(claude_dir(), 'projects');
  let dirs;
  try {
    dirs = listdir(projects);
  } catch (e) {
    if (os_error(e)) return '';
    throw e;
  }
  for (const d of dirs) {
    let fd = null;
    try {
      fd = fs.openSync(join(projects, d, `${sid}.jsonl`), 'r');
      const readline = line_reader(fd);
      for (let i = 0; i < 50; i += 1) {
        const line = readline();
        if (!line) break;
        let rec;
        try {
          rec = loads(line);
        } catch (e) {
          if (value_error(e)) continue;
          throw e;
        }
        if (is_dict(rec) && typeof get(rec, 'cwd') === 'string') return rec.cwd;
      }
    } catch (e) {
      if (!os_error(e)) throw e;
    } finally {
      if (fd !== null) fs.closeSync(fd);
    }
  }
  return '';
}

/**
 * The plan folder another agent's plugin keeps its conversations' plans in when nothing tells it another, as Agent
 * Tower's src/engines/registry.js names Codex's and Antigravity's (ownSource) and the OpenCode plugin's plan_agent
 * FALLBACK names OpenCode's; "" for any other source.
 */
function default_plans(source) {
  if (source === 'codex') return join(process.env.CODEX_HOME || join(home(), '.codex'), 'plugins', 'data', claude_data.NAME);
  if (source === 'antigravity') return join(home(), '.gemini', 'plugins', 'data', claude_data.NAME);
  if (source_ids.OPENCODE_IDS.includes(source)) return join(process.env.AGENT_TOWER_CHAT_HOME || join(home(), '.agent-tower-chat'), 'plans');
  return '';
}

/**
 * supervisor_plan(table, key, own=null, claude=null): the plan file of supervisor `key`. A Claude Code supervisor's is in
 * `claude`, the folder of Claude Code's plans. The table records no plan for a supervisor, only for the conversations on
 * the lists, so another agent's is looked for, by its session id, in `own` when it is this agent's (`own` being this
 * agent's plan folder), in each folder the table records a plan of one of that agent's conversations in, and in that
 * agent's default_plans(); "" when none of them has it.
 */
function supervisor_plan(table, key, ...rest) {
  const { own: mine, claude } = args_of(rest, ['own', 'claude'], { own: null, claude: null });
  const p = steward_table.parse(key);
  if (!p) return '';
  if (!steward_table.is_other(key)) return join(or(claude, steward_table.claude_plans()), `${p[1]}.json`);
  const places = [];
  if (py_truthy(mine) && p[0] === A.SOURCE_ID) places.push(mine);
  for (const s of steward_ids(table)) {
    for (const [k, file] of items(or(get(get(table, s), 'paths'), {}))) {
      if ((steward_table.parse(k) || [''])[0] === p[0] && typeof file === 'string') places.push(path.dirname(file));
    }
  }
  places.push(default_plans(p[0]));
  for (const dir of new Set(places.filter((d) => d))) {
    const file = join(dir, `${p[1]}.json`);
    try {
      if (fs.statSync(file).isFile()) return file;
    } catch (e) {
      if (!os_error(e)) throw e;
    }
  }
  return '';
}

/* summary_of(directory, key, plan=null): the summary ("brief") from supervisor `key`'s plan: `plan` when given, else, for
   a Claude Code supervisor, its plan in `directory`; "" for none. */
function summary_of(directory, key, ...rest) {
  const { plan: given } = args_of(rest, ['plan'], { plan: null });
  const file = py_truthy(given) ? given : steward_table.is_other(key) ? '' : join(directory, `${key}.json`);
  if (!file) return '';
  let plan;
  try {
    plan = load_file(file);
  } catch (e) {
    if (os_error(e) || value_error(e)) return '';
    throw e;
  }
  const brief = is_dict(plan) ? get(plan, 'brief') : null;
  const summary = is_dict(brief) ? get(brief, 'summary') : null;
  return typeof summary === 'string' ? cut(py_split(summary).join(' '), MAX_SUMMARY) : '';
}

/**
 * route_note(table, sid, ids, roles, names, directory, routed, claude=null, own=null) -> [text, keys]: each other
 * supervisor comes with its folder and its plan's summary, its plan found by supervisor_plan(), `own` being this
 * agent's plan folder. turn_text records the keys this returns, so each conversation is named once.
 */
function route_note(table, sid, ids, roles, names, directory, routed, ...rest) {
  const { claude, own: mine } = args_of(rest, ['claude', 'own'], { claude: null, own: null });
  const fresh = steward_table.by_new(table, sid).filter((m) => contains(ids, m) && get(roles, m, [''])[0] === 'lead' && !contains(routed, m));
  if (!fresh.length) return ['', []];
  const joined = [];
  for (const m of fresh) {
    const where = folder_of(m);
    const label = !steward_table.is_other(m) ? m : `${m}, ${steward_table.label_of(m)}`;
    joined.push(`"${cut(py_str(or(get(names, m), m)), TITLE_CHARS)}" (${label}${where ? `, in ${where}` : ''})`);
  }
  let text = fmt(ROUTE_NEW, joined.join('; '));
  const others = steward_ids(table).filter((s) => s !== sid);
  if (!others.length) return [`${text} ${NO_OTHERS}`, fresh];
  for (const s of others) {
    const where = folder_of(s);
    text += `\n- "${cut(py_str(or(get(get(table, s), 'title'), s)), TITLE_CHARS)}" (${s}${where ? `, in ${where}` : ''}): `
      + `${or(summary_of(or(claude, directory), s, supervisor_plan(table, s, mine, or(claude, directory))), NO_SUMMARY)}`;
  }
  return [text, fresh];
}

/* The .md files in the references/ folder beside skill file `file`, sorted, as [name, path]; none when it has none. */
function skill_references(file) {
  const dir = join(path.dirname(file), 'references');
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (e) {
    if (os_error(e)) return [];
    throw e;
  }
  return sorted_strings(names.filter((n) => n.endsWith('.md'))).map((n) => [n, join(dir, n)]);
}

/* skill_file(paths=null): the first of `paths` (SKILLS by default) that can be read, or "". */
function skill_file(...rest) {
  const { paths } = args_of(rest, ['paths'], { paths: null });
  for (const file of paths === null || paths === undefined ? SKILLS : paths) {
    try {
      fs.accessSync(file, fs.constants.R_OK);
      return file;
    } catch (e) {
      if (!os_error(e)) throw e;
    }
  }
  return '';
}

/* skill_version(paths=null): a short hash of the first of `paths` (SKILLS by default) that can be read, or "": of its
   bytes, and when a references/ folder beside it holds .md files, of each one's name and bytes after them, so that a
   change only there counts as a change of the skill. */
function skill_version(...rest) {
  const { paths } = args_of(rest, ['paths'], { paths: null });
  for (const file of paths === null || paths === undefined ? SKILLS : paths) {
    let data;
    try {
      data = fs.readFileSync(file);
    } catch (e) {
      if (os_error(e)) continue;
      throw e;
    }
    const h = crypto.createHash('sha1').update(data);
    for (const [name, f] of skill_references(file)) {
      let more;
      try {
        more = fs.readFileSync(f);
      } catch (e) {
        if (os_error(e)) continue;
        throw e;
      }
      h.update(`\0${name}\0`).update(more);
    }
    return h.digest('hex').slice(0, 8);
  }
  return '';
}

/* What a skill-changed line tells the supervisor to read: the skill file's path, and with a references/ folder beside
   it, that folder's files it read too. */
function skill_where(file) {
  return skill_references(file).length ? fmt(SKILL_WITH_REFERENCES, file, join(path.dirname(file), 'references')) : file;
}

/* The first sentences for a supervisor: lead(ids, roles=null, tools=false), `tools` for one that asks with the
   supervise_* tools. */
function lead(ids, ...rest) {
  const given = args_of(rest, ['roles', 'tools'], { roles: null, tools: false });
  const roles = or(given.roles, {});
  const others = ids.filter((m) => steward_table.is_other(m)).map((m) => steward_table.label_of(m));
  const observed = ids.filter((m) => get(roles, m, ['lead'])[0] === 'observer').length;
  let split;
  if (!observed) split = '';
  else if (observed < ids.length) split = ` You lead ${ids.length - observed} of them and observe ${observed}.`;
  else split = ` You observe ${observed === 1 ? 'it' : 'all of them'}.`;
  const after = ` ${py_truthy(given.tools) ? RELAYED_ELSEWHERE : RELAYED}${observed ? ` ${OBSERVED}` : ''}`;
  if (!others.length) {
    return `You are the supervisor of ${ids.length} Claude Code conversation${ids.length === 1 ? '' : 's'} the user picked for you in the `
      + `Supervisor panel; follow the supervisor skill.${split}${after}`;
  }
  const counts = ids.length > others.length ? [`${ids.length - others.length} Claude Code`] : [];
  for (const label of sorted_strings(new Set(others))) counts.push(`${others.filter((x) => x === label).length} ${label}`);
  return `You are the supervisor of ${ids.length} conversation${ids.length === 1 ? '' : 's'} the user picked for you in the Supervisor panel `
    + `(${counts.join(', ')}); follow the supervisor skill.${split}${after}`;
}

/**
 * block(ids, names, now, seen, lines, roles=null, was=null, table=null, elsewhere=false, models=null,
 * seen_models=null, tools=false): `elsewhere` for a supervisor that is not a Claude Code conversation, `tools` for one
 * that asks with the supervise_* tools.
 */
function block(ids, names, now, seen, lines, ...rest) {
  const given = args_of(rest, ['roles', 'was', 'table', 'elsewhere', 'models', 'seen_models', 'tools'],
    { roles: null, was: null, table: null, elsewhere: false, models: null, seen_models: null, tools: false });
  const { table, elsewhere, tools } = given;
  const roles = or(given.roles, {});
  const was = or(given.was, {});
  const models = or(given.models, {});
  const seen_models = or(given.seen_models, {});
  const changed = [];
  for (const m of ids) {
    const name = cut(py_str(or(get(names, m), m)), TITLE_CHARS);
    const state = get(now, m, STOPPED);
    if (contains(seen, m) && !py_eq(get(seen, m), state)) changed.push(`"${name}": ${py_str(get(seen, m))} -> ${py_str(state)}`);
    const before = get(seen_models, m);
    const after = get(models, m);
    if (py_truthy(before) && py_truthy(after) && !py_eq(before.slice(0, 2), after.slice(0, 2))) {
      changed.push(`"${name}": model ${py_str(before[2])} -> ${py_str(after[2])}`);
    }
  }
  let text = `${lead(ids, roles, tools)} Where they stand now:\n${lines.join('\n')}`;
  const others = ids.some((m) => steward_table.is_other(m));
  if (py_truthy(tools)) text += `\n${BY_TOOLS}${others ? ` ${NO_PROMPT}` : ''}`;
  else if (others) {
    // OTHERS_HINT's "other agents" are agents other than Claude Code, which a supervisor of another agent would
    // read as agents other than its own.
    text += `\n${py_truthy(elsewhere) ? NO_PROMPT : OTHERS_HINT}`;
  }
  if (changed.length) text += `\nChanged since your previous turn: ${changed.join('; ')}.`;
  const moved = lead_changes(ids, names, roles, was, table);
  if (moved.length) text += `\nLead changes since your previous turn: ${moved.join('; ')}.`;
  return text;
}

/**
 * lead_changes(ids, names, roles, was, table=null): for each conversation of `ids` this supervisor led on its previous
 * turn and observes now (`was` to `roles`), or the other way round, the words that say so, whether or not the list
 * shows that conversation: a supervisor that loses a lead is told nowhere else.
 */
function lead_changes(ids, names, roles, was, ...rest) {
  const { table } = args_of(rest, ['table'], { table: null });
  const moved = [];
  for (const m of ids) {
    const name = cut(py_str(or(get(names, m), m)), TITLE_CHARS);
    if (get(was, m) === 'observer' && get(roles, m, [''])[0] === 'lead') moved.push(`you now lead "${name}"`);
    else if (get(was, m) === 'lead' && get(roles, m, [''])[0] === 'observer') {
      const now_lead = table !== null && table !== undefined ? steward_table.lead_of(table, m) : '';
      moved.push(`you no longer lead "${name}"${py_truthy(now_lead) ? ` (${steward_table.name_of(table, now_lead)} does)` : ''} and observe it now`);
    }
  }
  return moved;
}

/**
 * When conversation `sid` was last compacted, from the mark resume-work-plan leaves beside its plan; "" when there is
 * none: compacted_mark(directory, sid, table, own=null, claude=null).
 */
function compacted_mark(directory, sid, table, ...rest) {
  const { own: mine, claude } = args_of(rest, ['own', 'claude'], { own: null, claude: null });
  let plan = '';
  if (!steward_table.is_other(sid)) plan = join(or(claude, directory), `${sid}.json`);
  else if (py_truthy(mine) && steward_table.parse(sid)[0] === A.SOURCE_ID) plan = join(mine, `${steward_table.parse(sid)[1]}.json`);
  else {
    for (const s of steward_ids(table)) {
      const t = get(table, s);
      if (py_truthy(get(item(t, 'paths'), sid))) {
        plan = t.paths[sid];
        break;
      }
    }
  }
  if (!py_truthy(plan)) return '';
  let text;
  try {
    text = read_text(C.side_file(plan, C.COMPACTED_SUFFIX));
  } catch (e) {
    if (os_error(e)) return '';
    throw e;
  }
  return py_strip(text.replace(/\r\n?/g, '\n'));
}

/* ── What stopped the supervisor's conversations since its previous turn ── */

/* When the seen file `file` was last written, in milliseconds since the epoch, 0 when it is not there. A turn writes it
   only when what it keeps changed, so this is at or before the supervisor's previous turn. */
function seen_time(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch (_) {
    return 0;
  }
}

/* `ms` as "YYYY-MM-DD HH:MM UTC". */
function utc(ms) {
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/* " (<from> to <to>)", the versions of a move to a newer build, or "" when they are not known or are the same. */
function versions(rec) {
  const from = rec.from.version, to = rec.to.version;
  return from && to && from !== to ? ` (${from} to ${to})` : '';
}

/* `parts` as one phrase: "a", "a and b", "a, b and c". */
function and_list(parts) {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/*
 * The host's move to a newer build that stopped what the earlier build ran (agent_states.stopped_earlier()), as
 * [record, news]: `record` that move or null, kept in the seen file (`stopSeen`, its time), and `news` the same when it
 * came after the supervisor's previous turn, `prev` (seen_time()), and the seen file does not have it yet, else null.
 * With no previous turn there is no news.
 */
function stop_news(last, prev) {
  const rec = agent_states.stopped_earlier();
  if (!rec || !(rec.at < 8.64e15)) return [null, null];
  return [rec, prev > 0 && rec.at > prev && get(last, 'stopSeen') !== rec.at ? rec : null];
}

/*
 * When this machine restarted, if that was after the supervisor's previous turn, `prev` (seen_time()), and the seen file
 * (`bootSeen`) does not have that boot yet; 0 otherwise, and with no previous turn. Not while a host that started before
 * that boot time still runs: then the clock was set, and the machine did not restart.
 */
function restart_news(last, prev) {
  const boot = agent_states.boot_at();
  if (!(boot > 0) || !(prev > 0) || !(boot > prev + BOOT_SLACK_MS) || boot > Date.now()) return 0;
  const kept = get(last, 'bootSeen');
  if (typeof kept === 'number' && Math.abs(kept - boot) <= BOOT_SLACK_MS) return 0;
  const started = agent_states.host_started();
  return started > 0 && started < boot - BOOT_SLACK_MS ? 0 : boot;
}

/* The line that starts the list of supervisor `sid` after move `rec` (stop_news()), or "" when it stopped none of the
   conversations of `ids` and not the supervisor itself: the ones on the list named as the list names them, the others
   counted. */
function stop_line(rec, sid, ids, names) {
  const id = (k) => steward_table.managed_id(k) || k;
  const keys = new Set(rec.keys.map(id));
  const self = keys.has(id(sid));
  const listed = new Set(ids.map(id));
  const mine = ids.filter((m) => keys.has(id(m))).map((m) => `"${cut(py_str(or(get(names, m), m)), TITLE_CHARS)}"`);
  if (!mine.length && !self) return '';
  const others = [...keys].filter((k) => k !== id(sid) && !listed.has(k)).length;
  const parts = mine.concat(others ? [`${others} conversation${others === 1 ? '' : 's'} not on your list`] : []);
  const what = parts.length ? `these conversations: ${and_list(parts)}` : 'this conversation';
  return [fmt(MOVED, versions(rec), utc(rec.at), what), self && parts.length ? SELF_STOPPED : '', mine.length ? RESUME_STOPPED : '']
    .filter((s) => s).join(' ');
}

/*
 * What supervisor `sid` is told as its session starts again (the SessionStart hook of Claude Code's plugin) when a move
 * of the host to a newer build stopped it, or this machine restarted, after its previous turn, as stop_news() and
 * restart_news() tell; "" otherwise, and for a conversation that supervises none. It records nothing: the turn that
 * follows gives the list, with its line about the same stop. `directory` holds the supervisors' table.
 */
function start_text(sid, directory) {
  const table = steward_table.read(directory);
  const [ids] = managed_by(table, sid);
  if (!ids.length) return '';
  const seen_path = steward_table.kept_path(directory, sid, SEEN_SUFFIX);
  let last;
  try {
    last = load_file(seen_path);
    last = is_dict(last) ? last : {};
  } catch (e) {
    if (!os_error(e) && !value_error(e)) throw e;
    return '';
  }
  const prev = seen_time(seen_path);
  const [, stop] = stop_news(last, prev);
  const id = (k) => steward_table.managed_id(k) || k;
  if (stop && stop.keys.map(id).includes(id(sid))) return `${fmt(MOVED_START, versions(stop), utc(stop.at))} ${FIRST_TURN}`;
  const boot = restart_news(last, prev);
  return boot ? `${fmt(RESTARTED_START, utc(boot))} ${FIRST_TURN}` : '';
}

/**
 * turn_text(sid, directory, own=null, { record = true }): `directory` holds the supervisors' table, `own` is this
 * agent's plan directory.
 */
function turn_text(sid, directory, ...rest) {
  const { own: mine, record } = args_of(rest, ['own', 'record'], { own: null, record: true });
  const table = steward_table.read(directory);
  const elsewhere = steward_table.is_other(sid);
  const tools = steward_table.uses_tools(sid);
  const [ids, names, paths] = managed_by(table, sid);
  // Claude Code's plans are in its plugin's data folder, not beside the table.
  const claude = py_truthy(mine) && A.SOURCE_ID === steward_table.CLAUDE ? mine : steward_table.claude_plans();
  const compacted = compacted_mark(directory, sid, table, mine, claude);
  if (!ids.length) return managed_note(directory, sid, table, compacted, record);
  const times = {};
  const now = states(times);
  let found = {};
  if (ids.some((m) => steward_table.is_other(m))) {
    found = agent_states.read();
    for (const m of ids) if (steward_table.is_other(m)) now[m] = agent_states.words(get(found, m));
  }
  const seen_path = steward_table.kept_path(directory, sid, SEEN_SUFFIX);
  let known = true;
  let last;
  try {
    last = load_file(seen_path);
    last = is_dict(last) ? last : {};
  } catch (e) {
    if (!os_error(e) && !value_error(e)) throw e;
    last = {};
    known = false;
  }
  if (!py_truthy(record)) {
    last = {};
    known = false;
  }
  // What stopped its conversations since its previous turn, said once, at the top of the list.
  const prev = known ? seen_time(seen_path) : 0;
  const [stopped, stop] = stop_news(last, prev);
  const boot = restart_news(last, prev);
  const news = [];
  const stop_said = stop ? stop_line(stop, sid, ids, names) : '';
  if (stop_said) news.push(stop_said);
  if (boot) news.push(`${fmt(RESTARTED, utc(boot))} ${RESUME_STOPPED}`);
  // Older builds stored the states map on its own. Keys written with OpenCode's other id read as the key in use.
  const kept_states = get(last, 'states');
  const seen = steward_table.keyed(is_dict(kept_states) ? kept_states : (contains(last, 'digest') ? {} : last));
  const was = steward_table.keyed(get(last, 'roles'));
  const roles = roles_of(table, sid, ids);
  const joined = new Set(steward_table.by_new(table, sid));
  const models = {};
  // Where the transcripts of the Claude Code conversations on the list were found, so that a turn looks in those
  // folders first (active_of()).
  const kept_projects = get(last, 'projects');
  const projects = {};
  if (is_dict(kept_projects)) {
    for (const m of ids) {
      const v = get(kept_projects, m);
      if (P.match(C.SESSION_NAME, m) && typeof v === 'string' && v) projects[m] = v;
    }
  }
  const active = active_of(table, sid, ids, now, directory, paths, claude, found, times, projects);
  // What the list says, the counting sentence with how to see the whole list: `lines` without that last part, which
  // names the relay script in this script's own form, so that the digest kept is the same from either form.
  let shown;
  let lines;
  let told = null;
  if (py_truthy(record)) {
    shown = active.slice(0, MAX_LISTED);
    lines = lines_of(shown, names, now, directory, paths, roles, joined, models, claude);
    const more = active.length - shown.length;
    const idle = ids.length - active.length;
    if (more || idle) {
      told = lines.concat([unlisted(more, idle, see_all(sid))]);
      lines.push(unlisted(more, idle));
    }
  } else {
    // The whole list: the active ones, then the others, each marked.
    const on = new Set(active);
    const rest_ = ids.filter((m) => !on.has(m));
    shown = active.concat(rest_);
    lines = lines_of(shown, names, now, directory, paths, roles, joined, models, claude, new Set(rest_));
  }
  // A seen file from an older build has no models: a change of model or effort is reported once both turns have one.
  const seen_models = {};
  for (const [m, v] of items(steward_table.keyed(get(last, 'models')))) {
    if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'string')) seen_models[m] = v;
  }
  const digest = sha1(lines.join('\n'));
  // A change of lead of a conversation the list does not show leaves the digest as it was; the whole list then says it.
  let text;
  if (get(last, 'digest') === digest && py_eq(get(last, 'compacted', ''), compacted) && !lead_changes(ids, names, roles, was, table).length) {
    text = `${lead(ids, roles, tools)} Nothing has changed since your previous turn.`;
  } else text = block(ids, names, now, seen, told || lines, roles, was, table, elsewhere, models, seen_models, tools);
  if (news.length) text = `${news.join('\n')}\n${text}`;
  // Without a seen file this is the steward's first turn, which reads the skill anyway.
  const version = skill_version();
  const where = version ? skill_where(skill_file()) : '';
  // The skill a Claude Code steward loaded: kept from an earlier turn, else the one it was last told about, else on
  // its first turn the one installed now.
  const kept_held = get(last, 'skillHeld');
  const held = elsewhere || !version ? '' : typeof kept_held === 'string' && kept_held ? kept_held
    : known && typeof get(last, 'skill') === 'string' && get(last, 'skill') ? get(last, 'skill') : version;
  if (version && known && !py_eq(get(last, 'skill'), version)) {
    text += `\n${fmt(elsewhere ? SKILL_CHANGED_ELSEWHERE : SKILL_CHANGED, version, where)}`;
  } else if (held && known && compacted && !py_eq(get(last, 'compacted', ''), compacted) && held !== version) {
    text += `\n${fmt(SKILL_BEHIND, version, where)}`;
  } else if (version && known && compacted && !py_eq(get(last, 'compacted', ''), compacted) && (steward_table.parse(sid) || [''])[0] === 'codex') {
    text += `\n${fmt(SKILL_COMPACTED, version, where)}`;
  }
  const note = managed_note(directory, sid, table, compacted, record);
  if (note) text += `\n${note}`;
  if (!py_truthy(record)) return text;
  const routed = py_set(C.listed(get(last, 'routed')));
  const [route, fresh] = route_note(table, sid, ids, roles, names, directory, routed, claude, mine);
  if (route) text += `\n${route}`;
  const kept_now = {};
  for (const m of shown) kept_now[m] = get(now, m, STOPPED);
  const kept_roles = {};
  for (const m of ids) kept_roles[m] = roles[m][0];
  const kept = { states: kept_now, digest, compacted, skill: version, roles: kept_roles };
  if (held) kept.skillHeld = held;
  if (stopped) kept.stopSeen = stopped.at;
  const boot_seen = boot || get(last, 'bootSeen');
  if (typeof boot_seen === 'number') kept.bootSeen = boot_seen;
  if (Object.keys(models).length) kept.models = models;
  if (Object.keys(projects).length) kept.projects = projects;
  // Only keys still on "byNew" are kept, so the file stays small; a key that left it is never offered again.
  const offered = sorted_strings([...new Set([...routed, ...fresh])].filter((m) => typeof m === 'string' && joined.has(m))).slice(0, MAX_ROUTED);
  if (offered.length) kept.routed = offered;
  // Each write is an event for every window watching the plugin's data directory.
  if (!py_eq(kept, last)) C.write_quietly(seen_path, P.json_dumps(kept));
  return text;
}

/**
 * This agent's plan directory for --key: an absolute directory given, then the one its environment names, then
 * plan_agent.FALLBACK.
 */
function own_dir(args) {
  for (const value of args.filter((a) => isabs(a)).slice(0, 1).concat(A.DATA_ENV.map((name) => process.env[name] || ''))) {
    if (value && !value.includes('$') && isabs(value)) return value;
  }
  return A.FALLBACK;
}

/* The name Python gives the type of a value read from JSON, for an AttributeError about it. */
function type_name(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (isPyFloat(v)) return 'float';
  if (typeof v === 'string') return 'str';
  if (Array.isArray(v)) return 'list';
  return 'dict';
}

function main(argv, io) {
  const args = [...argv];
  if (args.includes('--key')) {
    const i = args.indexOf('--key');
    const key = i + 1 < args.length ? steward_table.managed_id(args[i + 1]) : '';
    const rest = args.slice(0, i).concat(args.slice(i + 2)).filter((a) => a !== '--list');
    if (!key || rest.some((a) => !isabs(a))) {
      io.err('usage: steward.js --key <key> [--list] [<plugin data directory>]\n');
      return 2;
    }
    const text = turn_text(key, steward_table.claude_data_dir(), own_dir(rest), { record: !args.includes('--list') });
    if (text) io.out(`${encodable(text)}\n`);
    return 0;
  }
  let payload;
  try {
    payload = loads(io.stdin());
  } catch (_) {
    return 0;
  }
  if (!is_dict(payload)) throw new AttributeError(`'${type_name(payload)}' object has no attribute 'get'`);
  const sid = py_str(or(get(payload, 'session_id'), '')).toLowerCase();
  if (!P.match(C.SESSION_NAME, sid)) return 0;
  const plans = C.data_dir();
  // The note has no setting of its own; the token mode's Interface features turns it off (plan_agent `unloaded`).
  // Nothing is recorded meanwhile, so the turn after the mode changes back is told as if this one had not happened.
  if (py_truthy(get(C.settings(plans), 'unloaded'))) return 0;
  // As a session starts or resumes, only what a stop it did not see asks of a supervisor (start_text()); the list
  // comes with its first turn.
  if (get(payload, 'hook_event_name') === 'SessionStart') {
    const said = start_text(sid, steward_table.supervisors_dir(plans));
    if (said) io.out(`${P.json_dumps({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: said } })}\n`);
    return 0;
  }
  const text = turn_text(sid, steward_table.supervisors_dir(plans), plans);
  if (text) {
    io.out(`${P.json_dumps({ hookSpecificOutput: {
      hookEventName: get(payload, 'hook_event_name', 'UserPromptSubmit'), additionalContext: text } })}\n`);
  }
  return 0;
}

if (!EARLY) load();

module.exports = {
  nothing_to_say, SEEN_SUFFIX, MAX_LISTED, ACTIVE_MS, BUSY_WORDS, BUSY_ACTIVITIES, INACTIVE, SEE_ALL, SEE_ALL_TOOLS, IDLE_PART, MAX_DOING, TITLE_CHARS, STATE_WORDS, STOPPED,
  HOOKS, RELAY, SKILLS, SKILL_CHANGED, SKILL_BEHIND, SKILL_COMPACTED, SKILL_WITH_REFERENCES, HAND_BACK, HEAD_BYTES, TAIL_BYTES, LONG_TAIL_BYTES,
  SKILL_CHANGED_ELSEWHERE, WORKING_FILE, OTHERS_HINT, RELAYED, RELAYED_ELSEWHERE, BY_TOOLS, NO_PROMPT, OBSERVED, TOLD_DIR, NO_LEAD,
  DECISIONS, FIRST_LINE, FIRST_LINE_KEY, TOLD_NOTE, JOINED, ROUTE_NEW, NO_OTHERS, NO_SUMMARY, MAX_SUMMARY, MAX_ROUTED, claude_dir, states,
  background, plan_summary, managed_by, plan_of, project_dirs, last_message, message_at, active_of, unlisted, see_all, lead_open, POWERSHELL_SINGLE, handoff_command, watched, still_led, told_file, tell_key,
  managed_note, roles_of, model_words, lines_of, folder_of, default_plans, supervisor_plan, summary_of, route_note, skill_version, skill_file, skill_where,
  skill_references, lead, block, lead_changes, compacted_mark,
  MOVED, SELF_STOPPED, RESTARTED, RESUME_STOPPED, MOVED_START, RESTARTED_START, FIRST_TURN, BOOT_SLACK_MS, stop_news, restart_news, stop_line, start_text,
  turn_text, own_dir, main,
};

if (require.main === module) {
  if (EARLY) process.exitCode = 0;
  else P.run_cli(main);
}
