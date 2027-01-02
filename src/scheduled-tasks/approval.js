// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the approval of a task that runs a command shows, in the Approve dialog (window.js decide) and on a chat page's
 * card (page.js askOf, chat/media/scheduled-tasks.js), from the task and the host's command view of it
 * (schedules.commandView, src/agent-host/schedules.js): for a model's command what runs, each part as given and the
 * program first, as no shell reads it; for the user's the line a shell runs; its folder, time limit and condition, with
 * what a condition leaves untold; each of its files with its size, change time and the start of its SHA-256, or as a
 * file of the system; its script whole; what changed since the user last approved it; and the notes that say what an
 * approval holds and what it does not: whose PATH found the program, the files and changes Agent Tower does not see,
 * and that the environment is no part of it and the command runs as the user. A character one cannot see (control,
 * zero-width, bidirectional) is shown as its \u escape, with a note that the text has such characters.
 *
 *   factsOf(task, view, { platform })   { ready, error, origin, runs, shell, cwd, timeout, when, quiet, files, script,
 *                                        hidden, changes, notes, again }
 *   dialogParts(facts)                  { changes, runs, limits, files, notes }: the dialog's text for those in parts
 *   dialogLines(facts)                  the lines of those parts, what changed first
 *   visibleOf(text)                     { text, hidden }
 *
 * No editor API here.
 */
const words = require('./words');

const INVISIBLE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const NOTES = Object.freeze({
  limits: 'You approve this script and its program as they are now. Agent Tower does not notice other files the script runs, imports or reads, nor a change made during a run and undone before it ends.',
  env: 'While a VS Code window has its folder open, it gets that window\'s environment; otherwise it gets your login shell\'s. The environment and your shell\'s startup files are no part of what you approve. It runs as you and can do anything you can.',
  envWin: 'While a VS Code window has its folder open, it gets that window\'s environment; otherwise it gets your user and system environment. The environment is no part of what you approve. It runs as you and can do anything you can.',
  hidden: 'Its text has characters you cannot see, shown here as \\u escapes.',
  loginPath: 'The program was found on the PATH of your login shell.',
  windowPath: 'The program was found on the PATH of the VS Code window that has its folder open.',
});
const QUIET = Object.freeze({
  failure: 'A run that succeeds wakes nobody; you see it only in the Scheduled tasks view.',
  output: 'A run that prints nothing wakes nobody; you see it only in the Scheduled tasks view.',
  always: '',
});

function visibleOf(text) {
  let hidden = false;
  /* A Windows script's CR LF line ends are line ends; a CR alone stays an escape. */
  const out = String(text || '').replace(/\r\n/g, '\n').replace(INVISIBLE, (c) => { hidden = true; return `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`; });
  return { text: out, hidden };
}

/* A file of the view as a line: its path, size, change time and the start of its hash, or that it is the system's. */
function fileLine(f) {
  const at = Number(f.mtime) > 0 ? new Date(Number(f.mtime)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'unknown';
  return f.exempt ? `${f.real}: a file of the system, kept by its path` : `${f.real}: ${Number(f.size || 0).toLocaleString('en-US')} bytes, changed ${at}, SHA-256 ${f.sha}…`;
}

function factsOf(task, view, { platform = process.platform } = {}) {
  const t = task || {}, c = t.command || {}, v = view && typeof view === 'object' ? view : null;
  const when = String((t.wake && t.wake.when) || 'failure');
  const base = { ready: !!v && !v.error && v.revision === t.revision, error: v && v.error ? String(v.error) : '', origin: c.origin === 'model' ? 'model' : 'user',
    cwd: String(c.cwd || ''), timeout: `${Number(c.timeoutMinutes) || 30} minutes`, when: words.wakeWhenText(when), quiet: QUIET[when] || '', again: !!(t.approval && t.approval.again === true),
    runs: [], shell: false, files: [], script: '', hidden: false, changes: [], notes: [] };
  if (base.origin === 'user') {
    const line = visibleOf(c.line);
    return Object.assign(base, { ready: !!v && v.revision === t.revision, runs: [line.text], shell: true, hidden: line.hidden, notes: [platform === 'win32' ? NOTES.envWin : NOTES.env, ...(line.hidden ? [NOTES.hidden] : [])] });
  }
  if (!base.ready) return base;
  const runs = (Array.isArray(v.argv) ? v.argv : []).map((a) => visibleOf(a).text);
  const script = visibleOf(v.script);
  const changes = (Array.isArray(v.changes) ? v.changes : []).flatMap((x) => (typeof x === 'string' ? [x]
    : [`${x.real}:`, ...(Array.isArray(x.lines) ? x.lines.map(([k, l]) => `${k} ${visibleOf(l).text}`) : [])]));
  const from = v.program && v.program.pathFrom;
  const notes = [...(from === 'login-shell' ? [NOTES.loginPath] : from ? [NOTES.windowPath] : []), NOTES.limits, platform === 'win32' ? NOTES.envWin : NOTES.env, ...(script.hidden ? [NOTES.hidden] : [])];
  return Object.assign(base, { runs, files: (Array.isArray(v.files) ? v.files : []).map(fileLine), script: script.text, hidden: script.hidden, changes, notes });
}

/* The dialog's text for those in parts, each a list of lines, empty where it has none: what changed since the user
   approved the files (`changes`, under its heading); what runs and the folder it runs in (`runs`); its time limit and
   when it wakes (`limits`); its files (`files`, under their heading); and the notes. */
function dialogParts(f) {
  return {
    changes: f.changes.length ? ['Changed since you approved it:', ...f.changes.slice(0, 40).map((x) => `  ${x}`), ...(f.changes.length > 40 ? ['  …'] : [])] : [],
    /* Each part in double quotes, a quote in it escaped and its backslashes as they are, as a Windows path reads. */
    runs: [f.shell ? 'Runs in a shell:' : 'Runs, each part as given, through no shell:', ...f.runs.map((r, i) => (f.shell ? `  ${r}` : `  ${i + 1}. "${String(r).replace(/"/g, '\\"')}"`)),
      `In: ${f.cwd}`],
    limits: [`Time limit: ${f.timeout}`, `Wakes ${f.when}${f.quiet ? `. ${f.quiet}` : ''}`],
    files: f.files.length ? ['Its files:', ...f.files.map((x) => `  ${x}`)] : [],
    notes: f.notes,
  };
}

/* The lines of those parts, with what changed first: it is what a dialog that asks again asks about. */
function dialogLines(f) {
  const p = dialogParts(f);
  return [...(p.changes.length ? [...p.changes, ''] : []), ...p.runs, ...p.limits, ...(p.files.length ? ['', ...p.files] : []), '', ...p.notes];
}

module.exports = { factsOf, dialogParts, dialogLines, visibleOf, NOTES, QUIET };
