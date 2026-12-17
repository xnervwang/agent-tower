// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a conversation's information box (the ℹ under the message box), in the order Claude Code Plus's box has
 * them: Session, Process, Project (the folder the conversation started in), Transcripts (where the agent keeps it), On
 * disk and Token mode. An OpenCode conversation's box adds Version after Process, the OpenCode running it, as OpenCode
 * Agent Plus's box named it. A row with nothing to say is left out, as Claude Code Plus's box leaves out a size it does
 * not know.
 *
 *   engineRows({ id, cwd, own, mode })        a Claude Code or Codex conversation's; `own` is its engine's info():
 *                                             Process ("pid N", a bare number or "not running"), Transcripts or
 *                                             Codex's Rollout, On disk, and Details when info() failed. Its other
 *                                             rows (the program, its version, the model, the context and the
 *                                             account) are not in the box: Show Status, the model button, the
 *                                             context ring and Account & usage have them. The work plan's row
 *                                             (Codex's Work plan) is not a row of the box either: its value is the
 *                                             rows' `plan` ('' when the engine gives none), which is not one of
 *                                             the rows, for the box over the context ring (chat-panel.js meterInfo)
 *   openCodeRows({ id, cwd, pid, version, db, mode })
 *                                             an OpenCode conversation's: `pid` the acp process of this window, 0 when
 *                                             none runs, `version` what that OpenCode's --version printed, '' when none
 *                                             runs or it printed none, and `db` OpenCode's session database, which
 *                                             keeps every session and so gives no size of this one
 */

const valueOf = (rows, label) => {
  const r = (Array.isArray(rows) ? rows : []).find((x) => x && x.label === label);
  return r ? String(r.value == null ? '' : r.value).trim() : '';
};

/* A process as the box says it: its number alone, "none running", or "unknown" when the engine did not say. */
function processText(said) {
  const m = /^(?:pid )?(\d+)$/.exec(said);
  if (m) return m[1];
  return said === 'not running' ? 'none running' : said || 'unknown';
}

const row = (label, value) => (value ? [{ label, value }] : []);

function engineRows({ id, cwd, own, mode }) {
  const size = valueOf(own, 'On disk');
  const rows = [
    { label: 'Session', value: String(id) },
    { label: 'Process', value: processText(valueOf(own, 'Process')) },
    ...row('Project', cwd),
    ...row('Transcripts', valueOf(own, 'Transcripts') || valueOf(own, 'Rollout')),
    ...row('On disk', size === 'nothing yet' ? '' : size),
    ...row('Details', valueOf(own, 'Details')),
    ...row('Token mode', mode),
  ];
  /* Not enumerable, so that a copy of the rows or a comparison with a list of them has the box's rows alone. */
  Object.defineProperty(rows, 'plan', { value: valueOf(own, 'Work plan') });
  return rows;
}

function openCodeRows({ id, cwd, pid, version, db, mode }) {
  return [
    { label: 'Session', value: String(id) },
    { label: 'Process', value: pid ? String(pid) : 'none running' },
    ...row('Version', pid ? version : ''),
    ...row('Project', cwd),
    ...row('Transcripts', db),
    ...row('Token mode', mode),
  ];
}

module.exports = { engineRows, openCodeRows };
