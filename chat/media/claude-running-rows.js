// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two kinds of call row on a Claude Code page, as the Claude Code panel's new look draws them (claude-running-rows.css
 * lays them out):
 *
 *   a background command  a shell call whose command runs on in the background (chat.js bgRows marks its row bg-runs)
 *                         says Running at the right of its row, a pill (paintBg()); its OUT box says "Started in the
 *                         background", or "Moved to the background" for one moved there, in place of the program's
 *                         sentence, with the task's id in the hover of those words (started()).
 *   a subagent's call     one line: Agent and the task's title, which is the row's button, with an arrow after it; at
 *                         the line's right what the subagent is at (agentEnd(): its last call while it works, Waiting
 *                         while it waits on work of its own, Needs input while a request of its waits, how long it took
 *                         once it finished, a pill for one that failed or was stopped), then the icon that opens its
 *                         details on the agent map, where the map lists it. Its start and end times are under the line.
 *                         The subagent's box (chat.js childBox) shows only once the row is opened (paintAgent()).
 *
 * The parts without a DOM can be required by the tests; the page loads the file as window.ClaudeRunningRows before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRunningRows = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SHELLS = new Set(['Bash', 'PowerShell']);
  const SUBAGENT_CALL = /^(?:Agent|Task)$/;
  const STARTED = 'Started in the background';
  const MOVED = 'Moved to the background';
  /* How the program's sentence for a command that went to the background starts, and whether it was moved there. */
  const STARTS = Object.freeze([
    ['Command running in background with ID: ', false],
    ['Command was manually backgrounded by user with ID: ', true],
    ['Command was moved to the background (ID: ', true],
    ['Command did not complete within its ', true],
  ]);
  const TIMED_OUT = /^Command did not complete within its (\d{1,7}s) timeout /;
  const TASK_ID = /ID: ([\w-]{1,40})/;
  /* The most characters of what a subagent is at that its row shows. */
  const ACTIVITY_MOST = 120;
  /* The classes this file puts on a row and the parts it adds to it. */
  const ROW = 'agent-row';
  const RUNS = 'agent-runs';
  const BG_WORD = 'bg-word';
  const parts = new WeakMap();

  /* What the OUT box of shell call `name` says in place of its `result` once its command went to the background:
     { words, note, id }, `note` how long it waited first ("timed out after 120s") or ''; null for any other result. Only
     a result of one line is such a sentence. */
  function started(name, result, state) {
    if (!SHELLS.has(String(name || '')) || state === 'error' || typeof result !== 'string') return null;
    const text = result.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
    if (!text || text.includes('\n')) return null;
    const at = STARTS.findIndex(([lead]) => text.startsWith(lead));
    if (at < 0) return null;
    const id = TASK_ID.exec(text);
    const late = TIMED_OUT.exec(text);
    return { words: STARTS[at][1] ? MOVED : STARTED, note: late ? `timed out after\u00a0${late[1]}` : '', id: id ? id[1] : '' };
  }

  /* `text` cut to `most` characters, with an ellipsis for what is left out. */
  function cut(text, most) {
    const chars = Array.from(String(text || '').trim());
    return chars.length > most ? `${chars.slice(0, most - 1).join('')}…` : chars.join('');
  }

  /* What subagent `child` is at, from its latest call: "Bash · Sleep for 300 seconds", '' before its first call. */
  function activity(child) {
    const steps = (child && Array.isArray(child.entries)) ? child.entries : [];
    for (let i = steps.length - 1; i >= 0; i--) {
      const s = steps[i];
      if (!s || s.kind !== 'tool') continue;
      const summary = String(s.summary || '').replace(/\s+/g, ' ').trim();
      return cut(summary ? `${s.name} · ${summary}` : String(s.name || ''), ACTIVITY_MOST);
    }
    return '';
  }

  /* A span of time as the panel writes how long a subagent took: "45s", "2m 5s", "1h 12m". */
  function took(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  /* The words at the right of the row of the call that started subagent `child`: { words, pill, failed, tip }, `pill`
     for words the panel draws as a pill there, `tip` the hover of what it is at; null for none. `waits` is whether a
     request of the subagent's waits for an answer, `parked` whether it handed back and waits on work of its own. */
  function agentEnd(child, waits, parked) {
    if (!child || typeof child !== 'object') return null;
    const status = child.status;
    if (status === 'running') {
      if (waits) return { words: 'Needs input', pill: true, failed: false, tip: '' };
      if (parked) return { words: 'Waiting', pill: false, failed: false, tip: '' };
      const now = activity(child);
      return now ? { words: now, pill: false, failed: false, tip: now } : { words: 'Working', pill: true, failed: false, tip: '' };
    }
    if (status === 'done') {
      const ms = child.ended && child.since ? child.ended - child.since : 0;
      return { words: ms >= 1000 ? took(ms) : 'Finished', pill: false, failed: false, tip: '' };
    }
    if (status === 'failed') return { words: 'Failed', pill: true, failed: true, tip: '' };
    if (status === 'stopped' || status === 'interrupted') return { words: 'Stopped', pill: true, failed: false, tip: '' };
    return null;
  }

  /* The pill a background command's row says Running in, made once at the head of the row's name and words, so that
     only their first line makes room for it, as the panel's does; after the row's state in a row with no such part. It
     shows while the row is marked bg-runs (claude-running-rows.css). */
  function paintBg(entry, item) {
    if (!entry || !entry.head || !entry.state || !item || !SHELLS.has(String(item.name || ''))) return;
    if (entry.bgWord) return;
    const doc = entry.head.ownerDocument;
    entry.bgWord = doc.createElement('span');
    entry.bgWord.className = BG_WORD;
    entry.bgWord.textContent = 'Running';
    const lead = entry.name && entry.name.parentNode;
    if (lead && lead !== entry.head && lead.classList && lead.classList.contains('tool-lead')) lead.prepend(entry.bgWord);
    else entry.state.after(entry.bgWord);
  }

  /* The scroll the row's icon is drawn as: a sheet with two lines, rolled at its foot. */
  function scrollIcon(doc) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'agent-report-icon');
    for (const d of ['M4.5 12.5V3.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6', 'M6.5 5h3M6.5 7h2', 'M5.5 10.5h7a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-1a1 1 0 0 1 1-1Z']) {
      const p = doc.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  /* The parts this file adds to subagent call row `entry`, made once. */
  function partsOf(entry) {
    let p = parts.get(entry);
    if (p) return p;
    const doc = entry.head.ownerDocument;
    const span = (cls) => { const s = doc.createElement('span'); s.className = cls; return s; };
    p = { end: span('agent-end'), words: span('agent-end-words'), link: doc.createElement('a'), times: doc.createElement('div'), caret: span('agent-caret'), show: null };
    p.end.setAttribute('aria-hidden', 'true');
    p.end.append(p.words);
    p.link.className = 'agent-report';
    p.link.setAttribute('href', '#');
    p.link.title = 'Open transcript';
    p.link.append(scrollIcon(doc));
    p.link.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (p.show) p.show();
    });
    p.link.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    p.times.className = 'agent-times';
    p.caret.setAttribute('aria-hidden', 'true');
    parts.set(entry, p);
    return p;
  }

  /*
   * Draws call row `entry` of `item` as a subagent's call, where the call started one (`item.child`): `waits` whether a
   * request of the subagent's waits, `parked` whether it waits on work of its own, `times` its start and end times as
   * the row writes them, `show` what its icon does, null where the agent map does not list it. The title takes the
   * row's button from its head, with the row's state of being open.
   */
  function paintAgent(entry, item, { waits = false, parked = false, times = '', show = null } = {}) {
    if (!entry || !entry.el || !entry.head || !entry.summary) return false;
    const on = !!item && !!item.child && SUBAGENT_CALL.test(String(item.name || ''));
    const had = parts.get(entry);
    entry.el.classList.toggle(ROW, on);
    if (!on) {
      entry.el.classList.remove(RUNS);
      if (had) { had.end.hidden = true; had.link.hidden = true; had.times.hidden = true; }
      return false;
    }
    const p = partsOf(entry);
    const child = item.child;
    entry.el.classList.toggle(RUNS, child.status === 'running' || (item.state === 'running' && !child.status));
    const end = agentEnd(child, waits, parked);
    const words = end ? end.words : '';
    if (p.words.textContent !== words) p.words.textContent = words;
    p.end.hidden = !words;
    p.end.classList.toggle('pill', !!end && end.pill);
    p.end.classList.toggle('failed', !!end && end.failed);
    if (end && end.tip) p.end.title = end.tip; else p.end.removeAttribute('title');
    p.show = show;
    p.link.hidden = !show;
    const title = String(child.title || item.summary || '').trim();
    p.link.setAttribute('aria-label', title ? `Open transcript: ${cut(title, 200)}` : 'Open transcript');
    if (p.end.parentNode !== entry.head || p.end.previousSibling !== entry.state) entry.state.after(p.end);
    if (p.link.parentNode !== entry.head || p.link.previousSibling !== p.end) p.end.after(p.link);
    if (p.times.parentNode !== entry.el || p.times.previousSibling !== entry.head) entry.head.after(p.times);
    if (p.times.textContent !== times) p.times.textContent = times;
    p.times.hidden = !times;
    if (p.caret.parentNode !== entry.summary) entry.summary.append(p.caret);
    /* The title is the row's button, as the panel's: Tab reaches it, Enter opens the row (chat.js passes a key in the
       head to the head). */
    const open = entry.el.classList.contains('open') ? 'true' : 'false';
    entry.head.removeAttribute('role');
    entry.head.removeAttribute('tabindex');
    entry.head.removeAttribute('aria-expanded');
    entry.summary.setAttribute('role', 'button');
    entry.summary.setAttribute('tabindex', '0');
    if (entry.summary.getAttribute('aria-expanded') !== open) entry.summary.setAttribute('aria-expanded', open);
    return true;
  }

  return { started, activity, took, agentEnd, paintBg, paintAgent, STARTED, MOVED, ROW, RUNS, BG_WORD, ACTIVITY_MOST };
}));
