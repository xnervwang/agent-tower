// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/supervising.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * A supervisor's requests for the conversations it looks after (Agent Tower's docs/protocol.md, "Supervisors in any
 * agent"): pass the user's words on to a conversation or rename it (request_relay), change the supervisor's own list
 * (request_manage), take a conversation over (request_take_lead), hand one over (request_hand_over) and change the model
 * or effort a conversation uses (request_model). steward-relay.js runs them for a Claude Code or an Antigravity
 * supervisor, with "command" as `via`; the Codex plugin's MCP tools and the OpenCode plugin's tools call them with "tool"
 * and the caller's key, "codex:<thread>" or "opencode:<session id>". Those tools also start a new conversation of any
 * agent, with a model and an effort (request_open), open one no window shows (request_resume), close its tab
 * (request_close), archive conversations (request_archive), move them to another supervisor (request_transfer) and
 * suggest an answer in the Answer view (request_draft), which steward-relay.js writes itself for its supervisors.
 *
 * Each writes one request, <id>.v4.json in the relay folder beside the supervisors' table (steward_table.supervisors_dir():
 * Agent Tower's supervisors folder), which the VS Code window where Agent Tower shows the supervisor takes by renaming it
 * and answers with <id>.result.json. The request has the fields steward-relay.js writes, plus three: `caller`, the
 * caller's key, the same as `steward`; `via`; and `call`, the tool's or the command's parameters with their defaults
 * filled in, which the window passes to Agent Tower's confirmRequest() for a caller that is not a Claude Code
 * conversation.
 *
 * Before it writes a request, a function makes the same checks as steward-relay.js: a conversation another supervisor
 * leads, a title the rules refuse, a take-over the user was not asked about, a hand-over by anyone but the lead handing
 * the conversation over, a model or effort the conversation's model record does not offer. A check that fails gives
 * "refused" and writes nothing. Each result is an object with "outcome" and "reason": the window's answer unchanged, or
 * one of "refused", "already" (nothing to do: this supervisor already leads the conversation, the conversation is being
 * handed over to this supervisor, or it uses that model and effort already), "untaken" (no window took the request
 * within `wait` seconds, which withdraws it), "unclear" (a window took it and gave no answer within `claimed_wait`
 * seconds of taking it) and "failed" (the request could not be written). "local" holds what describe() needs to say it:
 * the kind, the action, the conversation's key and name, `via`, the check that refused ("check") and any note to give
 * first ("notes").
 *
 * succeeded(result, kind) is true when steward-relay.js would exit 0 for that result.
 *
 * The table is read here (steward_table) only to make those checks; the window reads it again before it acts.
 *
 * The parameters a Python function takes with a default are taken in order after the others, or by name in an options
 * object given last (params() below). Values that come from a file or a caller are tested, formatted and iterated as
 * Python does with them (truthy(), py_str(), py_repr(), iter_of()), so that the words given back are the same.
 */
const crypto = require('crypto');
const fs = require('fs');

const { json_dumps, os_path, is_os_error, given_paths, oserror, sleep, is_dict, strip,
  repr_str } = require('./pycompat');
const { check_title, listed, model_choice, model_name, note_renamed, read_model, read_title, recent_titling,
  refused_write, title_fault, title_rule, write_atomic, TITLING_SUFFIX } = require('./plan_common');
const steward_table = require('./steward_table');

const RELAY_DIR = 'relay';
// Windows of older builds take only <id>.json, so they never run a request that carries a lead term.
const REQUEST_SUFFIX = '.v4.json';
const RESULT_SUFFIX = '.result.json';
const WAIT = 15.0;
// A send to another agent's conversation waits for Agent Tower's deliver(), about 40 seconds, once the window has found
// the call.
const RELAY_CLAIMED_WAIT = 50.0;
const CLAIMED_WAIT = 25.0;
const POLL = 0.25;
const TOOLS = { relay: 'supervise_relay', manage: 'supervise_manage', 'take-lead': 'supervise_take_lead',
  'hand-over': 'supervise_hand_over', model: 'supervise_model', open: 'supervise_open', resume: 'supervise_resume',
  close: 'supervise_close', archive: 'supervise_archive', transfer: 'supervise_transfer', draft: 'supervise_draft' };
const ACTIONS = ['send', 'rename'];
const OPS = ['take', 'drop', 'all', 'new'];
const SWITCH_VALUES = ['on', 'off'];

const SAID = {
  submitted: "Sent: it reached the conversation as the user's message.",
  notReceived: 'Not sent',
  uncertain: 'Unclear whether it was sent',
  refused: 'Not sent',
  // No window of Agent Tower answers this: it delivers a message sent while a turn runs at once, and the conversation's
  // chat page holds it behind the turn (chat/src/host/unsent.js keeps those of an OpenCode conversation over a reload).
  queued: 'Queued, not sent yet',
};
const DROPPED = 'This message replaces your earlier one, which the panel had not taken yet: %s.';
const DRAFTED = "Not sent: the text was left in the conversation's message input as a draft.";
const TICKED = ' It is now ticked for you in the Supervisor panel.';
// Printed before a rename or a title suggestion that comes less than 30 minutes after this supervisor's last one.
const SOON = 'Your last rename or title suggestion was %s ago. Within 30 minutes of one, rename or suggest another title '
  + 'only after the user agrees.';
// Added to a refusal while the user's title stands.
const SUGGEST_FIRST = ' Record it first with steward-relay.js --suggest-title %s, the title on the first line and the reason '
  + 'after it. Once the user agrees, rename with --rename %s --said-at <the time of their message>.';
const SUGGEST_FIRST_TOOL = ' Once the user agrees, rename it with supervise_relay, action rename and asked true.';
// A window of an older build shows the conversation but leaves a <id>.v4.json request alone.
const OLD_BUILD = ' The VS Code window "%s" shows it but took no request; it may run an older build of Agent Tower, which does '
  + 'not take requests from this one. Ask the user to reload that window.';

/* ---- Python's view of values, for the words this module gives back ---- */

const WIN = process.platform === 'win32';
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* dict.get(key): the value, or null (None) when `o` has no such key. A Map is read as a dict too. */
function get(o, key) {
  if (o instanceof Map) return o.has(key) ? o.get(key) : null;
  return o !== null && typeof o === 'object' && own(o, key) ? o[key] : null;
}

/* getattr(o, name, dflt). */
function attr(o, name, dflt) {
  return o !== null && o !== undefined && o[name] !== undefined ? o[name] : dflt;
}

/* Python's truth of `v`: an empty string, list or dict is false, any other object true. Unlike pycompat's truthy, a
   Set or a Map counts by its size, NaN is false and a PyFloat is true. */
function truthy(v) {
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (v instanceof Map || v instanceof Set) return v.size > 0;
  if (is_dict(v)) return Object.keys(v).length > 0;
  if (v !== null && typeof v === 'object') return true;
  return Boolean(v);
}

/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

/* The name of the type Python gives `v` in its messages. */
function type_name(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (typeof v === 'string') return 'str';
  if (Array.isArray(v)) return 'list';
  return 'dict';
}

/* What `for x in v` walks: a list's items, a string's characters, a dict's keys; TypeError for anything else. */
function iter_of(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (is_dict(v)) return Object.keys(v);
  throw new TypeError(`'${type_name(v)}' object is not iterable`);
}

/* repr() of a value json.load can give. */
function py_repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return 'nan';
    if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
    return json_dumps(v);
  }
  if (typeof v === 'string') return repr_str(v);
  if (Array.isArray(v)) return `[${v.map(py_repr).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${repr_str(k)}: ${py_repr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str() of a value json.load can give. */
const py_str = (v) => (typeof v === 'string' ? v : py_repr(v));

/* `fmt % args` for the %s, %d, %r and %% this module's sentences use. */
function pct(fmt, ...args) {
  let i = 0;
  return fmt.replace(/%([sdr%])/g, (m, c) => {
    if (c === '%') return '%';
    const v = args[i];
    i += 1;
    if (c === 's') return py_str(v);
    if (c === 'r') return py_repr(v);
    return String(Math.trunc(typeof v === 'boolean' ? Number(v) : v));
  });
}

// The characters str.strip() takes for white space.
const SPACE = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const TRAILING = new RegExp(`[${SPACE}]+$`);
const rstrip = (s) => s.replace(TRAILING, '');

/* s[start:end] counted in characters, as Python counts them. */
const cut = (s, start, end) => [...s].slice(start, end).join('');

/* round(x), which rounds a half to the even integer. */
function py_round(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/* time.time(). */
const now = () => Date.now() / 1000;

/**
 * The parameters a Python function takes with a default, from `rest`, the arguments after the others: in order, or by
 * name in an options object given last, which is a plain object whose keys are all among those names. Each one left
 * out, or given as undefined, takes its default from `defaults`, which lists them in order.
 */
function params(rest, defaults) {
  const names = Object.keys(defaults);
  let given = rest;
  let named = {};
  const last = rest[rest.length - 1];
  if (rest.length && is_dict(last) && Object.keys(last).every((k) => names.includes(k))) {
    named = last;
    given = rest.slice(0, -1);
  }
  const out = {};
  names.forEach((n, i) => {
    if (own(named, n) && named[n] !== undefined) out[n] = named[n];
    else out[n] = i < given.length && given[i] !== undefined ? given[i] : defaults[n];
  });
  return out;
}

/* ---- os and os.path as Python has them ---- */

/* os.path.split(p), os.path.basename(p), os.path.dirname(p) and os.path.join(a, ...names). */
const { split, basename, dirname, join, exists, isdir } = os_path;

/* str() of the OSError Python raises where Node's file call failed with `e`, as pycompat words it on this system:
   "[Errno 13] Permission denied: 'file'", "[WinError 3] ...: 'file'", with " -> 'other'" for a call on two files. */
function os_error_str(e) {
  if (!is_os_error(e)) return String(e && e.message !== undefined ? e.message : e);
  return oserror(e).message;
}

/* os.makedirs(name, exist_ok=True): each folder made in turn from the top, so that an error names the folder that could
   not be made. Kept here rather than pycompat's makedirs: no folder already there is an error here, and it takes no
   exist_ok. */
function makedirs(name) {
  let [head, tail] = split(name);
  if (!tail) [head, tail] = split(head);
  if (head && tail && !exists(head)) {
    try { makedirs(head); } catch (e) { if (!is_os_error(e) || e.code !== 'EEXIST') throw e; }
    if (tail === '.') return;
  }
  try {
    fs.mkdirSync(name);
  } catch (e) {
    if (!is_os_error(e) || !isdir(name)) throw given_paths(e, name);
  }
}

// UTF-8 as Python's open(encoding="utf-8") decodes it: a byte that is not UTF-8 is an error, and a byte order mark is
// kept, which json.load then refuses.
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* json.load() of file `file`; throws where Python raises OSError or ValueError. Kept here: the other modules' load_json
   take the text, or give null for a file they cannot read. */
const load_json = (file) => JSON.parse(UTF8.decode(fs.readFileSync(file)));

/* ---- the module ---- */

// The window that shows the supervisor takes its requests, whatever agent it is (Agent Tower's src/supervisors/relay.js).
const { CARRIED_BY } = steward_table;
const UNTAKEN_AGENT_TOWER = `nothing took the request within %s. ${pct(CARRIED_BY, 'this supervisor').replace(/%/g, '%%')}.`;
const UNCLEAR = 'a window took the request but gave no answer in time.';
const UNCLEAR_TOOL = 'a VS Code window took the request but gave no answer within %s.';

const windows = steward_table.open_windows;

/* Whether window entry `w` shows conversation `sid`. Another agent's session id keeps its case, and a window can write
   it in either; letter case is ignored on both sides. */
function shows(w, sid) {
  return listed(get(w, 'sessions')).map((s) => py_str(s).toLowerCase()).includes(py_str(sid).toLowerCase());
}

function title(table, key) {
  return or(steward_table.title_of(table, key), key);
}

/* `reason` as the end of a sentence: the window's reasons end with their own full stop, older ones do not. */
function end(reason) {
  const r = rstrip(py_str(reason));
  return r.endsWith('.') || r.endsWith('?') || r.endsWith('!') ? r : `${r}.`;
}

function _seconds(n) {
  const s = Math.max(1, py_round(n));
  return s === 1 ? '1 second' : `${s} seconds`;
}

function _tool(via) {
  return via === 'tool';
}

function _ask_how(key, via) {
  return _tool(via) ? pct('call supervise_take_lead with key %s and ask true', key)
    : pct('run steward-relay.js --take-lead %s --ask and ask the user', key);
}

/* The window's reason for refusing what supervisor `me` asks of `key` when another supervisor leads it and `me` only
   observes it; "" when `me` leads it or does not manage it, or when the table as read now gives it no lead. */
function not_lead(table, me, key, ...rest) {
  const { via } = params(rest, { via: 'command' });
  const lead = steward_table.lead_of(table, key);
  if (steward_table.role_of(table, me, key) !== 'observer' || !truthy(lead)) return '';
  const pending = or(get(or(steward_table.lead_entry(table, key), {}), 'pending'), {});
  const old = steward_table.name_of(table, lead);
  if (get(pending, 'to') === me) {
    return pct('"%s" is being handed over from %s to you; send it nothing until a notice says you lead it.', title(table, key), old);
  }
  return pct('"%s" is led by %s; you observe it. To act on it, %s.', title(table, key), old, _ask_how(key, via));
}

/* [outcome, reason] when a take-over cannot go ahead with the table as it is now: "already" when there is nothing to
   do, "refused" otherwise; null when the window decides. */
function take_lead_check(table, me, key, asking, ...rest) {
  const { via } = params(rest, { via: 'command' });
  const t = title(table, key);
  if (steward_table.lead_of(table, key) === me) return ['already', pct('You already lead "%s"; act on it as the user asked.', t)];
  if (truthy(asking) || attr(table, 'version', 0) < 4) return null;
  const again = _tool(via) ? pct(' Ask the user again with supervise_take_lead, key %s and ask true.', key)
    : pct(' Ask the user again with --take-lead %s --ask.', key);
  const pending = or(get(or(steward_table.lead_entry(table, key), {}), 'pending'), {});
  const lead = steward_table.lead_of(table, key);
  if (truthy(pending) && truthy(lead)) {
    const old = steward_table.name_of(table, lead);
    if (get(pending, 'to') === me) {
      return ['already', pct('"%s" is being handed over from %s to you; send it nothing until a notice says you lead it.', t, old)];
    }
    return ['refused', pct('"%s" is being handed over from %s to %s.', t, old, steward_table.name_of(table, get(pending, 'to')))];
  }
  const ticket = get(attr(table, 'tickets', {}), `${me} ${key}`);
  if (!truthy(ticket)) return ['refused', pct('you have not asked the user whether to take over "%s".%s', t, again)];
  if (Date.now() - ticket.at >= steward_table.TICKET_SECONDS * 1000) {
    return ['refused', pct('you asked the user about taking over "%s" more than 30 minutes ago.%s', t, again)];
  }
  if (ticket.term !== steward_table.term_of(table, key)) {
    return ['refused', pct('the lead of "%s" changed after you asked the user.%s', t, again)];
  }
  return null;
}

/* The window's reason for refusing a hand-over of `key` from `me`, when the table shows another supervisor is the lead
   handing it over, or "". */
function hand_over_check(table, me, key, ...rest) {
  const { via } = params(rest, { via: 'command' });
  const e = or(steward_table.lead_entry(table, key), {});
  const lead = steward_table.lead_of(table, key);
  if (!truthy(get(e, 'pending')) || !truthy(lead) || lead === me) return '';
  const how = _tool(via) ? 'call supervise_hand_over for it' : 'run --hand-over';
  return pct('Only %s, the lead handing "%s" over, can %s.', steward_table.name_of(table, lead), title(table, key), how);
}

/* The plan file of conversation `key`, beside which its title records are kept: where the supervisors' table recorded
   it, else in `plans`, the folder of Claude Code's plans, for a Claude Code conversation; "" when the table has none for
   another agent's (steward_table.plan_path()). */
function plan_of(plans, table, key) {
  return steward_table.plan_path(table, key, plans);
}

/* Where supervisor `caller`'s titling record is kept: beside a plan named after it, in the folder of Claude Code's plans
   for a Claude Code supervisor (local.plans) and in `data`, the folder of the supervisors' table, through file_name()
   for another agent's. */
function titling_plan(local, data, caller) {
  const where = steward_table.is_other(caller) ? data : or(get(local, 'plans'), data);
  return `${cut(steward_table.kept_path(where, caller, TITLING_SUFFIX), 0, -[...TITLING_SUFFIX].length)}.json`;
}

/* Why `text` cannot be the new title of `key`, or "" when check_title passes it. */
function title_refusal(plan, key, text, asked, ...rest) {
  const { via } = params(rest, { via: 'command' });
  const fault = truthy(plan) ? check_title(cut(basename(plan), 0, -'.json'.length), text, dirname(plan), asked)
    : title_fault(text, asked);
  if (!truthy(fault)) return '';
  const rule = truthy(plan) && !truthy(asked) ? title_rule(read_title(plan)) : null;
  const more = truthy(rule) && rule[0] === 'user' ? (_tool(via) ? SUGGEST_FIRST_TOOL : pct(SUGGEST_FIRST, key, key)) : '';
  return pct('%s.%s', fault, more);
}

function minutes(n) {
  const v = typeof n === 'boolean' ? Number(n) : n;
  return v < 1 ? 'under a minute' : v === 1 ? '1 minute' : pct('%d minutes', v);
}

/* SOON for the titling record beside plan `mine`, or "" when its last rename or suggestion is 30 minutes old or more. */
function soon_note(mine) {
  const n = recent_titling(mine);
  return n !== null && n !== undefined ? pct(SOON, minutes(n)) : '';
}

/* One more than the highest sequence number among the requests for `target` still in the relay folder, taken, being
   carried out or not. Best effort: a request written at the same moment can get the same number, and the window then
   orders by time. */
function next_seq(directory, target) {
  let top = 0;
  let names;
  try {
    names = fs.readdirSync(directory);
  } catch (_) {
    return 1;
  }
  for (const name of names) {
    if (name.endsWith(RESULT_SUFFIX) || name.endsWith('.tmp')
      || !(name.endsWith('.json') || name.includes('.taken-') || name.includes('.doing-'))) continue;
    let r;
    try {
      r = load_json(join(directory, name));
    } catch (_) {
      continue;
    }
    const seq = is_dict(r) && get(r, 'to') === target ? get(r, 'seq') : null;
    if (typeof seq === 'number' && Number.isInteger(seq) && seq > top) top = seq;
  }
  return top + 1;
}

/* Write `request` with its sequence number; [request file, result file]. */
function write_request(directory, request) {
  makedirs(directory);
  request.seq = next_seq(directory, request.to);
  const request_file = join(directory, request.id + REQUEST_SUFFIX);
  write_atomic(request_file, json_dumps(request, { ensure_ascii: false }));
  return [request_file, join(directory, request.id + RESULT_SUFFIX)];
}

/* OLD_BUILD for the first window that shows `sid`, or "" when none does. */
function old_build(data, sid) {
  const w = windows(data).find((x) => shows(x, sid));
  return w !== undefined ? pct(OLD_BUILD, or(get(w, 'name'), '(untitled)')) : '';
}

/* The window's answer at `file`, removed once read; null until a whole answer is there. */
function _answer(file) {
  let got;
  try {
    got = load_json(file);
  } catch (_) {
    return null;
  }
  try {
    fs.unlinkSync(file);
  } catch (_) { /* read all the same */ }
  got = is_dict(got) ? { ...got } : {};
  got.outcome = py_str(or(get(got, 'outcome'), ''));
  got.reason = py_str(or(get(got, 'reason'), ''));
  return got;
}

/* A window that closes before it starts on a request puts it back under its name; one still there at the end is
   withdrawn too. */
function wait_for(request_file, result_file, wait, claimed_wait) {
  const end_at = now() + wait;
  let taken_at = null;
  for (;;) {
    const got = _answer(result_file);
    if (got !== null) return [got, 'answered'];
    const t = now();
    if (taken_at === null && !exists(request_file)) taken_at = t;
    if (taken_at !== null) {
      if (t >= taken_at + claimed_wait) {
        try {
          fs.unlinkSync(request_file);
          return [null, 'untaken'];
        } catch (e) {
          if (!is_os_error(e)) throw e;
          return [null, 'unclear'];
        }
      }
    } else if (t >= end_at) {
      try {
        fs.unlinkSync(request_file);
        return [null, 'untaken'];
      } catch (e) {
        if (!is_os_error(e)) throw e;
        taken_at = t;
        continue;
      }
    }
    sleep(POLL);
  }
}

function _result(outcome, reason, local, more = {}) {
  const out = { outcome, reason };
  Object.assign(out, more);
  out.local = local;
  return out;
}

function _refused(local, check, reason) {
  local.check = check;
  return _result('refused', reason, local);
}

/* Writes `request` and waits; returns the window's answer with "local", or a result of our own. */
function _send(data, request, local, me, wait, claimed_wait) {
  const directory = join(data, RELAY_DIR);
  local.id = request.id;
  let files;
  try {
    files = write_request(directory, request);
  } catch (e) {
    if (!is_os_error(e)) throw e;
    return _result('failed', pct('the request could not be written (%s).%s', os_error_str(e), refused_write(e)), local);
  }
  const [got, how] = wait_for(files[0], files[1], wait, claimed_wait);
  if (got !== null) {
    local.answered = true;
    got.local = local;
    return got;
  }
  if (how === 'untaken') return _result('untaken', pct(UNTAKEN_AGENT_TOWER, _seconds(wait)), local);
  const tool = _tool(get(local, 'via'));
  return _result('unclear', tool || steward_table.is_other(me) ? pct(UNCLEAR_TOOL, _seconds(claimed_wait)) : UNCLEAR, local);
}

/* [the caller's key, the result's "local", the folder of the supervisors' table], the key "" when `caller` names no
   conversation. `data` is the plugin data folder a Claude Code caller was given; local.plans is the folder of Claude
   Code's plans. */
function _start(kind, caller, via, data) {
  const me = typeof caller === 'string' ? steward_table.managed_id(caller) : '';
  const local = { kind, via: via === 'command' || via === 'tool' ? via : 'tool', caller: me, key: '', name: '',
    notes: [], plans: steward_table.claude_plans(data) };
  return [me, local, steward_table.supervisors_dir(data)];
}

function _request(action, key, text, me, via, call, more = {}) {
  const request = { id: crypto.randomUUID(), action, to: key, text, at: Math.trunc(Date.now()), steward: me };
  Object.assign(request, more);
  Object.assign(request, { caller: me, via, call });
  return request;
}

/* The conversation's key parsed from `to`, recorded in `local` with its name; "" when it is not a key. */
function _target(local, to, ...rest) {
  const { table } = params(rest, { table: null });
  const key = typeof to === 'string' ? steward_table.managed_id(strip(to)) : '';
  local.key = key;
  local.name = truthy(key) ? (table !== null ? title(table, key) : key) : '';
  return key;
}

function _not_a_key(local, to) {
  return _refused(local, 'key', pct('%s is neither a Claude Code session id nor a key "<source id>:<session id>".',
    typeof to === 'string' && to ? to : py_repr(to)));
}

function _no_caller(local, caller) {
  return _refused(local, 'caller', pct('%s is not a conversation\'s key, so the request cannot name the supervisor making it.',
    typeof caller === 'string' && caller ? caller : py_repr(caller)));
}

function _source_refused(local, key) {
  if (steward_table.is_other(key) && !steward_table.allowed(key)) {
    return _refused(local, 'source', pct('a supervisor cannot send to conversations of %s.', steward_table.label_of(key)));
  }
  return null;
}

/**
 * Asks for `text` to be passed on to conversation `to` as the user's message (`action` "send"), or to be its new title
 * ("rename"). steward-relay.js also gives `said_at`, the time of the user's message in epoch milliseconds, which the
 * window checks in the supervisor's transcript.
 *   request_relay(caller, to, text, { action = 'send', asked = false, via = 'tool', data = null, wait = WAIT,
 *                 claimed_wait = RELAY_CLAIMED_WAIT, said_at = null })
 */
function request_relay(caller, to, text, ...rest) {
  const { action, asked: askedGiven, via, data: given, wait, claimed_wait, said_at } = params(rest, {
    action: 'send', asked: false, via: 'tool', data: null, wait: WAIT, claimed_wait: RELAY_CLAIMED_WAIT, said_at: null });
  const asked = truthy(askedGiven) || truthy(said_at);
  const call = { tool: TOOLS.relay, text, to, action, asked };
  const [me, local, data] = _start('relay', caller, via, given);
  local.action = action;
  if (!me) return _no_caller(local, caller);
  if (!ACTIONS.includes(action)) return _refused(local, 'action', pct('there is no action %r; use send or rename.', action));
  const key = _target(local, to);
  if (!key) return _not_a_key(local, to);
  const refused = _source_refused(local, key);
  if (refused) return refused;
  const body = typeof text === 'string' ? strip(text) : '';
  if (!body) return _refused(local, 'text', action === 'rename' ? 'the title is empty.' : 'the message is empty.');
  const table = steward_table.read(data);
  local.name = title(table, key);
  let why = not_lead(table, me, key, local.via);
  if (why) return _refused(local, 'lead', why);
  const mine = titling_plan(local, data, me);
  if (action === 'rename') {
    why = title_refusal(plan_of(local.plans, table, key), key, body, asked, local.via);
    if (why) return _refused(local, 'title', why);
    const soon = asked ? '' : soon_note(mine);
    if (soon) local.notes.push(soon);
  }
  const more = { term: steward_table.term_of(table, key) };
  if (action === 'rename' && asked) {
    more.asked = true;
    if (truthy(said_at)) more.saidAt = said_at;
  }
  if (action === 'rename' && steward_table.is_other(key)) more.source = steward_table.parse(key)[0];
  const request = _request(action, key, body, me, local.via, call, more);
  const got = _send(data, request, local, me, wait, claimed_wait);
  if (action === 'rename' && truthy(get(local, 'answered')) && get(got, 'outcome') === 'submitted' && !asked) {
    try {
      note_renamed(mine, key);
    } catch (e) {
      if (!is_os_error(e)) throw e;
      local.recordError = os_error_str(e);
    }
  }
  return got;
}

/**
 * Asks for a change of the supervisor's own list: tick (`op` "take") or untick ("drop") conversation `key`, given as a
 * key, a bare id or an exact title. It can also turn "All, including new ones" ("all") or "New conversations" ("new")
 * on or off (`value`). The window changes the list only when the user asked for it in the supervisor conversation.
 *   request_manage(caller, op, { key = '', value = '', via = 'tool', data = null, wait = WAIT, claimed_wait = CLAIMED_WAIT })
 */
function request_manage(caller, op, ...rest) {
  const { key, value, via, data: given, wait, claimed_wait } = params(rest, {
    key: '', value: '', via: 'tool', data: null, wait: WAIT, claimed_wait: CLAIMED_WAIT });
  const call = { tool: TOOLS.manage, text: '', op, key, value };
  const [me, local, data] = _start('manage', caller, via, given);
  local.action = op;
  if (!me) return _no_caller(local, caller);
  if (!OPS.includes(op)) return _refused(local, 'op', pct('there is no op %r; use take, drop, all or new.', op));
  let to;
  if (op === 'take' || op === 'drop') {
    const named = typeof key === 'string' ? strip(key) : '';
    if (!named) return _refused(local, 'key', 'no conversation was named.');
    local.key = steward_table.managed_id(named);
    local.name = named;
    to = named;
  } else {
    if (!SWITCH_VALUES.includes(value)) {
      return _refused(local, 'value', pct('%s takes on or off.', _tool(local.via) ? pct('op %s', op) : `--${op}`));
    }
    to = value;
  }
  return _send(data, _request(op, to, '', me, local.via, call), local, me, wait, claimed_wait);
}

/**
 * Asks to take conversation `key` over. With `ask` the window records the question to put to the user and gives its
 * words; without it, the window carries out the take-over the user agreed to.
 *   request_take_lead(caller, key, { ask = false, via = 'tool', data = null, wait = WAIT, claimed_wait = CLAIMED_WAIT })
 */
function request_take_lead(caller, key, ...rest) {
  const { ask: askGiven, via, data: given, wait, claimed_wait } = params(rest, {
    ask: false, via: 'tool', data: null, wait: WAIT, claimed_wait: CLAIMED_WAIT });
  const ask = truthy(askGiven);
  const call = { tool: TOOLS['take-lead'], text: '', key, ask };
  const [me, local, data] = _start('take-lead', caller, via, given);
  local.action = 'take-lead';
  if (!me) return _no_caller(local, caller);
  const k = _target(local, key);
  if (!k) return _not_a_key(local, key);
  const refused = _source_refused(local, k);
  if (refused) return refused;
  const table = steward_table.read(data);
  local.name = title(table, k);
  const said = take_lead_check(table, me, k, ask, local.via);
  if (truthy(said)) {
    if (said[0] === 'already') return _result('already', said[1], local);
    return _refused(local, 'lead', said[1]);
  }
  const request = _request('take-lead', k, '', me, local.via, call, { term: steward_table.term_of(table, k), ask });
  const got = _send(data, request, local, me, wait, claimed_wait);
  if (truthy(get(local, 'answered'))) {
    const lead = or(steward_table.steward_key(get(got, 'lead')), py_str(or(get(got, 'lead'), '')).toLowerCase());
    local.leadName = truthy(get(got, 'leadTitle')) ? pct('"%s" (%s)', get(got, 'leadTitle'), lead)
      : truthy(lead) ? steward_table.name_of(table, lead) : 'its lead';
  }
  return got;
}

/**
 * Asks to hand conversation `key` over to the supervisor the user agreed on. `text` is a short note the window sends
 * the conversation first.
 *   request_hand_over(caller, key, text, { via = 'tool', data = null, wait = WAIT, claimed_wait = CLAIMED_WAIT })
 */
function request_hand_over(caller, key, text, ...rest) {
  const { via, data: given, wait, claimed_wait } = params(rest, {
    via: 'tool', data: null, wait: WAIT, claimed_wait: CLAIMED_WAIT });
  const call = { tool: TOOLS['hand-over'], text, key };
  const [me, local, data] = _start('hand-over', caller, via, given);
  local.action = 'hand-over';
  if (!me) return _no_caller(local, caller);
  const k = _target(local, key);
  if (!k) return _not_a_key(local, key);
  const refused = _source_refused(local, k);
  if (refused) return refused;
  const body = typeof text === 'string' ? strip(text) : '';
  if (!body) return _refused(local, 'text', 'the note is empty.');
  const table = steward_table.read(data);
  local.name = title(table, k);
  const why = hand_over_check(table, me, k, local.via);
  if (why) return _refused(local, 'hand-over', why);
  const request = _request('hand-over', k, body, me, local.via, call, { term: steward_table.term_of(table, k) });
  const got = _send(data, request, local, me, wait, claimed_wait);
  if (truthy(get(local, 'answered'))) {
    const pending = get(or(get(or(steward_table.lead_entry(table, k), {}), 'pending'), {}), 'to');
    const raw = or(or(get(got, 'lead'), pending), '');
    const to = or(steward_table.steward_key(raw), py_str(raw).toLowerCase());
    local.leadName = truthy(get(got, 'leadTitle')) ? pct('"%s" (%s)', get(got, 'leadTitle'), to)
      : truthy(to) ? steward_table.name_of(table, to) : 'the other supervisor';
  }
  return got;
}

const MAX_MODEL_TEXT = 200;
// Once a window has taken a model change, it checks the caller (up to 10 seconds) and Agent Tower's setModel() settles
// within about 20 seconds.
const MODEL_CLAIMED_WAIT = 35.0;
const SAID_FIRST = "change a conversation's model only once the user has asked for it: run it again with --said-at and the "
  + 'time of the user\'s message, as steward-peek.js --said <your session id> prints it.';

/* The reason `value` is not a usable model or effort, or "" when it is. */
function _model_text(value, what) {
  if (typeof value !== 'string') return pct('the %s is not a string.', what);
  const chars = [...value];
  if (chars.length > MAX_MODEL_TEXT) return pct('the %s is longer than %d characters.', what, MAX_MODEL_TEXT);
  if (chars.some((ch) => ch.codePointAt(0) < 32 || ch.codePointAt(0) === 127)) return pct('the %s has a control character in it.', what);
  return '';
}

function _effort_words(effort) {
  return truthy(effort) ? pct(', effort %s', effort) : '';
}

/**
 * Writes a request for conversation `key` to use `model` and `effort` from its next message, as the user asked: ""
 * leaves that one as it is, and a new model that does not take the current effort gets its default one.
 * steward-relay.js gives `said_at`, the time of the user's message in epoch milliseconds, which the window checks in
 * the supervisor's transcript; the command is refused without it. When the conversation's model record lists
 * `choices`, the model has to be one of them, and the effort one of that model's efforts if it has any.
 *   request_model(caller, key, { model = '', effort = '', via = 'tool', data = null, wait = WAIT,
 *                 claimed_wait = MODEL_CLAIMED_WAIT, said_at = null })
 */
function request_model(caller, key, ...rest) {
  const { model, effort, via, data: given, wait, claimed_wait, said_at } = params(rest, {
    model: '', effort: '', via: 'tool', data: null, wait: WAIT, claimed_wait: MODEL_CLAIMED_WAIT, said_at: null });
  const call = { tool: TOOLS.model, text: '', key, model, effort };
  const [me, local, data] = _start('model', caller, via, given);
  local.action = 'model';
  if (!me) return _no_caller(local, caller);
  const k = _target(local, key);
  if (!k) return _not_a_key(local, key);
  const refused = _source_refused(local, k);
  if (refused) return refused;
  for (const [value, what] of [[model, 'model'], [effort, 'effort']]) {
    const why = _model_text(value, what);
    if (why) return _refused(local, what, why);
  }
  if (!model && !effort) return _refused(local, 'model', 'name a model, an effort or both.');
  if (local.via === 'command' && !truthy(said_at)) return _refused(local, 'said', SAID_FIRST);
  const table = steward_table.read(data);
  local.name = title(table, k);
  const why = not_lead(table, me, k, local.via);
  if (why) return _refused(local, 'lead', why);
  const plan = plan_of(local.plans, table, k);
  const rec = truthy(plan) ? read_model(plan) : null;
  if (truthy(rec)) {
    local.was = { model: rec.model, effort: rec.effort, label: rec.label };
    const { choices } = rec;
    if (truthy(choices)) {
      const listing = pct('; it can switch to: %s.', choices.map((c) => model_choice(c)).join(', '));
      const chosen = choices.find((c) => c.model === (model || rec.model));
      if (model && chosen === undefined) {
        return _refused(local, 'choices', pct('"%s" cannot switch to %s%s', local.name, model, listing));
      }
      // A model listed with no efforts may be one whose efforts the extension does not know: the window judges.
      if (effort && chosen !== undefined && truthy(chosen.efforts) && !chosen.efforts.includes(effort)) {
        return _refused(local, 'choices', pct('%s takes %s, not %s%s', model_name(chosen.label, chosen.model),
          chosen.efforts.join(', '), effort, listing));
      }
    }
    if ((!model || model === rec.model) && (!effort || effort === rec.effort)) {
      return _result('already', pct('Already: "%s" uses %s%s.', local.name, model_name(rec.label, rec.model),
        _effort_words(rec.effort)), local);
    }
  }
  const more = { model, effort, term: steward_table.term_of(table, k) };
  if (truthy(said_at)) more.saidAt = said_at;
  if (steward_table.is_other(k)) more.source = steward_table.parse(k)[0];
  return _send(data, _request('model', k, '', me, local.via, call, more), local, me, wait, claimed_wait);
}

/* ---- open, resume, close, archive, transfer and draft: the kinds steward-relay.js writes itself for a Claude Code or
   an Antigravity supervisor, here for the others' supervise_* tools, with the script's checks ---- */

// The agents a supervisor can open a conversation of, by the engine id an open names (Agent Tower's
// src/engines/registry.js), with their names.
const AGENTS = { claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity', opencode: 'OpenCode' };
// The source id of each agent's conversations. Whether one of them can be temporary is the window's or the conversation
// host's to say, which read the agent's program there (an agy before 1.5.19 deletes none): a temporary one is asked for
// of any agent, and a refusal comes back with the reason.
const AGENT_SOURCE = { claude: 'claude-code', codex: 'codex', antigravity: 'antigravity', opencode: 'opencode' };
const ROW = /^[0-9]+(\.[0-9]+)*$/;
// Agent Tower archives at most this many in one request, and moves at most this many.
const ARCHIVE_MAX = 50;
const TRANSFER_MAX = 100;
const MAX_REASON = 500;
// Agent Tower takes a request's text up to this length (src/supervisors/relay.js MAX_TEXT).
const MAX_TEXT = 4000;
// A tool call ends within about a minute: the window goes on with a resume that takes longer.
const ACTION_CLAIMED_WAIT = 40.0;
const SHOWN = {
  none: ' No tab was opened for it: it runs in the background, and the user sees it when they open it.',
  background: " Its tab opened in the background, so the user's window and tab did not change; Agent Tower told the user"
    + ' where it opened, with a Show button.',
  front: ' Its tab opened in front, and its window was brought to the front.',
};
/* For a conversation an open or a resume was asked to show in a tab that no window opened (the answer's "shownWhy"). */
const NOT_SHOWN = ' No tab was opened for it, though one was asked for: %s. It runs in the background, and the user sees it when they open it.';
/* How its tab came up, as the answer says. */
function shown_said(result, otherwise = '') {
  if (get(result, 'shown') === 'none' && truthy(get(result, 'shownWhy'))) return pct(NOT_SHOWN, get(result, 'shownWhy'));
  return get(result, 'shown') !== 'none' ? (own(SHOWN, py_str(get(result, 'shown'))) ? SHOWN[get(result, 'shown')] : '') : otherwise;
}
const OPENED = 'Opened: a new conversation was started and its first message sent.';
const LEADS = ' You are its lead supervisor.';
/* Room on a full list is the user's to make: supervise_manage's drop is carried out only at the user's request. */
const NOT_TICKED_TOOL = ' It was not ticked for you in the Supervisor panel (%s), so you do not manage it. Act on the reason in '
  + 'brackets, then tick it with supervise_manage, op take; when your list has 100 active conversations, first ask the '
  + 'user to untick one in the Supervisor panel, or wait until one is no longer active.';
const NOT_TICKED_UNSAID_TOOL = ' It was not ticked for you in the Supervisor panel, so you do not manage it; the window gave no '
  + 'reason. If your list has 100 active conversations, ask the user to untick one in the Supervisor panel, or wait until '
  + 'one is no longer active; then tick this one with supervise_manage, op take.';
const MADE_ROOM = ' To make room, the window unticked %s, the inactive conversation on your list that had been idle longest: '
  + 'your list held 1000 conversations, the most it can hold.';
const TEMPORARY = ' It is a temporary conversation: the session list does not show it, and it is deleted from disk a while after it is closed.';
// The name of a new worktree a supervisor opens a conversation in, one folder and branch name (git refuses a branch
// name that ends in .lock), and the most its start may have (Agent Tower's src/supervisors/open-worktree.js NAME and MAX_BASE).
const WORKTREE_NAME = /^(?!.*\.lock$)[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MAX_BASE = 200;
const IN_WORKTREE = ' It works in the new worktree %s, on the new branch %s; the worktree is registered as its own, so deleting the conversation offers to remove it.';
const NOT_TEMPORARY_SAID = ' It could not be made temporary (%s).';
const CLOSED = "Closed: the conversation's tab was closed; it is not deleted and can be opened again from the session list.";
const DRAFTED_HERE = "Drafted: it is now the draft of that question in Agent Tower's Answer view, in the VS Code window that "
  + 'shows you. Nothing was sent; the user may change it and send it as their own answer. Tell the user in one '
  + 'line that it is there.';
/* Where the conversation host put it in another window's Answer view, as its answer says (`where`). */
const DRAFTED_IN = {
  conversation: 'Drafted: it is now the draft of that question in Agent Tower\'s Answer view, in the VS Code window that '
    + 'shows that conversation, since no VS Code window shows you. Nothing was sent; the user may change it and send it '
    + 'as their own answer. Tell the user in one line that it is there, in the window that shows that conversation.',
  other: 'Drafted: it is now the draft of that question in Agent Tower\'s Answer view, in a VS Code window that shows '
    + 'neither you nor that conversation, since no window that shows either took it. Nothing was sent; the user may '
    + 'change it and send it as their own answer. Tell the user in one line that it is in the Answer view of another '
    + 'VS Code window.',
};

const ACTION_KINDS = ['open', 'resume', 'close', 'archive', 'transfer', 'draft'];

const _tool_name = (kind) => TOOLS[kind];

/* The key of a conversation named by `given` over the caller's list (steward_table.key_for), recorded in `local`:
   [key, refusal or null]. */
function _named(local, table, me, given) {
  if (typeof given !== 'string' || !strip(given)) return ['', _refused(local, 'key', 'no conversation was named.')];
  const [key, why] = steward_table.key_for(table, me, strip(given));
  if (why) return ['', _refused(local, 'key', `${why}.`)];
  if (!key) return ['', _not_a_key(local, given)];
  local.key = key;
  local.name = title(table, key);
  const refused = _source_refused(local, key);
  return refused ? ['', refused] : [key, null];
}

/* The keys `ids` names, words separated by white space, each once: [keys, refusal or null]. */
function _named_all(local, table, me, ids, most) {
  if (typeof ids !== 'string') return [[], _refused(local, 'ids', 'ids is the conversations\' keys, separated by spaces, as text.')];
  const keys = [];
  for (const n of ids.split(/\s+/).filter(Boolean)) {
    const [key, why] = steward_table.key_for(table, me, n);
    if (why) return [[], _refused(local, 'ids', `${why}.`)];
    if (!key) return [[], _not_a_key(local, n)];
    if (steward_table.is_other(key) && !steward_table.allowed(key)) {
      return [[], _refused(local, 'source', pct('a supervisor cannot act on conversations of %s.', steward_table.label_of(key)))];
    }
    if (!keys.includes(key)) keys.push(key);
  }
  if (!keys.length) return [[], _refused(local, 'ids', 'no conversation was named.')];
  if (keys.length > most) return [[], _refused(local, 'ids', pct('%d conversations were named; give at most %d at a time.', keys.length, most))];
  return [keys, null];
}

/* `title (key)` of `key`, or the key alone. */
function _who(table, key) {
  const t = steward_table.title_of(table, key);
  return t ? pct('"%s" (%s)', t, key) : key;
}

/* Why `worktree` and `base` cannot name a new worktree and the commit it starts from, or ""; "" for neither. */
function worktree_fault(worktree, base) {
  if (typeof worktree !== 'string' || typeof base !== 'string') return 'the worktree and its start are text.';
  if (base && !worktree) return 'a start needs a new worktree to start: name the worktree too.';
  if (!worktree) return '';
  if (!WORKTREE_NAME.test(worktree) || worktree.includes('..') || worktree.endsWith('.')) {
    return pct('the worktree name %r is not one branch and folder name: 1 to 64 letters, digits, dots, underscores and dashes, starting with a letter or a digit.', worktree.slice(0, 80));
  }
  if (base && ([...base].length > MAX_BASE || /[\s\u0000-\u001f\u007f]/.test(base) || base.startsWith('-'))) {
    return pct('the start %r is not a commit, branch or tag name.', base.slice(0, 80));
  }
  return '';
}

/* " It works in the new worktree <path>, on the new branch <branch>; ..." from an open's answer, or "". */
function in_worktree(result) {
  const w = is_dict(get(result, 'worktree')) ? get(result, 'worktree') : null;
  return w && typeof get(w, 'path') === 'string' && w.path ? pct(IN_WORKTREE, w.path, typeof get(w, 'branch') === 'string' && w.branch ? w.branch : '(unknown)') : '';
}

/**
 * Asks to start a new conversation in `folder` and to send it `text` as its first message: of `agent` (claude, codex, antigravity or opencode; the caller's own when ''), with `model` and
 * `effort` from its first message when given, which Agent Tower checks against what that agent lists. With `temp` it is
 * temporary, with `tab` its tab opens behind the one in front, with `show` in front, in the VS Code window whose
 * workspace folders hold `folder` most closely; by default it has no tab. With
 * `worktree` Agent Tower first makes a git worktree of that name, on a new branch of that name, in the main work tree
 * of `folder`'s repository (.claude/worktrees/<name>), from `base` or else the folder's HEAD, registers it as the new
 * conversation's and opens the conversation there; then the window's first folder need only be in that repository.
 *   request_open(caller, folder, text, { agent = '', model = '', effort = '', temp = false, tab = false, show = false,
 *                worktree = '', base = '', via = 'tool', data = null, wait = WAIT, claimed_wait = ACTION_CLAIMED_WAIT })
 */
function request_open(caller, folder, text, ...rest) {
  const { agent, model, effort, temp, tab, show, worktree, base, via, data: given, wait, claimed_wait } = params(rest, {
    agent: '', model: '', effort: '', temp: false, tab: false, show: false, worktree: '', base: '', via: 'tool', data: null, wait: WAIT, claimed_wait: ACTION_CLAIMED_WAIT });
  const [me, local, data] = _start('open', caller, via, given);
  local.action = 'open';
  if (!me) return _no_caller(local, caller);
  for (const [value, what] of [[agent, 'agent'], [model, 'model'], [effort, 'effort']]) {
    const why = _model_text(value, what);
    if (why) return _refused(local, what, why);
  }
  const chosen = {};
  for (const [k, v] of [['agent', agent], ['model', model], ['effort', effort], ['worktree', worktree], ['base', base]]) if (v) chosen[k] = v;
  const call = Object.assign({ tool: _tool_name('open'), text, folder, temp: truthy(temp) }, chosen, truthy(tab) ? { tab: true } : {}, truthy(show) ? { show: true } : {});
  if (typeof folder !== 'string' || !os_path.isabs(folder)) return _refused(local, 'folder', pct('the folder is an absolute path, not %r.', folder));
  const body = typeof text === 'string' ? strip(text) : '';
  if (!body) return _refused(local, 'text', 'the first message is empty.');
  if ([...body].length > MAX_TEXT) return _refused(local, 'text', pct('the first message is longer than %d characters.', MAX_TEXT));
  if (agent && !own(AGENTS, agent)) return _refused(local, 'agent', pct('there is no agent %r; name one of %s.', agent, Object.keys(AGENTS).join(', ')));
  if (effort && !model) return _refused(local, 'effort', 'an effort needs a model: the efforts depend on the model.');
  const tree_why = worktree_fault(worktree, base);
  if (tree_why) return _refused(local, 'worktree', tree_why);
  if (truthy(tab) && truthy(show)) return _refused(local, 'show', 'give tab or show, not both.');
  const own_source = steward_table.parse(me)[0];
  const opens = agent || Object.keys(AGENT_SOURCE).find((a) => AGENT_SOURCE[a] === own_source) || '';
  local.agent = opens;
  local.temp = truthy(temp);
  const more = Object.assign(truthy(temp) ? { temp: true } : {}, truthy(tab) ? { tab: true } : {}, truthy(show) ? { show: true } : {}, chosen);
  return _send(data, _request('open', folder, body, me, local.via, call, more), local, me, wait, claimed_wait);
}

/**
 * Asks to open conversation `to`, which no VS Code window shows, and to send it `text` once it is open, when given.
 *   request_resume(caller, to, text = '', { tab = false, show = false, via = 'tool', data = null, wait = WAIT,
 *                  claimed_wait = ACTION_CLAIMED_WAIT })
 */
function request_resume(caller, to, ...rest) {
  const { text, tab, show, via, data: given, wait, claimed_wait } = params(rest, {
    text: '', tab: false, show: false, via: 'tool', data: null, wait: WAIT, claimed_wait: ACTION_CLAIMED_WAIT });
  const call = Object.assign({ tool: _tool_name('resume'), text, to }, truthy(tab) ? { tab: true } : {}, truthy(show) ? { show: true } : {});
  const [me, local, data] = _start('resume', caller, via, given);
  local.action = 'resume';
  if (!me) return _no_caller(local, caller);
  if (typeof text !== 'string') return _refused(local, 'text', 'the message is text.');
  const table = steward_table.read(data);
  const [key, refused] = _named(local, table, me, to);
  if (refused) return refused;
  if (truthy(tab) && truthy(show)) return _refused(local, 'show', 'give tab or show, not both.');
  const why = not_lead(table, me, key, local.via);
  if (why) return _refused(local, 'lead', why);
  local.text = strip(text);
  const more = Object.assign({ term: steward_table.term_of(table, key), source: steward_table.parse(key)[0] }, truthy(tab) ? { tab: true } : {}, truthy(show) ? { show: true } : {});
  return _send(data, _request('resume', key, strip(text), me, local.via, call, more), local, me, wait, claimed_wait);
}

/**
 * Asks to close the tab of conversation `to`; one that is at work only with `confirmed`.
 *   request_close(caller, to, { confirmed = false, via = 'tool', data = null, wait = WAIT, claimed_wait = ACTION_CLAIMED_WAIT })
 */
function request_close(caller, to, ...rest) {
  const { confirmed, via, data: given, wait, claimed_wait } = params(rest, {
    confirmed: false, via: 'tool', data: null, wait: WAIT, claimed_wait: ACTION_CLAIMED_WAIT });
  const call = { tool: _tool_name('close'), text: '', to, confirmed: truthy(confirmed) };
  const [me, local, data] = _start('close', caller, via, given);
  local.action = 'close';
  if (!me) return _no_caller(local, caller);
  const table = steward_table.read(data);
  const [key, refused] = _named(local, table, me, to);
  if (refused) return refused;
  const why = not_lead(table, me, key, local.via);
  if (why) return _refused(local, 'lead', why);
  const more = Object.assign({ term: steward_table.term_of(table, key), source: steward_table.parse(key)[0] }, truthy(confirmed) ? { confirmed: true } : {});
  return _send(data, _request('close', key, '', me, local.via, call, more), local, me, wait, claimed_wait);
}

/**
 * Asks to archive the conversations `ids` names (keys or Claude Code session ids separated by spaces, at most
 * ARCHIVE_MAX) in Agent Tower's session list: those this supervisor leads; the user has to have asked for it there.
 *   request_archive(caller, ids, { via = 'tool', data = null, wait = WAIT, claimed_wait = ACTION_CLAIMED_WAIT })
 */
function request_archive(caller, ids, ...rest) {
  const { via, data: given, wait, claimed_wait } = params(rest, { via: 'tool', data: null, wait: WAIT, claimed_wait: ACTION_CLAIMED_WAIT });
  const call = { tool: _tool_name('archive'), text: '', ids };
  const [me, local, data] = _start('archive', caller, via, given);
  local.action = 'archive';
  if (!me) return _no_caller(local, caller);
  const table = steward_table.read(data);
  const [named, refused] = _named_all(local, table, me, ids, ARCHIVE_MAX);
  if (refused) return refused;
  local.named = named;
  local.skipped = named.filter((k) => not_lead(table, me, k, local.via)).map((k) => pct('Not archived: %s: %s', _who(table, k), not_lead(table, me, k, local.via)));
  const keys = named.filter((k) => !not_lead(table, me, k, local.via));
  if (!keys.length) return _refused(local, 'lead', 'you lead none of them.');
  const terms = {};
  for (const k of keys) terms[k] = steward_table.term_of(table, k);
  const more = { ids: keys, named, terms, term: steward_table.term_of(table, keys[0]) };
  return _send(data, _request('archive', keys[0], '', me, local.via, call, more), local, me, wait, claimed_wait);
}

/**
 * Asks to move the conversations `ids` names (at most TRANSFER_MAX) to `to`, a conversation of any agent a supervisor can
 * be (a Claude Code session id, or a key steward_table.allowed takes), which then leads them; the user has to have asked
 * for it there. With `auto`, one that New conversations brought this supervisor, to a supervisor, without the user's
 * request, `text` giving the reason.
 *   request_transfer(caller, to, ids, { auto = false, text = '', via = 'tool', data = null, wait = WAIT,
 *                    claimed_wait = ACTION_CLAIMED_WAIT })
 */
function request_transfer(caller, to, ids, ...rest) {
  const { auto, text, via, data: given, wait, claimed_wait } = params(rest, {
    auto: false, text: '', via: 'tool', data: null, wait: WAIT, claimed_wait: ACTION_CLAIMED_WAIT });
  const call = { tool: _tool_name('transfer'), text, to, ids, auto: truthy(auto) };
  const [me, local, data] = _start('transfer', caller, via, given);
  local.action = 'transfer';
  if (!me) return _no_caller(local, caller);
  const target = typeof to === 'string' ? steward_table.managed_id(strip(to)) : '';
  if (!target) return _refused(local, 'to', pct('%s is neither a Claude Code session id nor a key.', typeof to === 'string' && to ? to : py_repr(to)));
  if (steward_table.is_other(target) && !steward_table.allowed(target)) {
    return _refused(local, 'to', pct('a %s conversation cannot be a supervisor.', steward_table.label_of(target)));
  }
  if (target === me) return _refused(local, 'to', 'the target is this supervisor itself.');
  if (typeof text !== 'string') return _refused(local, 'text', 'the reason is text.');
  const reason = strip(text);
  if (truthy(auto) && !reason) return _refused(local, 'text', 'a move with auto needs its reason in text.');
  if (truthy(auto) && [...reason].length > MAX_REASON) return _refused(local, 'text', pct('the reason is longer than %d characters.', MAX_REASON));
  if (!truthy(auto) && reason) return _refused(local, 'text', 'only a move with auto takes a reason.');
  const table = steward_table.read(data);
  const [named, refused] = _named_all(local, table, me, ids, TRANSFER_MAX);
  if (refused) return refused;
  if (truthy(auto) && named.length !== 1) return _refused(local, 'auto', 'a move with auto takes exactly one conversation.');
  if (truthy(auto) && !own(table, target)) return _refused(local, 'auto', pct('%s is not a supervisor.', target));
  local.named = named;
  const joined = truthy(auto) ? steward_table.by_new(table, me) : [];
  const why = (key) => {
    const lead = steward_table.lead_of(table, key);
    if (key === target) return 'it is the target';
    if (own(table, key)) return 'it is a supervisor';
    if (!steward_table.manages(table, me, key)) return 'it is not on your list';
    if (truthy(lead) && lead !== me) return pct('it is led by %s; you observe it', steward_table.name_of(table, lead));
    if (truthy(auto) && !joined.includes(key)) {
      return 'it did not join your list through New conversations, or the user ticked, unticked or moved it since; move it only at the user\'s request';
    }
    return '';
  };
  local.skipped = named.filter(why).map((k) => pct('Not moved: %s: %s.', _who(table, k), why(k)));
  const keys = named.filter((k) => !why(k));
  if (!keys.length) return _refused(local, 'lead', 'none of them can be moved.');
  const terms = {};
  for (const k of keys) terms[k] = steward_table.term_of(table, k);
  const more = Object.assign({ ids: keys, named, saidAt: 0, terms }, truthy(auto) ? { auto: true } : {});
  return _send(data, _request('transfer', target, truthy(auto) ? reason : '', me, local.via, call, more), local, me, wait, claimed_wait);
}

/**
 * Asks to put `text` in Agent Tower's Answer view as the draft answer to the question on row `row` of conversation
 * `to`'s work plan.
 *   request_draft(caller, to, row, text, { via = 'tool', data = null, wait = WAIT, claimed_wait = ACTION_CLAIMED_WAIT })
 */
function request_draft(caller, to, row, text, ...rest) {
  const { via, data: given, wait, claimed_wait } = params(rest, { via: 'tool', data: null, wait: WAIT, claimed_wait: ACTION_CLAIMED_WAIT });
  const call = { tool: _tool_name('draft'), text, to, row };
  const [me, local, data] = _start('draft', caller, via, given);
  local.action = 'draft';
  if (!me) return _no_caller(local, caller);
  const table = steward_table.read(data);
  const [key, refused] = _named(local, table, me, to);
  if (refused) return refused;
  if (typeof row !== 'string' || !ROW.test(row)) return _refused(local, 'row', pct('the row is a row number such as 3 or 2.1, not %r.', row));
  const body = typeof text === 'string' ? strip(text) : '';
  if (!body) return _refused(local, 'text', 'the answer is empty.');
  const why = not_lead(table, me, key, local.via);
  if (why) return _refused(local, 'lead', why);
  return _send(data, _request('draft', key, body, me, local.via, call, { term: steward_table.term_of(table, key), row }), local, me, wait, claimed_wait);
}

/* The line on whether a conversation a supervisor opened or resumed was ticked for it. */
function _ticked(result) {
  if (get(result, 'ticked') === true) {
    const m = is_dict(get(result, 'madeRoom')) ? get(result, 'madeRoom') : {};
    const key = typeof get(m, 'key') === 'string' ? m.key : '';
    const room = key ? pct(MADE_ROOM, typeof get(m, 'title') === 'string' && m.title ? pct('"%s" (%s)', m.title, key) : key) : '';
    return TICKED + room + LEADS;
  }
  if (get(result, 'ticked') === false) {
    const why = get(result, 'tickedReason');
    return typeof why === 'string' && strip(why) ? pct(NOT_TICKED_TOOL, why.replace(/\.+$/, '')) : NOT_TICKED_UNSAID_TOOL;
  }
  return '';
}

/* [the lines describe() gives for the six kinds above, whether it was done]. */
function _action_said(result, kind, local, lines, outcome, reason) {
  const fail = () => [[...lines, `${outcome === 'uncertain' ? 'Unclear whether it was done' : 'Not done'}: ${end(reason || outcome || 'no answer')}`], false];
  if (kind === 'open') {
    const sid = py_str(or(get(result, 'sessionId'), ''));
    const key = py_str(or(get(result, 'key'), ''));
    const named = key ? pct('Its key: %s', key) : sid ? pct('Session id: %s', sid) : 'Its key was not known yet; it is in the Supervisor panel.';
    /* Started, its first message not sent: it is there, under its key, for a resume rather than another open. */
    if (outcome !== 'submitted' && get(result, 'opened') === true && (sid || key)) {
      const place = get(result, 'shown') === 'none' ? 'with no tab' : 'in a VS Code window';
      lines.push(pct('Opened a new conversation %s, but %s: %s.%s', place, outcome === 'uncertain' ? 'it is unclear whether the message was sent' : 'the message was not sent',
        end(reason || outcome).replace(/\.+$/, ''), _ticked(result)));
      lines.push(named);
      return [lines, false];
    }
    if (outcome !== 'submitted') return fail();
    const agent = typeof get(result, 'agent') === 'string' && result.agent ? result.agent : '';
    const model = typeof get(result, 'model') === 'string' && result.model ? result.model : '';
    const effort = typeof get(result, 'effort') === 'string' && result.effort ? result.effort : '';
    const what = agent || model ? pct(' It is a%s %s conversation%s.', /^[AEIOU]/.test(AGENTS[agent] || 'a') ? 'n' : '', AGENTS[agent] || 'new',
      model ? pct(', started with %s%s', model, _effort_words(effort)) : '') : '';
    const made = get(local, 'temp') !== true ? '' : get(result, 'temporary') === true ? TEMPORARY
      : pct(NOT_TEMPORARY_SAID, or(get(result, 'temporaryReason'), 'the window did not say why'));
    lines.push(OPENED + what + in_worktree(result) + shown_said(result, own(SHOWN, py_str(get(result, 'shown'))) ? SHOWN[get(result, 'shown')] : '') + _ticked(result) + made);
    lines.push(named);
    return [lines, true];
  }
  if (kind === 'resume') {
    const place = get(result, 'shown') === 'none' ? 'with no tab' : 'in a VS Code window';
    const shown = shown_said(result, ' It runs in the background, and the user sees it when they open it.');
    const sent = truthy(get(local, 'text'));
    if (outcome === 'submitted') {
      return [[...lines, pct('Opened: the conversation was opened %s%s%s%s', place, sent ? ", and the message was sent as the user's message." : '.', shown, _ticked(result))], true];
    }
    if (get(result, 'opened') === true) {
      return [[...lines, pct('Opened %s, but %s: %s.%s', place, outcome === 'uncertain' ? 'it is unclear whether the message was sent' : 'the message was not sent',
        end(reason || outcome).replace(/\.+$/, ''), _ticked(result))], false];
    }
    return fail();
  }
  /* With a reason, the conversation had no tab, and the reason says what closing it did. */
  if (kind === 'close') return outcome === 'submitted' ? [[...lines, truthy(reason) ? `Closed: ${end(reason)}` : CLOSED], true] : fail();
  if (kind === 'draft') {
    if (outcome === 'drafted') return [[...lines, own(DRAFTED_IN, py_str(get(result, 'where'))) ? DRAFTED_IN[get(result, 'where')] : DRAFTED_HERE], true];
    if (outcome === 'kept') return [[...lines, 'Not drafted: the user has written their own answer to it there, and that stays.'], false];
    return [[...lines, `Not drafted: ${end(reason || outcome || 'no answer')}`], false];
  }
  /* archive and transfer: a line for each conversation, those refused before the request first. */
  const skipped = iter_of(or(get(local, 'skipped'), [])).filter((s) => typeof s === 'string');
  const each = iter_of(or(get(result, 'results'), [])).filter(is_dict);
  if (kind === 'transfer') {
    const said = _said_line(result);
    if (said) lines.push(said);
  }
  if (!each.length) return [[...lines, ...skipped, `Not done: ${end(reason || outcome || 'no answer')}`], false];
  const done = kind === 'archive' ? 'archived' : 'moved';
  for (const e of each) {
    const who = py_str(or(get(e, kind === 'archive' ? 'sessionId' : 'key'), ''));
    const name = truthy(get(e, 'title')) ? pct('"%s" (%s)', get(e, 'title'), who) : who;
    /* An archived one comes with a reason when there was nothing to do, as for one archived already. */
    const why = kind === 'archive' && get(e, 'outcome') === done && typeof get(e, 'reason') === 'string' ? get(e, 'reason') : '';
    lines.push(get(e, 'outcome') === done ? (why ? pct('Archived: %s: %s', name, end(why)) : pct('%s: %s.', kind === 'archive' ? 'Archived' : 'Moved', name))
      : pct('Not %s: %s: %s', done, name, end(or(get(e, 'reason'), or(get(e, 'outcome'), 'no reason given')))));
  }
  lines.push(...skipped);
  if (kind === 'transfer' && typeof get(result, 'targetLine') === 'string' && result.targetLine) lines.push(result.targetLine);
  const all = each.every((e) => get(e, 'outcome') === done) && !skipped.length;
  return [lines, all];
}

/* [the lines describe() gives for a model change the window answered, whether it was done]. */
function _model_said(result, local, name) {
  const outcome = py_str(or(get(result, 'outcome'), ''));
  const reason = py_str(or(get(result, 'reason'), ''));
  const text = (k) => (typeof get(result, k) === 'string' ? get(result, k) : '');
  const current = pct('%s%s', model_name(text('label'), text('model')), _effort_words(text('effort')));
  if (outcome === 'unchanged') return [[pct('Already: "%s" uses %s.', name, current)], true];
  if (outcome !== 'set') return [[pct('Not done: %s', end(reason || outcome || 'no answer'))], false];
  const was = is_dict(get(result, 'from')) ? get(result, 'from') : {};
  const old = typeof get(was, 'model') === 'string' ? get(was, 'model') : '';
  const known = or(get(local, 'was'), {});
  const label = get(known, 'model') === old ? get(known, 'label') : '';
  const effort = typeof get(was, 'effort') === 'string' ? get(was, 'effort') : '';
  const then = pct('%s%s', model_name(text('label'), text('model')), text('effort') ? `${_effort_words(text('effort'))},` : '');
  return [[pct('Set: "%s" uses %s from its next message (it used %s%s). A turn running now keeps the old one.',
    name, then, model_name(label, old), _effort_words(effort))], true];
}

/* time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(seconds)). */
function utc_second(seconds) {
  const d = new Date(Math.floor(seconds) * 1000);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} `
    + `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
}

function _said_line(result) {
  const said = is_dict(get(result, 'said')) ? get(result, 'said') : {};
  if (!truthy(get(said, 'text'))) return '';
  const at = or(get(said, 'at'), 0);
  if (typeof at !== 'number' && typeof at !== 'boolean') {
    throw new TypeError(`unsupported operand type(s) for /: '${type_name(at)}' and 'int'`);
  }
  return pct('The user\'s message that asked for it: %s UTC, "%s"', utc_second(Number(at) / 1000), get(said, 'text'));
}

/* [the lines describe() gives, whether steward-relay.js exits 0 for it]. */
function _said(result, kind) {
  const local = is_dict(get(result, 'local')) ? get(result, 'local') : {};
  const outcome = py_str(or(get(result, 'outcome'), ''));
  const reason = py_str(or(get(result, 'reason'), ''));
  const lines = iter_of(or(get(local, 'notes'), [])).filter((n) => typeof n === 'string' && n);
  const action = or(get(local, 'action'), '');
  const key = or(get(local, 'key'), '');
  const name = or(or(get(local, 'name'), get(local, 'key')), '');
  const tool = _tool(get(local, 'via'));
  if (!truthy(get(local, 'answered'))) {
    if (outcome === 'already') return [[...lines, reason], true];
    if (outcome === 'unclear' && kind === 'resume') {
      return [[...lines, pct('Still opening: the VS Code window took the request, and Agent Tower is opening the conversation; a long '
        + 'one can take a few minutes to load, and %s. Check later with supervise_peek, key %s, whether it is open.',
      truthy(get(local, 'text')) ? 'the message is sent once it has' : 'nothing more is needed', key)], false];
    }
    if (outcome === 'unclear') return [[...lines, `Unclear whether it was done: ${reason}`], false];
    const head = kind === 'relay' && action === 'send' && get(local, 'check') === 'lead' ? 'Not sent' : 'Not done';
    const skipped = iter_of(or(get(local, 'skipped'), [])).filter((s) => typeof s === 'string');
    return [[...lines, ...skipped, `${head}: ${reason}`], false];
  }
  if (ACTION_KINDS.includes(kind)) return _action_said(result, kind, local, lines, outcome, reason);
  if (kind === 'relay') {
    if (action === 'rename') {
      const said = _said_line(result);
      if (said) lines.push(said);
      if (truthy(get(local, 'recordError'))) lines.push(pct('Your titling record could not be written (%s).', get(local, 'recordError')));
    }
    if (outcome === 'submitted') {
      const head = action === 'rename' ? 'Renamed.' : SAID.submitted;
      lines.push(head + (get(result, 'ticked') === true ? TICKED : ''));
      const dropped = iter_of(or(get(result, 'dropped'), [])).filter((d) => typeof d === 'string');
      if (dropped.length) lines.push(pct(DROPPED, dropped.map((d) => `"${d}"`).join(', ')));
      return [lines, true];
    }
    if (outcome === 'drafted' && action === 'send') return [[...lines, DRAFTED], false];
    if (outcome === 'queued' && action === 'send') return [[...lines, `${SAID.queued}: ${end(reason || outcome)}`], true];
    const line = action === 'send' ? (own(SAID, outcome) ? SAID[outcome] : 'Not sent')
      : (outcome !== 'uncertain' ? 'Not done' : SAID.uncertain);
    return [[...lines, `${line}: ${reason || outcome}`], false];
  }
  if (kind === 'manage') {
    return [[...lines, `${outcome === 'submitted' ? 'Done' : 'Not done'}: ${end(reason || outcome)}`], outcome === 'submitted'];
  }
  if (kind === 'take-lead') {
    const question = get(result, 'question');
    if (outcome === 'ask' && typeof question === 'string' && strip(question)) {
      const then = tool ? pct('call supervise_take_lead with key %s and ask false', key)
        : pct('run steward-relay.js --take-lead %s, without --ask', key);
      return [[...lines, pct('Ask the user this, word for word, and end your turn without acting on the conversation:\n\n%s\n\n'
        + "Only a clear yes in the user's next message counts. Then %s. Otherwise take nothing over, and "
        + 'say so in one line.', strip(question), then)], true];
    }
    if (outcome === 'pending') {
      return [[...lines, pct('Agreed: %s is asked to hand "%s" over to you, and leads it until then, at most 10 minutes. A '
        + 'notice tells you when you lead it; send it nothing before that.', or(get(local, 'leadName'), 'its lead'), name)], true];
    }
    if (outcome === 'lead') {
      return [[...lines, pct('You lead "%s" now. A notice asks you to tell the conversation so; do that before you go on with '
        + 'what the user asked.', name)], true];
    }
    return [[...lines, `Not done: ${end(reason || outcome || 'no answer')}`], false];
  }
  if (kind === 'model') {
    const [said, done] = _model_said(result, local, name);
    return [[...lines, ...said], done];
  }
  if (kind === 'hand-over') {
    const who = or(get(local, 'leadName'), 'the other supervisor');
    if (outcome === 'submitted') {
      return [[...lines, pct('Handed over: the note was sent to "%s", and %s leads it now; you observe it.', name, who)], true];
    }
    if (outcome === 'kept') {
      return [[...lines, pct('Handed over: the note did not reach "%s" now, so it is shown the note at its next turn; %s '
        + 'leads it now and you observe it.', name, who)], true];
    }
    if (outcome === 'uncertain') return [[...lines, `Unclear whether it was handed over: ${end(reason || outcome)}`], false];
    return [[...lines, `Not done: ${end(reason || outcome || 'no answer')}`], false];
  }
  return [[...lines, `${outcome || 'Not done'}: ${reason}`], false];
}

/* `result` of the request function for `kind` ("relay", "manage", "take-lead", "hand-over", "model", "open", "resume",
   "close", "archive", "transfer" or "draft") in the words the model is given: one or two sentences, or a line for each
   conversation of an archive or a move. */
function describe(result, kind) {
  return _said(is_dict(result) ? result : {}, kind)[0].join('\n');
}

/* Whether the request was carried out. */
function succeeded(result, kind) {
  return _said(is_dict(result) ? result : {}, kind)[1];
}

module.exports = {
  RELAY_DIR, REQUEST_SUFFIX, RESULT_SUFFIX, WAIT, RELAY_CLAIMED_WAIT, CLAIMED_WAIT, POLL, TOOLS, ACTIONS, OPS, SWITCH_VALUES,
  SAID, DROPPED, DRAFTED, TICKED, SOON, SUGGEST_FIRST, SUGGEST_FIRST_TOOL, OLD_BUILD, CARRIED_BY, UNTAKEN_AGENT_TOWER,
  UNCLEAR, UNCLEAR_TOOL, windows, shows, title, end, _seconds, _tool, _ask_how, not_lead, take_lead_check, hand_over_check,
  plan_of, titling_plan, title_refusal, minutes, soon_note, next_seq, write_request, old_build, _answer, wait_for,
  _result, _refused, _send, _start, _request, _target, _not_a_key, _no_caller, _source_refused, request_relay,
  request_manage, request_take_lead, request_hand_over, MAX_MODEL_TEXT, MODEL_CLAIMED_WAIT, SAID_FIRST, _model_text,
  _effort_words, request_model, _model_said, _said_line, _said, describe, succeeded,
  AGENTS, AGENT_SOURCE, ARCHIVE_MAX, TRANSFER_MAX, MAX_REASON, ACTION_CLAIMED_WAIT, ACTION_KINDS,
  request_open, request_resume, request_close, request_archive, request_transfer, request_draft,
  WORKTREE_NAME, MAX_BASE, IN_WORKTREE, worktree_fault, in_worktree,
};
