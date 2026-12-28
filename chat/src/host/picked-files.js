// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How Attach file reads a PDF or a text file picked in VS Code's open dialog, the same on a conversation's page
 * (src/ui/chat-panel.js pickAttachments) and on the chat sidebar's home page (src/host/chat-sidebar.js
 * takeAttached).
 */
const fs = require('fs');
const path = require('path');
const pageLogic = require('../../media/composer.js');

/* A file Attach file picked as the page takes a PDF or a text file (media/composer.js attachKind, readsAsText), where
   the agent takes that kind (`takes`): { kind, name, size, data }, with no `data` for an empty file or one past the
   limits beside those already read (`sizes`), whose note the page gives; null for any other file. */
async function pickedDocument(file, takes, sizes) {
  if (!takes || (takes.pdf !== true && takes.text !== true)) return null;
  let st = null;
  try { st = await fs.promises.stat(file); } catch (_) { return null; }
  if (!st.isFile()) return null;
  const name = path.basename(file);
  let kind = pageLogic.attachKind(path.extname(file).toLowerCase() === '.pdf' ? 'application/pdf' : '', name);
  if (kind === 'unsupported' && takes.text === true && st.size > 0) {
    let start = null;
    try {
      const h = await fs.promises.open(file, 'r');
      try { const b = Buffer.alloc(Math.min(st.size, pageLogic.SNIFF_BYTES)); const { bytesRead } = await h.read(b, 0, b.length, 0); start = b.subarray(0, bytesRead); } finally { await h.close(); }
    } catch (_) { start = null; }
    if (start && pageLogic.readsAsText(new Uint8Array(start.buffer, start.byteOffset, start.length))) kind = 'text';
  }
  if ((kind !== 'pdf' && kind !== 'text') || takes[kind] !== true) return null;
  if (!st.size || pageLogic.documentFits(st.size, sizes)) return { kind, name, size: st.size };
  let bytes = null;
  try { bytes = await fs.promises.readFile(file); } catch (_) { return null; }
  sizes.push(bytes.length);
  return { kind, name, size: bytes.length, data: bytes.toString('base64') };
}

module.exports = { pickedDocument };
