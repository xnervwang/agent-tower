// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Words at the end of a call's row on a Claude Code page that the Claude Code panel's new look writes by what the
 * program says of the call, where media/chat.js would otherwise write others:
 *
 * - A call declined where the program did not say why it did not run (`unrecorded`: src/engines/claude/mapper.js
 *   resultOutcome, as in a transcript an older program wrote), or whose result is, with nothing said of why, another of
 *   the program's sentences for a call that did not end on its own (its stop line among them): the panel reads its
 *   result as an error it has no word for (declinedWord). An Edit's, a Write's and a NotebookEdit's row says Not
 *   applied, or Stopped where the result is the stop line or the program's correction that the change was stopped while
 *   it ran (STOP_LEADS), in the pill of a declined call, before the arrow that folds its change; an MCP call's says
 *   Failed, as one that failed; a question's and a plan's rows keep their own words; any other call's row says nothing,
 *   its dot that of a call that failed. A call whose decline the program recorded keeps Declined, as in the panel.
 * - A failed call with no answer from the user (no `outcome`) says the word the engine gives it (heldWord, the
 *   engine's `endWord`: mapper.js rowEndOf): Blocked, drawn as a call auto mode refused; Not run, Withheld, or Stopped
 *   for one cancelled with a call made beside it, in the pill of a declined call.
 * - A command (Bash, PowerShell, TaskOutput: SHELL_ROWS) that failed says its exit code, "Exit code 2", only where its
 *   result's first line names it, as the panel reads it (leadCode); one that ended in an error of its own otherwise
 *   says Failed (shellFailed), the line that names the code, if any, left in its output. Neither where its result is
 *   only what the program wrote for the model (muted). A Bash command whose output is that line alone says how it ended
 *   by the code instead (exitWord): Timed out · exit 124 where it ran under timeout, Killed · exit 137, Crashed · exit
 *   139, Terminated · exit 143 or 144; one whose result opens on code 137 and the program's line for a stop says Stopped.
 * - A Bash command that did not fail (doneWord) says Failed, or Tests failed, where the program's account says it
 *   failed all the same (the engine's `runFailure`), and a silent one what the program makes of its exit code (No
 *   matches found, Condition is false, Files differ: the engine's `exitWords`, `exitMeaning`) in place of No output,
 *   unless its command runs more than one (QuietWords).
 *
 * The page loads it as window.ClaudeEndWords before chat.js; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeEndWords = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The calls drawn as a change of their own, whose declined row the panel says Not applied for. */
  const CHANGE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit']);
  /* The calls whose rows say how they ended in rows of their own: a question and a plan. */
  const OWN_ROWS = new Set(['AskUserQuestion', 'ExitPlanMode']);
  /* The calls whose failed row says its exit code, or Failed, as a command's row does. */
  const SHELL_ROWS = new Set(['Bash', 'PowerShell', 'TaskOutput']);
  const NOT_APPLIED = 'Not applied';
  const FAILED = 'Failed';
  const DECLINED = 'Declined';
  const STOPPED = 'Stopped';
  /* How the program starts the result of a command that ended with a code other than nought. */
  const LEAD_CODE = /^Exit code (-?\d{1,6})(?=\n|$)/;
  /* The words the engine gives for a call that did not end of its own (mapper.js rowEndOf `endWord`). */
  const HELD_WORDS = new Set(['Not run', 'Blocked', 'Withheld', STOPPED]);
  /* Those drawn in the pill of a declined call; Blocked is drawn as a call auto mode refused. */
  const HELD_DECLINED = new Set(['Not run', 'Withheld', STOPPED]);
  /* The start of the result of a command killed by the user's stop. */
  const STOPPED_LEAD = 'Exit code 137\n[Request interrupted by user for tool use]\n';
  /* The words for a Bash command whose whole output is its exit code line, by that code; 124 only under timeout. */
  const CODE_WORDS = new Map([[124, 'Timed out \u00b7 exit 124'], [137, 'Killed \u00b7 exit 137'], [139, 'Crashed \u00b7 exit 139'],
    [143, 'Terminated \u00b7 exit 143'], [144, 'Terminated \u00b7 exit 144']]);
  /* A command run under timeout (or gtimeout): the timeout program at the start of the command or of one of its parts
     (also after a quote or a bracket), possibly by its path, after at most five `VAR=value` settings or sudo. */
  const UNDER_TIMEOUT = new RegExp(String.raw`(?:^|[;&|(\n"'])\s{0,9}(?:(?:\w{1,40}=\S{0,80}|sudo)\s+){0,5}(?:\S{0,80}/)?g?timeout\s`);
  /* The program's words for a silent command's exit code, matched by `exitMeaning` or, without one, by `exitWords`. */
  const QUIET_WORDS = Object.freeze([['no_match', 'No matches found'], ['condition_false', 'Condition is false'], ['files_differ', 'Files differ']]);
  /* A command that runs more than one: joined by ;, &, a line break or ||, once a cd before it and the redirections
     of both outputs (&> and >&) are left out. */
  const LEAD_CD = /^cd [^;&|<>(`\n]+(?:&&|;)/;
  const BOTH_OUTPUTS = /&>|>&/g;
  const SEVERAL = /\|\||[;&\n]/;
  /* The last grep of a pipeline, and a flag that turns its matches round (-v, -L, --invert-match,
     --files-without-match), with which No matches found would not be what it means. */
  const TO_GREP = /\|\s*(?=(?:[ef]?grep|rg)\s)/;
  const TURNED = /[\s"']-[A-Za-z\d]*[vL]|--inv|--files-without/;

  /* How the program's sentence begins for a change the user's stop ended while it ran or before it ran, which a change's
     row says Stopped for. */
  const STOP_LEADS = Object.freeze(['[Request interrupted by user for tool use]',
    'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed. Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written.']);

  /* What the row of call `item` says at its end for how the user's answer ended it, `label` the page's word for that
     (chat.js outcomeOf): Declined only where the program said why the call did not run. */
  function declinedWord(item, label) {
    const it = item && typeof item === 'object' ? item : {};
    if (label !== DECLINED || it.unrecorded !== true) return label;
    const name = String(it.name || '');
    if (CHANGE_TOOLS.has(name)) return STOP_LEADS.some((l) => String(it.result || '').startsWith(l)) ? STOPPED : NOT_APPLIED;
    if (name.startsWith('mcp__')) return FAILED;
    return OWN_ROWS.has(name) ? label : '';
  }

  /* The word the engine gives the row of call `item`, which failed with no answer from the user (no `outcome`), and
     whether it is drawn as a declined call's: { word, declined }; null for none. */
  function heldWord(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.state !== 'error' || it.outcome || OWN_ROWS.has(String(it.name || '')) || !HELD_WORDS.has(it.endWord)) return null;
    return { word: it.endWord, declined: HELD_DECLINED.has(it.endWord) };
  }

  /* Whether the result of failed call `item` is only what the program wrote for the model (its parts for the model
     alone, the engine's `forClaudeParts`), of which the panel says nothing at the row's end. */
  function muted(item) {
    const it = item && typeof item === 'object' ? item : {};
    const text = String(it.result || '');
    const parts = Array.isArray(it.forClaudeParts) ? it.forClaudeParts.filter((p) => typeof p === 'string' && p) : [];
    return !!text.trim() && !!parts.length && parts.reduce((t, p) => t.replace(p, ''), text).trim() === '';
  }

  /* The nonzero exit code on the first line of command `name`'s result `text`, as the program writes it there; null
     for none, and for a call that is not a command. */
  function leadCode(name, text) {
    if (!SHELL_ROWS.has(name)) return null;
    const m = LEAD_CODE.exec(String(text || ''));
    return m && Number(m[1]) !== 0 ? Number(m[1]) : null;
  }

  /* Failed for command `item` whose row says no exit code (`code`, null for none), where it ended in an error of its
     own (`ownError`, claude-edit-failure.js) and its result is not only what the program wrote for the model; '' for
     any other. */
  function shellFailed(item, code, ownError) {
    const it = item && typeof item === 'object' ? item : {};
    if (!SHELL_ROWS.has(it.name) || code != null || typeof ownError !== 'function' || muted(it)) return '';
    return ownError(it) ? FAILED : '';
  }

  /*
   * What the row of failed command `item` writes in place of its exit code `code` (leadCode), given its command line:
   * { word: Stopped, failed: false } for one the user's stop killed; for a Bash command whose output, without the parts
   * written for the model alone, is the line of that code alone, run as it was asked (no `inputChanged`) and with a
   * result no plugin rewrote (no `rewritten`), { word, failed: true } by CODE_WORDS; null for any other.
   */
  function exitWord(item, code, command) {
    const it = item && typeof item === 'object' ? item : {};
    if (code == null || !SHELL_ROWS.has(it.name)) return null;
    const text = String(it.result || '');
    if (code === 137 && `${text}\n`.startsWith(STOPPED_LEAD)) return { word: STOPPED, failed: false };
    if (it.name !== 'Bash' || it.inputChanged === true || it.rewritten === true || !CODE_WORDS.has(code)) return null;
    const parts = Array.isArray(it.forClaudeParts) ? it.forClaudeParts.filter((p) => typeof p === 'string' && p) : [];
    if (parts.reduce((t, p) => t.replace(p, ''), text).trim() !== `Exit code ${code}`) return null;
    if (code === 124 && !UNDER_TIMEOUT.test(String(command || '').trim())) return null;
    return { word: CODE_WORDS.get(code), failed: true };
  }

  /* What a silent Bash command `item` says in place of No output, given its command line `command`: the program's
     words for its exit code (`exitWords`, by `exitMeaning` where it gives one), unless the command runs more than one,
     or, for No matches found, its last grep inverts its matches; '' for none. */
  function quietWords(item, command) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.name !== 'Bash' || it.state !== 'done' || it.inputChanged === true || typeof it.exitWords !== 'string') return '';
    const found = QUIET_WORDS.find(([meaning, label]) => (typeof it.exitMeaning === 'string' ? meaning === it.exitMeaning : label === it.exitWords));
    const cmd = String(command || '');
    if (!found || SEVERAL.test(cmd.trim().replace(LEAD_CD, '').replace(BOTH_OUTPUTS, ''))) return '';
    return found[0] === 'no_match' && TURNED.test(cmd.split(TO_GREP).pop()) ? '' : found[1];
  }

  /* Failed, or Tests failed when its tests failed, for a Bash command `item` that finished without an error but that
     the program's account says failed (`runFailure`); '' for any other. */
  function doneWord(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.name !== 'Bash' || it.state !== 'done' || typeof it.runFailure !== 'string' || !it.runFailure) return '';
    return it.runFailure === 'tests' ? 'Tests failed' : FAILED;
  }

  return { declinedWord, heldWord, muted, leadCode, shellFailed, exitWord, quietWords, doneWord, CHANGE_TOOLS, OWN_ROWS, SHELL_ROWS, NOT_APPLIED, FAILED };
}));
