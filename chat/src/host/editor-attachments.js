// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What three editor commands put into a chat page's message box where the page takes text files, as Claude Code's
 * panel puts it: a few words with the place's @ reference in the box, and the rest as a text attached from the editor,
 * a card above the box that the user can remove before sending ({ name, text }, the card's name and the text it holds).
 *   cellAttachment(cell, token)       Add Cell to Chat on a notebook cell: the cell { index, id, dirty, file, base,
 *                                     source, outputs }, `token` its notebook's @ reference ('' for none)
 *   problemAttachment(problems, token) Fix with Agent Tower among an error's quick fixes: the problems { severity,
 *                                     message, file, line, col, source, code, related } of one file, and `unsaved`
 *                                     when the file has edits not saved
 *   testAttachment(failure, token)    Fix with Agent Tower on a failed test: { label, at, message, expected, actual }
 * Each gives { words, attachment }: `words` for the box, `attachment` null when there is no text to attach.
 *   textAttachment(name, text)        the attachment of `text` named `name`, cut and cleaned as Claude Code's panel
 *                                     cuts and cleans it; null for a text with nothing but white space
 *   attachInto(chat, { ref, build, fallback })  puts one of them into chat page `chat`, or on a page that takes no
 *                                     text files the draft that holds its text instead
 */
const { misreadByClaude } = require('./mentions');

/* How much of a long text an attachment keeps: its start and its end, with a line between saying how much was cut. */
const HEAD = 10000;
const TAIL = 20000;
/* The longest name a card has; a longer one is cut at a word, or within one that is longer than half of it. */
const NAME_MAX = 60;

/* Terminal escape sequences (colors, cursor moves, titles), which a cell's output or a test's message may carry. */
const ESCAPES = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b\[[0-?]*[ -/]*[@-~]|\u001b[()*+][0-~]|\u001b[@-Z\\^_0-9=>c]/g;
/* Characters with no glyph that a text loses (controls, format and private-use characters, unassigned code points,
   line and paragraph separators, the blank braille pattern), except a newline and a tab. */
const INVISIBLE = /(?![\n\t])[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\u2028\u2029\u2800]/gu;
/* What a name loses besides: every invisible character, and the code points meant to be ignored. */
const NAME_INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\u2028\u2029\u2800\p{Default_Ignorable_Code_Point}]/gu;

/* The first `n` UTF-16 units of `s`, without half of a character at the end. */
function head(s, n) {
  if (s.length <= n) return s;
  const t = s.slice(0, n);
  return /[\uD800-\uDBFF]$/.test(t) ? t.slice(0, -1) : t;
}
/* The last `n` UTF-16 units of `s`, without half of a character at the start. */
function tail(s, n) {
  if (s.length <= n) return s;
  const t = s.slice(-n);
  return /^[\uDC00-\uDFFF]/.test(t) ? t.slice(1) : t;
}

/* `name` for a card: one line of visible characters, white space made single spaces, at most NAME_MAX long. */
function cardName(name) {
  const n = String(name == null ? '' : name).replace(ESCAPES, '').replace(NAME_INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  if (n.length <= NAME_MAX) return n;
  const cut = head(n, NAME_MAX - 1);
  const word = cut.search(/\s\S*$/);
  const atWord = word === -1 ? '' : cut.slice(0, word).trimEnd();
  return `${atWord.length > NAME_MAX / 2 ? atWord : cut.trimEnd()}…`;
}

function textAttachment(name, text) {
  const t = String(text == null ? '' : text).replace(ESCAPES, '');
  const over = t.length - HEAD - TAIL;
  const kept = (over > 0 ? `${head(t, HEAD)}\n[… ${over} characters cut …]\n${tail(t, TAIL)}` : t).replace(INVISIBLE, '');
  if (!kept.trim()) return null;
  const shown = cardName(name);
  return { name: over > 0 ? `(cut) ${shown}` : shown, text: kept };
}

/* The kinds of a notebook output's items that are text: plain text, what the cell printed and its error. */
const ERROR_MIME = 'application/vnd.code.notebook.error';
const TEXT_MIME = /^(text\/plain|application\/vnd\.code\.notebook\.(stdout|stderr|error))$/;
const NOT_ATTACHED = '[rendered output, not attached]';
/* A cell's id that names it: letters, digits, _ and -, as a notebook file keeps them. */
const CELL_ID = /^[\w-]{1,64}$/;

/* An error output's text: its stack where it has one, else its name and message; the text itself when it is not the
   JSON VS Code gives an error as. */
function errorText(raw) {
  try {
    const { name, message, stack } = JSON.parse(raw);
    return typeof stack === 'string' && stack !== '' ? stack : `${name}: ${message}`;
  } catch (_) { return raw; }
}

/* The words of an output's item: its `text`, else its bytes `data` as UTF-8. */
function itemText(item) {
  if (typeof item.text === 'string') return item.text;
  try { return item.data ? new TextDecoder().decode(item.data) : ''; } catch (_) { return ''; }
}

/* What an output `{ items: [{ mime, text or data }] }` (a NotebookCellOutput) says in the attachment: its text items in
   their order, and a mark for what it showed that is not text (an image, HTML), all of it that mark when nothing is
   text or there is an image. */
function outputText(output) {
  const items = output && Array.isArray(output.items) ? output.items.filter((i) => i && typeof i.mime === 'string') : [];
  const texts = items.filter((i) => TEXT_MIME.test(i.mime));
  if (!texts.length || items.some((i) => i.mime.startsWith('image/'))) return NOT_ATTACHED;
  const words = texts.map((i) => (i.mime === ERROR_MIME ? errorText(itemText(i)) : itemText(i))).join('');
  return texts.length === items.length ? words : `${words}\n${NOT_ATTACHED}`;
}

/*
 * `cell`: { index (0-based), id (its metadata's id), dirty (its notebook has edits not saved), file (the notebook's
 * path), base (the notebook file's name), source, outputs: [{ items: [{ mime, text }] }] }. The words are the reference,
 * or "Fix the error in cell <n> of" it when an output is an error; the attachment, "Cell <n> of <file name>", holds
 * where the cell is, its source and each output.
 */
function cellAttachment(cell, token = '') {
  const c = cell || {};
  const n = (Number(c.index) || 0) + 1;
  const outputs = Array.isArray(c.outputs) ? c.outputs : [];
  const which = typeof c.id === 'string' && CELL_ID.test(c.id) ? `cell id ${c.id}` : c.dirty ? 'unsaved' : `cell id cell-${n - 1}`;
  const text = [`Cell ${n} of ${c.file || c.base || ''} (${which}):`, String(c.source == null ? '' : c.source),
    ...outputs.map((o) => `\nOutput:\n${outputText(o)}`)].join('\n');
  const failed = outputs.some((o) => o && Array.isArray(o.items) && o.items.some((i) => i && i.mime === ERROR_MIME));
  const words = failed ? `Fix the error in cell ${n}${token ? ` of ${token}` : ''}` : token;
  return { words, attachment: textAttachment(`Cell ${n} of ${c.base || ''}`, text) };
}

const SEVERITY = ['Error', 'Warning', 'Information', 'Hint'];

/*
 * `problems`: [{ severity (0 an error, 1 a warning), message, file, line, col (1-based), source, code, related:
 * [{ file, line, col, message }] }], of one file. The words ask to fix this problem, or these problems, in the
 * reference; the attachment, "Problem: <its message>" or "<n> problems", holds each one's kind, place, source and
 * code, its message and its related places, and says so when the file has edits not saved (`unsaved`).
 */
function problemAttachment(problems, token = '', { unsaved = false } = {}) {
  const list = (Array.isArray(problems) ? problems : []).filter((p) => p && typeof p.message === 'string');
  const parts = list.map((p) => {
    const from = [p.source, p.code === undefined || p.code === null ? '' : String(p.code)].filter(Boolean).join(' ');
    const at = p.line > 0 ? `${p.file}:${p.line}:${p.col > 0 ? p.col : 1}` : p.file;
    return [`${SEVERITY[p.severity] || 'Error'} at ${at}${from ? ` (${from})` : ''}`, p.message,
      ...(Array.isArray(p.related) ? p.related : []).filter((r) => r && typeof r.message === 'string').map((r) => `Related, ${r.file}:${r.line}:${r.col}: ${r.message}`)].join('\n');
  });
  if (unsaved) parts.push('The file has unsaved changes, so its lines on disk may differ.');
  const ask = list.length === 1 ? 'Fix this problem' : 'Fix these problems';
  return { words: token ? `${ask} in ${token}` : ask, attachment: textAttachment(list.length === 1 ? `Problem: ${list[0].message}` : `${list.length} problems`, parts.join('\n\n')) };
}

/*
 * `failure`: { label (the test's name), at (where it failed, <path>:<line>), message, expected, actual }. The words ask
 * to fix this test failure in the test's reference; the attachment, "Failed test: <its name>", holds the test, the
 * place, the message and what was expected and what came instead.
 */
function testAttachment(failure, token = '') {
  const f = failure || {};
  const label = typeof f.label === 'string' ? f.label : '';
  const given = (v) => v !== undefined && v !== null;
  const text = [label && `Test: ${label}`, f.at && `Failed at: ${f.at}`, typeof f.message === 'string' ? f.message : '',
    given(f.expected) && `Expected:\n${f.expected}`, given(f.actual) && `Actual:\n${f.actual}\n(End of actual)`].filter(Boolean).join('\n\n');
  return { words: token ? `Fix this test failure in ${token}` : 'Fix this test failure', attachment: textAttachment(label ? `Failed test: ${label}` : 'Failed test', text) };
}

/* How long a page that has not loaded yet is given before the card is left out. */
const READY_MS = 30000;

/*
 * Puts what an editor command adds into chat page `chat` (a ChatPanel). Where its conversation takes text files
 * (attachments().text), `build(token)` gives { words, attachment } for the @ reference `ref`'s token ('' for none):
 * the words go into the message box, at the caret when they are the reference alone and else after what the box
 * holds, `ref` kept to go with the message as compose() keeps it, its lines written @<path>#L<line> as the panel
 * writes the place of a problem or a failed test (compose's keepLines); and the attachment ({ name, text }) becomes
 * a card above the box once the page has loaded ('attachText'). A Claude Code conversation's words leave out a
 * reference Claude Code would read as another mention (mentions.js misreadByClaude), as its panel does. Where the
 * conversation takes no text files, `ref` and the draft `fallback` go in as before, the attachment's text in it.
 * Resolves to whether the card was sent to the page.
 */
function attachInto(chat, { ref = null, build, fallback = '' } = {}) {
  const conv = chat && chat.conversation;
  let takes = null;
  try { takes = conv && typeof conv.attachments === 'function' ? conv.attachments() : null; } catch (_) { takes = null; }
  if (!takes || takes.text !== true || typeof build !== 'function') {
    chat.compose({ refs: ref ? [ref] : [], draft: fallback });
    return Promise.resolve(false);
  }
  const kept = ref && !(conv.engine === 'claude' && misreadByClaude(ref.rel)) ? ref : null;
  const { words, attachment } = build(kept ? kept.token : '');
  const refs = kept ? [kept] : [];
  chat.compose(kept && words === kept.token ? { refs, keepLines: true } : { refs, draft: words || '', keepLines: true });
  if (!attachment) return Promise.resolve(false);
  return Promise.resolve(chat.whenReady(READY_MS)).then((ok) => {
    if (ok) chat.post({ type: 'attachText', attachments: [attachment] });
    return ok === true;
  }, () => false);
}

module.exports = { textAttachment, cellAttachment, problemAttachment, testAttachment, outputText, attachInto, HEAD, TAIL, NAME_MAX, READY_MS };
