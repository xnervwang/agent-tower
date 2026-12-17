// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's sub-agents on its page, as Codex's own page has them (the host's side is
 * chat/src/host/codex-agents.js, which sends them as 'codexAgents'):
 *
 *   the "@" menu   its Agents section, the sub-agents by name and role (codex-composer.js agentItems); one picked is
 *                  tagged in the message as @<name>, marked in the box as the other mentions are
 *   the panel      over the message box, while the latest turn started a sub-agent or one still runs: "N background
 *                  agents", which opens to a row for each sub-agent that turn started and that was not stopped, its
 *                  mark, its name and what it is doing ("is working", shimmering, or "is done"), its role and model on
 *                  hover and the lines it changed at the right; a click on a row opens that sub-agent. Stop all ("Stop
 *                  all subagents in this chat") stops every sub-agent still running, spinning until they are. Opened,
 *                  the line says "(@ to tag agents)" too. It is hidden while a request waits for the user over the
 *                  message box, a sub-agent's among them.
 *
 * The page loads it as window.CodexAgents before codex-composer.js, which makes it (create(deps), deps as its own).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexAgents = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* What a row says after the name, as Codex's panel says it. */
  const STATE_WORDS = Object.freeze({ active: 'is working', waiting: 'is awaiting instruction', done: 'is done' });
  const WORDS = Object.freeze({ expand: 'Expand background agent details', collapse: 'Collapse background agent details', stop: 'Stop all',
    stopTip: 'Stop all subagents in this chat', hint: '(@ to tag agents)' });

  /* The panel's line: "1 background agent", "3 background agents", with the hint once it is open. */
  function summary(n, open) {
    const s = `${n} background agent${n === 1 ? '' : 's'}`;
    return open ? `${s} ${WORDS.hint}` : s;
  }

  /* The ids of the sub-agents the conversation's latest turn started, from the log's items: the sub-agent a call of that
     turn started (a call's `child`), or one drawn on a row of its own in that turn. */
  function startedInLatest(items) {
    const list = (Array.isArray(items) ? items : []).filter(Boolean);
    let latest = null;
    for (const it of list) if (it.turn != null) latest = it.turn;
    const ids = new Set();
    if (latest == null) return ids;
    for (const it of list) {
      if (it.turn !== latest) continue;
      if (it.child && it.child.childId) ids.add(String(it.child.childId));
      if (it.kind === 'subagent' && it.childId) ids.add(String(it.childId));
    }
    return ids;
  }

  /* Whether a request waits for the user over the message box: an approval or a question not answered yet. */
  const waitsForUser = (items) => (Array.isArray(items) ? items : []).some((it) => it && (it.kind === 'permission' || it.kind === 'question') && !it.decision);

  /* The ids of the sub-agents the log last has stopped, interrupted or failed (a call's `child`, or a row of its own,
     each holding the sub-agent's latest status). */
  const CUT_SHORT = Object.freeze(['stopped', 'interrupted', 'failed']);
  function cutShort(items) {
    const ids = new Set();
    for (const it of (Array.isArray(items) ? items : []).filter(Boolean)) {
      const c = it.child && it.child.childId ? it.child : it.kind === 'subagent' && it.childId ? it : null;
      if (!c || typeof c.status !== 'string') continue;
      if (CUT_SHORT.includes(c.status)) ids.add(String(c.childId));
      else ids.delete(String(c.childId));
    }
    return ids;
  }

  /*
   * What the panel shows for the conversation's `agents` and its log's `items`: { shown, rows, count, canStopAll,
   * linesAdded, linesRemoved }. The rows are the named sub-agents the latest turn started, but for one stopped or failed
   * that does not run again, which Codex's panel leaves out (a sub-agent whose latest turn was interrupted or failed);
   * Stop all is there while one still runs and the conversation can stop them; the count is the larger of the rows and
   * those still running.
   */
  function panelOf(agents, items, canStop) {
    const all = (Array.isArray(agents) ? agents : []).filter((a) => a && a.id);
    const ids = startedInLatest(items);
    const cut = cutShort(items);
    const rows = all.filter((a) => ids.has(a.id) && String(a.name || '').trim() && !(cut.has(a.id) && a.status !== 'active'));
    const running = all.filter((a) => a.status !== 'done').length;
    const canStopAll = !!canStop && running > 0;
    const linesAdded = rows.reduce((n, a) => n + (Number(a.linesAdded) || 0), 0);
    const linesRemoved = rows.reduce((n, a) => n + (Number(a.linesRemoved) || 0), 0);
    return { shown: (rows.length > 0 || canStopAll) && !waitsForUser(items), rows, count: Math.max(rows.length, running), canStopAll, linesAdded, linesRemoved };
  }

  /* A row's hover: its role and the model it uses, as Codex's says them; '' with neither. */
  const rowTip = (a) => [a.role || '', a.model ? `Uses ${a.model}` : ''].filter(Boolean).join('\n');

  function create(deps) {
    const { api, el, icon } = deps;
    let agents = [];
    let canStop = false;
    let open = false;
    let stopping = false;
    let tagged = [];
    let items = [];
    let box = null;
    const doc = typeof document === 'object' ? document : null;
    const mark = (id) => (typeof self !== 'undefined' && self.CodexDots && doc ? self.CodexDots.dotEl(doc, id, 14) : icon('hubot'));
    const lines = (added, removed) => {
      const s = el('span', 'cx-agents-lines');
      s.append(el('span', 'add', `+${added}`), el('span', 'del', `-${removed}`));
      return s;
    };

    /* The panel is drawn again only when what it shows changed, so that a log drawn again leaves it as it is. */
    let drawn = '';
    function draw() {
      const p = panelOf(agents, items, canStop);
      if (!deps.dock || !deps.form) return;
      if (!p.shown) { if (box) box.remove(); box = null; drawn = ''; return; }
      const key = JSON.stringify([p.rows, p.count, p.canStopAll, open, stopping]);
      if (box && box.parentNode && key === drawn) return;
      drawn = key;
      const next = el('div', 'cx-agents');
      next.setAttribute('role', 'group');
      next.setAttribute('aria-label', summary(p.count, false));
      const head = el('div', 'cx-agents-head');
      const toggle = el('button', 'cx-agents-toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? WORDS.collapse : WORDS.expand);
      toggle.append(icon(open ? 'chevron-down' : 'chevron-right'), el('span', 'cx-agents-title', summary(p.count, open)));
      toggle.addEventListener('click', () => { open = !open; draw(); });
      head.append(toggle);
      if (p.linesAdded || p.linesRemoved) head.append(lines(p.linesAdded, p.linesRemoved));
      if (p.canStopAll) {
        const stop = el('button', `cx-icon-btn cx-agents-stop${stopping ? ' busy' : ''}`);
        stop.type = 'button';
        stop.title = WORDS.stopTip;
        stop.setAttribute('aria-label', WORDS.stop);
        stop.disabled = stopping;
        stop.append(stopping ? icon('loading') : icon('debug-stop'));
        if (stopping && stop.firstChild && stop.firstChild.classList) stop.firstChild.classList.add('codicon-modifier-spin');
        stop.addEventListener('click', () => {
          if (stopping) return;
          stopping = true;
          api.postMessage({ type: 'codexStopAgents' });
          draw();
        });
        head.append(stop);
      }
      const list = el('div', 'cx-agents-list');
      list.hidden = !open;
      for (const a of p.rows) {
        const row = el('button', 'cx-agents-row');
        row.type = 'button';
        row.dataset.id = a.id;
        const tip = rowTip(a);
        if (tip) row.title = tip;
        const state = el('span', `cx-agents-state${a.status === 'active' ? ' working' : ''}`, STATE_WORDS[a.status] || STATE_WORDS.done);
        row.append(mark(a.id), el('span', 'cx-agents-name', a.name), state);
        if (a.linesAdded || a.linesRemoved) row.append(lines(a.linesAdded || 0, a.linesRemoved || 0));
        row.addEventListener('click', () => api.postMessage({ type: 'openConversation', sourceId: 'codex', sessionId: a.id }));
        list.append(row);
      }
      next.append(head, list);
      if (box && box.parentNode) box.replaceWith(next);
      else deps.dock.insertBefore(next, deps.form);
      box = next;
    }

    return {
      /* The sub-agents for the "@" menu: [{ id, name, role, status }]. */
      list: () => agents.map((a) => ({ id: a.id, name: a.name, role: a.role || '', status: a.status })),
      mark,
      /* A sub-agent picked in the "@" menu, marked in the box until the message goes. */
      tagged(a) { if (a && a.id && !tagged.some((x) => x.id === a.id)) tagged.push({ id: a.id, name: a.name }); },
      marks: () => tagged.map((a) => ({ token: `@${a.name}`, rel: a.name, path: `agent://${a.id}` })),
      sent() { tagged = []; },
      /* The log drawn again: the panel follows which sub-agents its latest turn started. */
      paint(entries) {
        items = (Array.isArray(entries) ? entries : []).map((e) => e && e.item).filter(Boolean);
        draw();
      },
      onMessage(m) {
        if (!m) return false;
        if (m.type === 'codexAgents') {
          agents = (Array.isArray(m.agents) ? m.agents : []).filter((a) => a && typeof a.id === 'string' && a.id)
            .map((a) => ({ id: a.id, name: String(a.name || '').trim(), role: a.role || null, model: a.model || null, status: a.status === 'active' ? 'active' : 'done',
              linesAdded: Number(a.linesAdded) || 0, linesRemoved: Number(a.linesRemoved) || 0 }));
          canStop = m.canStop === true;
          draw();
          return true;
        }
        if (m.type === 'codexStopAgentsDone') {
          stopping = false;
          draw();
          return true;
        }
        return false;
      },
    };
  }

  return { STATE_WORDS, WORDS, summary, startedInLatest, waitsForUser, cutShort, panelOf, rowTip, create };
}));
