// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a scheduled task that runs a command shows of the command's output, read from the bytes its keeper wrote
 * (src/agent-host/command-run.js): the log keeps them as they came, and only what is shown is decoded here.
 *
 *   decode(buf, { platform, codePages: { oem, acp }, cut })
 *                   the text of `buf`, line by line and best effort: UTF-16LE when it starts with that byte order mark
 *                   or carries a NUL between most of its letters; else each line as UTF-8 when it is, and when it is not,
 *                   on Windows, in the OEM code page and then the ANSI one, by the WHATWG names of the code page table
 *                   (labelOf; a code page with no decoder, 437 or 850, is passed over), else as UTF-8 with the
 *                   replacement character. A program may choose its own encoding, so this can be wrong: the log has
 *                   the bytes. `cut`: the bytes are the tail of a longer output, and start at the next line, so that
 *                   nothing starts in the middle of a character.
 *   strip(text), stripper() -> { push(text), end() }
 *                   the text without terminal control sequences (CSI, OSC ended by BEL or ST, DCS, SOS, PM, APC, single
 *                   ESC sequences) or other control characters but the tab and the line feed: a backspace takes the
 *                   character before it, a carriage return before a line feed goes, and a lone one starts the line again,
 *                   so that what a progress bar wrote over a line last is what stays. The stripper keeps its state
 *                   across the parts it is given.
 *   tailOf(text, { lines, chars })
 *                   { text, cut }: what looks like a credential taken out (redact.js), then the last `lines` lines (40),
 *                   at most `chars` characters (4,000), cut at a line, a single line longer than that giving its last
 *                   characters after `…`; `cut` 'lines', 'chars' or null. Credentials go first: a cut through a token
 *                   would leave a part that no longer looks like one.
 *   summaryOf(text) the last 5 lines, at most 300 characters, credentials taken out, for the view
 *   hasNews(text)   whether the output has anything but blanks and control sequences
 *   fromRun({ log, result, platform, codePages })
 *                   { tail, cut, summary, news } of a run: from the last TAIL_READ bytes of its log, or the result's own
 *                   tail (tailB64) when there is no log to read; whether there was output judged on the first and the
 *                   last TAIL_READ bytes
 *
 * No editor API here.
 */
const fs = require('fs');
const { redact } = require('./redact');

const TAIL_READ = 64 * 1024;
const TAIL_LINES = 40;
const TAIL_CHARS = 4000;
const SUMMARY_LINES = 5;
const SUMMARY_CHARS = 300;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;

/* The WHATWG names of the Windows code pages that have a decoder. */
const CODE_PAGES = Object.freeze({ 936: 'gbk', 932: 'shift_jis', 949: 'euc-kr', 950: 'big5', 866: 'ibm866', 65001: 'utf-8',
  ...Object.fromEntries([1250, 1251, 1252, 1253, 1254, 1255, 1256, 1257, 1258].map((n) => [n, `windows-${n}`])) });
const labelOf = (cp) => CODE_PAGES[Number(cp)] || '';

const decoders = new Map();
function decoderOf(label, fatal) {
  const k = `${label}\0${fatal ? 1 : 0}`;
  if (!decoders.has(k)) { let d = null; try { d = new TextDecoder(label, { fatal }); } catch (_) { d = null; } decoders.set(k, d); }
  return decoders.get(k);
}

/* Whether `b` is UTF-16LE: its byte order mark, or a NUL in most of its odd places and few in its even ones. */
function utf16(b) {
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return true;
  const n = Math.min(b.length, 512);
  if (n < 8) return false;
  let odd = 0, even = 0;
  for (let i = 0; i < n; i++) if (b[i] === 0) { if (i % 2) odd++; else even++; }
  return odd >= (n / 2) * 0.4 && even <= (n / 2) * 0.1;
}

function decode(buf, { platform = process.platform, codePages = {}, cut = false } = {}) {
  let b = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf || ''), 'utf8');
  if (utf16(b)) {
    if (b[0] === 0xff && b[1] === 0xfe) b = b.subarray(2);
    else if (cut && b.length % 2) b = b.subarray(1);
    let t = b.subarray(0, b.length - (b.length % 2)).toString('utf16le');
    if (cut) { const i = t.indexOf('\n'); t = i < 0 ? t : t.slice(i + 1); }
    return t;
  }
  if (cut) {
    const i = b.indexOf(0x0a);
    if (i >= 0) b = b.subarray(i + 1);
    else { let j = 0; while (j < 3 && j < b.length && (b[j] & 0xc0) === 0x80) j++; b = b.subarray(j); }
  }
  const labels = platform === 'win32' ? [labelOf(codePages.oem), labelOf(codePages.acp)].filter(Boolean) : [];
  const out = [];
  let from = 0;
  while (from < b.length) {
    const nl = b.indexOf(0x0a, from);
    const line = b.subarray(from, nl < 0 ? b.length : nl + 1);
    from = nl < 0 ? b.length : nl + 1;
    let text = null;
    try { text = decoderOf('utf-8', true).decode(line); } catch (_) { text = null; }
    for (const l of labels) {
      if (text !== null) break;
      const d = decoderOf(l, true);
      if (!d) continue;
      try { text = d.decode(line); } catch (_) { text = null; }
    }
    out.push(text !== null ? text : decoderOf('utf-8', false).decode(line));
  }
  return out.join('');
}

/* A stripper of control sequences that keeps its state across the parts it is given. */
function stripper() {
  let state = 'text';
  let line = '';
  let done = '';
  let cr = false;
  const flushCr = () => { if (cr) { line = ''; cr = false; } };
  const ch = (c) => {
    const code = c.codePointAt(0);
    switch (state) {
      case 'esc':
        if (c === '[') state = 'csi';
        else if (c === ']') state = 'str';
        else if (c === 'P' || c === 'X' || c === '^' || c === '_') state = 'str';
        else if (c === '(' || c === ')' || c === '*' || c === '+' || c === '#' || c === '%') state = 'charset';
        else state = 'text';
        return;
      case 'charset': state = 'text'; return;
      case 'csi': if (code >= 0x40 && code <= 0x7e) state = 'text'; return;
      case 'str':
        if (c === '\x07') state = 'text';
        else if (c === '\x1b') state = 'strEsc';
        return;
      case 'strEsc': state = c === '\\' ? 'text' : 'str'; return;
      default: break;
    }
    if (c === '\x1b') { state = 'esc'; return; }
    if (c === '\x9b') { state = 'csi'; return; }
    if (c === '\x9d' || c === '\x90' || c === '\x98' || c === '\x9e' || c === '\x9f') { state = 'str'; return; }
    if (c === '\n') { cr = false; done += `${line}\n`; line = ''; return; }
    if (c === '\r') { cr = true; return; }
    flushCr();
    if (c === '\b') { line = [...line].slice(0, -1).join(''); return; }
    if (c === '\t') { line += c; return; }
    if (code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f)) return;
    line += c;
  };
  return {
    push(text) { for (const c of String(text == null ? '' : text)) ch(c); const out = done; done = ''; return out; },
    end() { flushCr(); const out = done + line; done = ''; line = ''; state = 'text'; return out; },
  };
}
const strip = (text) => { const s = stripper(); return s.push(text) + s.end(); };

function tailOf(text, { lines = TAIL_LINES, chars = TAIL_CHARS } = {}) {
  const red = redact(String(text == null ? '' : text));
  const ends = red.endsWith('\n');
  let ls = (ends ? red.slice(0, -1) : red).split('\n');
  let cut = null;
  if (ls.length > lines) { ls = ls.slice(-lines); cut = 'lines'; }
  const join = () => ls.join('\n') + (ends ? '\n' : '');
  let out = join();
  if (out.length > chars) {
    while (ls.length > 1 && join().length > chars) ls.shift();
    out = join();
    if (out.length > chars) out = `…${out.slice(out.length - chars + 1)}`;
    cut = 'chars';
  }
  return { text: out, cut };
}

function summaryOf(text) {
  const ls = redact(String(text == null ? '' : text)).replace(/\s+$/, '').split('\n').slice(-SUMMARY_LINES).map((l) => l.replace(/\s+$/, ''));
  const s = ls.join('\n');
  return s.length > SUMMARY_CHARS ? `…${s.slice(s.length - SUMMARY_CHARS + 1)}` : s;
}

const hasNews = (text) => /\S/.test(strip(text));

/* The bytes of `file` from `pos`, at most `len`, not through a link; null when it cannot be read. */
function readPart(file, pos, len) {
  let fd = -1;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | NOFOLLOW);
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return null;
    const from = pos < 0 ? Math.max(0, st.size + pos) : pos;
    const n = Math.max(0, Math.min(len, st.size - from));
    const b = Buffer.alloc(n);
    let got = 0;
    while (got < n) { const r = fs.readSync(fd, b, got, n - got, from + got); if (!r) break; got += r; }
    return { buf: b.subarray(0, got), size: st.size, from };
  } catch (_) { return null; } finally { if (fd >= 0) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
}

function fromRun({ log, result, platform = process.platform, codePages = {} } = {}) {
  const r = result && typeof result === 'object' ? result : {};
  let buf = null, cut = false, head = null;
  const end = log ? readPart(log, -TAIL_READ, TAIL_READ) : null;
  if (end && (end.size > 0 || !r.tailB64)) {
    buf = end.buf;
    cut = end.from > 0;
    if (end.size > 2 * TAIL_READ) { const h = readPart(log, 0, TAIL_READ); head = h ? h.buf : null; }
  } else {
    buf = Buffer.from(String(r.tailB64 || ''), 'base64');
    cut = Number(r.bytes) > buf.length;
  }
  const text = strip(decode(buf, { platform, codePages, cut }));
  const news = /\S/.test(text) || (!!head && /\S/.test(strip(decode(head, { platform, codePages }))));
  const t = tailOf(text);
  return { tail: t.text, cut: t.cut || (cut ? 'bytes' : null), summary: summaryOf(text), news };
}

module.exports = { decode, strip, stripper, tailOf, summaryOf, hasNews, fromRun, labelOf, CODE_PAGES, TAIL_READ, TAIL_LINES, TAIL_CHARS };
