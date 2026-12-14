// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The settings a user of Claude Code Plus chose there, carried over to the chat pages' own (TAKEN). Claude Code Plus
 * named them claudeCodePlus.*, and before that claudeCodeExtras.* and claudeCodeWorkPlan.* (PREFIXES, the first found
 * winning), so each is looked for under all three.
 *
 * Only the user's settings are read and written: most of the chat pages' settings are application settings, which a
 * workspace cannot hold. A value is carried over when the user has not set the chat pages' setting, and once: the keys
 * taken are kept in the global state (KEPT), so that a setting the user later puts back to its default stays there.
 * Claude Code Plus's own values are left as they are, since it may still be installed and read them.
 */
const PREFIXES = Object.freeze(['claudeCodePlus.', 'claudeCodeExtras.', 'claudeCodeWorkPlan.']);
const KEPT = 'agentTower.chat.plusSettingsTaken';

/* The chat pages' setting for each of Claude Code Plus's, by the name after its prefix. */
const TAKEN = Object.freeze({
  userMessageColor: 'agentTower.chat.userMessageColor',
  userMessageEdge: 'agentTower.chat.userMessageEdge',
  foldedMessageLines: 'agentTower.chat.foldedMessageLines',
  supervisorBadgeLanguage: 'agentTower.chat.supervisorBadgeLanguage',
  workPlanOfferMinTurns: 'agentTower.chat.workPlanOfferMinTurns',
  workPlanOfferMinToolCalls: 'agentTower.chat.workPlanOfferMinToolCalls',
  workPlanQuietWhenReplyMatches: 'agentTower.chat.workPlanQuietWhenReplyMatches',
  'show.timestamps': 'agentTower.chat.timestamps',
  'show.replyDuration': 'agentTower.chat.replyDuration',
  'show.contextShare': 'agentTower.chat.contextShare',
  'show.cost': 'agentTower.chat.cost',
  'show.modelName': 'agentTower.chat.modelName',
  'show.subAgentTags': 'agentTower.chat.subAgentTags',
  'show.toc': 'agentTower.chat.conversationNavigation',
  'show.contextMeter': 'agentTower.chat.contextMeter',
  'show.chime': 'agentTower.chat.chime',
  'show.footerInfo': 'agentTower.chat.infoButton',
  'show.footerPlainView': 'agentTower.chat.focusViewButton',
  'show.footerViewFilter': 'agentTower.chat.viewFilter',
  'show.footerMute': 'agentTower.chat.chimeButton',
  'show.replyImages': 'agentTower.chat.replyImages',
  'show.conversationLinks': 'agentTower.chat.conversationLinks',
  'show.planBar': 'agentTower.chat.planBar',
  loadRestoredTabs: 'agentTower.chat.loadRestoredTabs',
  hideBackgroundSessions: 'agentTower.sessions.hideBackground',
  sessionPinsMarginDays: 'agentTower.sessions.claudeCleanupMarginDays',
  workPlan: 'agentTower.chat.workPlan',
  conversationBrief: 'agentTower.chat.conversationBrief',
  tellClaudeYourTimeZone: 'agentTower.chat.tellClaudeYourTimeZone',
  detachedEndNotices: 'agentTower.chat.claude.detachedEndNotices',
});

/**
 * Carries the settings over. `state` is the extension's global state (get, update). Resolves to the chat pages'
 * settings it set, as [[from, to, value]]; never rejects.
 */
async function takePlusSettings({ vscode, state, log = () => {} }) {
  const done = [];
  try {
    const conf = vscode.workspace.getConfiguration();
    const kept = new Set(Array.isArray(state.get(KEPT)) ? state.get(KEPT).filter((k) => typeof k === 'string') : []);
    const before = kept.size;
    for (const [name, to] of Object.entries(TAKEN)) {
      if (kept.has(to)) continue;
      const found = PREFIXES.map((p) => { const i = conf.inspect(p + name); return { key: p + name, value: i ? i.globalValue : undefined }; })
        .find((o) => o.value !== undefined);
      if (!found) continue;
      const now = conf.inspect(to);
      kept.add(to);
      if (now && now.globalValue !== undefined) continue;
      try {
        await conf.update(to, found.value, vscode.ConfigurationTarget.Global);
        done.push([found.key, to, found.value]);
      } catch (e) { kept.delete(to); log(`carrying ${found.key} over to ${to} failed: ${(e && e.message) || e}`); }
    }
    if (kept.size !== before) await state.update(KEPT, [...kept].sort());
    if (done.length) log(`carried over from Claude Code Plus: ${done.map(([from, to]) => `${from} -> ${to}`).join(', ')}`);
  } catch (e) { log(`carrying Claude Code Plus's settings over failed: ${(e && e.message) || e}`); }
  return done;
}

module.exports = { takePlusSettings, TAKEN, PREFIXES, KEPT };
