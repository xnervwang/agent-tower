// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which claude program the engine runs, and whether the engine knows its version.
 *
 * The engine speaks Claude Code's stream-json protocol as Claude Code CHECKED speaks it: the arguments it passes, the
 * control requests it sends and the messages it reads were checked against that version. A program of that version is
 * "checked". A newer one is likely to work but has not been checked; an older one may lack an option or a request the
 * engine uses, and a program that exits before it answers is often one too old for the arguments. The version comes
 * from the program's answer to initialize (claude_code_version) while it runs, else from `<program> --version`.
 *
 *   verdict(version)         { state, text }: state 'checked', 'newer', 'older' or 'unknown'
 *   versionOf(file)          Promise of the version `file --version` prints ('' when it prints none), asked once for
 *                            each size and modification time of the file
 *   withVersion(rows, info)  the information box's rows with a Version row after Program, from the answer to initialize
 *   startFailure(command, message, version)   what a start that ended before initialize was answered says
 *   statusLines(found, version)   Show Status's lines about the engine's own program (launch.js programAndPlace)
 */
const childProcess = require('child_process');
const fs = require('fs');

const CHECKED = '2.1.346';
const VERSION_MS = 15000;
const MAX_KEPT = 20;
/* What the stream-json protocol layer says when the program closed its output before answering a request. */
const EXITED_EARLY = /exited before it answered|unknown option|error: unknown/i;

const parse = (v) => (/^(\d+)\.(\d+)\.(\d+)/.exec(String(v || '').trim()) || []).slice(1).map(Number);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/* The version in `text`, such as the "2.1.346 (Claude Code)" of --version: '' when there is none. */
function versionIn(text) {
  const m = /(\d+\.\d+\.\d+)/.exec(String(text || ''));
  return m ? m[1] : '';
}

/* Whether the engine knows version `version`, and the words for it. */
function verdict(version, { checked = CHECKED } = {}) {
  const v = parse(version), c = parse(checked);
  if (v.length !== 3) return { state: 'unknown', text: `version not known; this engine was checked with Claude Code ${checked}` };
  const d = compare(v, c);
  if (d === 0) return { state: 'checked', text: `${version}, the version this engine was checked with` };
  if (d > 0) return { state: 'newer', text: `${version}, newer than ${checked}, the version this engine was checked with: not checked yet` };
  return { state: 'older', text: `${version}, older than ${checked}, the version this engine was checked with: update Claude Code, as parts of the chat page may not work with it` };
}

/* `file --version`, asked once for each size and modification time of `file`. */
const kept = new Map();
function versionOf(file, { run = (f, cb) => childProcess.execFile(f, ['--version'], { timeout: VERSION_MS, windowsHide: true }, cb), stat = (f) => fs.statSync(f) } = {}) {
  let key = '';
  try { const st = stat(file); key = `${file}:${st.size}:${st.mtimeMs}`; } catch (_) { return Promise.resolve(''); }
  if (kept.has(key)) return kept.get(key);
  const p = new Promise((resolve) => {
    try { run(file, (err, stdout) => resolve(versionIn(stdout))); } catch (_) { resolve(''); }
  });
  if (kept.size > MAX_KEPT) kept.clear();
  kept.set(key, p);
  return p;
}

/* The information box's rows (conversation.js info()) with a Version row after the Program row, from `info`, the
   program's answer to initialize; as they are when the program has not answered. */
function withVersion(rows, info) {
  const list = Array.isArray(rows) ? rows.slice() : [];
  const version = info && typeof info.claude_code_version === 'string' ? info.claude_code_version : '';
  if (!version) return list;
  const at = list.findIndex((r) => r && r.label === 'Program');
  list.splice(at < 0 ? list.length : at + 1, 0, { label: 'Version', value: verdict(version).text });
  return list;
}

/*
 * What a start that ended before the program answered initialize says: `message` as it was, and when the program is
 * older than the version the engine was checked with, that it is likely too old for the engine's arguments and how to
 * get another. `version` is what versionOf(command) found.
 */
function startFailure(command, message, version) {
  const said = String(message || '').trim();
  const v = verdict(version);
  if (v.state !== 'older' || !EXITED_EARLY.test(said)) return said;
  return `Claude Code ${version} (${command}) stopped before it answered: it is older than ${CHECKED}, the version this engine was checked with, `
    + `and may not know the options the chat page starts it with${said ? ` (${said.replace(/\.$/, '')})` : ''}. Update it with \`claude update\` or the way `
    + 'you installed it, or set "program" in a channel of the agentTower.chat.claude.channels setting to a newer claude.';
}

/* Where findProgram's program was found, for people. */
const PLACES = Object.freeze({
  extension: 'the program inside Claude Code\'s VS Code extension, which its panel runs',
  path: 'the first claude on PATH',
  installer: 'where Claude Code\'s installers put it',
});

/* Show Status's lines about the program the engine starts for a channel that names none: `found` is
   { file, place } (launch.js programAndPlace) and `version` what versionOf(file) found. */
function statusLines(found, version) {
  if (!found || !found.file) return ['Claude Code: no claude program found, in Claude Code\'s VS Code extension, on PATH or where its installers put it'];
  return [`Claude Code: program ${found.file}, ${PLACES[found.place] || 'found'}; version ${verdict(version).text}`];
}

module.exports = { CHECKED, verdict, versionIn, versionOf, withVersion, startFailure, statusLines, PLACES };
