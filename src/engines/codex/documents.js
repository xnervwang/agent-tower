// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files dropped or pasted into a Codex conversation's message box that its message is sent with (send's
 * extra.documents, contract.js DocumentAttachment).
 *
 * Codex takes no file's content with a message: its UserInput is text, an image, a sound, a skill or a mention. Codex's
 * own panel sends a file the user picks with its "+", of any type, by its path alone, in the message's text under
 * "# Files mentioned by the user:" as "## <name>: <path>" (mapper.js filesHead), and Codex reads it itself; a file it
 * is given with no path, dropped or pasted into its box, it does not take. A document comes from the page with no path,
 * so it goes as Codex's panel sends a picked file: written to a folder of the conversation's own,
 * <CODEX_HOME>/scratch/<its working folder, every character but a letter or digit made "-">/<its id>/documents/<a new
 * id>/<its file name (fileNameOf)>, and named by its own name and that path in the message, after the
 * files the message names. A long paste is kept the same way, under attachments/ (chat/src/host/codex-files.js);
 * documents/ keeps the two apart. The page sends a text file as kind 'text' and a file of any other type, a PDF among
 * them, as kind 'file' (attachments() gives `text` and `anyFile`), so that a file dropped goes as the same file picked
 * with "+" does; a 'pdf', which is for an agent that reads a PDF's content, is not taken.
 *
 * A 'file' document's file holds its bytes as they came. A text document's holds its words as UTF-8, decoded as
 * Claude Code's panel decodes a text file it attaches:
 * UTF-16 big- or little-endian by its byte-order mark, otherwise UTF-8, or windows-1252 when the bytes read as a
 * single-byte encoding (more high bytes outside UTF-8 sequences than such sequences, and none of the bytes or runs
 * that windows-1252 text does not have); bytes that do not decode become U+FFFD, as there.
 *
 * A replayed message names such a file in its list of files; that path, under "# Files mentioned by the user:" and in
 * that shape, is what makes it a document rather than a file the user named: nothing else writes there.
 *
 *   write(docs, folder)        writes each document of `docs` (DocumentAttachment) of kind 'text' or 'file' under
 *                              `folder` (folderOf);
 *                              resolves [{ path, name, shown, size }] in their order, `name` the file's name
 *                              (fileNameOf), `shown` the document's own (shownNameOf), `size` the bytes written
 *   folderOf(codexHome, cwd, id)  the conversation's documents/ folder, '' for an id that is not a Codex conversation's
 *   documentOf(path)           { name, text, size? } of a file write() made, by its path (`size` while it is there,
 *                              `text` false when its start does not read as UTF-8 text), or null
 *   foldersOf(codexHome, id)   the folders write() made for conversation `id`, under any working folder
 *   drop(codexHome, id)        removes them, and the folders around them left empty; resolves those removed
 *   decode(bytes)              a text file's words from its bytes, as above
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = 'documents';
/* The kinds of document write() keeps: a text file, decoded, and a file of any other type, as it is. */
const KINDS = Object.freeze(['text', 'file']);
/* The name of a document that had none, as the page names its card. */
const UNNAMED = 'Document';
/* How long, in bytes, a document's file name may be: under the 255 of common file systems. */
const NAME_BYTES = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* A UTF-8 sequence, and what windows-1252 text does not hold: a byte it leaves undefined or that is a C1 control
   seldom used, or four high bytes in a row. As in Claude Code's panel. */
const UTF8_SEQ = /[\xc2-\xf4][\x80-\xbf]{1,3}/g;
const NOT_1252 = /[\x81-\x83\x86-\x90\x98\x9b\x9d\x9f]|[\xa0-\xff]{4}/;
/* windows-1252's characters for 0x80-0x9f; 0x81, 0x8d, 0x8f, 0x90 and 0x9d stay as those code points. */
const CP1252 = [0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178];

function encodingOf(bytes) {
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  return 'utf-8';
}
function looksSingleByte(latin1) {
  const seqs = (latin1.match(UTF8_SEQ) || []).length;
  return (latin1.replace(UTF8_SEQ, '').match(/[\x80-\xff]/g) || []).length > seqs && !NOT_1252.test(latin1);
}
function decode(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  const enc = encodingOf(b);
  if (enc === 'utf-16le') return new TextDecoder('utf-16le').decode(b);
  if (enc === 'utf-16be') {
    const swapped = Buffer.from(b.subarray(0, b.length - (b.length % 2)));
    swapped.swap16();
    return new TextDecoder('utf-16le').decode(Buffer.concat([swapped, b.length % 2 ? Buffer.from([0xfd, 0xff]) : Buffer.alloc(0)]));
  }
  const latin1 = b.toString('latin1');
  if (looksSingleByte(latin1)) return Array.from(latin1, (c) => { const n = c.charCodeAt(0); return n >= 0x80 && n <= 0x9f ? String.fromCharCode(CP1252[n - 0x80]) : c; }).join('');
  return new TextDecoder('utf-8').decode(b);
}

/* A document's name as its card shows it: its last part, without control characters; UNNAMED for none. */
function shownNameOf(name) {
  const n = String(name == null ? '' : name).split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return !n || n === '.' || n === '..' ? UNNAMED : n;
}

/* A Windows device name, in any case, as the part of a name before its first dot: alone or before an extension it
   opens the device rather than a file. Windows takes the superscript digits 1, 2 and 3 as digits here, and ignores
   spaces before the extension. */
const DEVICE = /^(con|prn|aux|nul|(?:com|lpt)[1-9¹²³])(?= *(?:\.|$))/i;

/* A document's name as a file name, the same on every platform: shownNameOf, each of < > : " | ? * made "_" (a card's
   name, such as a problem's or a failed test's, often holds a colon or quotes, which a Windows file name cannot, and a
   colon there names a stream); a "_" after a device name it starts with (DEVICE); cut to NAME_BYTES with its
   extension kept; and each dot or space it then ends with made "_", as Windows drops them from the end of a name and
   two names would come out as one file. */
function fileNameOf(name) {
  let n = shownNameOf(name).replace(/[<>:"|?*]/g, '_').replace(DEVICE, '$1_');
  if (Buffer.byteLength(n) > NAME_BYTES) {
    const ext = path.extname(n).slice(0, 16);
    let base = n.slice(0, n.length - path.extname(n).length);
    while (base && Buffer.byteLength(base + ext) > NAME_BYTES) base = base.slice(0, -1).replace(/[\uD800-\uDBFF]$/, '');
    n = (base || UNNAMED) + ext;
  }
  return n.replace(/[. ]+$/, (end) => '_'.repeat(end.length));
}

function folderOf(codexHome, cwd, id) {
  if (!codexHome || !THREAD_ID.test(String(id || ''))) return '';
  return path.join(String(codexHome), 'scratch', String(cwd || '').replace(/[^A-Za-z0-9]/gu, '-') || '-', String(id), DIR);
}

async function write(docs, folder) {
  const list = (Array.isArray(docs) ? docs : []).filter((d) => d && KINDS.includes(d.kind) && typeof d.data === 'string');
  if (!list.length) return [];
  if (!folder) throw new Error('This conversation has no folder of its own yet.');
  const out = [];
  for (const d of list) {
    const name = fileNameOf(d.name);
    const dir = path.join(folder, crypto.randomUUID());
    await fs.promises.mkdir(dir, { recursive: true });
    const file = path.join(dir, name);
    const bytes = Buffer.from(d.data, 'base64');
    const kept = d.kind === 'text' ? Buffer.from(decode(bytes), 'utf8') : bytes;
    await fs.promises.writeFile(file, kept);
    out.push({ path: file, name, shown: shownNameOf(d.name), size: kept.length });
  }
  return out;
}

/* Whether `dir` is one write() made: <codexHome>/scratch/<folder>/<a conversation's id>/documents/<uuid>, `codexHome`
   any folder when not given. */
function madeFolder(dir, codexHome) {
  const f = path.resolve(dir);
  const list = path.dirname(f), conv = path.dirname(list), work = path.dirname(conv), scratch = path.dirname(work);
  if (!UUID.test(path.basename(f)) || path.basename(list) !== DIR || !THREAD_ID.test(path.basename(conv)) || path.basename(scratch) !== 'scratch') return false;
  return !codexHome || scratch === path.resolve(codexHome, 'scratch');
}

/* How much of a document's file documentOf() reads to tell a text one, which write() keeps as UTF-8, from another. */
const SNIFF_BYTES = 4096;
function documentOf(file) {
  const f = typeof file === 'string' ? file : '';
  if (!f || !path.isAbsolute(f) || !madeFolder(path.dirname(f))) return null;
  let size;
  let text = true;
  try {
    const st = fs.statSync(f);
    if (st.isFile()) {
      size = st.size;
      const fd = fs.openSync(f, 'r');
      try {
        const b = Buffer.alloc(Math.min(size, SNIFF_BYTES));
        const n = fs.readSync(fd, b, 0, b.length, 0);
        const start = b.subarray(0, n);
        /* A cut at the end of what was read may split a character, which the stream option leaves out. */
        text = !start.includes(0) && (() => { try { new TextDecoder('utf-8', { fatal: true }).decode(start, { stream: n < size }); return true; } catch (_) { return false; } })();
      } finally { fs.closeSync(fd); }
    }
  } catch (_) { size = undefined; }
  return { name: path.basename(f), text, ...(size !== undefined ? { size } : {}) };
}

const dirsIn = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return []; } };

function foldersOf(codexHome, id) {
  if (!codexHome || !THREAD_ID.test(String(id || ''))) return [];
  const top = path.join(String(codexHome), 'scratch');
  const out = [];
  for (const work of dirsIn(top)) {
    const list = path.join(top, work, String(id), DIR);
    for (const name of dirsIn(list).filter((n) => UUID.test(n))) out.push(path.join(list, name));
  }
  return out;
}

async function drop(codexHome, id) {
  const removed = [];
  for (const dir of foldersOf(codexHome, id)) {
    if (!madeFolder(dir, codexHome)) continue;
    await fs.promises.rm(dir, { recursive: true, force: true });
    removed.push(dir);
    for (const up of [path.dirname(dir), path.dirname(path.dirname(dir))]) {
      try { await fs.promises.rmdir(up); } catch (_) { break; }
    }
  }
  return removed;
}

module.exports = { write, folderOf, documentOf, foldersOf, drop, decode, fileNameOf, shownNameOf, UNNAMED, DIR, KINDS };
