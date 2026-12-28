// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's side of the day's Agent Tower tip (media/tower-tips.js): what the chat pages and the chat sidebar's
 * home page are told about it, in their HTML (data-tower-tip) and again with the message box's settings when one of the
 * settings below changes.
 *
 *   create({ vscode, memo, version })   { info(), noteSent(), affects(e) }
 *     info()       { on, lang, docs, skip, sent }: whether agentTower.chat.dailyTip is on, the language of VS Code's
 *                  display, the address of this version's handbook, the ids of the tips whose feature is off, and
 *                  whether a message has been sent from an Agent Tower chat page on this machine
 *     noteSent()   records that a message has been sent, in the extension's global state (`memo`)
 *     affects(e)   whether the configuration change `e` changes info()
 *   docsOf(version)     the handbook's folder in the public repository at the tag of `version`
 *   skipOf(vscode)      the ids of the tips whose feature is off (NEEDS)
 */
const tokenMode = require('../../../src/token-mode');
const TT = require('../../media/tower-tips');

const SETTING = 'agentTower.chat.dailyTip';
const SENT_KEY = 'agentTower.chat.messageSent';
const REPO = 'https://github.com/xnervwang/agent-tower';

const read = (vscode, key, fallback) => {
  const i = key.lastIndexOf('.');
  try { return vscode.workspace.getConfiguration(key.slice(0, i)).get(key.slice(i + 1), fallback); } catch (_) { return fallback; }
};

/* Each feature a tip needs (tower-tips.js `needs`), with the settings that turn it on. */
const NEEDS = Object.freeze({
  workPlan: (v) => tokenMode.effective(v, 'agentTower.chat.workPlan') === true,
  conversationBrief: (v) => tokenMode.effective(v, 'agentTower.chat.conversationBrief') === true,
  resources: (v) => tokenMode.effective(v, 'agentTower.chat.resources') === true,
  conversationsView: (v) => read(v, 'agentTower.conversationsView', true) !== false,
  planBar: (v) => read(v, 'agentTower.chat.planBar', true) !== false,
  scheduledTasks: (v) => read(v, 'agentTower.chat.scheduledTasks', true) !== false && read(v, 'agentTower.chat.runInBackground', true) !== false,
  runInBackground: (v) => read(v, 'agentTower.chat.runInBackground', true) !== false,
  reopenShortcut: (v) => read(v, 'agentTower.chat.reopenClosedSessionShortcut', true) !== false,
  conversationNavigation: (v) => read(v, 'agentTower.chat.conversationNavigation', true) !== false,
  replyImages: (v) => read(v, 'agentTower.chat.replyImages', true) !== false,
  scheduledNewConversations: (v) => read(v, 'agentTower.chat.scheduledNewConversations', true) !== false,
  scheduledCommands: (v) => read(v, 'agentTower.chat.scheduledCommands', true) !== false,
  /* The buttons in the editors' title bar, the dependency graph's among them. */
  tabBarButton: (v) => read(v, 'agentTower.chat.tabBarButton', 'tab') !== 'off',
  /* Antigravity left in the lists of agents for a new conversation (agentTower.sessions.newConversationAgents). */
  antigravityOffered: (v) => { const on = read(v, 'agentTower.sessions.newConversationAgents', null); return !(on && typeof on === 'object' && on.antigravity === false); },
  /* Agent Tower's notifications, which the notifications of the operating system follow. */
  notifications: (v) => read(v, 'agentTower.notifications.enabled', true) !== false,
});
/* The settings info() reads, for affects(). */
const KEYS = Object.freeze([SETTING, tokenMode.SETTING, 'agentTower.chat.workPlan', 'agentTower.chat.conversationBrief', 'agentTower.chat.resources',
  'agentTower.conversationsView', 'agentTower.chat.planBar', 'agentTower.chat.scheduledTasks', 'agentTower.chat.runInBackground',
  'agentTower.chat.reopenClosedSessionShortcut', 'agentTower.chat.conversationNavigation', 'agentTower.chat.replyImages',
  'agentTower.chat.scheduledNewConversations', 'agentTower.chat.scheduledCommands', 'agentTower.sessions.newConversationAgents', 'agentTower.chat.tabBarButton', 'agentTower.notifications.enabled']);

function skipOf(vscode) {
  const off = new Set(Object.keys(NEEDS).filter((k) => { try { return !NEEDS[k](vscode); } catch (_) { return false; } }));
  return TT.TIPS.filter((t) => t.needs.some((n) => off.has(n))).map((t) => t.id);
}
const docsOf = (version) => `${REPO}/blob/${/^\d+\.\d+\.\d+$/.test(String(version || '')) ? `v${version}` : 'main'}/docs/`;

function create({ vscode, memo = null, version = '' } = {}) {
  let sent = false;
  try { sent = !!memo && memo.get(SENT_KEY) === true; } catch (_) { sent = false; }
  return {
    info() {
      let lang = 'en';
      try { lang = TT.langOf(vscode.env && vscode.env.language); } catch (_) { lang = 'en'; }
      return { on: read(vscode, SETTING, true) !== false, lang, docs: docsOf(version), skip: skipOf(vscode), sent };
    },
    noteSent() {
      if (sent) return;
      sent = true;
      try { if (memo) Promise.resolve(memo.update(SENT_KEY, true)).catch(() => {}); } catch (_) { /* kept for this session only */ }
    },
    affects: (e) => !!e && KEYS.some((k) => { try { return e.affectsConfiguration(k); } catch (_) { return false; } }),
  };
}

module.exports = { SETTING, SENT_KEY, NEEDS, KEYS, create, docsOf, skipOf };
