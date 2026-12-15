// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a user message of Claude Code's carries besides its words, as a chat page draws it: its images, each with the
 * media type and base64 data its card is drawn from (imageAttachmentsOf()), and the files its words mention with @,
 * which the program reads itself and which the words show as typed (mentions(), withoutNamedFiles()).
 */
const path = require('path');

/* The most base64 an image's attachment holds; the card of a larger image is drawn without the image. */
const IMAGE_DATA_MAX = 2 * 1024 * 1024;

/* What the `source` of an image block gives the image's attachment: its `mediaType` and its base64 `data`, with no
   whitespace in it; or the `url`, the web address it was sent as; {} for neither, or for data over IMAGE_DATA_MAX. */
function imageFieldsOf(source) {
  const s = source && typeof source === 'object' ? source : {};
  if (s.type === 'base64' && typeof s.data === 'string' && /^image\/[\w.+-]+$/i.test(String(s.media_type || ''))) {
    const data = s.data.replace(/\s+/g, '');
    return data && data.length <= IMAGE_DATA_MAX ? { mediaType: String(s.media_type), data } : {};
  }
  return s.type === 'url' && typeof s.url === 'string' && /^https?:\/\/\S+$/i.test(s.url) ? { url: s.url } : {};
}

/* The image blocks of a message's content as its attachments, the n-th named `names[n]`, else `image <n + 1>`. */
function imageAttachmentsOf(content, names = []) {
  const blocks = Array.isArray(content) ? content.filter((b) => b && b.type === 'image') : [];
  return blocks.map((b, i) => {
    return { kind: 'image', name: String(names[i] || `image ${i + 1}`), ...imageFieldsOf(b.source) };
  });
}

/*
 * The @ mentions in `text` as the program reads them: [{ path, lines }], `lines` the 3-5 or 3 of a #L3-5 or #L3 that
 * ends the path ('' for none). A mention starts the text or follows whitespace; a bare one runs to the next whitespace,
 * less the . , ; : ! ? or ) that ends a sentence or a clause.
 */
const MENTION = /(^|\s)@(?:"([^"\n]+)"|(\S+))/g;
function mentionsIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(MENTION)) {
    const raw = m[2] !== undefined ? m[2] : m[3].replace(/[.,;:!?)]+$/, '');
    const l = /#L(\d+(?:-\d+)?)$/.exec(raw);
    out.push({ path: l ? raw.slice(0, l.index) : raw, lines: l ? l[1] : '' });
  }
  return out;
}

const slashed = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');

/*
 * Whether `text` mentions `file`, an absolute path, or with `lines` (3-5, 3) those lines of it: by the path, or by its
 * end from a folder on, as a chat page writes a file of the workspace (@<path from the workspace folder>).
 */
function mentions(text, file, lines = '') {
  const f = slashed(file);
  if (!f) return false;
  return mentionsIn(text).some((m) => {
    const p = slashed(m.path);
    return m.lines === lines && !!p && (p === f || f.endsWith(`/${p}`));
  });
}

const absolute = (p) => path.posix.isAbsolute(p) || path.win32.isAbsolute(p);
/* A line after a message's words that names a file for the program to read, and the head of a block of lines of one
   (`<path>:<lines>:` and the lines in a ``` fence), each path absolute. */
const TAIL_FILE = /\n\n@(?:"([^"\n]+)"|(\S+))$/;
const TAIL_LINES = /\n\n([^\n]+?):(\d+(?:-\d+)?):\n```\n/g;

/*
 * `text`, a message's words, without the lines and blocks at its end (TAIL_FILE, TAIL_LINES) that name a file the words
 * before them mention. Transcripts written by earlier releases of this extension carry one for each file picked with
 * @, after what the user typed; the program read the file from the mention, so the message shows the words as typed.
 */
function withoutNamedFiles(text) {
  let t = String(text || '');
  for (;;) {
    let cut = -1;
    let file = '';
    let lines = '';
    const f = TAIL_FILE.exec(t);
    if (f) { cut = f.index; file = f[1] !== undefined ? f[1] : f[2]; } else if (t.endsWith('\n```')) {
      let last = null;
      for (const m of t.matchAll(TAIL_LINES)) last = m;
      if (last) { cut = last.index; file = last[1]; lines = last[2]; }
    }
    if (cut < 0 || !absolute(file)) return t;
    const head = t.slice(0, cut);
    if (!mentions(head, file, lines)) return t;
    t = head;
  }
}

module.exports = { imageAttachmentsOf, imageFieldsOf, mentionsIn, mentions, withoutNamedFiles, IMAGE_DATA_MAX };
