// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line in a Monitor's OUT box once the watch started, on a Claude Code page, as the Claude Code panel's new look
 * draws it (claude-monitor-row.js started() gives what it says): "Started in the background", how long it watches and
 * its task's id, in the editor's font, each part after the first after " · ".
 *
 *   the words    open the call's whole text in an editor tab, its input and what the program said (`open`), as Enter in
 *                the box does (the box takes the focus and says so to a screen reader). They are underlined, but not
 *                while Show output runs, unless the pointer is on them or the theme is a high contrast one
 *                (claude-call-parts.css).
 *   Show output  at the right of the line while the watch runs in the background: a link that screen readers name after
 *                the watch's description ("Show output: Ping localhost twice"), which shows the task's details in the
 *                agent map, its output among them (`show`). Once a watch that was seen running ends, the link stays,
 *                hidden, and keeps its room; a watch never seen running has none.
 *
 * A Bash or PowerShell call that runs on in the background has the same line in its OUT box (claude-bg-started.js
 * began() gives what it says), with its own words, its task's id as their hover, and Show output on the same terms.
 *
 * The page loads it as window.ClaudeMonitorStarted before chat.js; the tests require it with a document of their own.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeMonitorStarted = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = 'Started in the background';
  const SHOW = 'Show output';
  const OPEN_HINT = 'Press Enter to open the full text in an editor tab';
  /* The most UTF-16 units of the description the link's name takes. */
  const LABEL_MOST = 200;
  const LINK_LIVE = '';
  const LINK_GONE = 'gone';
  /* What each box was painted with: its parts, the key of the line they say, whether its watch was seen running, and
     the calls its clicks make. */
  const painted = new WeakMap();

  /* `text` cut to `most` UTF-16 units, not between the two halves of a character. */
  function cut(text, most) {
    if (text.length <= most) return text;
    const head = text.slice(0, most);
    const last = head.charCodeAt(most - 1);
    return last >= 0xd800 && last <= 0xdbff ? head.slice(0, -1) : head;
  }

  /* The name screen readers give Show output: its words and the watch's description, else its command; '' for neither. */
  function label(description, command) {
    const said = [description, command].find((v) => typeof v === 'string' && v.trim() !== '');
    return said ? `${SHOW}: ${cut(said, LABEL_MOST)}` : '';
  }

  /* The parts of the line `began` says ({ taskId, note }), in their order: [kind, text]. A background command's line
     (claude-bg-started.js) also gives its own `words`, hides the id it has as their hover (`hidesId`), and keeps what
     the program said (`said`, then the lines after it, `rest`). */
  function parts(began) {
    const out = [['words', began.words || WORDS]];
    if (began.note) out.push(['note', ` · ${began.note}`]);
    if (began.taskId) out.push([began.hidesId ? 'hidden-id' : 'id', began.taskId]);
    if (began.said) out.push(['said', ` ${began.said}`]);
    if (Array.isArray(began.rest) && began.rest.length) out.push(['rest', `\n${began.rest.join('\n')}`]);
    return out;
  }

  const keyOf = (began) => JSON.stringify(parts(began));

  function build(pre, began, st) {
    const doc = pre.ownerDocument;
    const span = (cls, text) => {
      const s = doc.createElement('span');
      if (cls) s.className = cls;
      if (text !== undefined) s.textContent = text;
      return s;
    };
    const nodes = [];
    st.link = null;
    if (st.seen) {
      st.link = span('out-link');
      st.link.setAttribute('data-output-link', LINK_LIVE);
      st.link.setAttribute('data-words', SHOW);
      st.anchor = doc.createElement('a');
      st.anchor.setAttribute('href', '#');
      st.anchor.textContent = SHOW;
      st.anchor.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (st.live && st.show) st.show();
      });
      st.link.append(st.anchor);
      nodes.push(st.link);
    }
    const all = parts(began);
    const said = all.some(([kind]) => kind === 'said');
    for (const [kind, text] of all) {
      if (kind === 'words') {
        st.words = span('opens-said', text);
        st.words.setAttribute('data-open-words', '');
        st.words.addEventListener('click', (e) => {
          const sel = doc.defaultView && doc.defaultView.getSelection ? doc.defaultView.getSelection() : null;
          if (sel && !sel.isCollapsed && st.words.contains(sel.anchorNode)) return;
          e.stopPropagation();
          if (st.open) st.open();
        });
        nodes.push(st.words);
      } else if (kind === 'note' || kind === 'rest') {
        nodes.push(text);
      } else if (kind === 'hidden-id') {
        /* Not written, but the words' hover, as the panel keeps it for a background command. */
        const wrap = span('notice-id-hidden', ` · ${text}`);
        wrap.hidden = true;
        if (st.words) st.words.title = `ID: ${text}`;
        nodes.push(wrap);
      } else if (kind === 'said') {
        /* What the program said, out of sight but read out after the words. */
        nodes.push(span('notice-said', text));
      } else {
        const wrap = span();
        if (said) wrap.setAttribute('aria-hidden', 'true');
        wrap.append(' · ', span('notice-id', text));
        nodes.push(wrap);
      }
    }
    pre.replaceChildren(...nodes);
    st.root = nodes[0];
  }

  /*
   * Writes the line `began` says into box `pre`: `live` whether its watch runs in the background now, `said` the name
   * of its Show output (label()), `open` what a click on the words or Enter in the box does, `show` what a click on
   * Show output does. A box already showing the same line keeps its parts, and only its link follows `live`.
   */
  function paint(pre, began, { live = false, said = '', open = null, show = null } = {}) {
    let st = painted.get(pre);
    if (!st) {
      st = { key: null, seen: false, live: false };
      painted.set(pre, st);
      pre.addEventListener('keydown', (e) => {
        if (!st.key || e.target !== pre || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        if (!e.repeat && st.open) st.open();
      });
    }
    Object.assign(st, { open, show, live: !!live });
    const key = keyOf(began);
    const stale = st.key !== key || !st.root || st.root.parentNode !== pre || (live && !st.seen);
    if (live) st.seen = true;
    if (stale) { st.key = key; build(pre, began, st); }
    if (st.link) {
      st.link.setAttribute('data-output-link', live ? LINK_LIVE : LINK_GONE);
      if (live && said) st.anchor.setAttribute('aria-label', said);
      else st.anchor.removeAttribute('aria-label');
      st.anchor.setAttribute('tabindex', live ? '0' : '-1');
    }
    pre.setAttribute('tabindex', '0');
    pre.setAttribute('aria-description', OPEN_HINT);
  }

  /* Box `pre` no longer shows such a line: it gives up the focus it took and what it said of Enter. */
  function clear(pre) {
    const st = painted.get(pre);
    if (!st || !st.key) return;
    st.key = null;
    st.root = null;
    st.link = null;
    pre.removeAttribute('tabindex');
    pre.removeAttribute('aria-description');
  }

  /* The text a click on the words opens: the call's input as JSON, indented two spaces, a blank line and what the program
     said, as the panel opens it. `input` is the call's input, an object or its JSON. */
  function wholeText(input, result) {
    let v = input;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (_) { v = null; } }
    const head = v && typeof v === 'object' ? JSON.stringify(v, null, 2) : '';
    return head ? `${head}\n\n${String(result || '')}` : String(result || '');
  }

  return { paint, clear, label, parts, wholeText, WORDS, SHOW, OPEN_HINT, LABEL_MOST };
}));
