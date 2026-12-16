// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which steps of test/vscode/chat/run.js to take. The steps share one window and run in their order in run.js, and a
 * step can rely on what one before it left: a conversation with messages in it, or tabs it opened.
 * AGENT_TOWER_CHAT_UI_STEPS holds a regular expression of step names; the steps it matches run, together with every step
 * they rely on through NEEDS. Left empty, every step runs. A run with --restricted, --steward or --title-order is one
 * step of its own, named after that option.
 */

/* Each step of the run without those options, in order, with the earlier steps it relies on. Behind the fake
   backend only fake-chat's turns record context use and cost: opencode's answer shows those figures, and rewind and
   fork check them on the turns drawn again. compact checks the plan bar, which shows only once plan has added its
   row, and a conversation with no message is not listed, so sessions needs opencode's turn. */
const NEEDS = {
  basics: [],
  'new-conversation': [],
  'fake-chat': [],
  opencode: ['fake-chat'],
  opencode1: ['opencode'],
  modes: ['opencode'],
  subagent: ['opencode'],
  plan: ['opencode'],
  input: ['opencode'],
  documents: ['opencode'],
  rename: ['opencode'],
  rewind: ['fake-chat', 'opencode'],
  replies: ['opencode'],
  fork: ['fake-chat', 'opencode', 'replies'],
  outline: ['opencode'],
  compact: ['opencode', 'plan'],
  'agent-tower': [],
  sessions: ['opencode'],
  reload: ['fake-chat', 'opencode'],
  'title-mark': [],
  split: [],
  'tab-switch': ['split'],
  'show-logs': [],
  'gap-page': [],
  'narrow-composer': [],
  retry: [],
  'gap-host': [],
  'model-groups': [],
  prefill: [],
  'supervisor-message': [],
  'unwatched-wait': [],
  'temp-conversation': [],
  'page-rebuild': [],
  messages: [],
  supervisors: [],
  'links-closed': [],
  'conversation-actions': [],
  'supervisor-model': [],
  palette: [],
  'diff-answers': [],
  'old-links': [],
  'agent-host': [],
  'host-behind': [],
  'host-alive': [],
  'host-supervisor': [],
  'host-detach': [],
  sidebar: [],
  'next-conversation': [],
  'codex-own': [],
  'claude-bash': [],
  'group-chat': [],
  'codex-route': [],
  'plan-preview': [],
  'first-turn': [],
  'tab-icons': [],
  'agent-logos': [],
  'restored-reveal': [],
  'slow-reload': [],
  'outside-run': [],
  'claude-find': [],
  't7-bg-ring': [],
  't7-bg-map': [],
  't7-bg-focus': [],
  't1-menu-picks': [],
  't1-menu-account': [],
  't1-menu-session': [],
  't1-menu-mcp': [],
  'cards-mode': [],
  'cards-file': [],
  'cards-bash': [],
  'cards-queue': [],
  'cards-bg': [],
  'cards-late': [],
  't3-replies-markdown': [],
  't3-replies-rows': [],
  't3-replies-paste': [],
  't3-replies-subagent': [],
  't3-replies-reload': [],
  'claude-signin': [],
  'claude-switch-account': [],
  'claude-transcripts': [],
  'claude-export': [],
  'claude-signin-forced': [],
  'claude-sidebar-signin': [],
  'claude-questions': [],
  'claude-editor-cards': [],
  'claude-peer-message': [],
  't4-context-ring': [],
  't4-context-switch': [],
  't4-context-quiet': [],
  'b44-earlysend': [],
  'part-broken': [],
  'opencode-find': [],
  'claude-look-sizes': [],
  'narrow-menus': [],
  'claude-signin-look': [],
  walkthrough: [],
  'old-settings': [],
  'shared-page': [],
  'timeline-rows': [],
  'page-files': [],
  'restored-supervisor': [],
  'seen-envelope': [],
  'narrow-sidebar': [],
  'big-history': [],
  'kept-state': [],
  'cx-winsandbox': [],
  'cx-safety': [],
  'cx-hiddenmodel': [],
  'cx-chrome-signin': [],
  'cx-chrome': [],
  'cx-chrome-settings': [],
  'cx-composer-menu': [],
  'cx-composer-page': [],
  'cx-composer-turn': [],
  'cx-messages-chat': [],
  'cx-messages-edit': [],
  'cx-messages-review': [],
  'cx-tl-plan': [],
  'cx-tl-cards': [],
  'cx-tl-commands': [],
  'cx-tl-requests': [],
  'cx-tl-thinking': [],
  'claude-quiet-closed': [],
  'host-autostop': [],
  'cx-trustwait': [],
  'cx-tl-gallery-live': [],
  'host-autostop-reload': [],
  'claude-card-diff': [],
  'narrow-log-lines': [],
  'cx-find': [],
  'host-held': [],
  'host-held-list': [],
  'tool-file-row': [],
  'claude-styleset': [],
  'claude-row-diff': [],
  'page-font': [],
  'composer-look': [],
  'claude-command-room': [],
  'code-block-ink': [],
  'claude-row-look': [],
  'claude-card-diffbox': [],
  'claude-code-contrast': [],
  'claude-effort-slider': [],
  'claude-hc': [],
  'claude-status-scroll': [],
  'claude-place-menu': [],
  'claude-model-pill': [],
  'claude-suggestion-boxes': [],
  'claude-two-sides': [],
  'claude-whole-file': [],
  'claude-diff-size': [],
  'claude-diff-colors': [],
  'claude-row-context': [],
  'claude-mode-line-look': [],
  'claude-default-label': [],
  'claude-ask-count': [],
  'claude-command-cap': [],
  'claude-command-wrap': [],
  'claude-channel-pin': [],
  'claude-command-desc': [],
  'claude-error-ink': [],
  'claude-creates-file': [],
  'claude-create-whole': [],
  'claude-focus-counts': [],
  'claude-ultracode-pill': [],
  'claude-mcp-wrap': [],
  'claude-card-numbers': [],
  'claude-place-menu-close': [],
  'claude-status-breaks': [],
  'claude-row-above': [],
  'claude-switch-off-knob': [],
  'claude-diff-code-fill': [],
  'claude-opencode-change-marks': [],
  'claude-command-rows': [],
  'claude-diff-name': [],
  'claude-export-marks': [],
  'claude-diff-edge': [],
  'claude-diff-columns': [],
  'claude-name-gap': [],
  'claude-search-row': [],
  'claude-card-fold': [],
  'claude-diff-sides': [],
  'claude-write-own-text': [],
  'claude-row-state': [],
  'claude-side-well': [],
  'claude-model-menu-tab': [],
  'claude-hc-hover': [],
  'claude-map-model-name': [],
  'claude-trust-line': [],
  'claude-powershell-prompt': [],
  'claude-row-width': [],
  'claude-place-hold': [],
  'claude-place-tip': [],
  'claude-card-above': [],
  'claude-sandbox-scroll': [],
};
/* The step that makes the conversation the others work in; it runs whenever any step of NEEDS runs. */
const BASE = ['new-conversation'];
const RUNS = ['restricted', 'steward', 'title-order'];

/*
 * The steps the run `run` takes for `pattern`, the text of AGENT_TOWER_CHAT_UI_STEPS; `run` is one of RUNS, or ''
 * for the run whose steps are in NEEDS. Null when every step runs, otherwise a Set of names, empty when none of this
 * run's steps matches: the vscode workflow gives the same pattern to Agent Tower's own window test, whose steps have
 * other names. Throws when the pattern is not a regular expression.
 */
function chosen(pattern, run = '') {
  if (!pattern) return null;
  let re;
  try { re = new RegExp(pattern); } catch (e) { throw new Error(`AGENT_TOWER_CHAT_UI_STEPS is not a regular expression: ${e.message}`); }
  if (run) return new Set(re.test(run) ? [run] : []);
  const out = new Set();
  const add = (x) => { if (out.has(x)) return; out.add(x); for (const y of NEEDS[x]) add(y); };
  for (const x of Object.keys(NEEDS)) if (re.test(x)) add(x);
  if (out.size) for (const x of BASE) add(x);
  return new Set(Object.keys(NEEDS).filter((x) => out.has(x)));
}

/* Entries of NEEDS that are not steps, or that come after the step that needs them. */
function outOfStep() {
  const names = Object.keys(NEEDS);
  return names.flatMap((x) => NEEDS[x].filter((y) => !names.includes(y) || names.indexOf(y) >= names.indexOf(x)).map((y) => `${x} needs ${y}`));
}

module.exports = { NEEDS, BASE, RUNS, chosen, outOfStep };
