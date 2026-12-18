// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines an Edit, MultiEdit or Write call changed, numbered as they stand in the file, from the program's own account
 * of the call (tool_use_result while it runs, toolUseResult in a transcript). Its structuredPatch is a list of hunks, each
 * giving the line it starts at in the file before and after the edit (oldStart, newStart) and its lines, marked ' ',
 * '-' or '+' as in a unified diff.
 *
 * patchOf() gives what a toolResult carries as `display.patch`: { path, rows, added, removed }, `rows` the hunks' lines
 * in order, { k: ' ', t, o, n } for an unchanged one, { k: '-', t, o } for one removed and { k: '+', t, n } for one
 * added, `o` and `n` being 1-based line numbers in the file before and after, with { k: '@', t: '' } between two hunks.
 * `added` and `removed` count all the lines added and removed. At most MAX_ROWS rows are given, and `more` then counts
 * the lines left out; a line longer than MAX_LINE characters keeps that many, not half of a pair of code units, and
 * `gone`, the characters left off its end (the page cuts it as Claude Code's panel does, media/claude-line-cut.js).
 * null for any other tool's call; for a Write that
 * made the file (an account whose `type` is 'create'), whatever hunks the account gives: Claude Code's panel draws such
 * a call as the whole file it made, and its row has that from the call's input; and for an account with no hunks: a
 * declined edit, or a transcript written by a program that kept none.
 * Those of a Write that replaced a file are the lines it changed, as Claude Code's panel shows them on its row and opens
 * them in its diff. A Write's also gives `written`, the text the account says it wrote (`content`), which leaves out a
 * change rejected in its diff that the call's input still has; not given for one longer than MAX_WRITTEN characters.
 *
 * A Write that replaced a file whose name says it may hold secrets (mayHoldSecrets()), or whose result a plugin
 * screened (`screened`), shows none of the file's earlier lines that are not in what it wrote, as Claude Code's panel
 * shows it: the hunks cut to their lines found in the text written (keptHunks()), or, when that leaves none, the whole
 * text written, each line { k: ' ', t, o, n } numbered from 1, with `whole` set, `lines` the number of its lines and
 * `added` and `removed` the counts of all the hunks. `uncounted` is set in place of those counts when they cannot be
 * told from the hunks: for a text whose lines all end in CR LF, for hunks whose lines do not stand in the text where
 * they say, and for hunks that change nothing.
 */
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write']);
const MAX_ROWS = 2000;
const MAX_LINE = 4000;
const MAX_WRITTEN = 20000;

/* Endings of a file's name that Claude Code's panel takes to mean the file may hold secrets, and whole names. */
const SECRET_ENDINGS = ['.env', '.pem', '.key', '.tfvars', '.tfvars.json'];
const SECRET_NAMES = new Set(['.envrc', '.pypirc', '.netrc', '.pgpass', '.my.cnf', 'kubeconfig']);
const SECRET_FOLDERS = new Set(['.aws', '.ssh', '.kube', '.docker']);
/* Whether the file at `filePath` may hold secrets by its name, in any case: one ending as SECRET_ENDINGS do or named as
   SECRET_NAMES; one starting ".env." , ".env-", ".env_" or ".dev.vars"; a private key's (id_rsa and the like, with no
   dot after); credentials, secret or secrets, alone or after a ".", "-" or "_", with or without .json, .yaml, .yml or
   .toml; config or config.json in one of SECRET_FOLDERS. Not one whose name ends in example, sample, template or dist,
   after a dot or alone, with or without .env after it. */
function mayHoldSecrets(filePath) {
  const parts = String(filePath || '').split(/[\\/]/);
  const name = (parts.pop() || '').toLowerCase();
  const folder = (parts.pop() || '').toLowerCase();
  if (!name || /(?:^|\.)(?:example|sample|template|dist)(?:\.env)?$/.test(name)) return false;
  return SECRET_ENDINGS.some((e) => name.endsWith(e)) || SECRET_NAMES.has(name)
    || /^\.(?:env[._-]|dev\.vars)/.test(name)
    || /^id_(?:rsa|dsa|ecdsa|ed25519|mldsa)[^.]*$/.test(name)
    || /^(?:.*[._-])?(?:credentials|secrets?)(?:\.(?:json|ya?ml|toml))?$/.test(name)
    || (SECRET_FOLDERS.has(folder) && (name === 'config' || name === 'config.json'));
}

/* The hunks `hunks` cut to the lines whose text, trimmed, is a line of `text`: an unchanged line that is not ends a
   piece, a removed or added one that is not leaves nothing (null). Only the pieces that change something are given,
   and none unless each has a line with text on its side before the change and on its side after. */
function keptHunks(hunks, text) {
  const known = new Set(`${text}\n`.split('\n').map((l) => l.trim()));
  const pieces = [];
  for (const h of hunks) {
    if (!h || typeof h !== 'object' || !Array.isArray(h.lines) || !Number.isInteger(h.oldStart) || !Number.isInteger(h.newStart)) return null;
    let o = h.oldStart;
    let n = h.newStart;
    let piece = null;
    for (const line of h.lines) {
      if (typeof line !== 'string' || !line) continue;
      const k = line[0];
      if (k === '\\') { if (piece) piece.lines.push(line); continue; }
      if (known.has(line.slice(1).trim())) {
        if (!piece) { piece = { oldStart: o, newStart: n, lines: [] }; pieces.push(piece); }
        piece.lines.push(line);
      } else if (k === ' ') piece = null;
      else return null;
      if (k !== '+') o++;
      if (k !== '-') n++;
    }
  }
  const has = (p, re) => p.lines.some((l) => re.test(l));
  const changing = pieces.filter((p) => has(p, /^[+-]/));
  return changing.every((p) => has(p, /^[ -]./) && has(p, /^[ +]./)) ? changing : null;
}

/* Line `t` as a row keeps it: { t } with at most MAX_LINE characters of it, and `gone` for those left off its end. */
function lineKept(t) {
  if (t.length <= MAX_LINE) return { t };
  let head = t.slice(0, MAX_LINE);
  if (/[\ud800-\udbff]$/.test(head)) head = head.slice(0, -1);
  return { t: head, gone: t.length - head.length };
}

/* The whole text `text` a Write wrote over a file, for patchOf(), counted by its hunks `hunks` where they tell. */
function wholeText(path, text, hunks) {
  const lines = text.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const rows = lines.slice(0, MAX_ROWS).map((l, i) => ({ k: ' ', ...lineKept(l), o: i + 1, n: i + 1 }));
  const out = { path, rows, added: 0, removed: 0, whole: true, lines: lines.length };
  if (lines.length > MAX_ROWS) out.more = lines.length - MAX_ROWS;
  const crlf = text.includes('\n') && !/(^|[^\r])\n/.test(text);
  let inPlace = true;
  for (const h of hunks) {
    if (!h || typeof h !== 'object' || !Array.isArray(h.lines) || !Number.isInteger(h.newStart)) { inPlace = false; continue; }
    let n = h.newStart;
    for (const line of h.lines) {
      if (typeof line !== 'string' || !line || line[0] === '\\') continue;
      if (line[0] === '-') { out.removed++; continue; }
      if (line[0] === '+') out.added++;
      if ((lines[n - 1] || '').trim() !== line.slice(1).trim()) inPlace = false;
      n++;
    }
  }
  if (crlf || !inPlace || out.added + out.removed === 0) { out.added = 0; out.removed = 0; out.uncounted = true; }
  return out;
}

/* A hunk's rows, or [] for one without both of its starting lines. */
function hunkRows(h) {
  if (!h || typeof h !== 'object' || !Array.isArray(h.lines) || !Number.isInteger(h.oldStart) || !Number.isInteger(h.newStart)) return [];
  const rows = [];
  let o = h.oldStart;
  let n = h.newStart;
  for (const line of h.lines) {
    if (typeof line !== 'string' || !line) continue;
    const k = line[0];
    const t = lineKept(line.slice(1));
    /* "\ No newline at end of file" says something of the line before it and is no line of the file. */
    if (k === ' ') rows.push({ k, ...t, o: o++, n: n++ });
    else if (k === '-') rows.push({ k, ...t, o: o++ });
    else if (k === '+') rows.push({ k, ...t, n: n++ });
  }
  return rows;
}

function patchOf(tool, meta, screened = false) {
  if (!EDIT_TOOLS.has(String(tool || '')) || !meta || typeof meta !== 'object' || !Array.isArray(meta.structuredPatch)) return null;
  if (meta.type === 'create') return null;
  let hunks = meta.structuredPatch;
  const path = typeof meta.filePath === 'string' ? meta.filePath : '';
  if (tool === 'Write' && typeof meta.content === 'string' && (screened === true || mayHoldSecrets(path))) {
    const kept = keptHunks(hunks, meta.content);
    if (!kept || !kept.length) {
      const whole = wholeText(path, meta.content, hunks);
      if (meta.content.length <= MAX_WRITTEN) whole.written = meta.content;
      return whole;
    }
    hunks = kept;
  }
  const all = [];
  for (const h of hunks) {
    const rows = hunkRows(h);
    if (!rows.length) continue;
    if (all.length) all.push({ k: '@', t: '' });
    all.push(...rows);
  }
  if (!all.length) return null;
  let added = 0;
  let removed = 0;
  for (const r of all) { if (r.k === '+') added++; else if (r.k === '-') removed++; }
  const out = { path: typeof meta.filePath === 'string' ? meta.filePath : '', rows: all.slice(0, MAX_ROWS), added, removed };
  const left = all.slice(MAX_ROWS).filter((r) => r.k !== '@').length;
  if (left) out.more = left;
  if (tool === 'Write' && typeof meta.content === 'string' && meta.content.length <= MAX_WRITTEN) out.written = meta.content;
  return out;
}

/* Whether a Write call `tool` that ended without an error, with the program's account `meta` of it and `patch` what
   patchOf() made of that account, has a result that tells no lines it added or removed: an account that neither says
   it made the file nor gives a line it changed, or no account at all, as in a transcript an older program wrote.
   Claude Code's panel then counts the text written by its lines alone ("3 lines"), not as lines added. */
function uncountedWrite(tool, meta, patch) {
  if (tool !== 'Write' || patch) return false;
  return !(meta && typeof meta === 'object' && meta.type === 'create');
}

module.exports = { patchOf, uncountedWrite, mayHoldSecrets, keptHunks, EDIT_TOOLS, MAX_ROWS, MAX_WRITTEN };
