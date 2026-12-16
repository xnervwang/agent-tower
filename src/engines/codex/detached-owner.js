// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a detached program is the work of the conversation whose id it carries (src/engines/codex/background.js).
 *
 * A tool that a command runs can start a helper program of its own. The helper makes itself the leader of a session
 * and carries the conversation's id, though no command asked for it; a usage-data uploader that a tool launcher starts
 * on each run of a tool is one. Counted as the conversation's work, such a helper keeps the conversation's row green
 * and sits in its Agent map while it runs, and its end is told to the conversation as a command it left running.
 *
 * So the reading asks owns() about each such leader that is not a shell or `timeout` (those are what a command runs to
 * leave work behind, and always count). It asks when a reading first lists the program, and again on later readings
 * while the conversation's rollout is not known. The program is the conversation's when one of the conversation's
 * commands, from the half hour before the program started up to 5 seconds after, names the program; never when a word
 * after the program's name starts with `__`, the form the helper modes of such tools take (`<tool> __otel-server`).
 *
 * A rollout records a command in one of three ways (callOf()): a function_call of exec_command or the shell tool, with
 * the command line in its arguments; a custom_tool_call of `exec`, the tool that runs JavaScript calling the other
 * tools (`await tools.exec_command({cmd: '…'})`), with the script as its input, which is what some models are given in
 * place of exec_command itself; and, once the command ends, an item_completed event of a CommandExecution item, with
 * the command's argv and the time it started. A script is taken whole, as the command line is: it names a program when
 * its text does.
 */
const fs = require('fs');
const path = require('path');

/* Launchers and interpreters: the program they run is the word after them. */
const LAUNCHERS = new Set(['bash', 'sh', 'dash', 'zsh', 'ksh', 'timeout', 'nohup', 'setsid', 'env', 'nice', 'stdbuf',
  'python', 'python3', 'node', 'perl', 'ruby']);
/* The longest gap between a command and the detached program it starts, and how long after the start a command still
   counts (the rollout's stamp and /proc's start time come from different clocks). */
const RAN_BEFORE_MS = 30 * 60e3;
const RAN_SLACK_MS = 5000;
/* How much of a rollout is read back, at most, for one program. When the half hour before a program started lies
   further back than that, the program counts as the conversation's. */
const READ_MAX = 128 << 20;
const CHUNK = 1 << 20;
/* A rollout line's own stamp is its first key. */
const STAMP = /^\{"timestamp":"([^"]+)"/;
/* The custom tool whose input is a script that calls the command tools. */
const SCRIPT_TOOL = 'exec';
/* What a rollout line that records a command holds, as JSON writes it: one of these is a cheap test before parsing. */
const CALL_MARKS = ['"function_call"', '"custom_tool_call"', '"CommandExecution"'];

/* The command line in a function_call's arguments, from exec_command's `cmd` or the shell tool's `command`, or ''. */
function commandOf(argsText) {
  let a;
  try { a = JSON.parse(argsText); } catch (_) { return ''; }
  if (!a || typeof a !== 'object') return '';
  if (typeof a.cmd === 'string') return a.cmd;
  if (Array.isArray(a.command)) return a.command.join(' ');
  return typeof a.command === 'string' ? a.command : '';
}

/* Whether a rollout line may record a command, before it is parsed. */
const mayBeCall = (line) => CALL_MARKS.some((m) => line.indexOf(m) !== -1);

/*
 * The command a parsed rollout line records, as { text, at }: the command line (or the script that runs commands) and
 * when it ran, in ms (NaN when the line does not say); null for a line that records none. A function_call or
 * custom_tool_call ran at its line's stamp; a CommandExecution's line is written when the command ends, and the command
 * started at its started_at_ms.
 */
function callOf(row) {
  const p = row && row.payload;
  if (!p || typeof p !== 'object') return null;
  const stamp = Date.parse(row.timestamp);
  if (p.type === 'function_call') return { text: commandOf(p.arguments), at: stamp };
  if (p.type === 'custom_tool_call') return p.name === SCRIPT_TOOL && typeof p.input === 'string' ? { text: p.input, at: stamp } : null;
  if (row.type === 'event_msg' && p.type === 'item_completed' && p.item && p.item.type === 'CommandExecution') {
    const c = p.item.command;
    const text = Array.isArray(c) ? c.filter((w) => typeof w === 'string').join(' ') : (typeof c === 'string' ? c : '');
    return { text, at: +p.started_at_ms > 0 ? +p.started_at_ms : stamp };
  }
  return null;
}

/* The names of the program a command line runs, past its launchers and their flags; [] for a bare launcher. */
function namesOf(cmd) {
  const words = String(cmd).split(/\s+/).filter((w) => w && !w.startsWith('-') && !/^\d+[smhd]?$/.test(w));
  const names = [];
  for (const w of words.slice(0, 4)) {
    const base = path.basename(w);
    if (base.length > 1) names.push(base);
    if (!LAUNCHERS.has(base)) break;
  }
  return names.filter((n) => !LAUNCHERS.has(n));
}

/*
 * Whether one of `lines`, a rollout's lines newest first, is a command from the half hour before `startMs` up to
 * RAN_SLACK_MS after it (any time when `startMs` is 0) that names the program `cmd` runs. A bare launcher counts as
 * named.
 */
function ranBy(lines, cmd, startMs = 0) {
  const own = namesOf(cmd);
  if (!own.length) return true;
  for (const line of lines) {
    if (!mayBeCall(line)) continue;
    let row;
    try { row = JSON.parse(line); } catch (_) { continue; }
    const c = callOf(row);
    if (!c || !c.text) continue;
    if (startMs > 0 && isFinite(c.at) && (c.at > startMs + RAN_SLACK_MS || c.at < startMs - RAN_BEFORE_MS)) continue;
    if (own.some((n) => c.text.includes(n))) return true;
  }
  return false;
}

/*
 * { lines, whole }: the lines of `file` that may record a command (mayBeCall()), newest first, read back from its end
 * until any line stamped before `since` (ms) or `max` bytes, and whether the read reached such a line or the start of
 * the file. null when the file cannot be opened.
 */
function linesBack(file, since, max = READ_MAX) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (_) { return null; }
  const lines = [];
  try {
    let pos = fs.fstatSync(fd).size, read = 0, rest = Buffer.alloc(0);
    while (pos > 0) {
      if (read >= max) return { lines, whole: false };
      const n = Math.min(CHUNK, pos, max - read);
      const buf = Buffer.alloc(n);
      pos -= n;
      read += n;
      fs.readSync(fd, buf, 0, n, pos);
      const data = rest.length ? Buffer.concat([buf, rest]) : buf;
      /* Everything after the first newline is whole lines; before it, the end of a line that started further back,
         unless this is the start of the file. */
      const cut = pos > 0 ? data.indexOf(0x0a) + 1 : 0;
      if (pos > 0 && cut === 0) { rest = data; continue; }
      rest = data.subarray(0, cut);
      const text = data.toString('utf8', cut).split('\n');
      for (let i = text.length - 1; i >= 0; i--) {
        const line = text[i];
        if (!line) continue;
        const m = STAMP.exec(line);
        const at = m ? Date.parse(m[1]) : NaN;
        if (since > 0 && isFinite(at) && at < since) return { lines, whole: true };
        if (mayBeCall(line)) lines.push(line);
      }
    }
    return { lines, whole: true };
  } catch (_) {
    return { lines, whole: false };
  } finally {
    try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

/*
 * True when the detached program `entry` ({ command, startedAt }) is the work of the conversation whose rollout is
 * `rollout`, false when it is not, and null when that cannot be told yet: the conversation's rollout is not known, or
 * the file cannot be opened (the program counts until a later reading can tell). `rollout` is '' for one that cannot be
 * read line by line, a compressed one, and the program then counts.
 */
function owns(entry, rollout, { max = READ_MAX } = {}) {
  const cmd = String((entry && entry.command) || '');
  if (cmd.split(/\s+/).filter(Boolean).slice(1).some((w) => w.startsWith('__'))) return false;
  if (rollout === null || rollout === undefined) return null;
  if (!rollout) return true;
  const startMs = +(entry && entry.startedAt) || 0;
  const back = linesBack(rollout, startMs > 0 ? startMs - RAN_BEFORE_MS : 0, max);
  if (!back) return null;
  return ranBy(back.lines, cmd, startMs) || !back.whole;
}

module.exports = { owns, ranBy, linesBack, namesOf, commandOf, callOf, mayBeCall, SCRIPT_TOOL, RAN_BEFORE_MS, RAN_SLACK_MS, READ_MAX };
