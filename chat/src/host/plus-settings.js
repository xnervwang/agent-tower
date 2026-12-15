// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The settings a user of Claude Code Plus chose there, carried over to Agent Tower's own (TAKEN), as the settings map
 * of the migration to Agent Tower has them. Claude Code Plus named them claudeCodePlus.*, and before that
 * claudeCodeWorkPlan.* and claudeCodeExtras.* (PREFIXES, the first found winning), so each is looked for under all
 * three; two of them only the older prefixes had (OLD_ONLY). A setting whose name is alike but whose effect is not, such
 * as show.contextMeter or hideBackgroundSessions, is not carried over.
 *
 * Only the user's settings are read and written: most of these are application settings, which a workspace cannot
 * hold. A value is carried over when the user has not set Agent Tower's setting and the value fits that setting's type,
 * values and range in package.json (fits), and once: the keys taken are kept in the global state (KEPT), so that a
 * setting the user later puts back to its default stays there. Claude Code Plus's own values are left as they are, since
 * it may still be installed and read them.
 */
const PREFIXES = Object.freeze(['claudeCodePlus.', 'claudeCodeWorkPlan.', 'claudeCodeExtras.']);
const OLD_ONLY = Object.freeze({ conversations: 'agentTower.conversationsView', webviewRequestLimit: 'agentTower.webviewRequestLimit' });
const SELF = 'xnervwang.agent-tower';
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
  'show.chime': 'agentTower.chat.chime',
  'show.footerInfo': 'agentTower.chat.infoButton',
  'show.footerPlainView': 'agentTower.chat.focusViewButton',
  'show.footerViewFilter': 'agentTower.chat.viewFilter',
  'show.footerMute': 'agentTower.chat.chimeButton',
  'show.replyImages': 'agentTower.chat.replyImages',
  'show.conversationLinks': 'agentTower.chat.conversationLinks',
  'show.planBar': 'agentTower.chat.planBar',
  loadRestoredTabs: 'agentTower.chat.loadRestoredTabs',
  reopenDroppedTabs: 'agentTower.chat.reopenDroppedTabs',
  rememberModelPerConversation: 'agentTower.chat.rememberModelPerConversation',
  rememberEffortPerConversation: 'agentTower.chat.rememberEffortPerConversation',
  sessionPinsMarginDays: 'agentTower.sessions.claudeCleanupMarginDays',
  workPlan: 'agentTower.chat.workPlan',
  conversationBrief: 'agentTower.chat.conversationBrief',
  tellClaudeYourTimeZone: 'agentTower.chat.tellClaudeYourTimeZone',
  detachedEndNotices: 'agentTower.chat.claude.detachedEndNotices',
});

/* Whether `v` fits the setting `schema` (a property of package.json): its type, its values, its range. */
function fits(v, schema) {
  if (!schema) return false;
  const types = [].concat(schema.type || []);
  const typeOk = types.some((t) => (t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v)
    : t === 'array' ? Array.isArray(v) : t === 'object' ? !!v && typeof v === 'object' && !Array.isArray(v) : typeof v === t));
  if (!typeOk) return false;
  if (Array.isArray(schema.enum) && !schema.enum.includes(v)) return false;
  if (typeof v === 'number' && ((typeof schema.minimum === 'number' && v < schema.minimum) || (typeof schema.maximum === 'number' && v > schema.maximum))) return false;
  return true;
}

/* The properties of Agent Tower's settings, from its package.json. */
function propsOf(vscode) {
  try {
    const ext = vscode.extensions && vscode.extensions.getExtension(SELF);
    const conf = ext && ext.packageJSON && ext.packageJSON.contributes ? ext.packageJSON.contributes.configuration : null;
    return Object.assign({}, ...[].concat(conf || []).map((c) => (c && c.properties) || {}));
  } catch (_) { return {}; }
}

/**
 * Carries the settings over. `state` is the extension's global state (get, update). Resolves to the chat pages'
 * settings it set, as [[from, to, value]]; never rejects.
 */
async function takePlusSettings({ vscode, state, log = () => {}, props = propsOf(vscode) }) {
  const done = [];
  try {
    const conf = vscode.workspace.getConfiguration();
    const kept = new Set(Array.isArray(state.get(KEPT)) ? state.get(KEPT).filter((k) => typeof k === 'string') : []);
    const before = kept.size;
    const all = [...Object.entries(TAKEN).map(([name, to]) => [name, to, PREFIXES]), ...Object.entries(OLD_ONLY).map(([name, to]) => [name, to, PREFIXES.slice(1)])];
    for (const [name, to, prefixes] of all) {
      if (kept.has(to)) continue;
      const found = prefixes.map((p) => { const i = conf.inspect(p + name); return { key: p + name, value: i ? i.globalValue : undefined }; })
        .find((o) => o.value !== undefined);
      if (!found) continue;
      const now = conf.inspect(to);
      kept.add(to);
      if (now && now.globalValue !== undefined) continue;
      if (!fits(found.value, props[to])) { log(`not carried over: ${found.key} is ${JSON.stringify(found.value)}, which ${to} does not take`); continue; }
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

module.exports = { takePlusSettings, fits, TAKEN, OLD_ONLY, PREFIXES, KEPT };
