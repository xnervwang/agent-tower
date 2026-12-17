// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The goal bar of a Codex conversation, drawn above the message box as Codex's own panel draws it: the goal's status in
 * Codex's words ("Pursuing goal", "Paused goal", ...), its objective, and how long it has been pursued, which goes on
 * each second while the goal is active, or while it runs with a token budget the tokens used of it; on the right Clear,
 * Pause while it is active or Resume while it is paused, stalled or at the usage limit, as the goal offers them, and
 * Edit. A goal that is achieved has no bar: Codex's panel clears it, and says so under the turn that achieved it
 * (achievedText). The goal is the agent map's (src/host/agent-map.js goalOf).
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

  /* A time as Codex's panel writes the goal's: whole seconds under a minute, then minutes and seconds, and from an hour
     on days, hours, minutes and seconds, each part left out when it is 0 ("2m", "1h 5s"). */
  function duration(ms) {
    const t = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    if (t < 60) return `${t}s`;
    const d = Math.floor(t / 86400), h = Math.floor(t / 3600) % 24, m = Math.floor((t % 3600) / 60), s = t % 60;
    if (d > 0 || h > 0) return [[d, 'd'], [h, 'h'], [m, 'm'], [s, 's']].filter(([n]) => n > 0).map(([n, u]) => `${n}${u}`).join(' ');
    return s ? `${m}m ${s}s` : `${m}m`;
  }

  /* The line under the turn that achieved a goal, from the time Codex counted for it, as Codex's panel writes it. */
  const achievedText = (seconds) => `Goal achieved in ${duration(Math.max(0, Number(seconds) || 0) * 1000)}`;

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

  /* The states Codex's panel offers Resume in; a goal that spent its budget Codex keeps stopped. */
  const RESUMABLE = Object.freeze(['paused', 'blocked', 'usageLimited']);

  /* What the bar shows for `goal`, or null for no bar. Edit is always offered; the others as the goal's actions say,
     Pause only while it is active and Resume only in RESUMABLE. */
  function barOf(goal, now) {
    if (!goal || typeof goal !== 'object' || typeof goal.status !== 'string' || !goal.status || goal.status === 'complete') return null;
    const actions = Array.isArray(goal.actions) ? goal.actions : [];
    const objective = String(goal.objective || '');
    const pause = goal.status === 'active' && actions.includes('pause');
    const resume = RESUMABLE.includes(goal.status) && actions.includes('resume');
    const buttons = ['clear', pause ? 'pause' : resume ? 'resume' : '', 'edit']
      .filter((b) => b === 'edit' || (b && (b !== 'clear' || actions.includes(b))));
    return {
      label: labelOf(goal.status),
      objective: objective.split('\n')[0].slice(0, MAX_OBJECTIVE),
      tooltip: objective.slice(0, 2000),
      figure: figureOf(goal, now),
      ticking: goal.status === 'active' && !(Number(goal.tokenBudget) > 0),
      buttons,
    };
  }

  /* The bar is the top row of the panel over the message box, as Codex's own panel draws it: a tab joined to the box,
     with Work locally (codex-chrome.css .cx-where) as the row under it when that shows, the two one panel. */
  const CSS = `
.goal-bar { display: flex; align-items: center; gap: 8px; margin: 0 12px -1px; padding: 6px 8px 2px 14px; border-radius: 10px 10px 0 0;
  border: 1px solid var(--rule, var(--vscode-widget-border, transparent)); border-bottom: 0;
  background: var(--vscode-input-background); color: var(--vscode-foreground); font-size: 13px; line-height: 20px; min-width: 0; }
.goal-bar[hidden] { display: none; }
.goal-bar:not([hidden]) + .cx-where { border-top: 0; border-radius: 0; padding-top: 2px; }
.goal-bar:not([hidden]) + .cx-where > .cx-where-btn { margin-top: 10px; }
.goal-bar .goal-icon { color: var(--vscode-descriptionForeground); flex: none; }
.goal-bar .goal-text { flex: 0 1 auto; min-width: 0; display: flex; overflow: hidden; white-space: nowrap; cursor: pointer; }
.goal-bar .goal-label { color: var(--vscode-foreground); }
.goal-bar .goal-text > .goal-label { flex: none; }
.goal-bar .goal-objective { flex: 0 1 auto; min-width: 0; margin-left: 4px; overflow: hidden; text-overflow: ellipsis; }
.goal-bar .goal-dot { padding-left: 0.3em; }
.goal-bar .goal-objective, .goal-bar .goal-figure { color: var(--vscode-descriptionForeground); }
.goal-bar .goal-figure { font-variant-numeric: tabular-nums; white-space: nowrap; flex: none; margin-left: -2px; }
.goal-bar .goal-buttons { display: flex; gap: 4px; margin-left: auto; flex: none; }
.goal-bar button { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0;
  border: none; border-radius: 6px; background: transparent; color: var(--vscode-icon-foreground, var(--vscode-foreground)); cursor: pointer;
  font-size: 14px; }
.goal-bar button.codicon::before { font-size: 14px; }
.goal-bar button:hover { background: color-mix(in srgb, var(--vscode-foreground) 8%, transparent); }
.goal-bar button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
.goal-bar button:disabled { opacity: 0.5; cursor: default; }
.goal-achieved { display: inline-flex; align-items: center; gap: 6px; margin-left: 6px; font-size: var(--small, 12px);
  color: var(--faint, var(--vscode-descriptionForeground)); white-space: nowrap; }
.goal-achieved-rule { width: 0; height: 12px; border-left: 1px solid var(--rule, var(--vscode-widget-border, currentColor)); }
.goal-achieved .codicon, .sent-goal .codicon { font-size: 12px; }
.sent-goal { display: flex; justify-content: flex-end; align-items: center; gap: 4px; }
`;

  /* The bar's style, and that of the goal's marks in the log (achievedText's line, "Sent as goal"), in `doc` once. */
  function ensureStyle(doc) {
    if (doc.getElementById('goal-bar-style')) return;
    const style = doc.createElement('style');
    style.id = 'goal-bar-style';
    style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);
  }

  /*
   * The bar in `doc`: { el, update(goal), dispose() }. `calls.onAction(action)` for Clear, Pause and Resume,
   * `calls.onEdit()` for Edit; `calls.now()` is the extension host's clock, which `updatedAt` is in.
   */
  function create(doc, calls = {}) {
    const now = typeof calls.now === 'function' ? calls.now : () => Date.now();
    ensureStyle(doc);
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
    /* The objective and the dot after it are cut short together, as on Codex's panel: where the row has no room for the
       objective, the dot goes with it and the label stays whole beside the figure. */
    const objective = doc.createElement('span');
    objective.className = 'goal-objective';
    const objectiveWords = doc.createElement('span');
    const dot = doc.createElement('span');
    dot.className = 'goal-dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.textContent = '•';
    objective.append(objectiveWords, dot);
    text.append(label, ' ', objective);
    const figure = doc.createElement('span');
    figure.className = 'goal-figure';
    const buttons = doc.createElement('span');
    buttons.className = 'goal-buttons';
    el.append(icon, text, figure, buttons);
    let goal = null, shown = null, timer = 0, busy = false, pressed = '';
    const stopTimer = () => { if (timer) { clearInterval(timer); timer = 0; } };
    const tick = () => {
      const b = barOf(goal, now());
      if (b) figure.textContent = ` ${b.figure}`;
    };
    function draw() {
      const b = barOf(goal, now());
      el.hidden = !b;
      if (!b) { stopTimer(); shown = null; return; }
      label.textContent = b.label;
      objectiveWords.textContent = b.objective;
      text.title = b.tooltip;
      figure.textContent = ` ${b.figure}`;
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
      /* While the extension answers, every button waits, and the one pressed turns, as Codex's own bar has them. */
      for (const btn of buttons.children) {
        btn.disabled = busy;
        const turning = busy && btn.dataset.goal === pressed;
        btn.className = turning ? 'codicon codicon-loading codicon-modifier-spin' : `codicon codicon-${BUTTONS[btn.dataset.goal].icon}`;
      }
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
      pressed = name;
      draw();
      calls.onAction(name);
    });
    /* A click on the goal's words opens Edit goal, as a click on Codex's own bar does; not while a button waits. */
    text.addEventListener('click', () => {
      if (busy || !goal || typeof calls.onEdit !== 'function' || !barOf(goal, now()) || !barOf(goal, now()).buttons.includes('edit')) return;
      calls.onEdit();
    });
    return {
      el,
      update(next) {
        goal = next && typeof next === 'object' ? next : null;
        busy = false;
        pressed = '';
        draw();
      },
      /* The extension's answer to an action came: the buttons may be used again. */
      done() { busy = false; pressed = ''; draw(); },
      dispose() { stopTimer(); el.remove(); },
    };
  }

  return { LABELS, RESUMABLE, labelOf, elapsedMs, duration, achievedText, figureOf, barOf, ensureStyle, create };
}));
