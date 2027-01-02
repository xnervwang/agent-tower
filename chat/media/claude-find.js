// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Find in session, on every agent's page (Claude Code, OpenCode, Codex) as on the Claude Code panel. Ctrl+F (Cmd+F on
 * a Mac) opens a bar over the conversation in place of VS Code's find box, which the page never shows: the page takes
 * the key before VS Code hears of it. The words typed are looked for in the conversation, case aside; the matches are
 * lit and counted ("3 of 12", "No results"), Enter goes to the next and Shift+Enter to the one before, round from the
 * last to the first, and Esc closes the bar, giving the keyboard back where it was. Words selected on one line are
 * looked for when the bar opens, from where they are. While a sign-in page covers the conversation the page takes none
 * of this: Ctrl+F is VS Code's, as on the panel, which then shows its sign-in page alone.
 *
 * What the page folds is looked in too, as the panel looks in what it folds, and going to a match there opens it: the
 * calls Focus view folds under their turn's line, a call's box that is not open (its input and output, which the page
 * draws only once the box opens, are read from the call), the rest of a long output behind its button, a thinking row
 * or any other closed box, a long message folded to its first lines, and a plan card folded to its title or cut short
 * at its height. On a page that asks for it (create's untilFound), so is what it hides until found (hidden="until-found",
 * the lines a call's row leaves out of its change, claude-diff-fold.js), which then shows where it is, as the panel's
 * find shows it: the rest of the change as text of its own under the lines drawn, the button for them left as it is.
 * What the page never shows is not looked in: the box of a call drawn as a line with nothing to open
 * (its head or the arrow on it put out of sight, as for a command in Codex's everyday detail mode), and a closed box
 * that is out of sight itself. An MCP call's input that its row shows only under Request is not looked in while Request
 * is folded, open box or not, as the panel draws no input there then: what the bar finds in a box is what opening the
 * box shows.
 *
 * A page turns the bar on with create(); one that does not keeps VS Code's find box. The tests require the parts that
 * need no page.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeFind = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = 'Find in session';
  /* The most matches counted; past it the count says "+". */
  const MOST = 10000;
  /* How many matches are lit on each side of the current one. */
  const LIT = 500;
  /* While the bar is open, a conversation that changes is searched again at most this often. */
  const SETTLE_MS = 1000;
  /* The slice of time the rows are read ahead in, and how long after the bar opens that starts. */
  const WARM_MS = 20;
  /* After Ctrl+K (Cmd+K on a Mac) for this long, the next key ends one of VS Code's chords, such as Ctrl+K Ctrl+F. */
  const CHORD_MS = 5000;
  const MODIFIERS = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'];

  /* The page's keys, heard on its window in the capture phase by one listener added as this file loads. The page's
     other scripts run after it and add their own later, some of which take Esc, Enter or the arrows wherever the
     keyboard is (a question waiting for its answer, a Codex request): a bar made on that window hears them first. */
  const FIRST = [];
  const EARLY = typeof window === 'object' && window && typeof window.addEventListener === 'function' ? window : null;
  if (EARLY) EARLY.addEventListener('keydown', (e) => { for (const fn of FIRST.slice()) fn(e); }, true);
  /* Elements whose text a match does not run out of. */
  const BLOCKS = /^(P|LI|PRE|TD|TH|H[1-6]|DIV|BUTTON|SUMMARY|BLOCKQUOTE|DETAILS)$/;
  /* A match brought into view stays this far above the message box, and lands a third of the way down the log. */
  const ABOVE_BOX = 44;

  /* Text as the search compares it: lower case and a space for any blank, each character kept to its own length so
     that a place in it is the same place in the text. */
  function fold(s) {
    const t = String(s == null ? '' : s).replace(/İ/g, 'i');
    const low = t.toLowerCase();
    const same = low.length === t.length ? low
      : Array.from(t, (c) => { const l = c.toLowerCase(); return l.length === c.length ? l : c; }).join('');
    return same.replace(/\s/g, ' ');
  }

  /* The letter a key is, by where it sits on the keyboard when the layout has no Latin letters. */
  const letterOf = (e) => (/^[a-z]$/i.test(String(e.key || '')) ? e.key.toLowerCase() : String(e.code || '').replace(/^Key/, '').toLowerCase());

  /* Whether `e` is VS Code's Find key: Cmd+F on a Mac, Ctrl+F elsewhere. */
  function isFindKey(e, mac) {
    if (!e || e.shiftKey || e.altKey) return false;
    if (mac ? !(e.metaKey && !e.ctrlKey) : !(e.ctrlKey && !e.metaKey)) return false;
    return letterOf(e) === 'f';
  }

  /* A test of whether a key ends a chord VS Code starts with Ctrl+K (Cmd+K on a Mac; Ctrl+M or Ctrl+; elsewhere too),
     pressed in the CHORD_MS before it. A key that is only a modifier neither starts nor ends one. */
  function chords(mac) {
    let at = -Infinity;
    return (e) => {
      if (MODIFIERS.includes(e.key)) return false;
      const ends = e.timeStamp - at < CHORD_MS;
      const bare = !e.shiftKey && !e.altKey;
      const k = letterOf(e);
      const starts = !ends && bare && (mac ? e.metaKey && !e.ctrlKey && k === 'k'
        : e.ctrlKey && !e.metaKey && (k === 'k' || k === 'm' || e.key === ';'));
      at = starts ? e.timeStamp : -Infinity;
      return ends;
    };
  }

  /* The count beside the field: nothing while it is empty, "No results", or "3 of 12" ("12+" once MOST are counted). */
  function countWords(words, total, at) {
    if (!String(words || '').trim()) return '';
    if (!total) return 'No results';
    return `${at >= 0 ? at + 1 : '?'} of ${total}${total >= MOST ? '+' : ''}`;
  }

  /* Where `words` are in `text` (as fold() leaves it): the start of each match, one after another, at most `most`. */
  function places(text, words, most = MOST) {
    const out = [];
    if (!String(words || '').trim()) return out;
    const want = fold(words);
    for (let i = text.indexOf(want); i >= 0 && out.length < most; i = text.indexOf(want, i + want.length)) out.push(i);
    return out;
  }

  /* The match `dir` (1 or -1) away from match `at` of `n`, round from the last to the first. */
  const step = (at, dir, n) => (n > 0 ? (((at + dir) % n) + n) % n : -1);

  /* Which of `n` matches to start at, from where each is on the screen (`spotAt(i)`: { top, bottom, shown } for one
     drawn, null for one not drawn) and the part of the log in view ({ top, bottom }): the first one wholly in view, else
     the first shown below the view's top, else the last one above it, else the first. */
  function nearest(n, spotAt, view) {
    let above = n > 0 ? 0 : -1;
    let below = -1;
    for (let i = 0; i < n; i++) {
      const s = spotAt(i);
      if (!s) continue;
      if (s.top < view.top) { above = i; continue; }
      if (!s.shown) continue;
      if (s.bottom <= view.bottom) return i;
      if (below < 0) below = i;
      if (s.top > view.bottom) break;
    }
    return below >= 0 ? below : above;
  }

  /* What a part of a row is to the search: 'skip' for words it leaves out (the working line, the line about older
     messages, a box's IN and OUT, a hidden button), 'body' for the box of a call that is not open, which the page has not
     drawn, 'more' for the button over the rest of a long output, '' for one read as it is. */
  function partKind(el) {
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE' || el.id === 'status') return 'skip';
    const cl = el.classList;
    if (!cl) return '';
    if (cl.contains('tool-row-label') || cl.contains('earlier') || cl.contains('older-steps')) return 'skip';
    if (cl.contains('out-more')) return el.hidden ? 'skip' : 'more';
    if (cl.contains('tool-body')) {
      const t = el.parentElement;
      if (t && t.classList.contains('tool') && !t.classList.contains('open') && !t.classList.contains('has-prompt')) return 'body';
    }
    return '';
  }

  /* The words a call's box shows once it opens, block by block: its input as the page writes it, then its output; no
     input when `withInput` is false, for a box whose input stays folded (inputFolded). */
  function bodyOf(it, inputText, withInput = true) {
    if (!it || it.kind !== 'tool') return [];
    const input = withInput === false ? '' : typeof inputText === 'function' ? inputText(it.input) : String(it.input || '');
    return [String(input || ''), String(it.result || '')];
  }

  /* The lines of a call's output past the `head` it shows over its button. */
  function restOf(it, head) {
    if (!it || typeof it.result !== 'string') return '';
    const lines = it.result.replace(/\n$/, '').split('\n');
    return lines.slice(String(head || '').split('\n').length).join('\n');
  }

  /*
   * A row's text as the search reads it, and where each part of it starts: { text, parts }, a part being { start, node }
   * for a text node the page drew, or { start, box, more } for words of `box` it has not (env.undrawn). A line break goes
   * between the text of two blocks, so that no match runs from one into the next.
   *   env.kind(el)          partKind
   *   env.shown(el, row)    whether the text in `el` is the row's to search: drawn, or out of sight only in a fold
   *   env.undrawn(box, k)   the words of a 'body' or 'more' part, block by block
   */
  function readRow(row, env) {
    const parts = [];
    let text = '';
    let last = null;
    let seen = null;
    let seenShown = false;
    const add = (part, words, block) => {
      if (block !== last) { text += '\n'; last = block; }
      part.start = text.length;
      parts.push(part);
      text += fold(words);
    };
    const walk = (el, block) => {
      for (let n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) {
          if (!n.data) continue;
          if (n.parentNode !== seen) { seen = n.parentNode; seenShown = env.shown(seen, row); }
          if (seenShown) add({ node: n }, n.data, block);
          continue;
        }
        if (n.nodeType !== 1) continue;
        const k = env.kind(n);
        if (k === 'skip') continue;
        if (k === 'body' || k === 'more') {
          for (const words of env.undrawn(n, k)) if (words) add({ box: n, more: k === 'more' }, words, {});
          continue;
        }
        walk(n, BLOCKS.test(n.tagName) ? n : block);
      }
    };
    /* The line about older messages and the working line are rows of the log too. */
    if (env.kind(row) !== 'skip') walk(row, BLOCKS.test(row.tagName) ? row : null);
    return { text, parts };
  }

  /* The rows' texts one after another, each part with where it starts in all of them and its row. `read(row)` gives a
     row's (readRow). */
  function readAll(rows, read) {
    const parts = [];
    let text = '';
    for (const row of rows) {
      const r = read(row);
      for (const p of r.parts) parts.push({ node: p.node, box: p.box, more: p.more, start: p.start + text.length, row });
      text += r.text;
    }
    return { text, parts };
  }

  /* The matches of `words` in `all` (readAll): for each, its row, which match of its row it is (`k`), its first and
     last part and where it starts and ends in them, and whether the page drew it. */
  function matchesIn(all, words, most = MOST) {
    const out = [];
    const at = places(all.text, words, most);
    if (!at.length) return out;
    const len = fold(words).length;
    const parts = all.parts;
    let j = 0;
    let row = null;
    let k = 0;
    for (const s of at) {
      while (j + 1 < parts.length && parts[j + 1].start <= s) j++;
      let e = j;
      while (e + 1 < parts.length && parts[e + 1].start <= s + len - 1) e++;
      const from = parts[j];
      const to = parts[e];
      if (from.row !== row) { row = from.row; k = 0; }
      out.push({ at: s, row, k: k++, from, to, start: s - from.start, end: s + len - to.start, drawn: !!(from.node && to.node) });
    }
    return out;
  }

  /* Match `k` of `row` in `found`, or the last of its row's, or -1 when the row has none. */
  function inRow(found, row, k) {
    let last = -1;
    for (let i = 0; i < found.length; i++) {
      if (found[i].row !== row) { if (last >= 0) break; continue; }
      last = i;
      if (found[i].k === k) return i;
    }
    return last;
  }

  const up = (el, test, stop) => { for (let a = el; a && a !== stop; a = a.parentElement) if (test(a)) return a; return null; };
  const has = (el, cls) => !!(el && el.classList && el.classList.contains(cls));
  const kid = (el, test) => { for (let c = el && el.firstElementChild; c; c = c.nextElementSibling) if (test(c)) return c; return null; };

  /* Whether call row `tool` keeps its input out of its box: an MCP call's row, whose input a Claude Code page shows
     only under an open Request (chat.js paintRequest), with the input's row hidden, as the page has it while Request
     is folded or not offered yet. */
  function inputFolded(tool) {
    if (!has(tool, 'mcp-row')) return false;
    const inBox = kid(kid(tool, (c) => has(c, 'tool-body')), (c) => has(c, 'tool-in'));
    return !!inBox && inBox.hidden === true;
  }

  /*
   * The bar on a page whose conversation is `log`.
   *   item(id)   the item a row draws (its data-id), for the words of a call's box the page has not drawn
   *   back()     where the keyboard goes when the bar closes and the element it came from is gone
   *   untilFound whether what the page hides until found is looked in, and shown when gone to
   *   rows()     the rows in order, on a page that keeps some of them out of the log's own children (a long
   *              conversation's earlier rows in blocks, chat.js ChatPage.logBlocks); without it, the log's children
   *   rowOf(n)   the row node `n` is in, or null; without it, the child of the log it is in
   *   prev(row)  the row before `row`, across blocks; without it, the element before it
   * Returns null where the page cannot light words (no CSS highlights): VS Code's find box stays the page's.
   */
  function create({ log, item = () => null, back = () => {}, untilFound = false, rows = null, rowOf = null, prev = null,
    doc = typeof document === 'object' ? document : null, win = typeof window === 'object' ? window : null } = {}) {
    if (!log || !doc || !win || !win.CSS || !win.CSS.highlights || typeof win.Highlight !== 'function') return null;
    const mac = /^Mac/.test((win.navigator && win.navigator.platform) || '');
    const P = win.ChatPage || null;
    const inputText = P && typeof P.inputText === 'function' ? P.inputText : null;

    const make = (tag, cls, attrs = {}) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      return e;
    };
    const glyph = (name) => make('i', `codicon codicon-${name}`, { 'aria-hidden': 'true' });
    const button = (title, name) => {
      const b = make('button', '', { type: 'button', title, 'aria-label': title });
      b.append(glyph(name));
      return b;
    };
    const bar = make('div', '', { role: 'search', 'data-find-in-chat': '' });
    bar.id = 'claudeFind';
    bar.hidden = true;
    const box = make('div', 'cf-box');
    const field = make('input', '', { type: 'text', placeholder: WORDS, 'aria-label': WORDS, spellcheck: 'false' });
    const count = make('span', 'cf-count', { role: 'status', 'aria-live': 'off' });
    const prevBtn = button('Previous match', 'arrow-up');
    const nextBtn = button('Next match', 'arrow-down');
    const closeBtn = button('Close', 'close');
    const note = make('span', 'cf-note');
    note.hidden = true;
    /* The count's and the note's words, each one text node of its own whose text alone changes after: the browser
       ends a run of letters typed in the field as one step of Undo's history when the page's nodes change, and not
       when only their text does. */
    const wordsIn = (e) => {
      const t = typeof doc.createTextNode === 'function' ? doc.createTextNode('') : null;
      if (t) e.append(t);
      return (words) => { if (t) { if (t.data !== words) t.data = words; } else if (e.textContent !== words) e.textContent = words; };
    };
    const countSays = wordsIn(count);
    const noteSays = wordsIn(note);
    box.append(glyph('search'), field, count, prevBtn, nextBtn, closeBtn, note);
    bar.append(box);
    /* A row over the log's part of the page, as the panel's bar is a row over its conversation. */
    const middle = log.parentElement;
    if (middle && middle.parentElement) middle.parentElement.insertBefore(bar, middle);
    else return null;

    let open = false;
    let cache = new WeakMap();
    let found = [];
    let at = -1;
    let said = false;
    let backTo = null;
    /* Where the log was when the words last changed by the reader's doing (`origin`), and where it was left after the
       bar last brought a match into view (`left`): a reader who has not scrolled since sees each new word searched from
       where they were. */
    let origin = 0;
    let left = -1;
    let settle = 0;

    /* Whether `a` is hidden until found where the bar looks in that (untilFound). */
    const waits = (a) => untilFound && typeof a.getAttribute === 'function' && a.getAttribute('hidden') === 'until-found';
    /* Whether the text in `el` is the row's to search: drawn and not put out of sight, or out of sight only in folds the
       bar opens (Focus view's, a closed box that shows itself, a plan card folded to its title, what is hidden until
       found). */
    function shown(el, row) {
      const cs = win.getComputedStyle(el);
      if (cs.visibility === 'hidden' || /^inset\(50%/.test(String(cs.clipPath || ''))) return false;
      if (cs.display !== 'none' && (cs.display === 'contents' || typeof el.checkVisibility !== 'function' || el.checkVisibility({ opacityProperty: true }))) return true;
      let folded = false;
      for (let a = el; a && a !== log; a = a.parentElement) {
        if (a === row && has(a, 'focus-out')) return true;
        if (waits(a)) { folded = true; continue; }
        if (a.hidden && a !== el && foldedPlan(a)) { folded = true; continue; }
        if (a.hidden || (a === el ? cs : win.getComputedStyle(a)).display === 'none') return false;
        if (a !== el && a.tagName === 'DETAILS' && !a.open) folded = true;
      }
      return folded;
    }
    /* The parts of a plan card (chat.js createPlan): its box, the text in it and the button over the rest of a long one. */
    const planParts = (card) => {
      const box = kid(card, (c) => has(c, 'plan-box'));
      return { box, md: box && kid(box, (c) => has(c, 'plan-md')), more: box && kid(box, (c) => has(c, 'plan-more') && !c.hidden) };
    };
    /* Whether `a` is the text of a plan card folded to its title. */
    const foldedPlan = (a) => has(a, 'plan-md') && has(a.parentElement, 'plan-box') && has(a.parentElement.parentElement, 'plan-card')
      && has(a.parentElement.parentElement, 'plan-folded');
    /* Whether a call's box that is not open would show once its head is clicked: its head, and the arrow on it, are not
       put out of sight. A row with nothing to open hides them (a call drawn as one line, a line with nothing under it). */
    function opens(tool) {
      const head = kid(tool, (c) => has(c, 'tool-head'));
      if (!head || head.hidden || win.getComputedStyle(head).display === 'none') return false;
      const chev = kid(head, (c) => has(c, 'chev'));
      return !chev || !(chev.hidden || win.getComputedStyle(chev).display === 'none');
    }
    function undrawn(el, k) {
      const tool = up(el, (a) => has(a, 'tool'), log);
      const it = tool && tool.dataset && tool.dataset.id ? item(tool.dataset.id) : null;
      if (k === 'body') return tool && opens(tool) ? bodyOf(it, inputText, !inputFolded(tool)) : [];
      /* The output's first lines are what the box above the button shows; in the row of a fold over the middle of a
         Claude Code page's output, the row holds the lines it leaves out (ClaudeOutLines.paint). */
      const foot = el.parentElement;
      if (has(foot, 'out-fold')) return [String(foot.outRest || '')];
      const pre = foot && foot.previousElementSibling;
      /* A listing's box holds the lines it leaves out hidden after those it shows, for a copy; they are not shown. */
      const drawn = pre ? [...pre.childNodes].filter((c) => !has(c, 'out-rest')).map((c) => c.textContent).join('').replace(/\n$/, '') : '';
      return [restOf(it, drawn)];
    }
    const env = { kind: partKind, shown, undrawn };
    const read = (row) => {
      let r = cache.get(row);
      if (!r) { r = readRow(row, env); cache.set(row, r); }
      return r;
    };
    const rowsNow = typeof rows === 'function' ? () => Array.from(rows()) : () => Array.from(log.children);
    const rowAt = typeof rowOf === 'function' ? rowOf
      : (n) => { for (let a = n; a; a = a.parentNode) if (a.parentNode === log) return a; return null; };
    const before = typeof prev === 'function' ? prev : (n) => n.previousElementSibling;

    /* The log's part of the page that is in view: under the pinned message, over the message box. */
    function view() {
      const b = log.getBoundingClientRect();
      let top = b.top;
      let bottom = b.bottom;
      const pin = doc.getElementById('pinned');
      if (pin && !pin.hidden && pin.getClientRects().length) top = Math.max(top, pin.getBoundingClientRect().bottom);
      const foot = doc.getElementById('bottom');
      if (foot && foot.getClientRects().length) bottom = Math.min(bottom, foot.getBoundingClientRect().top);
      return { top, bottom };
    }
    function live(m) {
      if (!m || !m.drawn || !m.from.node.isConnected || !m.to.node.isConnected) return null;
      const r = doc.createRange();
      r.setStart(m.from.node, Math.min(m.start, m.from.node.length));
      r.setEnd(m.to.node, Math.min(m.end, m.to.node.length));
      return r;
    }
    function spot(m) {
      const r = live(m);
      if (!r) return null;
      const p = r.getBoundingClientRect();
      if (!p.width && !p.height) return null;
      const el = m.from.node.parentElement;
      return { top: p.top, bottom: p.bottom, shown: !el || typeof el.checkVisibility !== 'function' || el.checkVisibility() };
    }

    function search() {
      found = open ? matchesIn(readAll(rowsNow(), read), field.value) : [];
    }
    /* Reads the rows ahead, the latest first, a slice of time at a time once the bar opens, so that the first word typed
       in a long conversation does not wait for all of it to be read. */
    let warming = 0;
    function warm() {
      const ahead = rowsNow();
      const clock = () => (win.performance ? win.performance.now() : Date.now());
      const slice = () => {
        warming = 0;
        const end = clock() + WARM_MS;
        while (open && ahead.length && clock() < end) read(ahead.pop());
        if (open && ahead.length) warming = win.setTimeout(slice, 0);
      };
      warming = win.setTimeout(slice, WARM_MS);
    }

    /* The count, the arrows, the line about older messages and the lit matches, the current one lit most. */
    function paint() {
      const words = field.value;
      countSays(countWords(words, found.length, at));
      count.setAttribute('aria-live', said ? 'polite' : 'off');
      for (const b of [prevBtn, nextBtn]) b.setAttribute('aria-disabled', String(!found.length));
      /* Older messages not read yet are not looked in, nor the steps of earlier turns the log left out: said, as the
         panel says it, when nothing matched. */
      const earlier = kid(log, (c) => has(c, 'earlier') && !c.hidden);
      const none = !!words.trim() && !found.length;
      const steps = none && !earlier && rowsNow().some((r) => has(r, 'older-steps'));
      const leftOut = none && (!!earlier || steps);
      note.hidden = !leftOut;
      noteSays(!leftOut ? '' : earlier ? 'Older messages are not searched' : 'Older steps are not searched');
      if (leftOut) box.setAttribute('data-left-out', ''); else box.removeAttribute('data-left-out');
      const lights = win.CSS.highlights;
      if (!open || !found.length) { lights.delete('claude-found'); lights.delete('claude-found-now'); return; }
      const near = found.slice(Math.max(0, at - LIT), Math.max(0, at) + LIT).filter((m) => m.drawn).map(range);
      lights.set('claude-found', new win.Highlight(...near));
      const now = new win.Highlight(...(found[at] && found[at].drawn ? [range(found[at])] : []));
      now.priority = 1;
      lights.set('claude-found-now', now);
    }
    const range = (m) => new win.StaticRange({ startContainer: m.from.node, startOffset: m.start, endContainer: m.to.node, endOffset: m.end });

    /* Takes the changes the page made to its rows since the last look, so that those rows are read again. */
    function takeChanges(list) {
      for (const rec of list) {
        if (rec.target === doc.body) { cache = new WeakMap(); continue; }
        const row = rowAt(rec.target);
        if (row) cache.delete(row);
      }
    }
    /* While a sign-in page covers the page (media/signin-page.js), the bar is not there, as the Claude Code panel shows
       no conversation then: the page takes neither the Find key, which VS Code's own find box gets, nor the host's Find,
       and a bar open when one comes over it closes, staying closed once it goes. While the bar is open, the sign-in
       pages are watched for that: whether each is hidden, and the page's own parts for one added. */
    const covered = () => typeof doc.querySelector === 'function' && !!doc.querySelector('.signin-root:not([hidden])');
    const cover = new win.MutationObserver(() => { if (!open) return; if (covered()) hide(); else watchCover(); });
    function watchCover() {
      cover.observe(doc.body, { childList: true });
      if (typeof doc.querySelectorAll === 'function') for (const r of doc.querySelectorAll('.signin-root')) cover.observe(r, { attributes: true, attributeFilter: ['hidden'] });
    }
    const watch = new win.MutationObserver((list) => {
      takeChanges(list);
      if (!open || settle) return;
      settle = win.setTimeout(again, SETTLE_MS);
    });
    /* The conversation changed: searched again, the current match kept where it can be, nothing moved. */
    function again() {
      settle = 0;
      if (!open) return;
      const was = found[at];
      search();
      const same = was && was.drawn ? found.findIndex((m) => m.drawn && m.from.node === was.from.node && m.start === was.start) : -1;
      at = found.length ? Math.min(same >= 0 ? same : Math.max(at, 0), found.length - 1) : -1;
      said = false;
      paint();
    }

    const findIn = (root, test) => {
      for (let c = root.firstElementChild; c; c = c.nextElementSibling) { if (test(c)) return c; const f = findIn(c, test); if (f) return f; }
      return null;
    };
    /* Opens what keeps match `m` out of sight: Focus view's fold of its turn, the closed boxes around it, the box of a
       call that is not open, the rest of an output, a message folded to its first lines, what is hidden until found
       around it. Whether anything opened. */
    function reveal(m) {
      let did = false;
      const row = m.row;
      if (has(row, 'focus-out')) {
        let line = before(row);
        while (line && !has(line, 'focus-line')) line = before(line);
        if (line && !has(line, 'open')) { line.click(); did = true; }
      }
      const el = m.drawn ? m.from.node.parentElement : m.from.box;
      for (let d = up(el, (a) => a.tagName === 'DETAILS' && !a.open, log); d; d = up(d.parentElement, (a) => a.tagName === 'DETAILS' && !a.open, log)) {
        const sum = kid(d, (c) => c.tagName === 'SUMMARY');
        if (!(sum && sum.contains(el))) { d.open = true; did = true; }
      }
      /* What is hidden until found shows, told first as a browser's find tells it (beforematch), as the panel's find
         shows it. */
      for (let a = up(el, waits, log); a; a = up(a.parentElement, waits, log)) {
        if (typeof a.dispatchEvent === 'function' && typeof win.Event === 'function') a.dispatchEvent(new win.Event('beforematch', { bubbles: true }));
        a.removeAttribute('hidden');
        did = true;
      }
      if (!m.drawn) {
        /* An output's count, pressed for a match, shows the whole output, not the next lines of it (chat.js). */
        if (m.from.more) { if (has(m.from.box, 'out-more')) m.from.box.dataset.whole = ''; m.from.box.click(); return true; }
        const tool = m.from.box.parentElement;
        const head = tool && !has(tool, 'open') ? kid(tool, (c) => has(c, 'tool-head')) : null;
        if (head) { head.click(); return true; }
        return did;
      }
      /* A plan card folded to its title opens, and one cut short at its height shows the whole plan when the match is past
         the cut. */
      const card = up(el, (a) => has(a, 'plan-card'), log);
      if (card) {
        const { box, md, more } = planParts(card);
        const fold = box && has(card, 'plan-folded') ? findIn(box, (c) => has(c, 'plan-fold')) : null;
        if (fold) { fold.click(); return true; }
        const r = md && more && !has(card, 'plan-whole') ? live(m) : null;
        if (r && r.getBoundingClientRect().bottom > md.getBoundingClientRect().bottom + 1) { more.click(); did = true; }
      }
      /* A box that shows only its first lines opens when the match is past them. */
      const prompt = (a) => has(a, 'tool-in') && has(a.parentElement, 'tool-body') && has(a.parentElement.parentElement, 'has-prompt')
        && !has(a.parentElement.parentElement, 'open');
      const clip = up(el, (a) => has(a, 'fold-clip') && has(a, 'folded'), row) || up(el, prompt, row);
      const r = clip ? live(m) : null;
      if (r && r.getBoundingClientRect().bottom > clip.getBoundingClientRect().bottom + 1) {
        const more = has(clip, 'fold-clip') ? findIn(row, (c) => has(c, 'fold-more') && !c.hidden)
          : kid(clip.parentElement.parentElement, (c) => has(c, 'tool-head'));
        if (more) { more.click(); did = true; }
      }
      return did;
    }

    /* Brings match `m` into view: in each box of its own that scrolls, then in the log, a third of the way down it. */
    function bring(m) {
      const r = live(m);
      if (!r) return;
      for (let el = m.from.node.parentElement; el && el !== log; el = el.parentElement) {
        const cs = win.getComputedStyle(el);
        const p = r.getBoundingClientRect();
        const b = el.getBoundingClientRect();
        if (/auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1 && (p.top < b.top || p.bottom > b.bottom)) {
          el.scrollTop += p.top - b.top - Math.min(32, Math.max(0, (el.clientHeight - p.height) / 2));
        }
        if (/auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1 && (p.left < b.left || p.right > b.right)) {
          el.scrollLeft += p.left - b.left - el.clientWidth / 3;
        }
      }
      const v = view();
      const p = r.getBoundingClientRect();
      if (p.top < v.top || p.bottom > v.bottom - ABOVE_BOX) log.scrollTop += p.top - log.getBoundingClientRect().top - log.clientHeight / 3;
    }

    /* Makes match `i` the current one: opens what hides it, lights it and brings it into view. `moved` when the reader
       went to it (Enter, an arrow), so that new words are searched from there. */
    function go(i, moved) {
      at = found.length ? Math.max(0, Math.min(i, found.length - 1)) : -1;
      said = true;
      const keep = bar.contains(doc.activeElement);
      for (let tries = 0; tries < 3 && found[at] && reveal(found[at]); tries++) {
        const { row, k } = found[at];
        const was = at;
        takeChanges(watch.takeRecords());
        search();
        at = inRow(found, row, k);
        if (at < 0) at = found.length ? Math.min(was, found.length - 1) : -1;
      }
      if (keep && doc.activeElement !== field) field.focus({ preventScroll: true });
      paint();
      if (found[at]) bring(found[at]);
      left = log.scrollTop;
      if (moved) origin = left;
    }
    function pick(from) {
      if (from) {
        const i = found.findIndex((m) => m.drawn && from.comparePoint(m.from.node, m.start) >= 0);
        if (i >= 0) return i;
      }
      return nearest(found.length, (i) => spot(found[i]), view());
    }
    /* New words: searched from where the reader was, the first match in view made the current one. */
    function onWords(from) {
      if (log.scrollTop === left) log.scrollTop = origin; else origin = log.scrollTop;
      takeChanges(watch.takeRecords());
      search();
      go(found.length ? pick(from) : -1, false);
    }
    /* The next or the one before, the conversation searched again first when it changed since it last was. */
    function next(dir) {
      const changed = watch.takeRecords();
      if (changed.length || settle) {
        takeChanges(changed);
        if (settle) win.clearTimeout(settle);
        again();
      }
      if (!found.length) return;
      go(at < 0 ? pick(null) : step(at, dir, found.length), true);
    }

    /* Opens the bar, or puts the keyboard back in its field, with the words selected on one line when there are such. */
    function show() {
      if (covered()) return;
      let picked = false;
      let from = null;
      if (!bar.contains(doc.activeElement)) {
        backTo = doc.activeElement;
        const sel = win.getSelection ? win.getSelection() : null;
        const words = sel && !sel.isCollapsed ? String(sel).trim() : '';
        if (words && !words.includes('\n')) {
          field.value = words;
          picked = true;
          const r = sel.rangeCount ? sel.getRangeAt(0) : null;
          if (r && log.contains(r.commonAncestorContainer)) from = r.cloneRange();
        }
      }
      const was = open;
      if (!was) {
        /* The field keeps its words from the last time the bar was open; Undo takes back only what is typed from now on
           (media/edit-keys.js fresh). */
        const keys = win && win.EditKeys;
        if (keys && typeof keys.fresh === 'function') keys.fresh(field);
        open = true;
        bar.hidden = false;
        /* The log gives the bar its height at its top: what was on the screen stays where it was. */
        if (log.scrollTop > 0) log.scrollTop += bar.offsetHeight;
        origin = log.scrollTop;
        left = -1;
        cache = new WeakMap();
        watch.observe(log, { childList: true, characterData: true, attributes: true, subtree: true });
        watch.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
        watchCover();
        warm();
      }
      field.focus();
      field.select();
      if (!was || picked) onWords(from);
    }
    function hide() {
      if (!open) return;
      const h = bar.offsetHeight;
      open = false;
      bar.hidden = true;
      if (log.scrollTop > 0) log.scrollTop -= h;
      watch.disconnect();
      cover.disconnect();
      if (settle) { win.clearTimeout(settle); settle = 0; }
      if (warming) { win.clearTimeout(warming); warming = 0; }
      found = [];
      at = -1;
      said = false;
      cache = new WeakMap();
      paint();
      const to = backTo;
      backTo = null;
      /* Closed by a sign-in page over it, the keyboard stays where that page put it. */
      if (covered()) return;
      if (to && to !== doc.body && to !== log && to.isConnected && (typeof to.checkVisibility !== 'function' || to.checkVisibility())) to.focus({ preventScroll: true });
      else back();
    }

    const chord = chords(mac);
    /* The Find key, before the page's other keys and before VS Code's own, which would open its find box; and, while the
       keyboard is in the bar, Esc, Enter and what is typed in the field, before the page's keys that would take them. */
    const onKey = (e) => {
      if (e.isComposing || e.keyCode === 229 || chord(e)) return;
      if (isFindKey(e, mac)) {
        if (covered()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        show();
        return;
      }
      if (!open || !bar.contains(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' && !e.shiftKey) hide();
      else if (e.key === 'Enter' && e.target === field) next(e.shiftKey ? -1 : 1);
      else {
        /* What is typed in the field is the field's: not a page key, such as the arrows that move between a question's answers. */
        if (e.target === field) e.stopImmediatePropagation();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (win === EARLY) FIRST.push(onKey);
    else win.addEventListener('keydown', onKey, true);
    /* Esc elsewhere on the page closes the bar before it stops the turn or answers a request, unless something open
       over the page took it first. */
    doc.body.addEventListener('keydown', (e) => {
      if (!open || covered() || e.defaultPrevented || e.key !== 'Escape' || e.repeat || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      hide();
    });
    field.addEventListener('input', () => onWords(null));
    prevBtn.addEventListener('click', () => next(-1));
    nextBtn.addEventListener('click', () => next(1));
    closeBtn.addEventListener('click', hide);
    /* The keyboard stays in the field when a button is pressed. */
    for (const b of [prevBtn, nextBtn, closeBtn]) b.addEventListener('mousedown', (e) => { if (!doc.hasFocus || doc.hasFocus()) e.preventDefault(); });
    /* A width change can show or hide words: the rows are read again. */
    win.addEventListener('resize', () => { cache = new WeakMap(); });
    /* The host's Find in Conversation, as Ctrl+F. */
    win.addEventListener('message', (ev) => { const m = ev && ev.data; if (m && m.type === 'find' && !covered()) show(); });

    return {
      bar,
      open: () => show(),
      close: hide,
      get isOpen() { return open; },
    };
  }

  return { WORDS, MOST, LIT, fold, isFindKey, chords, countWords, places, step, nearest, partKind, bodyOf, inputFolded, restOf, readRow, readAll, matchesIn, inRow, create };
}));
