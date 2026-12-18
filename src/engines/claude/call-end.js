// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code subagent's call ended, in the word the Claude Code panel writes after it among the subagent's tool
 * calls: Done, Not delivered, Withheld, Declined, Stopped, Interrupted, Not run, Blocked or Failed. It is read from
 * what the program says of the call in its messages (2.1.347): whether the result is an error, the result's words, the
 * tool's name, and the program's entry for the result in tool_result_meta:
 *   non_execution_kind   why the call did not run: 'user-rejected', 'interrupted', 'cancelled', 'unanswered', 'cut',
 *                        'blocked', 'permission-rule', 'automode-blocked', 'automode-unavailable',
 *                        'automode-parsing-error'
 *   refused_by           what refused it without asking: 'rule', 'hook', 'auto_mode', 'dont_ask'
 *   call_ended           how it ended; 'stopped_…' when the user stopped it
 *   remedy               { long_sleep: true } for a shell call refused as a long wait, { check_failure } for one auto
 *                        mode could not check
 * A result that is not an error ends Failed where the engine found that it says so in the program's own words
 * (`failed`, a WebSearch's "Web search error: <code>", web-search-hits.js), as the panel's agent map says.
 * callEnd() is mapper.js's for each result of a subagent's call (its `end`, which the page draws). agentStopped() is
 * mapper.js's and history.js's for the result of the Agent call that starts a subagent.
 */

/* How a declined call's result begins, and how it begins when the user stopped the turn rather than said no. */
const DECLINED_HEAD = 'The user doesn\'t want to proceed with this tool use.';
const STOP_HEAD = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing';
const INTERRUPTED_HEAD = '[Request interrupted by user';
const WITHHELD_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode', 'Edit', 'Read', 'Write', 'Glob', 'Grep', 'NotebookEdit', 'TodoWrite', 'WebFetch', 'WebSearch']);
const withheldHead = (tool) => `${tool} ran, and a plugin withheld its result: `;
/* The program's refusals in the result's words alone: a long wait it blocked, a file the settings deny, and a call
   cancelled because another one made with it failed. */
const SLEEP_BLOCKED = /^<tool_use_error>Blocked: (?:standalone )?(?:sleep|Start-Sleep) .+ to work around this block\.<\/tool_use_error>/;
const FILE_DENIED = new Set(['File is in a directory that is denied by your permission settings.',
  'File is covered by a Read deny rule in your permission settings and cannot be edited.',
  'File is covered by a Read deny rule in your permission settings and cannot be written.']);
const PARALLEL_CANCELLED = /^<tool_use_error>Cancelled: parallel tool call [^\n]{1,200} errored<\/tool_use_error>/;
const STOP_KINDS = new Set(['interrupted', 'cancelled', 'unanswered']);
const BLOCK_KINDS = new Set(['blocked', 'permission-rule', 'automode-blocked', 'automode-unavailable', 'automode-parsing-error']);
const REFUSERS = new Set(['rule', 'hook', 'auto_mode', 'dont_ask']);
const SHELLS = new Set(['Bash', 'PowerShell']);

/* Whether SendMessage's result is { success: false } with no `delivery` field, which means the message was not
   delivered. */
function notDelivered(text) {
  try {
    const r = JSON.parse(String(text || ''));
    return !!r && typeof r === 'object' && r.success === false && r.delivery === undefined;
  } catch (_) { return false; }
}

/* How call `tool` ended, given its result `text`, whether that is an error, its tool_result_meta `entry` (null for
   none) and whether a result that is not an error says the call failed (`failed`). */
function callEnd({ tool = '', text = '', isError = false, entry = null, failed = false } = {}) {
  const t = String(text || '');
  const e = entry && typeof entry === 'object' ? entry : {};
  const kind = typeof e.non_execution_kind === 'string' ? e.non_execution_kind : '';
  const remedy = e.remedy && typeof e.remedy === 'object' ? e.remedy : {};
  if (!isError) return failed === true ? 'Failed' : tool === 'SendMessage' && notDelivered(t) ? 'Not delivered' : 'Done';
  if (WITHHELD_TOOLS.has(tool) && t.startsWith(withheldHead(tool))) return 'Withheld';
  if (kind === 'user-rejected' || (!kind && t.startsWith(DECLINED_HEAD))) {
    const ended = typeof e.call_ended === 'string' ? e.call_ended : '';
    return t.startsWith(STOP_HEAD) || ended.startsWith('stopped_') ? 'Stopped' : 'Declined';
  }
  if (STOP_KINDS.has(kind) || t.startsWith(INTERRUPTED_HEAD)) return 'Stopped';
  if (kind === 'cut') return 'Interrupted';
  if ((SHELLS.has(tool) && remedy.long_sleep === true) || (kind === 'automode-unavailable' && !!remedy.check_failure)) return 'Not run';
  if (BLOCK_KINDS.has(kind) || REFUSERS.has(e.refused_by) || FILE_DENIED.has(t) || SLEEP_BLOCKED.test(t)) return 'Blocked';
  if (PARALLEL_CANCELLED.test(t)) return 'Stopped';
  return 'Failed';
}

/* How the result of a call the program did not let run to its end begins, as Claude Code writes it: the user stopped
   the turn, the session or the process ended before the call did, or the turn was ended to deliver a message. */
const UNFINISHED_HEADS = Object.freeze([INTERRUPTED_HEAD, '[Request interrupted: the session ended', '[This turn ended before it finished.]',
  '[Agent call interrupted: ', '[Tool call did not complete: ', '[Tool call interrupted: ', '[Tool call result not in this copy: ']);

/* Whether the error result `text` of an Agent call says its subagent was stopped rather than that it failed: the user
   declined the call, or the call did not get to its end (UNFINISHED_HEADS). The Claude Code panel's agent map counts
   such a subagent stopped, and its pill's "N agents failed" leaves it out. */
function agentStopped(text) {
  const t = String(text || '');
  return t.startsWith(DECLINED_HEAD) || UNFINISHED_HEADS.some((h) => t.startsWith(h));
}

module.exports = { callEnd, notDelivered, agentStopped };
