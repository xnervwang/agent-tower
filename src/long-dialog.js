// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Modal messages whose words can be long: a prompt, a script, a list of files or conversations, an error's text,
 * what the user typed, a conversation's title or a path.
 *
 * VS Code shows a modal message in the system's own dialog unless window.dialogStyle is "custom": macOS's alert,
 * Windows' task dialog and GTK's message dialog grow with their text and none of them scrolls, so a long text pushes
 * the dialog's buttons off the screen, where they cannot be pressed. VS Code's own dialog scrolls, and is never higher
 * than nine tenths of the window.
 *
 * So such a dialog shows the start of its text alone, sized for the smallest screen and the narrowest of these
 * dialogs: at most MESSAGE_WIDTH characters of its message, and of its detail DETAIL_LINES lines, a line counted once
 * for each WRAP characters it wraps at, and DETAIL_WIDTH characters in all, a wide character (CJK, full-width) counted
 * as two. What is left out is said ("… and 12 more lines", or "… and 12 more conversations" from a call whose last
 * lines are one conversation each), and the dialog has one more button, Show Details unless the call names it, that
 * opens the whole text in a read-only editor (chat/src/host/open-content.js). That button
 * closes the dialog, as any button of a modal message does, and the same question is asked again at once, so the user
 * then confirms or cancels as before: the buttons a call gives, Cancel and Escape mean what they meant. A dialog whose
 * text fits is shown as it is, without the button.
 *
 *   ask(vscode, opts)   the dialog; resolves to the button picked of `opts.buttons`, or undefined for Cancel, Escape
 *                       or a closed dialog. opts: { kind: 'info' | 'warning' | 'error', message, detail, buttons
 *                       (labels, or message items), more (the label of the button to the whole text), title (that
 *                       editor's title, else the message), text (what it opens, else the message and the detail),
 *                       unit (what each line left out is, 'line' by default), open(text, title) (how it opens, for a
 *                       test) }
 *   fit(text, opts)     { text, cut, left }: the start of `text` that fits in { lines, width, wrap } (DETAIL_LINES,
 *                       DETAIL_WIDTH, WRAP), with the line that says how many `unit`s ('line' by default) are left
 *                       after it; whether some was left out; how many lines were, the one cut short among them
 *   short(text, width)  { text, cut }: `text` on one line, cut at `width` (MESSAGE_WIDTH) characters with "…"
 *   width(text)         how many characters wide `text` is, a wide character counted as two
 */

/* The lines and characters a dialog's detail keeps. The smallest of the screens the limits were measured on is a
   macOS virtual machine's 1024 by 768 points, where an alert below the window's title bar has room for some 30 lines
   of 11-point text with three buttons under it; the narrowest wrapping is macOS's, at some 55 characters a line. */
const DETAIL_LINES = 18;
const WRAP = 50;
const DETAIL_WIDTH = DETAIL_LINES * WRAP;
/* The characters a dialog's message keeps, about three lines of its bold text. */
const MESSAGE_WIDTH = 150;
const MORE = 'Show Details';

/* East Asian wide and full-width characters, each about as wide as two others. */
const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
const width = (text) => { let n = 0; for (const ch of String(text)) n += WIDE.test(ch) ? 2 : 1; return n; };
/* The rows line `line` takes in a dialog that wraps at `wrap` characters. */
const rows = (line, wrap) => Math.max(1, Math.ceil(width(line) / wrap));
/* The start of `line` at most `room` characters wide, whole characters. */
function head(line, room) {
  let n = 0, out = '';
  for (const ch of line) {
    const w = WIDE.test(ch) ? 2 : 1;
    if (n + w > room) break;
    n += w;
    out += ch;
  }
  return out;
}

const plural = (n, word) => `${n} more ${word}${n === 1 ? '' : 's'}`;

function fit(text, { lines = DETAIL_LINES, width: most = DETAIL_WIDTH, wrap = WRAP, unit = 'line' } = {}) {
  const all = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
  if (all.reduce((n, l) => n + rows(l, wrap), 0) <= lines && width(all.join('')) <= most) return { text: all.join('\n'), cut: false, left: 0 };
  /* Whole lines while they fit, one row kept back for the line that says what is left. */
  const kept = [];
  let used = 0, chars = 0, i = 0;
  for (; i < all.length; i++) {
    const need = rows(all[i], wrap), wide = width(all[i]);
    if (used + need > lines - 1 || chars + wide > most) break;
    kept.push(all[i]);
    used += need;
    chars += wide;
  }
  /* Then the start of the next line, in the rows and characters left. */
  const room = Math.min((lines - 1 - used) * wrap, most - chars) - 1;
  const part = room > 0 ? head(all[i], room).trimEnd() : '';
  if (part) kept.push(`${part}…`);
  else {
    /* A heading kept without any of the lines under it is left out with them ("Its files:" over nothing reads as a
       list with nothing in it), and so are the blank lines the kept text would end with. */
    if (kept.length && /:$/.test(kept[kept.length - 1].trimEnd())) { kept.pop(); i--; }
    while (kept.length && !kept[kept.length - 1].trim()) { kept.pop(); i--; }
  }
  const after = all.length - i - (part ? 1 : 0);
  if (after > 0) kept.push(`… and ${plural(after, unit)}`);
  return { text: kept.join('\n'), cut: true, left: all.length - i };
}

function short(text, most = MESSAGE_WIDTH) {
  const one = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (width(one) <= most) return { text: one, cut: false };
  return { text: `${head(one, most - 1).trimEnd()}…`, cut: true };
}

async function ask(vscode, { kind = 'warning', message = '', detail = '', buttons = [], more = MORE, title = '', text = null, unit = 'line', open = null } = {}) {
  const w = vscode.window;
  const show = kind === 'info' ? w.showInformationMessage : kind === 'error' ? w.showErrorMessage : w.showWarningMessage;
  const said = String(message == null ? '' : message);
  const told = detail == null ? '' : String(detail);
  const m = short(said);
  const d = fit(told, { unit });
  const list = Array.isArray(buttons) ? buttons : [];
  if (!m.cut && !d.cut) return show.call(w, said, { modal: true, ...(told ? { detail: told } : {}) }, ...list);
  /* Items and labels are not mixed in one dialog; with none of its own, the dialog keeps its OK. */
  const items = list.some((b) => b && typeof b === 'object');
  const extra = items || !list.length ? { title: more } : more;
  const ok = !list.length ? [{ title: 'OK', isCloseAffordance: true }] : [];
  const whole = typeof text === 'string' ? text : [said, told].filter(Boolean).join('\n\n');
  const opener = typeof open === 'function' ? open
    : (body, name) => require('../chat/src/host/open-content').openContent(vscode, { title: name, text: body, wraps: true });
  for (;;) {
    const pick = await show.call(w, m.text, { modal: true, ...(d.text ? { detail: d.text } : {}) }, ...list, extra, ...ok);
    if (pick !== extra) return ok.length && pick === ok[0] ? undefined : pick;
    try { await opener(whole, title || said); } catch (_) { /* asked again all the same */ }
  }
}

module.exports = { ask, fit, short, width, DETAIL_LINES, DETAIL_WIDTH, WRAP, MESSAGE_WIDTH, MORE };
