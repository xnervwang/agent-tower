// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan's tab (src/host/plan-preview.js), as the Claude Code panel's plan preview: the banner "Ready for review"
 * while comments are taken, the plan drawn as the chat page draws a plan (ChatPage markdownHtml), and its text taking
 * comments through media/plan-notes.js, as the plan card's does. A comment goes to the host, which keeps the
 * conversation's comments and gives the list back to this tab and to the chat page; their words are lit with their
 * numbers. Comments off in place, the banner gives up its words but keeps its room, and a box that holds words stays.
 *
 * Find in plan takes VS Code's Find keys in the tab (Ctrl+F, Cmd+F on a Mac): a box at the top right, its matches lit
 * and counted, Enter or F3 for the next, Shift with them for the one before, Esc to close. A link opens with Ctrl held
 * (Cmd on a Mac), as in the Claude Code panel's plan preview; a plain click or a drag over its words is the text's, to
 * select and comment on like the rest of the plan. A link to a file opens it in the editor through the host as the chat
 * page opens one, at its line; one to a web page opens in the browser.
 */
(function () {
  if (typeof acquireVsCodeApi !== 'function') return;
  const api = acquireVsCodeApi();
  const P = window.ChatPage;
  const C = window.ChatComposer;
  const PN = window.ChatPlanNotes;
  const mac = /^Mac/.test(window.navigator.platform || '');
  /* The editing keys and the right-click menu of the Find field and the note boxes (media/edit-keys.js). */
  if (window.EditKeys) window.EditKeys.install(document, { mac, post: (m) => api.postMessage(m) });
  const HL = window.hljs && typeof window.hljs.highlight === 'function' ? window.hljs : null;
  const md = typeof window.markdownit === 'function'
    ? window.markdownit({ html: false, linkify: true, breaks: true, highlight: (str, lang) => (HL && lang ? P.highlightCode(HL, str, lang) : '') })
    : null;
  if (md) {
    md.validateLink = (url) => !/^\s*(javascript|vbscript|data):/i.test(url);
    /* Only addresses with their scheme are links: a file's name such as README.md is not taken for a web address. */
    md.linkify.set({ fuzzyLink: false });
  }

  const banner = document.getElementById('banner');
  const holder = document.getElementById('holder');
  const content = document.getElementById('content');
  let enabled = false;
  let text = null;
  let notes = [];

  const box = PN.attach(content, holder, {
    enabled: () => enabled,
    onAdd: (n) => api.postMessage({ type: 'planNote', ...n }),
    button: 'Add comment',
    placeholder: 'Add your feedback.',
    add: 'Add comment',
    multiline: true,
  });

  function draw(plan) {
    text = plan;
    if (md) content.innerHTML = P.markdownHtml(md, C.driveSlashes(plan), false);
    else { content.textContent = plan; content.classList.add('plain'); }
    /* A link keeps its address in data-href, and takes no focus: Chromium starts no selection on the words of an
       element that takes the focus, as one with an href does, while these select, and take a comment, as the rest of
       the plan's do. A screen reader still reads it as a link. */
    for (const a of content.querySelectorAll('a[href]')) {
      a.dataset.href = a.getAttribute('href') || '';
      a.removeAttribute('href');
      a.setAttribute('role', 'link');
    }
  }
  function paint() {
    PN.lightAll(window, PN.paintMarks([content], notes));
  }

  /* A link opens when clicked, with Ctrl (Cmd on a Mac) or without (P.linkOpens): one to a file in the editor, at its
     line, through the host as the chat page's links do (openFile); one to a web page in the browser and one to a
     conversation (P.conversationHref) in that conversation's tab, both through the host's openLink; any other goes
     nowhere. Its words take no selection (plan-preview.css), as on the Claude Code panel's preview; a click that
     ends a selection taking the link in leaves it for a comment. */
  function follow(link) {
    const href = link.dataset.href || '';
    const file = P.linkFile(href);
    if (file) api.postMessage({ type: 'openFile', path: file.path, line: file.line, col: file.col });
    else if (/^https?:\/\//i.test(href) || P.conversationHref(href)) api.postMessage({ type: 'openLink', href });
  }
  content.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-href]');
    if (!link || !P.linkOpens(e, mac)) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim() && sel.containsNode(link, true)) return;
    e.preventDefault();
    follow(link);
  });

  /* ---------- Find in plan ---------- */

  /* The most matches counted; past it the count says "+". */
  const FIND_MOST = 10000;
  /* Elements whose text a match does not run out of. */
  const BLOCKS = 'p, li, pre, td, th, h1, h2, h3, h4, h5, h6, blockquote, div';
  const bar = document.getElementById('find');
  const field = bar.querySelector('input');
  const count = bar.querySelector('.find-count');
  const [prevBtn, nextBtn, closeBtn] = bar.querySelectorAll('button');
  let found = [];
  let at = -1;
  let backTo = null;
  let kAt = -Infinity;

  /* One character as the search compares it, in one character: lower case, without its accents, a space for any blank. */
  function foldOne(ch) {
    if (/\s/.test(ch)) return ' ';
    const bare = ch.normalize('NFD').replace(/\p{M}/gu, '');
    const one = bare.length === 1 ? bare : ch;
    const low = one.toLowerCase();
    return low.length === 1 ? low : one;
  }
  const folded = (s) => s.split('').map(foldOne).join('');

  /* The plan's text as the search reads it, a line break between blocks, and where each text node starts in it; the
     text the page adds (the comments' numbers, buttons) is left out. */
  function readPlan() {
    const runs = [];
    let all = '';
    let block;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT,
      { acceptNode: (n) => (n.parentElement && n.parentElement.closest(PN.ADDED) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const b = n.parentElement && n.parentElement.closest(BLOCKS);
      if (b !== block) { all += '\n'; block = b; }
      runs.push({ node: n, from: all.length });
      all += folded(n.nodeValue);
    }
    return { runs, all };
  }

  /* The matches of the field's words in the plan, as ranges. */
  function search() {
    found = [];
    if (!field.value.trim()) return;
    const want = folded(field.value);
    const { runs, all } = readPlan();
    const runOf = (pos) => {
      let lo = 0, hi = runs.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (runs[mid].from <= pos) lo = mid; else hi = mid - 1; }
      return runs[lo];
    };
    for (let i = all.indexOf(want); i >= 0 && found.length < FIND_MOST; i = all.indexOf(want, i + want.length)) {
      const first = runOf(i), last = runOf(i + want.length - 1);
      const r = document.createRange();
      r.setStart(first.node, i - first.from);
      r.setEnd(last.node, i + want.length - last.from);
      found.push(r);
    }
  }

  /* The count, the arrows and the lit matches, the current one lit most. */
  function paintFound() {
    count.textContent = !field.value.trim() ? '' : found.length ? `${at + 1} of ${found.length}${found.length === FIND_MOST ? '+' : ''}` : 'No results';
    for (const b of [prevBtn, nextBtn]) b.setAttribute('aria-disabled', String(!found.length));
    const lights = window.CSS && window.CSS.highlights;
    if (!lights || typeof window.Highlight !== 'function') return;
    if (!found.length) { lights.delete('plan-found'); lights.delete('plan-found-now'); return; }
    lights.set('plan-found', new window.Highlight(...found.slice(Math.max(0, at - 500), at + 500)));
    const now = new window.Highlight(...found.slice(at, at + 1));
    now.priority = 1;
    lights.set('plan-found-now', now);
  }

  /* Makes match `i` the current one, round from the last to the first, and scrolls it into view below the box. */
  function go(i) {
    at = found.length ? ((i % found.length) + found.length) % found.length : -1;
    count.setAttribute('aria-live', 'polite');
    paintFound();
    const r = found[at];
    if (!r) return;
    let place = r.getBoundingClientRect();
    for (let el = r.startContainer.parentElement; el && el !== content; el = el.parentElement) {
      if (el.scrollWidth <= el.clientWidth) continue;
      const edge = el.getBoundingClientRect();
      if (place.left < edge.left || place.right > edge.right) el.scrollLeft += place.left - edge.left - el.clientWidth / 3;
    }
    place = r.getBoundingClientRect();
    if (place.top < bar.getBoundingClientRect().bottom || place.bottom > window.innerHeight) window.scrollBy(0, place.top - window.innerHeight / 3);
  }

  /* Searches again and goes to the first match from `from` (a range), or else to the first one in view. */
  function findFrom(from) {
    search();
    const first = found.findIndex((r) => (from ? r.compareBoundaryPoints(Range.START_TO_START, from) >= 0 : r.getBoundingClientRect().top >= 0));
    go(Math.max(0, first));
  }

  /* Opens the box, with the words selected on one line in the plan when there are such, and its field focused. */
  function openFind() {
    const sel = window.getSelection();
    const words = sel && !sel.isCollapsed ? sel.toString().trim() : '';
    const from = words && !words.includes('\n') && sel.rangeCount && content.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null;
    if (from && folded(words) !== folded(field.value)) field.value = words;
    const wasOpen = !bar.hidden;
    if (!bar.contains(document.activeElement)) backTo = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    bar.hidden = false;
    field.focus();
    field.select();
    if (!wasOpen || from) findFrom(from);
  }

  /* Closes the box: the focus goes back where it was, and with nothing selected the current match is. */
  function closeFind() {
    bar.hidden = true;
    if (backTo && backTo.isConnected) backTo.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (found[at] && sel && sel.isCollapsed && (!backTo || content.contains(backTo))) { sel.removeAllRanges(); sel.addRange(found[at]); }
    found = [];
    at = -1;
    paintFound();
  }

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229 || ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].includes(e.key)) return;
    const main = (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.shiftKey && !e.altKey;
    const bare = !e.ctrlKey && !e.metaKey && !e.altKey;
    /* By where it is on the keyboard when the layout has no Latin letters. */
    const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : String(e.code || '').replace(/^Key/, '').toLowerCase();
    /* After Ctrl+K (Cmd+K) the next key ends one of VS Code's chords, such as Ctrl+K Ctrl+F: it is VS Code's. */
    const chord = e.timeStamp - kAt < 5000;
    kAt = main && letter === 'k' && !chord ? e.timeStamp : -Infinity;
    if (chord) return;
    if (main && letter === 'f') openFind();
    else if (bare && (e.key === 'Enter' || e.key === 'F3') && e.target === field) go(at + (e.shiftKey ? -1 : 1));
    else if (bare && !e.shiftKey && e.key === 'Escape' && !bar.hidden && !e.target.closest('.plan-note-form')) {
      if (!bar.contains(e.target)) backTo = null;
      closeFind();
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  field.addEventListener('input', () => findFrom(null));
  prevBtn.addEventListener('click', () => go(at - 1));
  nextBtn.addEventListener('click', () => go(at + 1));
  closeBtn.addEventListener('click', closeFind);
  /* The keyboard stays in the field when a button is pressed. */
  bar.addEventListener('mousedown', (e) => { if (e.target !== field) e.preventDefault(); });
  /* A plan drawn again, or marked with comments, is searched again in place. */
  new MutationObserver(() => {
    if (bar.hidden) return;
    search();
    at = Math.min(Math.max(at, 0), found.length - 1);
    count.setAttribute('aria-live', 'off');
    paintFound();
  }).observe(content, { childList: true, characterData: true, subtree: true });

  window.addEventListener('message', (event) => {
    const m = event.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'plan') {
      if (typeof m.text === 'string' && m.text !== text) draw(m.text);
      enabled = m.enabled === true;
      banner.classList.toggle('kept', !enabled && m.inPlace === true);
      banner.hidden = !enabled && m.inPlace !== true;
      notes = Array.isArray(m.notes) ? m.notes : notes;
      paint();
      box.refresh(m.inPlace === true);
    } else if (m.type === 'notes') {
      notes = Array.isArray(m.notes) ? m.notes : [];
      paint();
    }
  });

  api.postMessage({ type: 'ready' });
}());
