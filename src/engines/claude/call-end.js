// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code subagent's call ended, as the label Claude Code's panel shows after it in the subagent's tool list
 * (2.1.352): Done, Not delivered, Withheld, Declined, Stopped, Interrupted, Not run, Blocked or Failed. It is read
 * from what the program says of the call in its messages: whether the result is an error, the result's words, the
 * tool's name, the program's own account of the call (tool_use_result) for a message that answers it alone, and the
 * program's entry for the result in tool_result_meta:
 *   non_execution_kind   why the call did not run: 'user-rejected', 'interrupted', 'cancelled', 'unanswered', 'cut',
 *                        'blocked', 'permission-rule', 'automode-blocked', 'automode-unavailable',
 *                        'automode-parsing-error'
 *   stop_kind            'user-rejected' where non_execution_kind is missing
 *   permission_decision  what decided the refusal: { decision, source, reason_type }
 *   before_run           the call never ran
 *   remedy               { long_sleep: true } for a shell call refused as a long wait, { kind: 'check_failed',
 *                        check_failure } for one auto mode could not check (checkFailureOf())
 * A call the user turned down (kind user-rejected, from the entry or, for a message answering that call alone, from an
 * account that is the program's "User rejected tool use") is Blocked where the settings refused it (a decision by the
 * settings with no reason type) or, with no decision, where the program's words say it needs an approval that was not
 * given; Declined where the user said no to it on the page (`saidNo`), or where its entry says it never ran and its kind
 * is not one made from the account; and otherwise Stopped, as the panel takes a subagent's call it did not refuse
 * itself to have been stopped with the subagent. A call with no kind is Not run, Blocked or Failed (subCallKind(),
 * callEnd()).
 * A result that is not an error still ends Failed when the program's own words in it say the call failed (callEnd()'s
 * `failed`, which the engine sets for a WebSearch whose result ends "Web search error: <code>", web-search-hits.js), as
 * the panel's agent map does. mapper.js uses callEnd() for each result of a subagent's call while the conversation runs,
 * and history.js for each one its transcript keeps (its `end`, which the page draws); mapper.js and history.js use
 * agentStopped() for the result of the Agent call that starts a subagent.
 *
 * A call of the conversation itself (not a subagent's) is read as the panel reads one there (rowKind(), heldWord()):
 * the reason it did not run comes from the entry's non_execution_kind together with its permission_decision
 * (decision, source, reason_type), which tells a refusal by the settings from one by the user; where that reason leaves
 * the word to the result, heldWord() gives it, and the user's own answers are the engine's `outcome` (mapper.js
 * resultOutcome()).
 */

/* How a declined call's result begins, and how it begins when the user stopped the turn rather than said no. */
const DECLINED_HEAD = 'The user doesn\'t want to proceed with this tool use.';
const STOP_HEAD = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing';
const INTERRUPTED_HEAD = '[Request interrupted by user';
const WITHHELD_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode', 'Edit', 'Read', 'Write', 'Glob', 'Grep', 'NotebookEdit', 'TodoWrite', 'WebFetch', 'WebSearch']);
const withheldHead = (tool) => `${tool} ran, and a plugin withheld its result: `;
/* The program's refusals in the result's words alone: a long wait it blocked, a file the settings deny, and a call
   cancelled because another one made with it failed. The program writes them inside its <tool_use_error> wrapper,
   which the engine's result text leaves out (mapper.js resultText). */
const SLEEP_BLOCKED = /^(?:<tool_use_error>)?Blocked: (?:standalone )?(?:sleep|Start-Sleep) .+ to work around this block\.(?:<\/tool_use_error>)?$/s;
const FILE_DENIED = new Set(['File is in a directory that is denied by your permission settings.',
  'File is covered by a Read deny rule in your permission settings and cannot be edited.',
  'File is covered by a Read deny rule in your permission settings and cannot be written.']);
const PARALLEL_CANCELLED = /^(?:<tool_use_error>)?Cancelled: parallel tool call [^\n]{1,200} errored(?:<\/tool_use_error>)?$/;
const SHELLS = new Set(['Bash', 'PowerShell']);
/* Refusal kinds from auto mode or from a permission decision. A call refused with one of them, or by a permission rule,
   is Blocked unless its result is its own MCP server's refusal (ownMcpRefusal()). */
const AUTO_OR_DECIDED_KINDS = new Set(['blocked', 'automode-blocked', 'automode-unavailable', 'automode-parsing-error']);
/* The program's account of a call the user turned down (tool_use_result). */
const REJECTED_ACCOUNT = 'User rejected tool use';
/* The program's words for a call that needs an approval the user did not give, which a subagent's call turned down
   with no decision is Blocked for; the panel reads the result's first NEEDS_APPROVAL_CHARS characters. */
const NEEDS_APPROVAL = /requires? approval|haven't granted it yet/;
const NEEDS_APPROVAL_CHARS = 300;
/* What the program writes after the refusal sentence when it stopped a call while it ran, correcting that sentence. One
   of two endings follows: the changes it may have written, or the files it may have sent. */
const RAN_CORRECTION = `${STOP_HEAD} and wait for the user to tell you how to proceed. Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and `;
const CORRECTED = /Correction to the text|stopped while running/;
/* The result of a call whose request was withdrawn before anyone answered it. */
const ABORTED = 'Aborted';

/* Whether SendMessage's result is { success: false } with no `delivery` field, which means the message was not
   delivered. */
function notDelivered(text) {
  try {
    const r = JSON.parse(String(text || ''));
    return !!r && typeof r === 'object' && r.success === false && r.delivery === undefined;
  } catch (_) { return false; }
}

/* The program's sentences for a refusal that count a permission rule's refusal declined, as the panel reads them: the
   user said no, alone, with the note after it or with the words they gave; a subagent's call refused; the user kept
   planning; a call rejected on another surface. */
const REFUSED_LEAD = `${DECLINED_HEAD} The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). `;
const DECLINED_NOTE = '\n\nNote: The user\'s next message may contain a correction or preference. Pay close attention \u2014 if they explain what went wrong or how they\'d prefer you to work, consider saving that to memory for future sessions.';
const SUBAGENT_REFUSED = 'Permission for this tool use was denied. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). Try a different approach or report the limitation to complete your task.';
const ELSEWHERE_REFUSED = /^(?:Denied by user|User rejected (?:the tool call|[\w-]{1,200})\. Please acknowledge this and suggest alternative approaches\.)$/;
function ruleDeclined(text) {
  const t = String(text || '');
  const stop = `${REFUSED_LEAD}STOP what you are doing and wait for the user to tell you how to proceed.`;
  return t === stop || t === stop + DECLINED_NOTE || t === SUBAGENT_REFUSED || t.startsWith(`${REFUSED_LEAD}The user provided the following reason for the rejection: `)
    || t.startsWith(`${REFUSED_LEAD}To tell you how to proceed, the user said:\n`) || t.startsWith('User chose to stay in plan mode') || ELSEWHERE_REFUSED.test(t);
}

/*
 * Why a subagent's call did not run, as the panel works it out for a subagent's result: '' for none (no
 * non_execution_kind, and not turned down by the account); 'unanswered' where the request got no answer (`unanswered`,
 * unansweredOf() of its message); 'interrupted' for one interrupted, cancelled, or whose permission rule's request was
 * withdrawn (source user_abort); 'blocked' for one a hook refused, or one the decision refused by a reason type of its
 * own; for one the user turned down (see the head of this file), 'blocked', 'user-rejected' (Declined) or 'interrupted'
 * (Stopped); else the kind the program gives. `account` is the program's account of the call where the message
 * answers it alone, `text` its result, and `saidNo` whether the user said no to it on the page before its result came.
 */
function subCallKind(entry, { text = '', account = undefined, saidNo = false, unanswered = false } = {}) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const d = e.permission_decision && typeof e.permission_decision === 'object' ? e.permission_decision : null;
  const byAccount = e.stop_kind === 'user-rejected' || account === REJECTED_ACCOUNT;
  const kind = typeof e.non_execution_kind === 'string' && e.non_execution_kind ? e.non_execution_kind : byAccount ? 'user-rejected' : '';
  if (!kind) return '';
  if (unanswered || kind === 'unanswered') return 'unanswered';
  if (kind === 'interrupted' || kind === 'cancelled' || (kind === 'permission-rule' && !!d && d.source === 'user_abort')) return 'interrupted';
  if (d && d.decision !== 'accept' && (d.source === 'hook' || (kind !== 'user-rejected' && d.reason_type !== undefined))) return 'blocked';
  if (kind !== 'user-rejected') return kind;
  if (d ? d.decision === 'reject' && d.source === 'config' && d.reason_type === undefined : NEEDS_APPROVAL.test(String(text || '').slice(0, NEEDS_APPROVAL_CHARS))) return 'blocked';
  return saidNo || (e.before_run === true && !byAccount) ? 'user-rejected' : 'interrupted';
}

/*
 * How call `tool` ended, given its result `text`, whether that is an error, its tool_result_meta `entry` (null for
 * none), `failed` (see the head of this file), and for subCallKind() the program's `account` of it where its message
 * answers it alone, `saidNo` and `unanswered`. A call with no kind that the panel has no word for (a result that
 * says the call stopped, was refused or was cancelled with another included) is Failed, unless it is a long wait the
 * program refused (Not run) or the program's words say it blocked the call (Blocked).
 */
function callEnd({ tool = '', text = '', isError = false, entry = null, failed = false, account = undefined, saidNo = false, unanswered = false } = {}) {
  const t = String(text || '');
  const name = String(tool || '');
  const e = entry && typeof entry === 'object' ? entry : {};
  const remedy = e.remedy && typeof e.remedy === 'object' ? e.remedy : {};
  if (!isError) return failed === true ? 'Failed' : name === 'SendMessage' && notDelivered(t) ? 'Not delivered' : 'Done';
  const kind = subCallKind(e, { text: t, account, saidNo, unanswered });
  if (kind === 'user-rejected') return t.startsWith(RAN_CORRECTION) || (e.rewritten_by_plugin === true && CORRECTED.test(t)) ? 'Stopped' : 'Declined';
  if (kind === 'interrupted' || kind === 'cancelled' || kind === 'unanswered') return 'Stopped';
  if (kind === 'cut') return 'Interrupted';
  if (kind === 'permission-rule') {
    const d = e.permission_decision && typeof e.permission_decision === 'object' ? e.permission_decision : {};
    if (d.source === 'user_reject' && !d.reason_type) return t.startsWith(ABORTED) ? 'Stopped' : 'Declined';
    if (t === ABORTED) return 'Stopped';
    if (ruleDeclined(t)) return 'Declined';
  }
  if ((SHELLS.has(name) && remedy.long_sleep === true) || (AUTO_OR_DECIDED_KINDS.has(kind) && !!checkFailureOf(e))) return 'Not run';
  if ((AUTO_OR_DECIDED_KINDS.has(kind) || kind === 'permission-rule') && !ownMcpRefusal(name, t)) return 'Blocked';
  if (WITHHELD_TOOLS.has(name) && t.startsWith(withheldHead(name))) return 'Withheld';
  if (!ownMcpRefusal(name, t) && blockedInWords(name, t)) return 'Blocked';
  return 'Failed';
}

/* The first words Claude Code writes in the result of a call that did not run to its end: the user stopped the turn,
   the session or the program's process ended before the call did, or the turn was ended to deliver a message. */
const UNFINISHED_HEADS = Object.freeze([INTERRUPTED_HEAD, '[Request interrupted: the session ended', '[This turn ended before it finished.]',
  '[Agent call interrupted: ', '[Tool call did not complete: ', '[Tool call interrupted: ', '[Tool call result not in this copy: ']);

/* Whether the error result `text` of an Agent call counts its subagent as stopped: the user declined the call, or the
   call was cut short (UNFINISHED_HEADS). The Claude Code panel's agent map counts such a subagent stopped, and the
   panel's "N agents failed" count leaves it out. */
function agentStopped(text) {
  const t = String(text || '');
  return t.startsWith(DECLINED_HEAD) || UNFINISHED_HEADS.some((h) => t.startsWith(h));
}

/* ---------- the conversation's own calls ---------- */

/* The kinds rowKind() gives a call the settings or auto mode turned down, which the panel says Blocked for, and the
   ones of them that auto mode or a permission decision gives (all but a permission rule's). */
const ROW_BLOCKED = new Set(['blocked', 'permission-rule', 'automode-blocked', 'automode-unavailable', 'automode-parsing-error']);
const AUTO_OR_DECIDED = new Set(['blocked', 'automode-blocked', 'automode-unavailable', 'automode-parsing-error']);
/* The reasons an automode-unavailable entry's remedy gives for auto mode not checking a call. */
const CHECK_FAILURES = new Set(['timed_out', 'rate_limited', 'overloaded', 'server_error', 'connection_failed', 'response_ended', 'other']);
/* The risks a permission-rule entry's remedy names for a delete the safety check refused. */
const REMOVAL_RISKS = new Set(['top_folder', 'working_folder', 'variable_target', 'command_output', 'unknown_target', 'unread_command']);

/* Whether message or transcript record `m`, which holds results of calls, says their permission request was never
   answered: the program's process ended first (interruptedByShutdown), or the request's stream closed
   (toolDenialUnanswered). */
function unansweredOf(m) {
  const x = m && typeof m === 'object' ? m : {};
  return x.interruptedByShutdown === true || x.toolDenialUnanswered === 'stream-closed';
}

/*
 * Why a call of the conversation itself did not run, as the panel works it out from the program's `entry` for its
 * result: its non_execution_kind (stop_kind 'user-rejected' where that is missing) and its permission_decision.
 * 'unanswered' as the entry has it (a caller sets that kind for a message unansweredOf() holds); 'interrupted' for a
 * call interrupted or cancelled, and for one whose request was withdrawn (permission-rule, source user_abort);
 * 'blocked' for one a hook refused, or one a rule, a mode or the settings turned down by the decision, and for a
 * refusal the decision gives with no kind by a rule; else the kind the program gives; '' for none.
 */
function rowKind(entry) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const d = e.permission_decision && typeof e.permission_decision === 'object' ? e.permission_decision : null;
  const kind = typeof e.non_execution_kind === 'string' && e.non_execution_kind ? e.non_execution_kind
    : e.stop_kind === 'user-rejected' ? 'user-rejected' : '';
  if (!kind) return d && d.decision === 'reject' && d.reason_type === 'rule' ? 'blocked' : '';
  if (kind === 'unanswered') return kind;
  if (kind === 'interrupted' || kind === 'cancelled' || (kind === 'permission-rule' && !!d && d.source === 'user_abort')) return 'interrupted';
  if (d && d.decision !== 'accept' && (d.source === 'hook' || (kind !== 'user-rejected' && d.reason_type !== undefined))) return 'blocked';
  if (kind !== 'user-rejected') return kind;
  return d && d.decision === 'reject' && d.source === 'config' && d.reason_type === undefined ? 'blocked' : kind;
}

/* Why auto mode could not check the call, by `entry`'s remedy (an automode-unavailable entry's check_failed); '' for
   none. */
function checkFailureOf(entry) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const r = e.remedy && typeof e.remedy === 'object' ? e.remedy : {};
  return e.non_execution_kind === 'automode-unavailable' && r.kind === 'check_failed' && CHECK_FAILURES.has(r.check_failure) ? r.check_failure : '';
}

/* The risk `entry`'s remedy names for a delete the safety check refused (a permission-rule entry's removal_refused);
   '' for none. */
function removalRiskOf(entry) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const r = e.remedy && typeof e.remedy === 'object' ? e.remedy : {};
  return e.non_execution_kind === 'permission-rule' && r.kind === 'removal_refused' && REMOVAL_RISKS.has(r.removal_risk) ? r.removal_risk : '';
}

/* The tool a permission rule would let run a call auto mode refused, by `entry`'s remedy (allow_rule); '' for none. */
function ruleToolOf(entry) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const r = e.remedy && typeof e.remedy === 'object' ? e.remedy : {};
  return r.kind === 'allow_rule' && typeof r.tool === 'string' && /^[\w-]{1,128}$/.test(r.tool) ? r.tool : '';
}

/* Whether the result `text` of MCP call `tool` is one its own row draws: a chart the chart server did not draw, a
   browser action whose page the browser server could not tell. */
function ownMcpRefusal(tool, text) {
  if (tool === 'mcp__easel__chart') return /^Not drawn\. (?!This organization)/.test(text);
  return tool.startsWith('mcp__claude-in-chrome__') && text.startsWith('Couldn\'t determine which page this action targets. ');
}

/* Whether the program's words alone, in result `text` of call `tool`, say it blocked the call: a file the settings
   deny, a long wait (not for an MCP call). */
const blockedInWords = (tool, text) => !tool.startsWith('mcp__') && (FILE_DENIED.has(text) || SLEEP_BLOCKED.test(text));

/*
 * The word the panel writes at the end of the row of a call the conversation itself made (`tool`), when its result
 * `text` is an error the user's answer did not end (no engine `outcome`); `kind` is rowKind() of `entry`. Not run for a
 * shell call refused as a long wait (remedy long_sleep), and for one auto mode could not check (checkFailureOf()) that
 * it or the decision turned down; Blocked for one the settings or auto mode turned down (ROW_BLOCKED), and for one
 * the program's words say it blocked (blockedInWords()); Withheld when its result starts with a plugin's note that it
 * held the result back (withheldHead()); Stopped for one the program cancelled because a call made beside it failed;
 * '' for any other, whose row says it failed or not as the page reads its result.
 */
function heldWord({ tool = '', text = '', isError = false, entry = null, kind = rowKind(entry) } = {}) {
  if (!isError) return '';
  const t = String(text || '');
  const name = String(tool || '');
  const e = entry && typeof entry === 'object' ? entry : {};
  const remedy = e.remedy && typeof e.remedy === 'object' ? e.remedy : {};
  if ((SHELLS.has(name) && remedy.long_sleep === true) || (AUTO_OR_DECIDED.has(kind) && !!checkFailureOf(e))) return 'Not run';
  if (ROW_BLOCKED.has(kind) && !ownMcpRefusal(name, t)) return 'Blocked';
  if (WITHHELD_TOOLS.has(name) && t.startsWith(withheldHead(name))) return 'Withheld';
  if (blockedInWords(name, t)) return 'Blocked';
  return PARALLEL_CANCELLED.test(t) ? 'Stopped' : '';
}

/* Whether the panel may show a sentence naming what turned the call down: the settings or auto mode did, or the
   program's words say it blocked it. */
function turnedDown({ tool = '', text = '', kind = '' } = {}) {
  const name = String(tool || '');
  const t = String(text || '');
  return !ownMcpRefusal(name, t) && (ROW_BLOCKED.has(kind) || blockedInWords(name, t));
}

/* ---------- whether a refused call ran, and the calls of the same reply ---------- */

/* The program's sentence for a call the user turned down without words, and how it begins for one that was stopped
   while it ran (a correction follows it). */
const STOP_AND_WAIT = `${STOP_HEAD} and wait for the user to tell you how to proceed.`;
const RAN_LEAD = `${STOP_AND_WAIT} Correction`;
/* The tools whose calls, made in one reply with another call, the panel takes to have been cancelled with it when
   neither says whether it ran. */
const CANCELLED_WITH = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell']);
/* The kinds that do not leave a call refused with STOP_AND_WAIT to the user's answer. */
const NOT_ANSWERED = new Set(['user-rejected', 'unanswered', 'interrupted', 'cancelled']);

/*
 * Whether each call of the conversation itself that the user turned down ran, as the panel works it out, and what that
 * makes of the calls made in one reply with it. A call whose kind (rowKind()) is user-rejected and whose result is
 * STOP_AND_WAIT ran ('ran': the result is the program's correction that it was stopped while it ran), did not run
 * ('not run': its entry says it never ran, before_run, or holds the decision that refused it, which the program records
 * in its transcript), or may have run ('unknown'). The panel then says, for such a call (endOf()):
 *   'cancelled'  it was cancelled with another call of its reply: where the reply has a call the user said no to on
 *                the page (declined()) or one refused with STOP_AND_WAIT for a kind of its own, every other call of
 *                it; else when a call of the reply ran, when one did not run and this one may have, or when this one
 *                is not the first of them to come and it or the first is a change or a command (CANCELLED_WITH). Its
 *                row says Stopped.
 *   'cut'        it may have run, and the user did not say no to it on the page. Its row says Interrupted.
 *   ''           neither: its row says what its kind makes of it.
 * A reply's calls are those of the messages that carry its id (the model's message id), in the order they came.
 */
function createCallRuns({ most = 2000 } = {}) {
  const replyOf = new Map();
  const callsOf = new Map();
  const runs = new Map();
  const saidNo = new Set();
  const trim = (m) => { while (m.size > most) m.delete(m.keys().next().value); };
  const groupOf = (id) => {
    const reply = replyOf.get(id);
    return (reply !== undefined && callsOf.get(reply)) || [{ id, name: '' }];
  };
  return {
    /* Call `id` of tool `name`, in the reply whose id is `reply` ('' for none: a reply of its own). */
    call(id, name, reply = '') {
      const key = String(id || '');
      if (!key) return;
      const r = reply ? String(reply) : `own:${key}`;
      replyOf.set(key, r);
      const list = callsOf.get(r) || [];
      if (!list.some((c) => c.id === key)) list.push({ id: key, name: String(name || '') });
      callsOf.set(r, list);
      trim(replyOf); trim(callsOf);
    },
    /* The user said no to call `id` on the page, before its result came. */
    declined(id) {
      const key = String(id || '');
      if (key && !runs.has(key)) { saidNo.add(key); trim(saidNo); }
    },
    /* The result of call `id`: its `text`, and the program's `entry` for it (tool_result_meta). */
    result(id, { text = '', entry = null } = {}) {
      const key = String(id || '');
      if (!key) return;
      const e = entry && typeof entry === 'object' ? entry : {};
      const t = String(text || '');
      const kind = rowKind(e);
      runs.delete(key);
      if (kind === 'user-rejected' && t.startsWith(STOP_AND_WAIT)) {
        const d = e.permission_decision && typeof e.permission_decision === 'object' ? e.permission_decision : {};
        runs.set(key, t.startsWith(RAN_LEAD) ? 'ran' : e.before_run === true || d.decision === 'reject' ? 'not run' : 'unknown');
        trim(runs);
      } else if (kind && kind === e.non_execution_kind && !NOT_ANSWERED.has(kind) && t.startsWith(STOP_AND_WAIT)) {
        saidNo.add(key); trim(saidNo);
      }
    },
    /* Whether result() has recorded if call `id` ran. */
    tracked: (id) => runs.has(String(id || '')),
    /* Whether the user said no to call `id` on the page before its result came (declined()): of a subagent's call, what
       says it Declined (callEnd()'s saidNo). */
    saidNo: (id) => saidNo.has(String(id || '')),
    /* The calls of the reply of call `id`, itself among them. */
    siblings: (id) => groupOf(String(id || '')).map((c) => c.id),
    /* What the panel makes of call `id`: 'cancelled', 'cut' or '' (see above). */
    endOf(id) {
      const key = String(id || '');
      const group = groupOf(key);
      const known = group.filter((c) => runs.has(c.id));
      const self = known.find((c) => c.id === key);
      if (!self) return '';
      const refused = group.find((c) => saidNo.has(c.id));
      const seen = new Set(known.map((c) => runs.get(c.id)));
      const cancelled = refused ? refused !== self
        : seen.has('ran') || (seen.has('not run') && runs.get(key) === 'unknown')
          || (self !== known[0] && [self, known[0]].some((c) => CANCELLED_WITH.has(c.name)));
      if (cancelled) return 'cancelled';
      return runs.get(key) === 'unknown' && !saidNo.has(key) ? 'cut' : '';
    },
  };
}

module.exports = { callEnd, subCallKind, ruleDeclined, notDelivered, agentStopped, rowKind, heldWord, turnedDown, unansweredOf, checkFailureOf, removalRiskOf, ruleToolOf,
  createCallRuns, ROW_BLOCKED, STOP_AND_WAIT, SUBAGENT_REFUSED };
