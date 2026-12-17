// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The input of a Claude Code request on its card, as the Claude Code panel's new look shows the call of a tool it has
 * no card of its own for (Monitor, an MCP tool, Agent and the like): a box of the input's fields, each a name and its
 * value (media/chat.js fills the card's detail box with it; the look is media/claude-input-box.css).
 *
 * - A field of a name of up to 24 printable ASCII characters and a value of one line of up to 160 characters is one
 *   row, its name in the left column and its value in the right; any other takes rows of its own, its name over its
 *   value. The one-row fields come first, `command` before them, then the others, shorter first.
 * - A name other than letters, digits, "_", ".", "$" and "-" is written as its JSON string. A value that is not a
 *   string, or a blank string, is its JSON on one line while that is 160 characters at most, else spread over lines; a
 *   string that reads as JSON (true, 12, "x", [..] or {..}) is written as its JSON string, so that it shows quoted.
 * - In a value of rows of its own, a line of more than 2000 characters goes on in pieces of that length, three or more
 *   blank lines in a row are one line saying how many, and a character that does not show is written «U+XXXX».
 * - The box is marked data-long-names when one of its one-row names is longer than 8 characters and one of its
 *   one-row values longer than 12: each row then wraps its value under its name.
 * - A value with a carriage return on its own, a null character or a line or paragraph separator makes the card say
 *   "The details have unusual characters." over the box.
 *
 * The tests require this file; the page loads it as window.ClaudeInputBox after claude-grant-words.js, whose way of
 * writing out a character that does not show it uses, and before chat.js.
 */
(function (root, factory) {
  const words = typeof module === 'object' && module.exports ? require('./claude-grant-words.js') : root.ClaudeGrantWords;
  const api = words ? factory(words) : null;
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeInputBox = api;
}(typeof self !== 'undefined' ? self : this, (words) => {
  const LABEL = 'Details';
  const CAUTION = 'The details have unusual characters.';
  /* The longest one-row name and value, the longest a value's JSON stays on one line, and the length a long line is
     cut into. */
  const ROW_NAME = 24;
  const ROW_VALUE = 160;
  const PIECE = 2000;
  /* The lengths over which the box wraps its rows' values under their names. */
  const LONG_NAME = 8;
  const LONG_VALUE = 12;
  /* The longest word with a hyphen that is kept on one line. */
  const WORD_MAX = 20;
  const ODD = /\r(?!\n)|[\0\u2028\u2029]/;
  const LOOKS_JSON = /^\s*(true|false|null|-?\d[\d.e+-]*|".*"|\[.*\]|\{.*\})\s*$/i;
  /* The tools whose request the panel's new look draws a card of its own for rather than this box, besides those the
     page already gives their own boxes (a command, a file, an address, a query, a host, a plan). */
  const OWN_CARDS = Object.freeze(['Glob', 'Grep', 'Search', 'Skill', 'AskUserQuestion', 'ExitPlanMode']);

  /* `v` as the box writes a value: a string that has more than blanks in it as it is, anything else as its JSON, on
     one line while that is ROW_VALUE characters at most. */
  function written(v) {
    if (typeof v === 'string' && v.trim() !== '') return v;
    const full = JSON.stringify(v, null, 2) ?? '';
    const one = full.replace(/([[{])\n *|\n *([\]}])/g, '$1$2').replace(/\n */g, ' ');
    return one.length <= ROW_VALUE ? one : full;
  }
  /* The lines of `v` written (written()): [{ text, goesOn?, blanks? }]. */
  function linesOf(v) {
    const out = [];
    let blank = 0;
    const flush = () => { if (blank >= 3) out.splice(-blank, blank, { text: '', blanks: blank }); blank = 0; };
    for (const line of written(v).split('\n')) {
      if (/^[ \t]{0,200}\r?$/.test(line)) { out.push({ text: line }); blank++; continue; }
      flush();
      (line.match(new RegExp(`[^]{1,${PIECE}}`, 'gu')) || ['']).forEach((piece, i) => out.push(i ? { text: piece, goesOn: true } : { text: piece }));
    }
    flush();
    return out;
  }
  /* The fields of input `input`, in the order the box lists them: [{ name, value, shown, one, height }], `name` and
     `value` lists of lines, `shown` the value as written before it is cut into lines. */
  function fields(input) {
    const o = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const list = Object.entries(o).filter(([, v]) => v !== undefined).map(([key, v]) => {
      const named = /^[\w.$-]+$/.test(key) ? key : JSON.stringify(key);
      const shown = typeof v === 'string' && LOOKS_JSON.test(v.slice(0, ROW_VALUE + 1)) ? JSON.stringify(v) : v;
      const name = linesOf(named);
      const value = linesOf(shown);
      const one = new RegExp(`^[ -~]{1,${ROW_NAME}}$`).test(named) && value.length === 1 && value[0].text.length <= ROW_VALUE;
      return { key, name, value, shown, one, height: one ? 1 : name.length + value.length };
    });
    const rank = (f) => (!f.one ? f.value.reduce((n, l) => n + 1 + Math.floor(l.text.length / 40), 0) : f.name[0].text === 'command' ? -1 : 0);
    return list.map((f, i) => ({ f, i, k: rank(f) })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.f);
  }
  /* Whether the box says the details have unusual characters. */
  function unusual(list) {
    return list.some((f) => ODD.test(written(f.shown)));
  }
  /* Whether the box wraps its rows' values under their names (data-long-names). */
  function longNames(list) {
    const rows = list.filter((f) => f.one);
    return rows.some((f) => f.name[0].text.length > LONG_NAME) && rows.some((f) => f.value[0].text.length > LONG_VALUE);
  }
  /* The value of the last field the box lists of input `input`, when it is a string on rows of its own: the text whose
     end the row under the box shows once its lines are over (claude-box-cap.js paint); undefined for any other. */
  function endOf(input) {
    const list = fields(input);
    const f = list[list.length - 1];
    return f && !f.one && typeof f.shown === 'string' ? f.shown : undefined;
  }
  /* Whether the card of request `req` (a PermissionRequest) shows this box: a call of a tool the panel has no card of its
     own for, with at least one field in its input. */
  function shows(req) {
    const r = req && typeof req === 'object' ? req : {};
    if (r.kind !== 'other' || typeof r.plan === 'string' || OWN_CARDS.includes(String(r.tool || ''))) return false;
    return fields(r.input).length > 0;
  }

  /* Name `text` with a place to break after each run of "_", "/", "?", "&" or ":" and before each ".", as the box
     breaks a long name. */
  function nameNodes(doc, text) {
    const pieces = String(text).match(/\.?[^_/?&.:]*[_/?&:]*/g) || [];
    const out = [];
    pieces.filter(Boolean).forEach((p, i) => {
      if (i > (text.startsWith('/') ? 1 : 0) && !/^\*+\/?$/.test(p)) out.push(doc.createElement('wbr'));
      out.push(doc.createTextNode(p));
    });
    return out;
  }
  /* One-row value `text`: a word with a hyphen of up to WORD_MAX characters kept whole, when the value is printable
     ASCII. */
  function valueNodes(doc, text) {
    if (!/^[ -~\u00ab\u00bb\u2026]*$/.test(text)) return [doc.createTextNode(text)];
    return text.split(/(\S+)/).map((t, i) => {
      if ((i > 1 || /^\s/.test(text)) && t.includes('-') && t.length <= WORD_MAX) {
        const s = doc.createElement('span');
        s.className = 'cc-input-word';
        s.textContent = t;
        return s;
      }
      return doc.createTextNode(t);
    });
  }
  /* Lines `lines` as the box's line elements. */
  function lineNodes(doc, lines) {
    return lines.map((l) => {
      const d = doc.createElement('div');
      d.className = 'cc-input-line';
      if (l.goesOn) d.dataset.goesOn = '';
      const s = doc.createElement('span');
      if (l.blanks) { s.className = 'cc-input-blanks'; s.textContent = `${l.blanks} blank lines`; } else s.textContent = words.marked(l.text);
      d.append(s);
      return d;
    });
  }

  /*
   * Fills box `box` with the fields of input `input` (fields()), and the caution element `caution` with the words on
   * unusual characters, hidden when there are none. The box is a group named "Details" for a screen reader. Empties
   * the box and hides the caution for an input with no fields.
   */
  function paint(doc, box, input, caution) {
    const list = fields(input);
    const dl = doc.createElement('dl');
    dl.className = 'cc-inputs-list';
    if (longNames(list)) dl.dataset.longNames = '';
    for (const f of list) {
      const row = doc.createElement('div');
      row.className = f.one ? 'cc-input-row' : 'cc-input-rows';
      const dt = doc.createElement('dt');
      dt.className = 'cc-input-name';
      const dd = doc.createElement('dd');
      dd.className = 'cc-input-value';
      if (f.one) {
        dt.append(...nameNodes(doc, f.name[0].text));
        if (f.name[0].text === 'command') dd.classList.add('cc-input-line');
        dd.append(...valueNodes(doc, words.marked(f.value[0].text)));
      } else {
        dt.append(...lineNodes(doc, f.name));
        dd.append(...lineNodes(doc, f.value));
      }
      row.append(dt, dd);
      dl.append(row);
    }
    box.replaceChildren(...(list.length ? [dl] : []));
    if (list.length) {
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', LABEL);
    } else {
      box.removeAttribute('role');
      box.removeAttribute('aria-label');
    }
    if (caution) {
      const odd = list.length > 0 && unusual(list);
      caution.textContent = odd ? CAUTION : '';
      caution.hidden = !odd;
    }
    return list.length > 0;
  }

  return { LABEL, CAUTION, OWN_CARDS, fields, written, linesOf, unusual, longNames, endOf, shows, paint };
}));
