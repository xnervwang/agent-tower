// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/opencode/plan_agent.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * The OpenCode side of the work plan hooks, run by the Agent Tower extension's plugin: where the plans are, how the
 * plugin's turn record is read, and what the model is told to change rows with. plan_common.js requires this module,
 * which requires nothing from the plugin but source_ids.js and pycompat.js. The functions that use plan_common.js
 * require it when they are called, since plan_common.js requires this module as it loads.
 *
 * OpenCode has no hook commands and no transcript file. Its plugin (opencode-plugin/agent-work-plan/index.js in the
 * OpenCode Plus repository) runs these scripts itself, with the plans folder as the first argument and the event on
 * standard input, the same as a hook. Where a script reads a transcript, the plugin writes a short one for the
 * occasion: the turn it is about, one JSON object per line, in the shape fixture_* below write.
 *
 *   {"type": "user_message", "timestamp": TIME, "text": TEXT}
 *   {"type": "tool_call", "timestamp": TIME, "name": TOOL, "input": {...}}
 *   {"type": "assistant_text", "timestamp": TIME, "text": TEXT}
 *   {"type": "usage", "timestamp": TIME, "tokens": N, "window": N}
 *
 * The model changes rows with the plugin's set_row, add_row, set_summary and set_status tools on OpenCode 2, and with
 * the row command from a shell where the plugin cannot add tools. The plugin says which in AGENT_TOWER_CHAT_PLAN_TOOLS
 * ("tools" or "shell").
 *
 * The values these functions are handed come from JSON, and they treat them as Python treats the same values: a
 * value's truth (an empty list or dict is false), its str(), and the errors Python raises on the wrong kind of value.
 * A turn record line is read as json.loads reads it, which tells a whole number written 5 from one written 5.0.
 * Folders are put together as Python's os.path does (posixpath, or ntpath on Windows), without the clean-up Node's
 * path.join does.
 */
const os = require('os');

const source_ids = require('./source_ids');
const { PyFloat, json_dumps, match } = require('./pycompat');

/* Python's view of JSON values. */

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof PyFloat);

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'string') return 'str';
  if (Array.isArray(v)) return 'list';
  return 'dict';
}

/* bool(v): None, False, a zero, '' and an empty list or dict are false; NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return Boolean(v);
}

function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* o.get(key, fallback), raising Python's AttributeError when `o` is not a dict. */
function get(o, key, fallback = null) {
  if (!isDict(o)) throw pyError('AttributeError', `'${typeName(o)}' object has no attribute 'get'`);
  return hasOwn(o, key) && o[key] !== undefined ? o[key] : fallback;
}

/* `needle in hay` for a str `needle`: a substring of a str, an item of a list, a key of a dict. */
function contains(hay, needle) {
  if (typeof hay === 'string') {
    if (typeof needle !== 'string') throw new TypeError(`'in <string>' requires string as left operand, not ${typeName(needle)}`);
    return hay.includes(needle);
  }
  if (Array.isArray(hay)) return hay.some((x) => x === needle);
  if (isDict(hay)) return hasOwn(hay, needle);
  throw new TypeError(`argument of type '${typeName(hay)}' is not iterable`);
}

/* a + b for str `a`. */
function concat(a, b) {
  if (typeof b !== 'string') throw new TypeError(`can only concatenate str (not "${typeName(b)}") to str`);
  return a + b;
}

/* The items `for x in v` goes through: a list's items, a str's characters, a dict's keys. */
function items(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return Array.from(v);
  if (isDict(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}

/* repr() of float `n`. */
function floatStr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0';
  const abs = Math.abs(n);
  if (abs >= 1e16 || abs < 1e-4) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const s = String(n);
  return s.includes('.') ? s : `${s}.0`;
}

/* Characters str.isprintable() refuses: Unicode's Other and Separator categories, the ASCII space excepted. */
const UNPRINTABLE = /[\p{C}\p{Z}]/u;
const hex = (c, width) => c.toString(16).padStart(width, '0');

/* repr() of str `s`: in single quotes unless it holds one and no double quote, with the escapes Python writes. */
function strRepr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += `\\x${hex(c, 2)}`;
    else if (c < 0x7f || !UNPRINTABLE.test(ch)) out += ch;
    else if (c <= 0xff) out += `\\x${hex(c, 2)}`;
    else if (c <= 0xffff) out += `\\u${hex(c, 4)}`;
    else out += `\\U${hex(c, 8)}`;
  }
  return out + quote;
}

/* repr(v). A whole number past 2**53 has already lost digits on its way into JavaScript. */
function repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return Number.isInteger(v) ? (Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString()) : floatStr(v);
  if (v instanceof PyFloat) return floatStr(v.value);
  if (typeof v === 'string') return strRepr(v);
  if (Array.isArray(v)) return `[${v.map(repr).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${strRepr(k)}: ${repr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str(v). */
const str = (v) => (typeof v === 'string' ? v : repr(v));
/* str(v or ""). */
const strOr = (v) => (truthy(v) ? str(v) : '');

/* What str.strip() takes off: the characters str.isspace() accepts, which include \x1c-\x1f and \x85 and leave out
   \ufeff. */
function isSpace(c) {
  return (c >= 0x09 && c <= 0x0d) || (c >= 0x1c && c <= 0x20) || c === 0x85 || c === 0xa0 || c === 0x1680
    || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000;
}

/* s.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && isSpace(s.charCodeAt(i))) i += 1;
  while (j > i && isSpace(s.charCodeAt(j - 1))) j -= 1;
  return s.slice(i, j);
}

/* What json.loads raises for a document it refuses (its JSONDecodeError, a ValueError). */
class Refused extends Error {}

/* The tokens of a JSON text that json.loads reads as floats: a number with a fraction or an exponent, NaN, Infinity
   and -Infinity. Strings are matched first, so that nothing inside one is taken for a number. */
const TOKENS = /"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?|-?Infinity|NaN/g;
const FLOAT_KEY = '\u0000py-float';

/* json.loads(s): the document `s` holds, a float in it as a PyFloat and a whole number as a number; Refused for a
   document Python's decoder refuses, TypeError for what is not a str. */
function loads(s) {
  if (typeof s !== 'string') throw new TypeError(`the JSON object must be str, bytes or bytearray, not ${typeName(s)}`);
  if (s.startsWith('\ufeff')) throw new Refused('Unexpected UTF-8 BOM (decode using utf-8-sig)');
  const marked = s.replace(TOKENS, (t, frac, exp) => (t[0] === '"' || (!frac && !exp && /[0-9]$/.test(t))
    ? t : `{${JSON.stringify(FLOAT_KEY)}:${JSON.stringify(t)}}`));
  try {
    return JSON.parse(marked, (k, v) => (isDict(v) && hasOwn(v, FLOAT_KEY) && Object.keys(v).length === 1
      ? new PyFloat(Number(v[FLOAT_KEY])) : v));
  } catch (e) {
    throw new Refused(e.message);
  }
}

/* Python's os.path. */

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. */
function splitdrive(p) {
  const c = [...p];
  if (c.length >= 2) {
    const n = c.map((x) => (x === '/' ? '\\' : x));
    if (n[0] === '\\' && n[1] === '\\' && n[2] !== '\\') {
      const i = n.indexOf('\\', 2);
      if (i === -1) return ['', p];
      let j = n.indexOf('\\', i + 1);
      if (j === i + 1) return ['', p];
      if (j === -1) j = c.length;
      return [c.slice(0, j).join(''), c.slice(j).join('')];
    }
    if (n[1] === ':') return [c.slice(0, 2).join(''), c.slice(2).join('')];
  }
  return ['', p];
}

/* os.path.join(a, ...parts) for strings. */
function join(a, ...parts) {
  for (const p of [a, ...parts]) {
    if (typeof p !== 'string') throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(p)}`);
  }
  if (!WINDOWS) {
    let out = a;
    for (const b of parts) {
      if (b.startsWith('/')) out = b;
      else if (!out || out.endsWith('/')) out += b;
      else out += `/${b}`;
    }
    return out;
  }
  let [drive, rest] = splitdrive(a);
  for (const b of parts) {
    const [bDrive, bRest] = splitdrive(b);
    if (bRest && SEPS.includes(bRest[0])) {
      if (bDrive || !drive) drive = bDrive;
      rest = bRest;
      continue;
    }
    if (bDrive && bDrive !== drive) {
      if (bDrive.toLowerCase() !== drive.toLowerCase()) {
        drive = bDrive;
        rest = bRest;
        continue;
      }
      drive = bDrive;
    }
    if (rest && !SEPS.includes(rest[rest.length - 1])) rest += '\\';
    rest += bRest;
  }
  if (rest && !SEPS.includes(rest[0]) && drive && drive.slice(-1) !== ':') return `${drive}\\${rest}`;
  return drive + rest;
}

/* os.path.expanduser('~'). On POSIX: HOME without its trailing slashes ('/' when nothing is left), else the home
   folder of the user's password entry, else '~'. On Windows: USERPROFILE, else HOMEDRIVE joined with HOMEPATH, else
   '~'. */
function home() {
  const env = process.env;
  if (WINDOWS) {
    if ('USERPROFILE' in env) return env.USERPROFILE;
    if (!('HOMEPATH' in env)) return '~';
    return join('HOMEDRIVE' in env ? env.HOMEDRIVE : '', env.HOMEPATH);
  }
  let userhome;
  if ('HOME' in env) userhome = env.HOME;
  else {
    try { userhome = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return userhome.replace(/\/+$/, '') || '/';
}

/* The module. */

const AGENT = 'OpenCode';
const SETTING_PREFIX = 'agentTower.chat';
/* The id its VS Code extension registers its conversations under in Agent Tower (messaging.js names the sender with
   it): "opencode" or the earlier "opencode-plus". */
const SOURCE_ID = source_ids.opencode_id();

/* The extension's folder (paths.root() there): AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat. The plugin runs these
   scripts with the extension's AGENT_TOWER_CHAT_HOME in their environment. */
function chat_home() {
  const given = process.env.AGENT_TOWER_CHAT_HOME;
  return given || join(home(), '.agent-tower-chat');
}

/* The folder for a caller started without one as its first argument: the extension's own plans folder
   (paths.plansDir() there). */
const DATA_ENV = [];
const FALLBACK = join(chat_home(), 'plans');

const EXTRA_DEFAULTS = {};

/* An OpenCode session id: "ses_" and letters and digits, 26 of them on OpenCode 1 and 2 alike; the range leaves room
   for another length. Nothing else the hooks keep in the plans folder starts with "ses_". A pattern's text, as in
   Python, which the callers put into a pattern of their own. */
const SESSION_ID = 'ses_[0-9A-Za-z]{8,64}';
/* The hooks' self-tests name their conversations with ids made from this one. */
const EXAMPLE_SESSION_ID = 'ses_df3c20000ffeFakeSession016';

/* The field of a hook's input that names the turn: the id of the user message that began it. */
const TURN_FIELD = 'turn_id';

/* OpenCode puts no conversation id in a shell command's environment, so its conversations rename themselves with the
   plugin's set_title tool, which knows the session it runs in. */
const SELF_ENV = '';
const NO_GROUPING = 'OpenCode keeps its sessions in a database, so there is no transcript path to group by';

const TOOLS = ('AGENT_TOWER_CHAT_PLAN_TOOLS' in process.env ? process.env.AGENT_TOWER_CHAT_PLAN_TOOLS : 'tools') !== 'shell';
const PLAN_TOOLS = ['set_row', 'add_row', 'set_summary', 'set_status'];

function _row(line, kind) {
  if (!contains(line, `"${kind}"`)) return null;
  let row;
  try {
    row = loads(line);
  } catch (e) {
    if (e instanceof Refused) return null;
    throw e;
  }
  return isDict(row) && get(row, 'type') === kind ? row : null;
}

/* The text of an assistant reply on a turn record line, or None for any other line. */
function reply_text(line) {
  const row = _row(line, 'assistant_text');
  return row ? strOr(get(row, 'text')) : null;
}

/* A whole number, as Python's isinstance(value, int) and not a bool. */
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

function usage_of(line) {
  const row = _row(line, 'usage');
  const value = row ? get(row, 'tokens') : null;
  return isInt(value) ? value : null;
}

function window_of(line) {
  const row = _row(line, 'usage');
  const value = row ? get(row, 'window') : null;
  return isInt(value) && value > 0 ? value : null;
}

/* How the injected block and the reminders tell the model to change rows. */
const WAITING_ON_WORD = TOOLS ? 'waiting_on' : '--waiting-on';
const QUESTION_WORD = TOOLS ? 'question' : '--question';
const AWAITS_WORD = TOOLS ? 'awaits' : '--awaits';
const AWAITS_TITLE_WORD = TOOLS ? 'awaits_title' : '--awaits-title';
const NOTE_WORD = TOOLS ? 'note' : '--note';
const SESSION_HINT = 'If a subagent you started is working on it, set the row to doing.';
const READ_HINT = 'Read it with a tool';

function _command(path) {
  const { row_command } = require('./plan_common');
  return row_command(path);
}

/* The injected block's lines on how to change a row of the plan at `path`; `command` is the row command for it. */
function row_help(path, command, quoted) {
  if (TOOLS) {
    return ['To change a row, call the set_row tool (row, and any of state, note, detail, waiting_on, question, '
      + 'awaits and awaits_title); to add one, add_row (state and title, and any of under, note, waiting_on, '
      + 'question, awaits and awaits_title). Both work on '
      + 'this conversation\'s plan, read the clock themselves and need no approval. Send them in the same reply '
      + 'as the tool call they go with, not in a reply of their own: a reply that holds only a plan call costs a '
      + 'whole model call.'];
  }
  const c = str(command);
  return [`To change a row, run: ${c} set <row> <state> [--note TEXT] [--waiting-on WHO] [--question TEXT] [--awaits `
    + `KEY|ROW]. To add one: ${c} add <state> TITLE [--under <row>] [--waiting-on WHO] [--question TEXT] [--awaits `
    + `KEY|ROW]. Both read the clock `
    + `themselves.${truthy(quoted) ? ' In PowerShell, put & and a space in front of either command line.' : ''}`];
}

/* The few words on changing a row that the injected block gives on a turn when it leaves row_help out. */
function row_gist(path, command) {
  if (TOOLS) return 'the set_row or add_row tool';
  return `${str(command)} set <row> <state>, or add <state> TITLE`;
}

function fixture_reply(text) {
  return json_dumps({ type: 'assistant_text', timestamp: '2026-01-01T00:00:00Z', text });
}

function fixture_tool_call() {
  return json_dumps({ type: 'tool_call', timestamp: '2026-01-01T00:00:01Z', name: 'bash', input: {} });
}

/* A call to one of CHANGING_TOOLS always counts as a change; a call to SHELL_TOOLS counts when its command does
   (changes.js). OpenCode's own names for its file editors and its shell; Bash is the name the shared self-tests give a
   shell call. */
const CHANGING_TOOLS = ['edit', 'write', 'patch', 'apply_patch', 'multiedit'];
const SHELL_TOOLS = ['Bash', 'bash', 'shell'];

/* The user's time zone (tell-time-zone.js). OpenCode does not tell the model the user's zone. */
const TOLD_BY = 'opencode';

function agent_told(tail, zone) {
  return false;
}

function fixture_usage(tokens) {
  return json_dumps({ type: 'usage', timestamp: '2026-01-01T00:00:00Z', tokens, window: 200000 });
}

function fixture_agent_told(zone) {
  return '';
}

function fixture_compacted() {
  return '';
}

/* Reading a turn back from the turn record, and speaking at its end (nudge-work-plan.js). */
const MAYBE_CALL = ['"tool_call"'];
const MAYBE_USER = ['"user_message"'];
const AFTER_OFFER = '';
/* The plugin ships no maintain skill, so the one offer of a plan names none. What a row holds and what the states mean
   reach the model through the row tools' descriptions and the plan injected once it has rows. */
const MAINTAIN_SKILL = '';
/* Context the Stop hook adds waits for the next turn: the model does not answer it before this turn ends, so no second
   Stop comes back to the hook. */
const STOP_REENTERS = false;

function tool_calls(row) {
  if (get(row, 'type') !== 'tool_call') return [];
  return [[strOr(get(row, 'name')), get(row, 'input')]];
}

/* Whether the row is a message the user typed. The plugin records only the user's own messages this way, not the
   messages it adds itself. */
function spoke(row) {
  return get(row, 'type') === 'user_message';
}

function stop_output(payload, text) {
  return { hookSpecificOutput: { hookEventName: get(payload, 'hook_event_name', 'Stop'), additionalContext: text } };
}

function offer_how(path) {
  if (TOOLS) return 'start one now with the add_row tool';
  return `start one at ${str(path)} now with ${str(_command(path))} add <state> TITLE`;
}

function settle_how(path) {
  if (TOOLS) return 'Use the set_row tool.';
  return `To change a row: ${str(_command(path))} set <row> <state> [--note TEXT] [--waiting-on WHO] [--question TEXT].`;
}

function ask_how(path) {
  if (TOOLS) return 'set_row with waiting_on user and question, or add_row for a new row.';
  return `${str(_command(path))} set <row> <state> --waiting-on user --question TEXT, or \`add\` for a new row.`;
}

/* forms[p] for each of `parts`, raising Python's KeyError for one `forms` does not hold. */
function formsOf(forms, parts) {
  return items(parts).map((p) => {
    if (Array.isArray(p) || isDict(p)) throw new TypeError(`unhashable type: '${typeName(p)}'`);
    if (typeof p !== 'string' || !hasOwn(forms, p)) throw pyError('KeyError', repr(p));
    return forms[p];
  });
}

/* The sentence that says how to write each of `parts`, which holds "summary", "status" or both. */
function brief_how(path, parts) {
  if (TOOLS) {
    const forms = { summary: 'the set_summary tool (text)', status: 'the set_status tool (doing, progress and next)' };
    return `Use ${formsOf(forms, parts).join(' and ')}. No approval is needed.`;
  }
  const command = str(_command(path));
  const forms = { summary: `${command} summary TEXT`, status: `${command} status --doing TEXT --progress TEXT --next TEXT` };
  const which = items(parts).map((p) => concat('the ', p)).join(' and ');
  return `Write ${which} with ${formsOf(forms, parts).join(' and ')}.`;
}

/* The Stop hook (nudge-work-plan.js) asks about the brief only after a turn in which a row of the plan changed state:
   what it says stays in the conversation as a message, and one after every turn that did work would fill it. */
const BRIEF_AFTER_MOVES = true;

/* The sentence that ends the injected block while the brief is on. It asks for the status during the turn, so that
   the call goes out with the turn's other tool calls. */
function status_ahead(path, whole) {
  if (!truthy(whole)) return 'If you move a row during this turn, write the status before your final reply.';
  if (TOOLS) {
    return 'If you move a row to another state during this turn, call set_status (doing, progress and next) before '
      + 'your final reply, in the same reply as your last other tool call if there is one.';
  }
  return 'If you move a row to another state during this turn, write the status before your final reply, and send '
    + `it with your last other tool call if there is one. The command is ${str(_command(path))} status --doing TEXT --progress TEXT `
    + '--next TEXT.';
}

/* The reminder when a turn starts working with nothing `doing` (remind-work-plan.js). */
const REMIND_EVENT = 'PostToolUse';

/* The one call a PostToolUse event reports, as a list. */
function event_calls(payload) {
  return truthy(get(payload, 'tool_name')) ? [[get(payload, 'tool_name'), get(payload, 'tool_input')]] : [];
}

function keeps_plan(tool, given, plan_name) {
  return PLAN_TOOLS.includes(strOr(tool)) || contains(json_dumps(given, { ensure_ascii: false }), plan_name);
}

function remind_how(path) {
  if (TOOLS) {
    return 'with the set_row tool (state doing), or add_row with state doing if this is new work the user asked for '
      + 'or something they asked you to look into. ';
  }
  const command = str(_command(path));
  return '- or, if this is new work the user asked for or something they asked you to look into, add it as `doing`:\n'
    + `  ${command} set <row> doing\n  ${command} add doing TITLE [--under <row>]\n`;
}

/* Where a conversation is shown, and the folder it keeps its own files in (tell-reply-images.js). in_panel() can
   give a conversation a different answer later: the same session can be opened in the panel and elsewhere. */
const PANEL_FIXED = false;

/* The plugin puts in_panel in the event: true when the conversation is in a panel that draws a reply's images. */
function in_panel(payload) {
  return get(payload, 'in_panel') === true;
}

/* The conversation's own folder: <AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat>/scratch/<session id>/, outside the
   user's workspace and on the machine OpenCode runs on, which is where the extension reads a reply's images. None
   unless the session id has OpenCode's shape, which keeps a name such as ../x from pointing outside the folder. */
const WHOLE_SESSION_ID = new RegExp(`^${SESSION_ID}$`);

function scratch_dir(payload) {
  const session = strip(strOr(get(payload, 'session_id')));
  if (!match(WHOLE_SESSION_ID, session)) return null;
  return join(chat_home(), 'scratch', session);
}

function fixture_scratch_suffix(session_id) {
  return concat('/scratch/', session_id);
}

/* fixture_session_meta(originator, cwd="/work/repo"). */
function fixture_session_meta(originator, cwd) {
  return '';
}

/* Skill search (tell-skill-search.js): how the model runs the search command, and what it does with the skill it
   picks. */
const SKILL_SEARCH_RUN = 'with the shell tool';
const SKILL_SEARCH_LOAD = 'load it with the skill tool';
/* The skill-search skill, as the note names it; the plugin registers it under this id while skill search is on. */
const SKILL_SEARCH_SKILL = 'skill-search';

module.exports = {
  AGENT, SETTING_PREFIX, SOURCE_ID, chat_home, DATA_ENV, FALLBACK, EXTRA_DEFAULTS, SESSION_ID, EXAMPLE_SESSION_ID,
  TURN_FIELD, SELF_ENV, NO_GROUPING, TOOLS, PLAN_TOOLS, reply_text, usage_of, window_of,
  WAITING_ON_WORD, QUESTION_WORD, AWAITS_WORD, AWAITS_TITLE_WORD, NOTE_WORD, SESSION_HINT, READ_HINT,
  row_help, row_gist, fixture_reply, fixture_tool_call, CHANGING_TOOLS, SHELL_TOOLS, TOLD_BY, agent_told,
  fixture_usage, fixture_agent_told, fixture_compacted, MAYBE_CALL, MAYBE_USER, AFTER_OFFER, MAINTAIN_SKILL,
  STOP_REENTERS, tool_calls, spoke, stop_output, offer_how, settle_how, ask_how, brief_how, BRIEF_AFTER_MOVES,
  status_ahead, REMIND_EVENT, event_calls, keeps_plan, remind_how, PANEL_FIXED, in_panel, scratch_dir,
  fixture_scratch_suffix, fixture_session_meta, SKILL_SEARCH_RUN, SKILL_SEARCH_LOAD, SKILL_SEARCH_SKILL,
};
