// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The goal bar of a Codex conversation, drawn above the message box as Codex's own panel draws it: the goal's status in
 * Codex's words ("Pursuing goal", "Paused goal", ...), its objective, and how long it has been pursued, which goes on
 * each second while the goal is active, or while it runs with a token budget the tokens used of it; on the right Clear,
 * Pause or Resume as the goal offers them, and Edit. The goal is the agent map's (src/host/agent-map.js goalOf).
 * The logic is exported for the tests; the page loads the file as window.ChatGoalBar before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatGoalBar = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Codex's panel's labels of a goal's status. */
  const LABELS = Object.freeze({ active: 'Pursuing goal', paused: 'Paused goal', blocked: 'Goal stalled', usageLimited: 'Goal usage limited',
    budgetLimited: 'Goal limited', complete: 'Goal achieved' });
  const BUTTONS = Object.freeze({
    clear: { icon: 'trash', title: 'Clear goal' },
    pause: { icon: 'debug-pause', title: 'Pause goal' },
    resume: { icon: 'play', title: 'Resume goal' },
    edit: { icon: 'edit', title: 'Edit goal' },
  });
  const MAX_OBJECTIVE = 240;

  const labelOf = (status) => LABELS[status] || 'Goal';

  /* How long the goal has been pursued, in milliseconds: Codex's count, and while the goal is active the time since
     Codex last counted (`updatedAt`, epoch milliseconds), as Codex's panel adds it. */
  function elapsedMs(goal, now) {
    const used = Math.max(0, Number(goal && goal.timeUsedSeconds) || 0) * 1000;
    if (!goal || goal.status !== 'active') return used;
    const at = Number(goal.updatedAt) || 0;
    return Math.max(0, used + (at > 0 ? Number(now) - at : 0));
  }

  function duration(ms) {
    const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ${s % 60}s`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  const compact = (n) => {
    const v = Math.max(0, Number(n) || 0);
    try { return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v); } catch (_) { return String(v); }
  };

  /* The figure after the objective: the tokens used of the budget while a goal with one runs or has spent it, else the
     time, as Codex's panel shows them. */
  function figureOf(goal, now) {
    const budget = Number(goal && goal.tokenBudget) || 0;
    if (budget > 0 && (goal.status === 'active' || goal.status === 'budgetLimited')) return `${compact(goal.tokensUsed)} / ${compact(budget)}`;
    return duration(elapsedMs(goal, now));
  }

  /* What the bar shows for `goal`, or null for no bar. Edit is always offered; the others as the goal's actions say. */
  function barOf(goal, now) {
    if (!goal || typeof goal !== 'object' || typeof goal.status !== 'string' || !goal.status) return null;
    const actions = Array.isArray(goal.actions) ? goal.actions : [];
    const objective = String(goal.objective || '');
    const buttons = ['clear', actions.includes('pause') ? 'pause' : actions.includes('resume') ? 'resume' : '', 'edit']
      .filter((b) => b === 'edit' || (b && actions.includes(b)));
    return {
      label: labelOf(goal.status),
      objective: objective.split('\n')[0].slice(0, MAX_OBJECTIVE),
      tooltip: objective.slice(0, 2000),
      figure: figureOf(goal, now),
      ticking: goal.status === 'active' && !(Number(goal.tokenBudget) > 0),
      buttons,
    };
  }

  const CSS = `
.goal-bar { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; padding: 4px 8px 4px 12px; border-radius: 6px;
  border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border, transparent));
  background: var(--vscode-editorWidget-background, var(--vscode-sideBar-background)); color: var(--vscode-foreground); font-size: 12px; min-width: 0; }
.goal-bar[hidden] { display: none; }
.goal-bar .goal-icon { color: var(--vscode-descriptionForeground); flex: none; }
.goal-bar .goal-text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.goal-bar .goal-label { font-weight: 600; }
.goal-bar .goal-objective, .goal-bar .goal-figure { color: var(--vscode-descriptionForeground); }
.goal-bar .goal-figure { font-variant-numeric: tabular-nums; white-space: nowrap; flex: none; }
.goal-bar button { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0;
  border: none; border-radius: 6px; background: transparent; color: var(--vscode-icon-foreground, var(--vscode-foreground)); cursor: pointer; }
.goal-bar button:hover { background: var(--vscode-toolbar-hoverBackground); }
.goal-bar button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
.goal-bar button:disabled { opacity: 0.5; cursor: default; }
`;

  /*
   * The bar in `doc`: { el, update(goal), dispose() }. `calls.onAction(action)` for Clear, Pause and Resume,
   * `calls.onEdit()` for Edit; `calls.now()` is the extension host's clock, which `updatedAt` is in.
   */
  function create(doc, calls = {}) {
    const now = typeof calls.now === 'function' ? calls.now : () => Date.now();
    if (!doc.getElementById('goal-bar-style')) {
      const style = doc.createElement('style');
      style.id = 'goal-bar-style';
      style.textContent = CSS;
      (doc.head || doc.documentElement).appendChild(style);
    }
    const el = doc.createElement('div');
    el.className = 'goal-bar';
    el.setAttribute('data-goal-bar', '');
    el.hidden = true;
    const icon = doc.createElement('span');
    icon.className = 'goal-icon codicon codicon-target';
    const text = doc.createElement('span');
    text.className = 'goal-text';
    const label = doc.createElement('span');
    label.className = 'goal-label';
    const objective = doc.createElement('span');
    objective.className = 'goal-objective';
    text.append(label, ' ', objective);
    const figure = doc.createElement('span');
    figure.className = 'goal-figure';
    const buttons = doc.createElement('span');
    buttons.className = 'goal-buttons';
    el.append(icon, text, figure, buttons);
    let goal = null, shown = null, timer = 0, busy = false;
    const stopTimer = () => { if (timer) { clearInterval(timer); timer = 0; } };
    const tick = () => {
      const b = barOf(goal, now());
      if (b) figure.textContent = `• ${b.figure}`;
    };
    function draw() {
      const b = barOf(goal, now());
      el.hidden = !b;
      if (!b) { stopTimer(); shown = null; return; }
      label.textContent = b.label;
      objective.textContent = b.objective;
      text.title = b.tooltip;
      figure.textContent = `• ${b.figure}`;
      const key = b.buttons.join(' ');
      if (shown !== key) {
        shown = key;
        buttons.textContent = '';
        for (const name of b.buttons) {
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = `codicon codicon-${BUTTONS[name].icon}`;
          btn.title = BUTTONS[name].title;
          btn.setAttribute('aria-label', BUTTONS[name].title);
          btn.dataset.goal = name;
          buttons.appendChild(btn);
        }
      }
      for (const btn of buttons.children) btn.disabled = busy && btn.dataset.goal !== 'edit';
      if (b.ticking && !timer) timer = setInterval(tick, 1000);
      else if (!b.ticking) stopTimer();
    }
    buttons.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button[data-goal]') : null;
      if (!btn || btn.disabled) return;
      const name = btn.dataset.goal;
      if (name === 'edit') { if (typeof calls.onEdit === 'function') calls.onEdit(); return; }
      if (typeof calls.onAction !== 'function') return;
      busy = true;
      draw();
      calls.onAction(name);
    });
    return {
      el,
      update(next) {
        goal = next && typeof next === 'object' ? next : null;
        busy = false;
        draw();
      },
      /* The extension's answer to an action came: the buttons may be used again. */
      done() { busy = false; draw(); },
      dispose() { stopTimer(); el.remove(); },
    };
  }

  return { LABELS, labelOf, elapsedMs, duration, figureOf, barOf, create };
}));
