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
 * (achievedText). The goal is the agent map's (src/host/agent-map.js goalOf). The bar's icons, and the mark of a message
 * sent as a goal, are Codex's own drawings (MARKS).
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
  /* The icons of Codex's panel's goal row, their path data as Codex draws them, at its 14px: the target before the goal's
     words (Codex's older target, which its row and its Sent as goal show), and the buttons' trash, a pause and a play
     each in a ring, and a pencil. */
  const MARKS = Object.freeze({
    target: '<svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="M9.96861 1.91681C10.3002 1.91681 10.569 2.18564 10.569 2.51722C10.5688 2.84865 10.3001 3.11764 9.96861 3.11764C6.14529 3.11779 3.04595 6.21713 3.04579 10.0404C3.04597 13.8637 6.14531 16.964 9.96861 16.9641C13.792 16.9641 16.8921 13.8638 16.8923 10.0404C16.8925 9.709 17.1612 9.44003 17.4927 9.44003C17.8241 9.44019 18.093 9.7091 18.0931 10.0404C18.0929 14.527 14.4552 18.165 9.96861 18.165C5.48215 18.1648 1.84515 14.5269 1.84497 10.0404C1.84513 5.55398 5.48214 1.91697 9.96861 1.91681Z" fill="currentColor"/><path d="M8.73428 5.4417C9.05275 5.34987 9.38553 5.53321 9.47752 5.85167C9.56932 6.17 9.38575 6.50275 9.06755 6.59491C7.60672 7.01688 6.53899 8.36477 6.53894 9.96021C6.53907 11.8943 8.10685 13.4629 10.0409 13.4631C11.6106 13.463 12.9407 12.429 13.385 11.0041C13.4838 10.6877 13.8206 10.5114 14.1371 10.61C14.4536 10.7087 14.6308 11.0455 14.5321 11.3621C13.9357 13.2742 12.1509 14.663 10.0409 14.663C7.44369 14.6628 5.33824 12.5574 5.33812 9.96021C5.33816 7.81571 6.77345 6.00809 8.73428 5.4417Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M13.8656 1.99087C14.3948 1.60393 15.1805 1.97721 15.1739 2.67063L15.1528 4.83776L17.319 4.8166L17.4539 4.82541C18.1023 4.92002 18.4014 5.73603 17.9115 6.22638L15.5046 8.63331C15.3075 8.83039 15.04 8.94171 14.7613 8.94189H12.2063L10.3936 10.7555C10.1591 10.9899 9.77811 10.9899 9.54364 10.7555C9.30989 10.521 9.30952 10.1407 9.54364 9.90643L11.0486 8.40144V5.22922C11.0486 4.95027 11.1591 4.68234 11.3563 4.48509L13.7633 2.07816L13.8656 1.99087ZM12.2495 5.29005V7.74107H14.6978L16.4136 6.02536L13.9414 6.05004L13.9643 3.57434L12.2495 5.29005Z" fill="currentColor"/></svg>',
    clear: '<svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="M10.6299 1.33496C12.0335 1.33496 13.2695 2.25996 13.666 3.60645L13.8809 4.33496H17L17.1338 4.34863C17.4369 4.41057 17.665 4.67858 17.665 5C17.665 5.32142 17.4369 5.58943 17.1338 5.65137L17 5.66504H16.6543L15.8574 14.9912C15.7177 16.629 14.3478 17.8877 12.7041 17.8877H7.2959C5.75502 17.8877 4.45439 16.7815 4.18262 15.2939L4.14258 14.9912L3.34668 5.66504H3C2.63273 5.66504 2.33496 5.36727 2.33496 5C2.33496 4.63273 2.63273 4.33496 3 4.33496H6.11914L6.33398 3.60645L6.41797 3.3584C6.88565 2.14747 8.05427 1.33496 9.37012 1.33496H10.6299ZM5.46777 14.8779L5.49121 15.0537C5.64881 15.9161 6.40256 16.5576 7.2959 16.5576H12.7041C13.6571 16.5576 14.4512 15.8275 14.5322 14.8779L15.3193 5.66504H4.68164L5.46777 14.8779ZM7.66797 12.8271V8.66016C7.66797 8.29299 7.96588 7.99528 8.33301 7.99512C8.70028 7.99512 8.99805 8.29289 8.99805 8.66016V12.8271C8.99779 13.1942 8.70012 13.4912 8.33301 13.4912C7.96604 13.491 7.66823 13.1941 7.66797 12.8271ZM11.002 12.8271V8.66016C11.002 8.29289 11.2997 7.99512 11.667 7.99512C12.0341 7.9953 12.332 8.293 12.332 8.66016V12.8271C12.3318 13.1941 12.0339 13.491 11.667 13.4912C11.2999 13.4912 11.0022 13.1942 11.002 12.8271ZM9.37012 2.66504C8.60726 2.66504 7.92938 3.13589 7.6582 3.83789L7.60938 3.98145L7.50586 4.33496H12.4941L12.3906 3.98145C12.1607 3.20084 11.4437 2.66504 10.6299 2.66504H9.37012Z" fill="currentColor"/></svg>',
    pause: '<svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="M10.625 7.91667C10.625 7.57149 10.9048 7.29167 11.25 7.29167H12.0833C12.4285 7.29167 12.7083 7.57149 12.7083 7.91667V12.0833C12.7083 12.4285 12.4285 12.7083 12.0833 12.7083H11.25C10.9048 12.7083 10.625 12.4285 10.625 12.0833V7.91667Z" fill="currentColor"/><path d="M7.91667 7.29167C7.57149 7.29167 7.29167 7.57149 7.29167 7.91667V12.0833C7.29167 12.4285 7.57149 12.7083 7.91667 12.7083H8.75001C9.09518 12.7083 9.37501 12.4285 9.37501 12.0833V7.91667C9.37501 7.57149 9.09518 7.29167 8.75001 7.29167H7.91667Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M10 2.08496C14.3713 2.08496 17.915 5.62867 17.915 10C17.915 14.3713 14.3713 17.915 10 17.915C5.62867 17.915 2.08496 14.3713 2.08496 10C2.08496 5.62867 5.62867 2.08496 10 2.08496ZM10 3.41504C6.3632 3.41504 3.41504 6.3632 3.41504 10C3.41504 13.6368 6.3632 16.585 10 16.585C13.6368 16.585 16.585 13.6368 16.585 10C16.585 6.3632 13.6368 3.41504 10 3.41504Z" fill="currentColor"/></svg>',
    resume: '<svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.96582 7.81836C7.96613 7.17202 8.68075 6.78163 9.22461 7.13086L12.6182 9.3125C13.1184 9.6343 13.1184 10.3657 12.6182 10.6875L9.22461 12.8691C8.68075 13.2184 7.96613 12.828 7.96582 12.1816V7.81836Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M10 2.08496C14.3713 2.08496 17.915 5.62867 17.915 10C17.915 14.3713 14.3713 17.915 10 17.915C5.62867 17.915 2.08496 14.3713 2.08496 10C2.08496 5.62867 5.62867 2.08496 10 2.08496ZM10 3.41504C6.3632 3.41504 3.41504 6.3632 3.41504 10C3.41504 13.6368 6.3632 16.585 10 16.585C13.6368 16.585 16.585 13.6368 16.585 10C16.585 6.3632 13.6368 3.41504 10 3.41504Z" fill="currentColor"/></svg>',
    edit: '<svg width="14" height="14" viewBox="0 0 20 21" aria-hidden="true"><path d="M11.3312 4.20472C12.7488 2.92391 14.9377 2.96644 16.3039 4.33265L16.4318 4.46742C17.6713 5.8393 17.6713 7.93343 16.4318 9.30531L16.3039 9.44007L10.0119 15.7311C9.68839 16.0546 9.45384 16.2917 9.22185 16.4821L8.98748 16.6588C8.78233 16.799 8.56429 16.9196 8.33709 17.0192L8.10759 17.1119C7.92582 17.1785 7.73843 17.2266 7.52166 17.2711L6.75701 17.4069L4.36345 17.8053C4.22059 17.8291 4.06914 17.8552 3.9406 17.8649C3.84183 17.8723 3.70833 17.875 3.56267 17.8395L3.41423 17.7907C3.19121 17.695 3.00747 17.5271 2.89177 17.316L2.84588 17.2223C2.75958 17.0209 2.76174 16.8276 2.77166 16.6959C2.78136 16.5674 2.80742 16.4159 2.83123 16.2731L3.22966 13.8795L3.36443 13.1149C3.40899 12.898 3.45795 12.7108 3.52459 12.5289L3.61736 12.2985C3.71691 12.0715 3.83772 11.854 3.97771 11.6491L4.15349 11.4147C4.34392 11.1825 4.58171 10.9484 4.90545 10.6246L11.1965 4.33265L11.3312 4.20472ZM5.84588 11.5651C5.49671 11.9142 5.31258 12.0998 5.1867 12.2526L5.07537 12.3991C4.98194 12.5358 4.90157 12.6812 4.83513 12.8327L4.77361 12.9869C4.73328 13.0971 4.70248 13.2125 4.66814 13.3815L4.54119 14.0983L4.14275 16.4918L4.14177 16.4938H4.1447L6.53826 16.0944L7.25505 15.9684C7.42406 15.9341 7.53946 15.9033 7.64959 15.8629L7.80291 15.8014C7.95461 15.7349 8.09953 15.6538 8.2365 15.5602L8.38396 15.4498C8.53674 15.3239 8.72231 15.1398 9.07146 14.7907L14.0588 9.80238L10.8332 6.57679L5.84588 11.5651ZM15.3635 5.27308C14.5281 4.43776 13.2058 4.38573 12.3097 5.11683L12.1369 5.27308L11.7736 5.63636L15.0002 8.86195L15.3635 8.49964L15.5197 8.32581C16.2015 7.48961 16.2015 6.28311 15.5197 5.44691L15.3635 5.27308Z" fill="currentColor"/></svg>',
  });
  /* Codex's spinner, which turns in a button pressed while the extension answers: a ring at 30% under an arc three
     quarters of the way round, at 12px in a button; and the check in a ring before Goal achieved, at 16px. Each is
     drawn as a mask over the codicon the page puts there (SPIN_MARK, ACHIEVED_MARK). */
  const SPINNER = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path opacity=".3" d="M18 12C18 8.68629 15.3137 6 12 6C8.68629 6 6 8.68629 6 12C6 15.3137 8.68629 18 12 18C15.3137 18 18 15.3137 18 12ZM20 12C20 16.4183 16.4183 20 12 20C7.58172 20 4 16.4183 4 12C4 7.58172 7.58172 4 12 4C16.4183 4 20 7.58172 20 12Z" fill="currentColor"/><path d="M12 4C16.4183 4 20 7.58172 20 12C20 16.4183 16.4183 20 12 20C7.58172 20 4 16.4183 4 12H6C6 15.3137 8.68629 18 12 18C15.3137 18 18 15.3137 18 12C18 8.68629 15.3137 6 12 6V4Z" fill="currentColor"/></svg>';
  const ACHIEVED = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M9.825 5.8c0.1625-0.2375 0.4875-0.3 0.725-0.1375 0.25 0.1625 0.3125 0.4875 0.15 0.725l-2.7125 4.05c-0.275 0.4125-0.875 0.4625-1.2125 0.0875l-1.425-1.5125c-0.2-0.2125-0.1875-0.55 0.025-0.75 0.2125-0.2 0.55-0.1875 0.75 0.025l1.1875 1.275 2.5125-3.7625z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M8 1.475c3.6 0 6.525 2.925 6.525 6.525 0 3.6-2.925 6.525-6.525 6.525-3.6 0-6.525-2.925-6.525-6.525 0-3.6 2.925-6.525 6.525-6.525zM8 2.525c-3.025 0-5.475 2.45-5.475 5.475 0 3.025 2.45 5.475 5.475 5.475 3.025 0 5.475-2.45 5.475-5.475 0-3.025-2.45-5.475-5.475-5.475z" fill="currentColor"/></svg>';
  const BUTTONS = Object.freeze({
    clear: { title: 'Clear goal' },
    pause: { title: 'Pause goal' },
    resume: { title: 'Resume goal' },
    edit: { title: 'Edit goal' },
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

  /* An icon's markup as a mask's url(). */
  const maskUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}")`;
  /* Sent as goal's mark: the codicon the page puts under the message (chat.js paintSentGoal) drawn as Codex's target. */
  const SENT_MARK = maskUrl(MARKS.target);
  /* The turning button's spinner, and Goal achieved's check over the codicon the page puts before its words (chat.js
     paintAchieved). */
  const SPIN_MARK = maskUrl(SPINNER);
  const ACHIEVED_MARK = maskUrl(ACHIEVED);

  /* The bar is the top row of the panel over the message box, as Codex's own panel draws it: a tab joined to the box,
     with Work locally (codex-chrome.css .cx-where) as the row under it when that shows, the two one panel. The panel is
     Codex's rail over its message box: 5px in from the box's sides, its top corners round at 16px, its rows' 1px edges
     clear in every theme, so that only its fill shows it, and its last row running on under the box's 12px corners,
     as Codex's rail runs on under its box, so no notch of the page shows between the two. Work locally has its sides,
     clear edges and running on under the box of its own (codex-chrome.css .cx-where), as it has them alone; under the
     bar it takes no top edge or corners and the room of Codex's row under another, 2px over it and 18px under it. The
     bar's room is Codex's row's:
     10px inside the edges, the target 8px before the words, which stand in a box 28px high that the figure is cut
     short in too, 8px before the buttons, 24px each and 4px apart. A button under the pointer takes the theme's list
     hover fill, as Codex's ghost buttons take their hover fill from it in VS Code, and none while it is disabled.
     Goal achieved, at the end of a reply's row of buttons, is in the colour of descriptions after a rule of 8% of the
     text's colour, as Codex's row of actions draws it. Where the row has no room for it after the buttons it takes a
     line of its own under them, from the row's start, as Codex's row wraps: the room between the buttons and it is the
     row's own last item (::after, ordered before it), which stays on the buttons' line, not a margin it takes along. */
  const CSS = `
.goal-bar { display: flex; align-items: center; gap: 8px; margin: 0 5px -1px; padding: 2px 10px; border-radius: 16px 16px 0 0;
  border: 1px solid transparent; border-bottom: 0;
  background: var(--vscode-input-background); color: var(--vscode-foreground); font-size: 13px; line-height: 20px; min-width: 0; }
.goal-bar[hidden] { display: none; }
.goal-bar:not([hidden]) + .cx-where { border-top: 0; border-radius: 0; padding-top: 2px; padding-bottom: 18px; }
.goal-bar:not([hidden]) + .cx-where > .cx-where-btn { margin-top: 7px; }
.goal-bar .goal-icon { color: color-mix(in oklab, var(--vscode-descriptionForeground) 70%, transparent); flex: none; display: inline-flex; width: 14px; height: 14px; }
.goal-bar .goal-icon svg, .goal-bar button svg { display: block; width: 14px; height: 14px; }
.goal-bar .goal-text { flex: 1 1 0; min-width: 0; display: flex; overflow: hidden; white-space: nowrap; cursor: pointer; padding: 4px 0; }
.goal-bar .goal-label { color: var(--vscode-foreground); }
.goal-bar .goal-text > .goal-label { flex: none; }
.goal-bar .goal-objective { flex: 0 1 auto; min-width: 0; margin-left: 4px; overflow: hidden; text-overflow: ellipsis; }
.goal-bar .goal-dot { padding-left: 0.3em; }
.goal-bar .goal-objective, .goal-bar .goal-figure { color: var(--vscode-descriptionForeground); }
.goal-bar .goal-figure { font-variant-numeric: tabular-nums; white-space: nowrap; flex: none; margin-left: 6px; }
.goal-bar .goal-buttons { display: flex; gap: 4px; margin-left: auto; flex: none; }
.goal-bar button { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0;
  border: none; border-radius: 10px; background: transparent; color: var(--vscode-descriptionForeground); cursor: pointer;
  font-size: 14px; }
.goal-bar button.codicon::before { font-size: 14px; }
.goal-bar button:not(:disabled):hover { background: var(--vscode-list-hoverBackground); }
.goal-bar button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
.goal-bar button:disabled { opacity: 0.5; cursor: default; }
.goal-bar button.codicon-loading { display: inline-flex; }
.goal-bar button.codicon-loading.codicon-modifier-spin { animation: none !important; }
.goal-bar button.codicon-loading::before { content: ''; display: block; width: 12px; height: 12px; background-color: currentColor;
  -webkit-mask: ${SPIN_MARK} center / 12px 12px no-repeat; mask: ${SPIN_MARK} center / 12px 12px no-repeat; animation: codicon-spin 2s steps(60, end) infinite; }
body.vscode-reduce-motion .goal-bar button.codicon-loading::before { animation: none; }
@media (prefers-reduced-motion: reduce) { .goal-bar button.codicon-loading::before { animation: none; } }
.goal-achieved { display: inline-flex; align-items: center; gap: 6px; margin-left: 6px; font-size: var(--small, 12px);
  color: var(--vscode-descriptionForeground); white-space: nowrap; }
.goal-achieved-rule { width: 0; height: 12px; border-left: 1px solid color-mix(in oklab, var(--vscode-foreground) 8%, transparent); }
.reply-acts:has(> .goal-achieved) { flex-wrap: wrap; }
.reply-acts:has(> .goal-achieved)::after { content: ''; order: 1; width: 2px; }
.reply-acts > .goal-achieved { order: 2; margin-left: 0; }
.goal-achieved .codicon-pass { width: 16px; height: 16px; }
.goal-achieved .codicon-pass::before { content: ''; display: block; width: 16px; height: 16px; background-color: currentColor;
  -webkit-mask: ${ACHIEVED_MARK} center / 16px 16px no-repeat; mask: ${ACHIEVED_MARK} center / 16px 16px no-repeat; }
.sent-goal { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
.sent-goal .codicon-target { width: 14px; height: 14px; }
.sent-goal .codicon-target::before { content: ''; display: block; width: 14px; height: 14px; background-color: currentColor;
  -webkit-mask: ${SENT_MARK} center / 14px 14px no-repeat; mask: ${SENT_MARK} center / 14px 14px no-repeat; }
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
    icon.className = 'goal-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = MARKS.target;
    const text = doc.createElement('span');
    text.className = 'goal-text';
    const label = doc.createElement('span');
    label.className = 'goal-label';
    /* The objective and the dot after it are cut short together, and the figure after them is in the same box, as on
       Codex's panel: where the row has no room for the objective, the dot goes with it, and where the label alone fills
       the box the figure is cut off after it. */
    const objective = doc.createElement('span');
    objective.className = 'goal-objective';
    const objectiveWords = doc.createElement('span');
    const dot = doc.createElement('span');
    dot.className = 'goal-dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.textContent = '•';
    objective.append(objectiveWords, dot);
    const figure = doc.createElement('span');
    figure.className = 'goal-figure';
    text.append(label, ' ', objective, figure);
    const buttons = doc.createElement('span');
    buttons.className = 'goal-buttons';
    el.append(icon, text, buttons);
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
          btn.title = BUTTONS[name].title;
          btn.setAttribute('aria-label', BUTTONS[name].title);
          btn.dataset.goal = name;
          buttons.appendChild(btn);
        }
      }
      /* While the extension answers, every button waits, and the one pressed turns, as Codex's own bar has them. */
      for (const btn of buttons.children) {
        btn.disabled = busy;
        const look = busy && btn.dataset.goal === pressed ? 'turning' : 'mark';
        if (btn.dataset.look === look) continue;
        btn.dataset.look = look;
        btn.className = look === 'turning' ? 'codicon codicon-loading codicon-modifier-spin' : '';
        btn.innerHTML = look === 'turning' ? '' : MARKS[btn.dataset.goal];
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

  return { LABELS, RESUMABLE, MARKS, SPINNER, ACHIEVED, labelOf, elapsedMs, duration, achievedText, figureOf, barOf, ensureStyle, create };
}));
