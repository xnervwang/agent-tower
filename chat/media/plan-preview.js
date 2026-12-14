// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan's tab (src/host/plan-preview.js), as the Claude Code panel's plan preview: the banner "Ready for review"
 * while comments are taken, the plan drawn as the chat page draws a plan (ChatPage markdownHtml), and its text taking
 * comments through media/plan-notes.js, as the plan card's does. A comment goes to the host, which keeps the
 * conversation's comments and gives the list back to this tab and to the chat page; their words are lit with their
 * numbers. Comments off in place, the banner gives up its words but keeps its room, and a box that holds words stays.
 */
(function () {
  if (typeof acquireVsCodeApi !== 'function') return;
  const api = acquireVsCodeApi();
  const P = window.ChatPage;
  const C = window.ChatComposer;
  const PN = window.ChatPlanNotes;
  const HL = window.hljs && typeof window.hljs.highlight === 'function' ? window.hljs : null;
  const md = typeof window.markdownit === 'function'
    ? window.markdownit({ html: false, linkify: true, breaks: true, highlight: (str, lang) => (HL && lang ? P.highlightCode(HL, str, lang) : '') })
    : null;
  if (md) md.validateLink = (url) => !/^\s*(javascript|vbscript|data):/i.test(url);

  const banner = document.getElementById('banner');
  const holder = document.getElementById('holder');
  const content = document.getElementById('content');
  let enabled = false;
  let text = null;
  let notes = [];

  const box = PN.attach(content, holder, {
    enabled: () => enabled,
    onAdd: (n) => api.postMessage({ type: 'planNote', ...n }),
    button: 'Add Comment',
    placeholder: 'Add your feedback.',
    add: 'Add Comment',
    multiline: true,
  });

  function draw(plan) {
    text = plan;
    if (md) content.innerHTML = P.markdownHtml(md, C.driveSlashes(plan), false);
    else { content.textContent = plan; content.classList.add('plain'); }
  }
  function paint() {
    PN.lightAll(window, PN.paintMarks([content], notes));
  }

  /* A link to a web page is opened by the host; the page itself goes nowhere. */
  content.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (!link) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim() && sel.containsNode(link, true)) return;
    e.preventDefault();
    const href = link.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href)) api.postMessage({ type: 'openLink', href });
  });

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
