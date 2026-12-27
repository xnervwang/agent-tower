// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model of the last reply in a Claude Code transcript, for a conversation the engine kept no model for
 * (index.js chosenFor): Claude Code writes the model of each reply in the reply's record (message.model), and
 * `claude --resume` does not read it back, starting on the user settings' model instead.
 *
 * The record names the model without the [1m] mark of a million-token window. A reply whose request held more than
 * WINDOW tokens of context (its usage's input tokens, cache reads and cache writes) ran with that window, so the model
 * is given with the mark; one that held less is given without it. Records of Claude Code's own (model "<synthetic>")
 * are passed over.
 *
 * The transcript is read back from its end, in windows growing fourfold up to MAX_BYTES, and only the lines that name
 * an assistant record are parsed.
 *
 *   lastReplyModel(file)   the model, '' when the file has no such reply in what is read or cannot be read
 */
const fs = require('fs');

const FIRST_BYTES = 64 * 1024;
const MAX_BYTES = 16 << 20;
/* The context of the standard window; a request that held more ran with the million-token one. */
const WINDOW = 200000;
const MILLION = '[1m]';
const WORTH = /"type"\s*:\s*"assistant"/;
const MAX_NAME = 200;

const count = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/* The model of assistant record `line`, '' for none. */
function modelOf(line) {
  let r;
  try { r = JSON.parse(line); } catch (_) { return ''; }
  const m = r && r.type === 'assistant' && r.message && typeof r.message === 'object' ? r.message : null;
  const name = m && typeof m.model === 'string' ? m.model.trim() : '';
  if (!name || name === '<synthetic>' || name.length > MAX_NAME || /[\u0000-\u001f]/.test(name)) return '';
  const u = m.usage && typeof m.usage === 'object' ? m.usage : {};
  const held = count(u.input_tokens) + count(u.cache_read_input_tokens) + count(u.cache_creation_input_tokens);
  return held > WINDOW && !name.endsWith(MILLION) ? `${name}${MILLION}` : name;
}

function lastReplyModel(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    for (let len = Math.min(size, FIRST_BYTES); len > 0; len = Math.min(size, MAX_BYTES, len * 4)) {
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      const lines = buf.toString('utf8').split('\n');
      /* The first line of a window that starts mid-file is cut off. */
      if (len < size) lines.shift();
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!WORTH.test(lines[i])) continue;
        const model = modelOf(lines[i]);
        if (model) return model;
      }
      if (len >= size || len >= MAX_BYTES) return '';
    }
    return '';
  } catch (_) {
    return '';
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

module.exports = { lastReplyModel, WINDOW, MAX_BYTES };
