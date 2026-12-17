// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of a call's row on a Claude Code or OpenCode page as one run of text, as the Claude Code panel's new look
 * writes the row of a failed command and of an MCP call, for the chat page (media/chat.js; claude-call-heads.css lays
 * the run out):
 *
 * - about()    what an MCP call works on (for the editor's problems, the file they are asked for), in a part of its
 *              own after the tool's words, a space before it, in the small size and the quiet ink: "Rates MCP · lookup
 *              rate  groceries".
 * - together() whether the tool's words keep together, moving whole to the next line when they do not fit after the
 *              dot: up to TOGETHER characters, as the panel keeps them.
 * - beside()   the words the row shows at the right of its first line ("Exit code 1"), which the run keeps room for
 *              on that line only, so that the lines after it start under the tool's name.
 * - fields()   an MCP call's input under its Request, as the panel lists it: a line for each field, its name in a
 *              column of the names when it is short enough, then its value, no colon between; past LISTED fields the
 *              first SHOWN and a count of the rest, each value on one row.
 *
 * The functions take the row's parts and no state of their own, so the tests can require this file; the page loads it
 * as window.ClaudeCallHeads before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCallHeads = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The longest an MCP tool's words can be, in characters, and still be kept on one line. */
  const TOGETHER = 24;

  /* Writes `text`, what the call works on, in the span.tool-about after `summary`, the tool's words: made with a space
     before it the first time there is something to write, hidden while there is nothing. Gives back the span, or null
     for a row that never had one. */
  function about(summary, text, doc) {
    const words = typeof text === 'string' ? text : '';
    const lead = summary && summary.parentElement;
    let box = lead ? lead.querySelector(':scope > .tool-about') : null;
    if (!box && !words) return null;
    if (!box) {
      box = doc.createElement('span');
      box.className = 'tool-about';
      summary.after(doc.createTextNode(' '), box);
    }
    if (box.textContent !== words) box.textContent = words;
    box.hidden = !words;
    return box;
  }

  /* Marks `summary` data-together while `words` is short enough to keep on one line (TOGETHER). */
  function together(summary, words) {
    const n = typeof words === 'string' ? [...words].length : 0;
    summary.toggleAttribute('data-together', n > 0 && n <= TOGETHER);
  }

  /* Sets data-beside on `lead` (the run of the row's words) to `text`, the words at the right of its first line;
     removes it when there are none. */
  function beside(lead, text) {
    if (!lead) return;
    const words = typeof text === 'string' ? text : '';
    if (words) { if (lead.dataset.beside !== words) lead.dataset.beside = words; } else if ('beside' in lead.dataset) delete lead.dataset.beside;
  }

  /* The panel's limits for an input's fields: it lists LISTED at most and shows SHOWN of them while there are more,
     shows a value up to VALUE_MAX characters before an ellipsis, and keeps a name in the column of names up to
     IN_COLUMN characters, or in the wider column up to WIDE. */
  const LISTED = 60;
  const SHOWN = 4;
  const VALUE_MAX = 1000;
  const IN_COLUMN = 16;
  const WIDE = 28;

  /* The fields of `raw`, a call's input as JSON, when it is an object: [[name, value]], a value that is text as it is
     (cut at VALUE_MAX with an ellipsis), any other as its JSON; null for any other input. A value of only blanks is
     its JSON too, so that it shows. */
  function plainFields(raw) {
    let v;
    try { v = JSON.parse(String(raw || '')); } catch (_) { return null; }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const entries = Object.entries(v);
    const cut = (t) => (t.length > VALUE_MAX ? `${t.slice(0, VALUE_MAX)}\u2026` : t);
    const text = (x) => (typeof x === 'string' && x.trim() !== '' ? x : String(JSON.stringify(x)));
    return entries.length ? entries.map(([k, x]) => [cut(k), cut(text(x))]) : null;
  }

  /* Whether name `n` may stand in the wider column of names: WIDE printable ASCII characters at most. */
  const wideName = (n) => n.length <= WIDE && /^[ -~]*$/.test(n);

  /* The widths of the columns of `names`, as CSS lengths: { names } for those of up to IN_COLUMN characters, { all }
     for every one that may stand in the wider column (wideName), each the widest name's width as `measure` gives it
     in em (a number), or its length in ch where there is no `measure`. */
  function columns(names, measure) {
    const widest = (list) => {
      if (!list.length) return measure ? '0.00em' : '0ch';
      return measure ? `${Math.max(0, ...list.map(measure)).toFixed(2)}em` : `${Math.max(...list.map((n) => n.length))}ch`;
    };
    const wide = names.filter(wideName);
    return { names: widest(wide.filter((n) => n.length <= IN_COLUMN)), all: widest(wide) };
  }

  /* Writes `raw`'s fields (plainFields) in `pre` as the panel lists them under Request: a field to a line, span.field,
     its name in span.field-name, then its value, the names in a column (columns(), in --names and --all-names); a field
     whose name is longer than IN_COLUMN characters or not plain ASCII marked data-past, and data-wide while it may
     stand in the wider column. Up to LISTED fields show whole; an input of more shows its first SHOWN and folds the
     rest, the LISTED-th followed by an ellipsis, under a count of them ("56 more fields") that unfolds them and then
     reads Show less; the count and Open in editor (`open`) sit in a div.out-foot after `pre`. Each of its values is
     then on one row (data-one) until they unfold, its new lines and other characters that do not show written as their
     pictures (`opts.visible`), a new line's picture with a space at each side, as the panel writes them. `opts.measure`
     gives a name's width in em. Marks `pre` data-fields; leaves `pre` as it is, unmarked, for an input that is not an
     object, and as it is when it holds these fields already. Gives back whether it holds fields. */
  function fields(pre, raw, doc, opts = {}) {
    const all = plainFields(raw);
    const key = all ? JSON.stringify(all) : '';
    const foot = pre.parentElement ? pre.parentElement.querySelector(':scope > .out-foot.in-foot') : null;
    if (!all) { delete pre.dataset.fields; if (foot) foot.hidden = true; return false; }
    if (pre.dataset.fields === key && pre.firstChild === pre.fieldsFirst) return true;
    pre.dataset.fields = key;
    const list = all.slice(0, LISTED);
    const shown = all.length <= LISTED ? all.length : SHOWN;
    const left = list.length - shown;
    const one = all.length > LISTED;
    const seen = typeof opts.visible === 'function' ? opts.visible : (t) => t;
    const { names, all: wide } = columns(list.map(([k]) => k), opts.measure);
    const rows = list.map(([k, x], i) => {
      const row = doc.createElement('span');
      row.className = 'field';
      row.style.setProperty('--names', `calc(${names} + 2ch)`);
      row.style.setProperty('--all-names', `calc(${wide} + 2ch)`);
      row.toggleAttribute('data-past', k.length > IN_COLUMN || !wideName(k));
      row.toggleAttribute('data-wide', wideName(k));
      row.toggleAttribute('data-one', one);
      const name = doc.createElement('span');
      name.className = 'field-name';
      const words = doc.createElement('span');
      words.textContent = k;
      name.append(words, ' ');
      row.append(name, one ? seen(x).replaceAll('\u2424', ' \u2424 ') : x);
      row.hidden = i >= shown;
      return row;
    });
    if (all.length > list.length) {
      const more = doc.createElement('span');
      more.className = 'field field-more';
      more.textContent = '\u2026';
      more.hidden = true;
      rows.push(more);
    }
    pre.replaceChildren(...rows);
    pre.fieldsFirst = pre.firstChild;
    let bar = foot;
    if (left > 0 && !bar && pre.parentElement) {
      bar = doc.createElement('div');
      bar.className = 'out-foot in-foot';
      const count = doc.createElement('button');
      count.type = 'button';
      count.className = 'out-more';
      const open = doc.createElement('button');
      open.type = 'button';
      open.className = 'out-open';
      open.textContent = 'Open in editor';
      bar.append(count, open);
      pre.after(bar);
      count.addEventListener('click', (e) => {
        e.stopPropagation();
        const unfold = !pre.hasAttribute('data-unfolded');
        pre.toggleAttribute('data-unfolded', unfold);
        for (const r of pre.children) if (r.hasAttribute('data-folds')) r.hidden = !unfold;
        count.textContent = unfold ? 'Show less' : count.dataset.words;
        count.classList.toggle('out-foot-less', unfold);
      });
      open.addEventListener('click', (e) => { e.stopPropagation(); if (typeof bar.opens === 'function') bar.opens(); });
    }
    if (bar) {
      bar.hidden = left <= 0;
      bar.opens = opts.open;
      const count = bar.querySelector('.out-more');
      count.dataset.words = `${left} more ${left === 1 ? 'field' : 'fields'}`;
      count.textContent = count.dataset.words;
      count.classList.remove('out-foot-less');
      pre.removeAttribute('data-unfolded');
    }
    for (const r of rows) r.toggleAttribute('data-folds', r.hidden);
    return true;
  }

  /* Measures names for fields(): a name's width in em of the page's font, measured at 11px on a canvas of `doc` as the
     panel measures field names; null where `doc` has no canvas. */
  function nameWidth(doc) {
    const cv = doc && typeof doc.createElement === 'function' ? doc.createElement('canvas') : null;
    const cx = cv && typeof cv.getContext === 'function' ? cv.getContext('2d') : null;
    if (!cx || !doc.body) return null;
    const probe = doc.createElement('span');
    probe.style.fontFamily = 'var(--at-page-font)';
    doc.body.append(probe);
    cx.font = `11px ${doc.defaultView.getComputedStyle(probe).fontFamily}`;
    probe.remove();
    return (n) => cx.measureText(n).width / 11;
  }

  return { about, together, beside, plainFields, columns, fields, nameWidth, TOGETHER, LISTED, SHOWN, IN_COLUMN, WIDE };
}));
