// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two kinds of call row on a Claude Code page, as the Claude Code panel's new look draws them (claude-running-rows.css
 * lays them out):
 *
 *   a background command  a shell call that keeps running after its turn (chat.js bgRows marks its row bg-runs)
 *                         says Running at the right of its row, a pill (paintBg()); the line in its OUT box is
 *                         claude-bg-started.js's (chat.js backgroundLine).
 *   a subagent's call     one line: Agent, or for a subagent of a kind not in DEFAULT_KINDS the kind followed by
 *                         "agent" ("Explore agent", kindName(), a dot then before the title), and the task's title,
 *                         which is the row's button, with an arrow after it; at the line's right what the subagent is
 *                         at (agentEnd(): while it works, the step the program's progress gives on a Claude Code
 *                         page, a verb then a file's name ("Reading a.js") or the whole step, else its last call,
 *                         Waiting while it waits on work of its own,
 *                         Needs input while one of its requests waits, how long it took once it finished (as its
 *                         program says, else by the page's clock), a pill for
 *                         one that failed or was stopped, nothing where the call's own row says how it ended: Declined,
 *                         Interrupted or Stopped), then the icon that opens its details on the agent map when the map
 *                         lists it, and a ring for its dot while it works. A subagent in the foreground has no icon
 *                         and the dot of a call, and nothing at the line's right but, once its call failed, the
 *                         word for how it ended (Failed), as the Claude Code panel writes it on any call that failed:
 *                         the panel says what a subagent does, and links its transcript, only for one in the
 *                         background. A subagent in the background has a line under its row that a screen reader
 *                         hears and the page does not draw, as the panel's: Working in the background and what it is
 *                         at, then Finished, Failed or Stopped (bgLine()). Its start and end times are
 *                         kept in a box under the line, a box the page does not draw (claude-running-rows.css), as the
 *                         panel's new look draws none.
 *                         The subagent's box (chat.js childBox) shows only once the row is opened (paintAgent()), and
 *                         not for a call the user declined, whose subagent never ran; that call's row has no icon
 *                         either. Nor does the box show where it would say nothing but how the subagent ended
 *                         (endOnly()), which the line's end says already, nor under the row of a subagent in the
 *                         foreground (marked agent-fore) unless the subagent filter shows that subagent alone: the
 *                         panel's open row of such a subagent, finished, failed or stopped, has its prompt and what
 *                         came back and no box after them, its steps being rows of their own in the conversation
 *                         (claude-agent-steps.js).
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
  /* The most characters of the subagent's current activity that its row shows. */
  const ACTIVITY_MOST = 120;
  /* The classes this file puts on a row and the parts it adds to it. */
  const ROW = 'agent-row';
  const RUNS = 'agent-runs';
  const DECLINED = 'agent-declined';
  const SAID = 'agent-said';
  const FORE = 'agent-fore';
  const BG_WORD = 'bg-word';
  const parts = new WeakMap();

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

  /* The kinds of subagent the panel names "Agent", in kindKey() form. */
  const DEFAULT_KINDS = new Set(['generalpurpose', 'webfetch', 'worker', 'fork']);
  /* A kind's name the panel shows: up to 64 characters, letters and digits in words joined by ":", ".", "_" or "-". */
  const KIND_NAME = /^(?=.{1,64}$)[a-z\d]+(?:[:._-][a-z\d]+)*$/i;
  /* A kind name lower-cased with its spaces, dashes and underscores removed, the form the panel compares. */
  const kindKey = (name) => String(name).toLowerCase().replace(/[\p{White_Space}\p{Pd}_]+/gu, '');
  /* The call's input parsed from the JSON its row keeps, if that is an object; null otherwise. */
  function inputOf(raw) {
    let v = raw;
    if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch (_) { return null; } }
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  }

  /* The name on the row of subagent call `item`, as the panel's new look names it: for a subagent of a non-default
     kind, the kind followed by " agent" unless the kind already ends in that word ("Explore agent",
     "code-review-agent"); '' to keep the row's own name, Agent, for a call of a default kind (DEFAULT_KINDS), of no
     kind or of a kind name the panel does not show (KIND_NAME), one that failed, and one that ran with changed
     input (`inputChanged`). */
  function kindName(item) {
    if (!item || !SUBAGENT_CALL.test(String(item.name || '')) || item.state === 'error' || item.inputChanged === true) return '';
    const input = inputOf(item.input);
    const kind = input ? input.subagent_type : undefined;
    if (typeof kind !== 'string' || !KIND_NAME.test(kind) || DEFAULT_KINDS.has(kindKey(kind))) return '';
    return /(?:^|[:._-])agent$/i.test(kind) ? kind : `${kind}\u00a0agent`;
  }

  /* A span of time as the panel writes how long a subagent took: "45s", "2m 5s", "1h 12m". */
  function took(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  /* The words at the right of the call row that started subagent `child`: { words, pill, failed, tip, verb }, `pill`
     for words the panel draws as a pill there, `tip` the hover text for its current activity, `verb` a verb drawn
     before the words; null for none. `waits` is whether a request of the subagent's waits for an answer, `parked`
     whether it handed back and waits on work of its own, `said` the word the row itself shows for how the call ended
     (Declined, Interrupted, Stopped); with one, the subagent gets no words of its own, as the Claude Code panel writes
     no Failed beside a declined Agent call. `step`, where given ({ verb, words, tip }, a Claude Code page's
     claude-subagent-progress.js rowEnd), is what it is at while it works, from the program's progress, and with its
     words '' the row says nothing there (an end of words ''), as the panel's does; without it, its latest call
     (activity()), or Working. `fore`, a subagent in the foreground, has no words there, running or ended, as the
     panel writes a subagent's words only on the line of one in the background. */
  function agentEnd(child, waits, parked, said = '', step = null, fore = false) {
    if (!child || typeof child !== 'object' || said || fore) return null;
    const status = child.status;
    if (status === 'running') {
      if (waits) return { words: 'Needs input', pill: true, failed: false, tip: '' };
      if (parked) return { words: 'Waiting', pill: false, failed: false, tip: '' };
      if (step && typeof step === 'object') {
        return { words: String(step.words || ''), verb: step.words ? String(step.verb || '') : '', pill: false, failed: false, tip: step.words ? String(step.tip || '') : '' };
      }
      const now = activity(child);
      return now ? { words: now, pill: false, failed: false, tip: now } : { words: 'Working', pill: true, failed: false, tip: '' };
    }
    if (status === 'done') {
      /* How long its program says it ran (view-model childView tookMs), as the panel takes it, else the time between
         its start and its end. */
      const ms = Number(child.tookMs) > 0 ? Number(child.tookMs) : child.ended && child.since ? child.ended - child.since : 0;
      return { words: ms >= 1000 ? took(ms) : 'Finished', pill: false, failed: false, tip: '' };
    }
    if (status === 'failed') return { words: 'Failed', pill: true, failed: true, tip: '' };
    if (status === 'stopped' || status === 'interrupted') return { words: 'Stopped', pill: true, failed: false, tip: '' };
    return null;
  }

  /* The line under the row of subagent `child` in the background that says how it is, as the Claude Code panel's
     line under such a row says it to a screen reader, the row's right end drawing it already: Waiting for your
     permission while one of its requests waits, Working in the background with what it is at (`step`'s words, else
     its latest call) while it works, then Finished, Failed with its error, or Stopped; '' for any other. */
  function bgLine(child, waits = false, step = null) {
    if (!child || typeof child !== 'object') return '';
    const status = child.status;
    if (status === 'running') {
      if (waits) return 'Waiting for your permission';
      const at = step && typeof step === 'object' ? String(step.tip || `${step.verb || ''}${step.words || ''}`).trim() : activity(child);
      return at ? `Working in the background: ${at}` : 'Working in the background';
    }
    if (status === 'done') return 'Finished';
    if (status === 'failed') return child.error ? `Failed: ${String(child.error).replace(/\s+/g, ' ').trim()}` : 'Failed';
    if (status === 'stopped' || status === 'interrupted') return 'Stopped';
    return '';
  }

  /* The words chat.js childBox writes for how a subagent ended when it has nothing to add to them (chat.js
     CHILD_STATE_WORDS), or none, for an end it has no word for. */
  const END_WORDS = new Set(['', 'Finished', 'Failed', 'Stopped']);

  /* Whether subagent box `c` (chat.js childBox) under the call that started the subagent says nothing but how the
     subagent ended: the subagent has ended (`ended`), the box has no steps to open and no line of its last step, and its
     words for the end are one of END_WORDS. The box's line of start and end times is never drawn under a call's row
     (chat.css .tool.tl .child.ended > .child-time). */
  function endOnly(c) {
    if (!c || !c.ended || !c.box || !c.endState) return false;
    if ((c.details && !c.details.hidden) || (c.last && !c.last.hidden)) return false;
    return END_WORDS.has(String(c.endState.textContent || '').trim());
  }

  /* The pill in which a background command's row shows Running, made once at the head of the row's name and words, so
     that only their first line makes room for it, as the panel's does; after the row's state in a row with no such
     part. It shows while the row is marked bg-runs (claude-running-rows.css). */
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

  /* The parts this file adds to subagent call row `entry`, created on first use. */
  function partsOf(entry) {
    let p = parts.get(entry);
    if (p) return p;
    const doc = entry.head.ownerDocument;
    const span = (cls) => { const s = doc.createElement('span'); s.className = cls; return s; };
    p = { end: span('agent-end'), verb: span('agent-end-verb'), words: span('agent-end-words'), link: doc.createElement('a'), times: doc.createElement('div'),
      line: doc.createElement('div'), caret: span('agent-caret'), show: null };
    p.end.setAttribute('aria-hidden', 'true');
    p.verb.hidden = true;
    p.end.append(p.verb, p.words);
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
    p.line.className = 'agent-line';
    p.caret.setAttribute('aria-hidden', 'true');
    parts.set(entry, p);
    return p;
  }

  /*
   * Draws call row `entry` of `item` as a subagent's call when the call started a subagent (`item.child`): `waits`
   * whether one of the subagent's requests waits for an answer, `parked` whether it waits on work of its own, `times`
   * its start and end times as the row writes them, `show` what its icon does, null where the agent map does not list
   * it, `said` the word the row shows for how the call ended (agentEnd()), `ended` whether the call ended so even
   * where that word is none (a result that is only the program's line for a stop): the row then shows nothing of what
   * the subagent was at; `step` what it is at while it works and `fore` whether it runs in the foreground (agentEnd()),
   * which leaves the row without the icon and without a ring for its dot. The title takes over the row's button from
   * its head, along with whether the row is open.
   */
  function paintAgent(entry, item, { waits = false, parked = false, times = '', show = null, said = '', ended = false, step = null, fore = false } = {}) {
    if (!entry || !entry.el || !entry.head || !entry.summary) return false;
    const on = !!item && !!item.child && SUBAGENT_CALL.test(String(item.name || ''));
    const had = parts.get(entry);
    entry.el.classList.toggle(ROW, on);
    entry.el.classList.toggle(DECLINED, on && said === 'Declined');
    /* When the row has its own word (`said`), that word ends its line, before the icon (claude-running-rows.css); so
       does its empty place where the call ended with none (`ended`), the icon still at the row's right. */
    entry.el.classList.toggle(SAID, on && (!!said || ended));
    entry.el.classList.toggle(FORE, on && fore);
    if (!on) {
      entry.el.classList.remove(RUNS);
      if (had) { had.end.hidden = true; had.link.hidden = true; had.times.hidden = true; had.line.hidden = true; }
      return false;
    }
    const p = partsOf(entry);
    const child = item.child;
    entry.el.classList.toggle(RUNS, !fore && (child.status === 'running' || (item.state === 'running' && !child.status)));
    /* A subagent in the foreground whose call ended in an error keeps the word for how it ended (agentEnd()), as the
       panel writes it on the row of any call that failed. */
    const end = ended && !said ? null : agentEnd(child, waits, parked, said, step, fore && item.state !== 'error');
    const words = end ? end.words : '';
    const verb = end && end.verb ? end.verb : '';
    if (p.words.textContent !== words) p.words.textContent = words;
    if (p.verb.textContent !== verb) p.verb.textContent = verb;
    p.verb.hidden = !verb;
    /* An end with no words keeps its place, empty, so that the icon stays at the row's right end. */
    p.end.hidden = !end;
    /* Not the class `pill`: chat.css styles .pill as a box of its own, which would turn the row's right end into a
       grey box as wide as a pill can be, with the words at its left. */
    p.end.classList.toggle('outcome-pill', !!end && end.pill);
    p.end.classList.toggle('failed', !!end && end.failed);
    if (end && end.tip) p.end.title = end.tip; else p.end.removeAttribute('title');
    p.show = show;
    /* A declined call's subagent never ran, so there is no transcript for the icon to open; one in the foreground has
       no icon. */
    p.link.hidden = fore || !show || said === 'Declined';
    const title = String(child.title || item.summary || '').trim();
    p.link.setAttribute('aria-label', title ? `Open transcript: ${cut(title, 200)}` : 'Open transcript');
    if (p.end.parentNode !== entry.head || p.end.previousSibling !== entry.state) entry.state.after(p.end);
    if (p.link.parentNode !== entry.head || p.link.previousSibling !== p.end) p.end.after(p.link);
    if (p.times.parentNode !== entry.el || p.times.previousSibling !== entry.head) entry.head.after(p.times);
    if (p.times.textContent !== times) p.times.textContent = times;
    p.times.hidden = !times;
    /* Under them, for a subagent in the background, the line a screen reader hears of how it is (bgLine()), where the
       row's own word does not say how its call ended. */
    const line = fore || said || ended ? '' : bgLine(child, waits, step);
    if (p.line.parentNode !== entry.el || p.line.previousSibling !== p.times) p.times.after(p.line);
    if (p.line.textContent !== line) p.line.textContent = line;
    p.line.hidden = !line;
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
    /* The subagent's box, which chat.js shows each time it fills the row before this, is hidden where it would say
       nothing but how the subagent ended (endOnly()), and under the row of a subagent in the foreground unless the
       subagent filter shows one subagent alone (body.one-subagent), where the box holds what that subagent said. */
    if (entry.childC && entry.childC.box) {
      const body = entry.el.ownerDocument && entry.el.ownerDocument.body;
      const one = !!body && body.classList.contains('one-subagent');
      if (endOnly(entry.childC) || (fore && !one)) entry.childC.box.hidden = true;
      else if (fore) entry.childC.box.hidden = false;
    }
    return true;
  }

  return { activity, took, agentEnd, bgLine, kindName, endOnly, paintBg, paintAgent, ROW, RUNS, DECLINED, SAID, FORE, BG_WORD, ACTIVITY_MOST, END_WORDS };
}));
