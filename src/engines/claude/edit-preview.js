// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The whole-file change of a Claude Code permission request to edit or write a file, for the chat page's View diff:
 * the file as it is now and as the tool would leave it (contract.js PermissionRequest `diff`). The program's
 * can_use_tool request carries only the tool's input: Edit's old_string and new_string, MultiEdit's edits, Write's
 * content. By then the program has checked that input (the text to replace is in the file, once unless replace_all is
 * set) and made its path absolute, and the tool reads the file again when it runs. The change is worked out here the
 * way the tool makes it:
 *
 *   - The file is read as the tool reads it: UTF-16LE after the bytes FF FE, UTF-8 otherwise. A byte order mark, which
 *     the tool keeps, is left out of both texts.
 *   - The text to replace is looked for with the file's CRLF line ends read as LF. When it is not there as it is, it
 *     is looked for with the file's curly quotes read as straight ones, and the new text then takes curly quotes of
 *     the kinds the matched text has: opening or closing by the character before each, and closing for a single
 *     quote between two letters.
 *   - Replacing is literal (a `$&` in the new text stays as it is): the first match, or every match with replace_all.
 *     Replacing with nothing also takes the line end that follows the text, where the file has one there.
 *   - What lies outside the replaced text keeps its own line ends; the new text gets CRLF line ends in a file whose
 *     line ends are all CRLF. In a file that mixes the two, the tool may give the lines it changes the other kind.
 *   - MultiEdit's edits apply one after another, each to what the one before left, and none may replace text that an
 *     earlier one put in.
 *   - Write leaves its content as it is.
 *
 * When the change cannot be worked out, as when the file is larger than MAX_BYTES or cannot be read, or the text to
 * replace is not in it now, or is there more than once without replace_all, the request shows what its input alone
 * says: Edit's old and new strings as the diff, no diff for MultiEdit and Write. Its `detail` then says why.
 */
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 2 * 1024 * 1024;
const TOOLS = new Set(['Edit', 'MultiEdit', 'Write']);
const STRAIGHT = Object.freeze({ '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"' });
/* The characters after which a quote opens. */
const OPENERS = new Set([' ', '\t', '\n', '\r', '(', '[', '{', '\u2014', '\u2013']);
const LETTER = /\p{L}/u;

const megabytes = (n) => `${Math.round((n / 1048576) * 10) / 10} MB`;

/* The file's text as the tool reads it: { text }, { missing: true } when there is no file, or { reason }. */
function readText(file, maxBytes) {
  let st;
  try { st = fs.statSync(file); } catch (e) {
    if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return { missing: true };
    return { reason: `the file could not be read (${(e && e.code) || (e && e.message) || e})` };
  }
  if (!st.isFile()) return { reason: 'the path is not a file' };
  if (st.size > maxBytes) return { reason: `the file is larger than ${megabytes(maxBytes)}` };
  let buf;
  try { buf = fs.readFileSync(file); } catch (e) { return { reason: `the file could not be read (${(e && e.code) || (e && e.message) || e})` }; }
  if (buf.length > maxBytes) return { reason: `the file is larger than ${megabytes(maxBytes)}` };
  const text = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le', 2) : buf.toString('utf8');
  return { text: text.charCodeAt(0) === 0xfeff ? text.slice(1) : text };
}

/*
 * `raw` with its CRLF line ends read as LF: { text, at, allCrlf }. at(i) is where offset i of `text` lies in `raw`;
 * allCrlf says every line end of `raw` is CRLF.
 */
function lfView(raw) {
  /* The offsets in `text` of the line ends that are CRLF in `raw`, in order. */
  const crlf = [];
  for (let i = raw.indexOf('\r\n'); i >= 0; i = raw.indexOf('\r\n', i + 2)) crlf.push(i - crlf.length);
  const text = crlf.length ? raw.split('\r\n').join('\n') : raw;
  const at = (i) => {
    let lo = 0, hi = crlf.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (crlf[mid] < i) lo = mid + 1; else hi = mid; }
    return i + lo;
  };
  let lf = 0;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) lf++;
  return { text, at, allCrlf: crlf.length > 0 && crlf.length === lf };
}

const straight = (s) => s.replace(/[\u2018\u2019\u201c\u201d]/g, (c) => STRAIGHT[c]);

/* The text in `text` that `old` stands for: `old` itself, or the same with the file's curly quotes; '' when neither is there. */
function matchOf(text, old) {
  if (text.includes(old)) return old;
  const i = straight(text).indexOf(straight(old));
  return i >= 0 ? text.slice(i, i + old.length) : '';
}

/* `next` with the curly quotes of the kinds `matched` has where `old` had straight ones. */
function curled(old, matched, next) {
  if (old === matched) return next;
  const doubles = /[\u201c\u201d]/.test(matched), singles = /[\u2018\u2019]/.test(matched);
  if (!doubles && !singles) return next;
  const chars = [...next];
  const opens = (i) => i === 0 || OPENERS.has(chars[i - 1]);
  return chars.map((c, i) => {
    if (c === '"' && doubles) return opens(i) ? '\u201c' : '\u201d';
    if (c === "'" && singles) {
      if (LETTER.test(chars[i - 1] || '') && LETTER.test(chars[i + 1] || '')) return '\u2019';
      return opens(i) ? '\u2018' : '\u2019';
    }
    return c;
  }).join('');
}

function count(text, part) {
  let n = 0;
  for (let i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + part.length)) n++;
  return n;
}

/* One edit of the text `raw`: { raw } as it leaves it, or { reason } when the tool would not make it. */
function editOf(raw, old, next, all) {
  const v = lfView(raw);
  if (old === '') {
    if (v.text.trim() !== '') return { reason: 'the file already has content, so the edit cannot create it' };
    return { raw: next };
  }
  const matched = matchOf(v.text, old);
  if (!matched) return { reason: 'the text to replace is not in the file as it is now' };
  const n = count(v.text, matched);
  if (n > 1 && !all) return { reason: `the text to replace is in the file ${n} times and replace_all is not set` };
  const put = curled(old, matched, next);
  const target = put === '' && !matched.endsWith('\n') && v.text.includes(`${matched}\n`) ? `${matched}\n` : matched;
  const written = v.allCrlf ? put.replace(/\r?\n/g, '\r\n') : put;
  let out = '', from = 0;
  for (let i = v.text.indexOf(target); i >= 0; i = all ? v.text.indexOf(target, i + target.length) : -1) {
    out += raw.slice(v.at(from), v.at(i)) + written;
    from = i + target.length;
  }
  return { raw: out + raw.slice(v.at(from)) };
}

/*
 * The change an Edit, MultiEdit or Write call makes: { path, before, after }, or { path, reason } when it cannot be
 * worked out, or null for any other call or an input without the tool's fields. `path` is the input's file_path; one
 * that is not absolute is taken in `cwd`.
 */
function fileChange(tool, input, { cwd = '', maxBytes = MAX_BYTES } = {}) {
  if (!TOOLS.has(tool) || !input || typeof input !== 'object') return null;
  const shown = typeof input.file_path === 'string' ? input.file_path : '';
  if (!shown) return null;
  const str = (v) => typeof v === 'string';
  let edits;
  if (tool === 'Edit') {
    if (!str(input.old_string) || !str(input.new_string)) return null;
    edits = [input];
  } else if (tool === 'MultiEdit') {
    if (!Array.isArray(input.edits) || !input.edits.length || !input.edits.every((e) => e && str(e.old_string) && str(e.new_string))) return null;
    edits = input.edits;
  } else if (!str(input.content)) return null;
  const fail = (reason) => ({ path: shown, reason });
  const file = path.isAbsolute(shown) ? shown : cwd ? path.resolve(cwd, shown) : '';
  if (!file) return fail('the path is not absolute');
  const now = readText(file, maxBytes);
  if (now.reason) return fail(now.reason);
  const before = now.missing ? '' : now.text;
  let after;
  if (tool === 'Write') after = input.content;
  else {
    if (now.missing && edits[0].old_string !== '') return fail('the file does not exist');
    let raw = before;
    const added = [];
    for (const e of edits) {
      const old = e.old_string.replace(/\n+$/, '');
      if (old && added.some((s) => s.includes(old))) return fail('an edit replaces text that an earlier edit puts in');
      const r = editOf(raw, e.old_string, e.new_string, e.replace_all === true);
      if (r.reason) return fail(r.reason);
      raw = r.raw;
      added.push(e.new_string);
    }
    after = raw;
  }
  if (after.length > maxBytes) return fail(`the file would be larger than ${megabytes(maxBytes)}`);
  return { path: shown, before, after };
}

/*
 * `request`, the PermissionRequest mapper.js made of can_use_tool request `req`, with the whole file's change as its
 * diff. When that cannot be worked out, the diff is Edit's own old and new strings, or none, and `detail` ends with why.
 * opts: { cwd, maxBytes } as fileChange takes them.
 */
function withFileChange(request, req, opts) {
  const tool = String((req && req.tool_name) || '');
  const input = req && req.input;
  const change = fileChange(tool, input, opts);
  if (!change || !request) return request;
  const out = { ...request };
  if (!change.reason) {
    out.diff = { path: change.path, before: change.before, after: change.after };
    return out;
  }
  if (tool === 'Edit') out.diff = { path: change.path, before: input.old_string, after: input.new_string };
  else delete out.diff;
  const why = tool === 'Write' ? `No diff with the file as it is now: ${change.reason}.` : `Only the edit is shown, not the whole file: ${change.reason}.`;
  out.detail = out.detail ? `${out.detail}\n${why}` : why;
  return out;
}

module.exports = { fileChange, withFileChange, MAX_BYTES };
