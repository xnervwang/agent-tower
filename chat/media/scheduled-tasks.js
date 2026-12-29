// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's scheduled tasks that send their prompt to this conversation, on the chat page of every agent alike (the
 * host's side is chat/src/host/scheduled-page.js, the look scheduled-tasks.css):
 *
 * - Their cards in the agent map's Scheduled tasks section (mapItems), drawn as the map's other cards are (chat.css
 *   .map-card): the task's dot, orange while it will run, red once the scheduler paused it, grey otherwise; its number
 *   (#3, as the Scheduled tasks view shows it, for a task that holds one), which keeps its room, then its name; a
 *   line with how often it runs, in VS Code's language as the host words it (src/scheduled-tasks/words.js
 *   frequencyOf); a line with its state and its next run, in its own zone and, where yours reads otherwise, in yours; a
 *   line with how its last run ended, why and how long ago; for a task that runs a command and wakes this conversation
 *   with its result, a line under the name with the command's first characters and when it wakes it, and one with its
 *   results that wait or were not delivered; and its buttons under the card, Run now, Pause or Resume,
 *   Edit and Delete, which the map's click handler sends as 'mapAction' { key, action }. A button the task cannot use now
 *   is greyed out and says why on its hover. A card's hover text names its whole schedule and the zones and is its own
 *   (data-own-hover), which the map's clock leaves as it is. Under them, while the setting is on, Schedule a task for this conversation (newButton).
 * - A card over the message box for each task a model made or changed that waits for your approval (create), drawn as
 *   an open permission request is (chat.css .permission): its question in the request's larger bold words, naming the
 *   task by its number and its name (Approve the scheduled task #3 "Morning triage"?), who made the
 *   task, its whole prompt, and what it will do: its schedule with the next three times in its zone and yours, the
 *   conversation (this one by its title, another by its title and agent) or the folder and agent of the new
 *   conversation it starts each time, with what those run with and may run without asking, whether a missed time is
 *   caught up, whether it runs while VS Code is closed, when it expires and the permission mode recorded for it, as the
 *   page's mode menu names that mode (the recorded words where it names none). A task whose new conversations run every
 *   tool without asking says so under who made it, in a warning of its own (scheduled-tasks.css .task-ask-warn). The
 *   page of a conversation also shows the cards of the tasks its model asked for that send elsewhere.
 *   Approve and Reject post 'taskAnswer' { id, revision, answer } for the revision the card shows and wait for
 *   'taskAnswered' { id, ok }; the card goes once the task no longer waits. The card is no part
 *   of the conversation: it goes in the dock over the message box, over the parts joined to the box's top as the token
 *   mode's ask does (token-ask.js JOINED), and steps aside while a request of the conversation waits (dock-yields,
 *   dock-yield.css).
 *
 * The host posts 'scheduling' { on, asks }: `on` whether the map shows the section (agentTower.chat.scheduledTasks),
 * `asks` the cards (src/scheduled-tasks/page.js says what each holds). chat.js loads this file as window.ScheduledTasks
 * after token-ask.js and makes one with create({ api, el, dock, form, joined, modeName }), and calls its rename() as
 * the page's mode menu changes; its map draws mapItems(list, { el, metaParts, acting }) and newButton({ el }), and a
 * task's row in the agent map view's tables actButtons(task, { el,
 * acting, only }), the card's buttons `only` names. The tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScheduledTasks = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* A task card's buttons, as the Scheduled tasks view words them, and their hover texts. */
  const ACTS = Object.freeze({ run: 'Run now', pause: 'Pause', resume: 'Resume', edit: 'Edit', remove: 'Delete' });
  const TIPS = Object.freeze({
    run: 'Sends its prompt to this conversation now.',
    pause: 'It does not run until you resume it.',
    resume: 'It runs at its times again.',
    edit: 'Opens its form.',
    remove: 'Deletes the task. The conversation stays as it is.',
  });
  const NEW = 'Schedule a task for this conversation';
  const DOTS = Object.freeze(['timer', 'idle', 'failed']);
  const TONES = Object.freeze(['ok', 'busy', 'warn', 'bad']);
  const TASK_ID = /^[0-9a-f]{12}$/;
  const words = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const toneOf = (v) => (TONES.includes(v) ? v : 'ok');
  const strings = (v, n) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, n).map((x) => x.slice(0, 100)) : []);
  /* A task's number, 0 for none, and how it names the task before its name. */
  const numberOf = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);
  const numbered = (n, name) => (n ? `#${n} ${name}` : name);

  /* ── The agent map ── */
  function mapItems(list, { el, metaParts, acting = new Set() } = {}) {
    const out = [];
    for (const t of Array.isArray(list) ? list : []) {
      if (!t || typeof t !== 'object' || typeof t.key !== 'string' || !t.key || typeof t.id !== 'string' || !TASK_ID.test(t.id)) continue;
      out.push(itemOf(t, { el, metaParts, acting }));
    }
    return out;
  }
  function itemOf(t, { el, metaParts, acting }) {
    const name = words(t.name, 200) || 'Untitled task';
    const num = numberOf(t.number);
    const next = t.next && typeof t.next === 'object' ? t.next : {};
    const st = t.status && typeof t.status === 'object' ? t.status : {};
    const last = t.last && typeof t.last === 'object' ? t.last : null;
    const freq = t.freq && typeof t.freq === 'object' ? t.freq : {};
    const c = el('div', 'map-card bg-row bg-schedule');
    const line = el('span', 'map-line');
    line.append(...[el('span', `map-dot dot-${DOTS.includes(t.dot) ? t.dot : 'idle'}`), num ? el('span', 'map-sched-num', `#${num}`) : null, el('span', 'map-name', name)].filter(Boolean));
    /* How often it runs, in the host's words (VS Code's language), on a line of its own, drawn as a part as the other
       lines are: a line keeps the room left of its parts for their dots out of sight (chat-composer.css .map-meta). */
    let often = null;
    if (words(freq.text, 200)) {
      often = el('span', 'map-meta map-sched-freq');
      metaParts(often, [words(freq.text, 200)]);
    }
    const when = el('span', 'map-meta');
    const parts = [];
    if (words(st.text, 300)) parts.push(el('span', `map-sched-status tone-${toneOf(st.tone)}`, words(st.text, 300)));
    if (words(next.text, 100)) parts.push(`next ${words(next.text, 100)}`);
    if (words(next.local, 100)) parts.push(`your time ${words(next.local, 100)}`);
    metaParts(when, parts.length ? parts : ['no next run']);
    const ran = el('span', 'map-meta map-sched-last');
    metaParts(ran, last ? [el('span', `map-sched-out tone-${toneOf(last.tone)}`, `last ${words(last.text, 100)}`), toneOf(last.tone) !== 'ok' ? words(last.why, 300) : '',
      words(last.ago, 40)] : ['not run yet']);
    /* A command that wakes this conversation: its command and when, and its results that wait. */
    const cmd = t.command && typeof t.command === 'object' ? t.command : null;
    let runs = null;
    if (cmd && words(cmd.line, 200)) {
      runs = el('span', 'map-meta map-sched-cmd');
      metaParts(runs, [el('span', 'map-sched-line', words(cmd.line, 200)), `wakes it ${words(cmd.when, 60)}`]);
    }
    const wk = t.wake && typeof t.wake === 'object' && words(t.wake.text, 300) ? t.wake : null;
    let waits = null;
    if (wk) {
      waits = el('span', 'map-meta');
      metaParts(waits, [el('span', `map-sched-out tone-${toneOf(wk.tone)}`, words(wk.text, 300))]);
    }
    c.append(...[line, runs, often, when, ran, waits].filter(Boolean));
    c.dataset.ownHover = '';
    c.title = [numbered(num, name), cmd ? `${words(cmd.title, 4100)}\nWakes this conversation ${words(cmd.when, 60)}` : '', words(freq.title, 300), words(st.text, 300), words(next.text, 100) ? `Next run: ${words(next.text, 100)} (${words(next.zone, 100)})` : '',
      words(next.local, 100) ? `In your time zone: ${words(next.local, 100)} (${words(next.localZone, 100)})` : '',
      last ? `Last run: ${words(last.text, 100)}${words(last.why, 300) ? `: ${words(last.why, 300)}` : ''}` : 'Not run yet', wk ? words(wk.text, 300) : '', words(t.readOnly, 300)].filter(Boolean).join('\n');
    const acts = el('div', 'map-acts');
    acts.append(...actButtons(t, { el, acting }));
    const w = el('div', 'map-item');
    w.dataset.key = t.key;
    w.append(c, acts);
    return w;
  }
  /* Task `t`'s buttons, in the order of its actions, each once; with `only`, the ones it names. One the host gives a
     reason against (t.off) is greyed out with that reason for its hover text; all of them wait while the host does one
     (`acting`). */
  function actButtons(t, { el, acting = new Set(), only = null } = {}) {
    const out = [];
    if (!t || typeof t !== 'object' || typeof t.key !== 'string' || !t.key) return out;
    const waits = acting.has(t.key);
    for (const a of (Array.isArray(t.actions) ? t.actions : []).filter((x, i, all) => ACTS[x] && all.indexOf(x) === i && (!only || only.includes(x)))) {
      const b = el('button', 'map-act', ACTS[a]);
      b.type = 'button';
      b.dataset.key = t.key;
      b.dataset.act = a;
      const why = t.off && typeof t.off === 'object' ? words(t.off[a], 300) : '';
      if (why) {
        b.classList.add('off');
        b.setAttribute('aria-disabled', 'true');
        b.title = why;
      } else b.title = TIPS[a];
      if (waits) b.disabled = true;
      out.push(b);
    }
    return out;
  }
  function newButton({ el }) {
    const b = el('button', 'map-act map-new-task', NEW);
    b.type = 'button';
    b.title = 'Opens the form for a new scheduled task, with this conversation chosen.';
    return b;
  }

  /* ── The cards over the message box ── */
  function askOf(a) {
    if (!a || typeof a !== 'object' || typeof a.id !== 'string' || !TASK_ID.test(a.id) || !Number.isInteger(a.revision) || a.revision < 1) return null;
    const by = a.by && typeof a.by === 'object' ? a.by : {};
    return { id: a.id, revision: a.revision, number: numberOf(a.number), name: words(a.name, 200) || 'Untitled task', prompt: words(a.prompt, 20000), made: a.made === 'changed' ? 'changed' : 'made',
      by: { title: words(by.title, 200), self: by.self === true }, schedule: words(a.schedule, 200), zone: words(a.zone, 100), next: strings(a.next, 3),
      local: strings(a.local, 3), localZone: words(a.localZone, 100), target: words(a.target, 200), catchUp: a.catchUp === true, whenClosed: a.whenClosed === true,
      expires: words(a.expires, 100), permission: words(a.permission, 100),
      mode: { value: words(a.mode && a.mode.value, 100), skip: !!a.mode && a.mode.skip === true }, runsWith: words(a.runsWith, 300), allowed: words(a.allowed, 300),
      warning: words(a.warning, 400) };
  }
  /* The permission mode a task keeps, as `name(value)` (the page's mode menu, chat.js) names the mode option value it
     stands for, with agy's --dangerously-skip-permissions after it; the kept words where the menu names none. */
  function modeText(a, name) {
    let named = '';
    if (a.mode.value && typeof name === 'function') { try { named = words(name(a.mode.value), 100); } catch (_) { named = ''; } }
    if (!named) return a.permission;
    return a.mode.skip ? `${named}, agy started with --dangerously-skip-permissions` : named;
  }
  /* Who made or changed the task, and what waits for the answer. */
  function madeBy(a) {
    const who = a.by.self ? "This conversation's agent" : a.by.title || 'Another conversation';
    return a.made === 'changed' ? `${who} changed it. This version runs only once you approve it.` : `${who} made it. It runs only once you approve it.`;
  }

  /* deps: { api, el(tag, cls, text), dock, form, joined (the classes of the parts joined to the top of the box),
     modeName(value) (the name the page's mode menu gives mode option value `value`, '' for none) } */
  function create(deps) {
    const { api, el } = deps;
    const joinedTo = Array.isArray(deps.joined) ? deps.joined : [];
    const joined = (n) => !!n && !!n.classList && joinedTo.some((c) => n.classList.contains(c));
    const overBox = () => {
      let at = deps.form;
      while (at && joined(at.previousElementSibling)) at = at.previousElementSibling;
      return at;
    };
    let on = false;
    /* The card drawn for each task, by its id: { key (what it was drawn from), wrap, approve, reject, busy, answered }. */
    const cards = new Map();

    function cardOf(a) {
      const card = { key: JSON.stringify(a), busy: false, answered: false };
      const wrap = el('div', 'task-ask-wrap dock-yields');
      wrap.dataset.id = a.id;
      const box = el('div', 'task-ask');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', `Scheduled task waiting for your approval: ${numbered(a.number, a.name)}`);
      const facts = el('div', 'task-ask-facts');
      const fact = (key, value) => {
        const f = el('div', 'task-ask-fact');
        const v = el('div', 'task-ask-val');
        if (typeof value === 'string') v.textContent = value; else v.append(...value);
        f.append(el('span', 'task-ask-key', key), v);
        facts.append(f);
        return v;
      };
      const times = (list) => {
        const ol = el('ol', 'task-ask-times');
        for (const t of list) ol.append(el('li', '', t));
        return ol;
      };
      fact('When', a.zone ? `${a.schedule} (${a.zone})` : a.schedule);
      fact('Next runs', a.next.length ? [times(a.next), ...(a.local.length ? [el('div', 'task-ask-local', `In your time zone (${a.localZone})`), times(a.local)] : [])]
        : 'None: it never falls due');
      fact('Sends to', a.target || 'This conversation');
      /* A task that starts a new conversation each time: what those run with and may run without asking. */
      if (a.runsWith) fact('Runs with', a.runsWith);
      if (a.allowed) fact('Allowed without asking', a.allowed);
      fact('Catch up', a.catchUp ? 'A time missed in the last 7 days runs once when it can' : 'A missed time is not run');
      fact('VS Code closed', a.whenClosed ? 'Runs also while no VS Code window is open' : 'Runs only while VS Code is open');
      fact('Expires', a.expires || 'Never');
      /* Kept for rename(), which names it again as the page's mode menu changes. */
      if (a.permission) { card.mode = fact('Permission mode', modeText(a, deps.modeName)); card.ask = a; }
      const acts = el('div', 'task-ask-acts');
      card.approve = el('button', 'primary task-ask-approve', 'Approve');
      card.reject = el('button', 'secondary task-ask-reject', 'Reject');
      for (const [b, answer] of [[card.approve, 'approve'], [card.reject, 'reject']]) {
        b.type = 'button';
        b.addEventListener('click', () => {
          if (card.busy) return;
          card.busy = true;
          card.approve.disabled = true;
          card.reject.disabled = true;
          api.postMessage({ type: 'taskAnswer', id: a.id, revision: a.revision, answer });
        });
        acts.append(b);
      }
      /* That its new conversations run every tool without asking, apart from the facts, as a warning. */
      let warn = null;
      if (a.warning) { warn = el('div', 'task-ask-warn', a.warning); warn.setAttribute('role', 'note'); }
      box.append(...[el('div', 'task-ask-title', `Approve the scheduled task ${numbered(a.number, `"${a.name}"`)}?`), el('div', 'task-ask-desc', madeBy(a)), warn,
        el('pre', 'task-ask-prompt', a.prompt), facts, acts].filter(Boolean));
      wrap.append(box);
      card.wrap = wrap;
      return card;
    }
    function show(asks) {
      const list = asks.map(askOf).filter(Boolean);
      const ids = new Set(list.map((a) => a.id));
      for (const [id, c] of [...cards]) if (!ids.has(id)) { c.wrap.remove(); cards.delete(id); }
      for (const a of list) {
        const had = cards.get(a.id);
        if (had && had.key === JSON.stringify(a) && !had.answered) continue;
        const card = cardOf(a);
        if (had && had.wrap.parentNode === deps.dock) had.wrap.replaceWith(card.wrap);
        else deps.dock.insertBefore(card.wrap, overBox());
        cards.set(a.id, card);
      }
    }
    return {
      handles: (type) => type === 'scheduling' || type === 'taskAnswered',
      onMessage(m) {
        if (!m || typeof m !== 'object') return;
        if (m.type === 'scheduling') {
          on = m.on === true;
          show(on && Array.isArray(m.asks) ? m.asks : []);
          return;
        }
        const card = m.type === 'taskAnswered' && typeof m.id === 'string' ? cards.get(m.id) : null;
        if (!card) return;
        /* Done, the card goes with the next list; not done, its buttons are back. */
        if (m.ok === true) { card.answered = true; return; }
        card.busy = false;
        card.approve.disabled = false;
        card.reject.disabled = false;
      },
      on: () => on,
      shown: () => cards.size > 0,
      /* The page's mode menu changed: each card names its permission mode as the menu does now. */
      rename() {
        for (const c of cards.values()) {
          if (c.mode && c.ask) c.mode.textContent = modeText(c.ask, deps.modeName);
        }
      },
    };
  }

  return { create, mapItems, actButtons, newButton, ACTS, TIPS, NEW };
}));
