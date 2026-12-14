// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The long pastes a Codex conversation was sent with, as the chat page keeps them: each in a folder of the
 * conversation's own, <CODEX_HOME>/scratch/<its working folder, every character but a letter or digit made "-">/<its
 * id>/attachments/<a new id>/, holding "Pasted text.txt" and nothing else. Deleting the conversation removes them, under
 * any working folder's name, and its confirmation says so (elsewhere.js describeDeletion).
 *
 * A message names each paste it goes with as Codex's own page does (mapper.js filesHead), by the start of its words as
 * Codex's page shows it on the paste's card: the paste trimmed, every run of white space as one space, cut to
 * PREVIEW_CHARS characters, the last of them "…"; "Pasted text" for one with no words. Codex's page keeps the start of
 * each paste for the conversation's first name too (first-title.js): its first EXCERPT_CHARS characters, trimmed.
 *
 *   pastesOf(codexHome, id)   those folders, [] when there are none
 *   isPaste(file)             whether the file at `file` is such a paste ("Pasted text.txt" in an attachments/<new
 *                             id>/ folder), here or in Codex's own home, where Codex's page keeps its pastes
 *   previewOf(text)           the start of `text` as a paste's card shows it
 *   labelOf(file)             the paste at `file` by its preview
 *   excerptOf(file)           the start of the paste at `file` for a title, '' when it cannot be read
 */
const fs = require('fs');
const path = require('path');

const PASTE_NAME = 'Pasted text.txt';
const PASTE_TITLE = 'Pasted text';
const PREVIEW_CHARS = 80;
const EXCERPT_CHARS = 2000;
/* How much of a paste is read for its preview and excerpt: both need its first few thousand characters. */
const HEAD_BYTES = 64 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dirsIn = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return []; } };

function pastesOf(codexHome, id) {
  if (!codexHome || !THREAD_ID.test(String(id || ''))) return [];
  const top = path.join(String(codexHome), 'scratch');
  const out = [];
  for (const work of dirsIn(top)) {
    const list = path.join(top, work, String(id), 'attachments');
    for (const name of dirsIn(list).filter((n) => UUID.test(n))) {
      const folder = path.join(list, name);
      let inside = [];
      try { inside = fs.readdirSync(folder); } catch (_) { continue; }
      if (inside.length === 1 && inside[0] === PASTE_NAME) out.push(folder);
    }
  }
  return out;
}

function isPaste(file) {
  const f = typeof file === 'string' ? file : '';
  if (!f || path.basename(f) !== PASTE_NAME) return false;
  const folder = path.dirname(f);
  return UUID.test(path.basename(folder)) && path.basename(path.dirname(folder)) === 'attachments';
}

function previewOf(text) {
  let out = '';
  for (let rest = String(text == null ? '' : text).trim(); rest && out.length <= PREVIEW_CHARS;) {
    const c = rest.charAt(0).trim();
    out += c || ' ';
    rest = c ? rest.slice(1) : rest.trimStart();
  }
  return out.length > PREVIEW_CHARS ? out.replace(/[\uD800-\uDBFF]?..$/, '…') : out;
}

/* The first HEAD_BYTES of the file at `file` as text, '' when it cannot be read. */
function headOf(file) {
  let fd = -1;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(HEAD_BYTES);
    const n = fs.readSync(fd, buf, 0, HEAD_BYTES, 0);
    return buf.subarray(0, n).toString('utf8');
  } catch (_) {
    return '';
  } finally {
    if (fd >= 0) { try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  }
}

const labelOf = (file) => previewOf(headOf(file)) || PASTE_TITLE;
const excerptOf = (file) => headOf(file).trim().slice(0, EXCERPT_CHARS);

module.exports = { pastesOf, isPaste, previewOf, labelOf, excerptOf, PASTE_NAME, PASTE_TITLE, PREVIEW_CHARS, EXCERPT_CHARS };
