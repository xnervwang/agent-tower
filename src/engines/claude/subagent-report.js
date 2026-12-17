// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The report of a subagent, which its end event carries as `summary` (mapper.js, history.js) and the agent map shows
 * in the subagent's details, as Claude Code's panel shows it there.
 *
 * callReport() gives the report of a subagent its call waited for, from the call's result. The program's own account
 * of the call (tool_use_result while it runs, toolUseResult in a transcript) has it whole: `handbackReport.text` when
 * the subagent handed it back through SubagentHandback, with auto mode's `warning` above it when there is one, else
 * the text blocks of `content`; an account that says the hand-back was withheld has none. Without an account it is
 * taken from the result as the model reads it: under the hand-back frame line, each of its lines indented two spaces
 * (any harness notes above the frame, indented too, are left out), and followed by the subagent's id and usage, which
 * are left out too. A result that says the subagent gave no output, the note of a subagent launched in the
 * background, and a result the program kept in a file of its own (<persisted-output>) give none.
 *
 * handedReport() gives the report a hand-back message carries (its origin's handbackReportText) and the task of the
 * subagent that sent it (senderTaskId), for the end of that subagent.
 *
 * A report is cut to MAX_REPORT characters, as a background task's summary is (background.js).
 */
const MAX_REPORT = 4000;
/* What the program writes when a subagent's run gave no words. */
const NO_OUTPUT = new Set(['(Subagent completed but returned no output.)', '(no text output)']);
/* The lines that end the result of a subagent's call: its agent id, the worktree it ran in, and its usage. */
const TRAILER = /(?:^|\n)agentId:[ \t]*[A-Za-z0-9_-]+[^\n]*(?:\nworktree(?:Path|Branch):[^\n]*)*\n<usage>[^<]*<\/usage>\s*$/;
/* The frame line the report follows. */
const FRAME = /^\[Subagent hand-back\]/;
/* Results that hold no report: a subagent launched in the background, and a result kept in a file. */
const NOT_A_REPORT = /^\s*(?:Async agent launched\b|<persisted-output>)/;

const cut = (s) => { const t = String(s || '').trim(); return t.length > MAX_REPORT ? `${t.slice(0, MAX_REPORT - 1)}…` : t; };
const said = (t) => (NO_OUTPUT.has(t) ? '' : t);

/* The report in the program's account of the call, '' when it has none, or null when it says nothing of it. */
function fromAccount(account) {
  if (!account || typeof account !== 'object') return null;
  if (account.handback === 'withheld') return '';
  const h = account.handbackReport && typeof account.handbackReport === 'object' ? account.handbackReport : null;
  if (h && typeof h.text === 'string' && h.text.trim()) {
    const warning = typeof h.warning === 'string' ? h.warning.trim() : '';
    return warning ? `${warning}\n\n${h.text.trim()}` : h.text.trim();
  }
  if (!Array.isArray(account.content)) return null;
  return said(account.content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim());
}

/* The report in the result's text as the model reads it. */
function fromText(text) {
  let t = typeof text === 'string' ? text : '';
  if (NOT_A_REPORT.test(t)) return '';
  const end = TRAILER.exec(t);
  if (end) t = t.slice(0, end.index);
  const lines = t.split('\n');
  const frame = lines.findIndex((l) => FRAME.test(l));
  if (frame >= 0 && lines.slice(0, frame).every((l) => l === '' || l.startsWith('  '))) {
    t = lines.slice(frame + 1).map((l) => (l.startsWith('  ') ? l.slice(2) : l)).join('\n');
  }
  return said(t.trim());
}

function callReport(account, text) {
  const own = fromAccount(account);
  return cut(own !== null ? own : fromText(text));
}

function handedReport(rec) {
  const o = rec && rec.origin && typeof rec.origin === 'object' ? rec.origin : {};
  const report = typeof o.handbackReportText === 'string' ? cut(o.handbackReportText) : '';
  return { report, taskId: String(o.senderTaskId || o.from || ''), named: typeof o.handbackToolUseId === 'string' ? o.handbackToolUseId : '' };
}

module.exports = { MAX_REPORT, callReport, handedReport };
