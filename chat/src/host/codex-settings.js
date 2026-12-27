// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's ctx.codexSettings() (src/engines/codex/index.js), read anew on each call:
 *
 *   contextWindow, skillsListBudget, disabledSkills   agentTower.chat.codex.*, as they are
 *   followUpQueueMode    agentTower.chat.codex.followUpQueueMode, 'queue' or 'steer'; its 'interrupt' is 'steer', as Codex's
 *                        own page reads that value of its chatgpt.followUpQueueMode, and is written back as 'steer'
 *                        as that page does
 *   reviewDelivery       agentTower.chat.codex.reviewDelivery, 'inline' or 'detached'
 *   tellTimeZone         whether the work plan plugin tells Codex the reader's time zone in its note:
 *                        agentTower.chat.tellCodexYourTimeZone as the token mode has it
 *   timeZone             the reader's time zone, as the chat pages report it (`zone`), when known
 *   wakeUps              whether the wake-ups conversations set are sent (src/engines/codex/wakeup.js)
 *   wakeUpsOff           why they are not, given only then: 'restricted' (the workspace is not trusted), 'switch'
 *                        (agentTower.chat.codex.wakeUps is off in Custom) or 'mode:<the token mode's label>'
 *   detachedEndNotices   whether a conversation is told when a command it left running detached stops
 *                        (src/engines/codex/background.js)
 *   resources            whether conversations register what they make: agentTower.chat.resources as the token mode has
 *                        it; while it is off the work plan plugin's resources skill is turned off in config.toml
 *                        (src/engines/codex/skill-settings.js)
 *   extensionPath        the folder of Codex's VS Code extension (openai.chatgpt) as this VS Code reports it, given
 *                        when it is installed: the engine starts the codex it ships (src/engines/codex/index.js
 *                        defaultProgram), also where VS Code keeps extensions outside the home folder (--extensions-dir)
 *   newModel, newEffort  agentTower.chat.codexNewConversationModel and codexNewConversationEffort (new-settings.js), ''
 *                        for the last one used: the model and effort of new conversations (src/engines/start-choice.js);
 *                        while one is set, a pick in a conversation leaves that one of config.toml's keys alone
 *
 * Both of those start a turn nobody asked for, so they are off in Restricted Mode. Otherwise the token mode decides
 * (../src/token-mode.js): outside Custom its table, and in Custom agentTower.chat.codex.wakeUps and
 * agentTower.chat.codex.detachedEndNotices, each on until it is turned off.
 *
 * onDidChangeSettings(vscode, fn) calls fn when any of these may have changed: one of the settings, the token mode, the
 * workspace being trusted, or the installed extensions. The conversation host keeps the values of the window's latest configure, which the
 * window sends again then (src/agent-host/remote.js).
 */
const brand = require('../brand');
const tokenMode = require('../../../src/token-mode');
const newSettings = require('./new-settings');

const KEYS = Object.freeze({
  wakeUps: `${brand.prefix}.codex.wakeUps`,
  detachedEndNotices: `${brand.prefix}.codex.detachedEndNotices`,
});
/* Resource registration's switch, which every kind of conversation shares (src/token-mode.js SWITCHES). */
const RESOURCES = `${brand.prefix}.resources`;

/* The follow-up behavior a value of agentTower.chat.codex.followUpQueueMode stands for: 'steer' for 'steer' and
   'interrupt', else 'queue'. */
/* Codex's own VS Code extension. */
const CODEX_EXTENSION = 'openai.chatgpt';
const followUpModeOf = (v) => (v === 'steer' || v === 'interrupt' ? 'steer' : 'queue');

/* Whether feature `id` of the token mode runs now for these pages' Codex conversations. */
function runs(vscode, id) {
  const key = KEYS[id];
  if (tokenMode.switchOf(key)) return tokenMode.effective(vscode, key) !== false;
  const by = tokenMode.onIn(tokenMode.modeNow(vscode), id);
  if (by !== null) return by;
  try { return vscode.workspace.getConfiguration(brand.prefix).get(key.slice(brand.prefix.length + 1), true) !== false; } catch (_) { return true; }
}

/* Why the wake-ups conversations set are not sent, or '' when they are. */
function wakeUpsOffOf(vscode, trusted) {
  if (!trusted) return 'restricted';
  if (runs(vscode, 'wakeUps')) return '';
  const mode = tokenMode.modeNow(vscode);
  return mode === tokenMode.CUSTOM ? 'switch' : `mode:${tokenMode.labelOf(mode)}`;
}

/* The VS Code windows whose 'interrupt' is being written back as 'steer'. */
const rewriting = new WeakSet();
/* Codex's page writes its follow-up setting's 'interrupt' back as 'steer' once it reads it; the setting is the user's. */
function steerForInterrupt(vscode, c) {
  if (rewriting.has(vscode) || typeof c.update !== 'function') return;
  rewriting.add(vscode);
  const global = vscode.ConfigurationTarget ? vscode.ConfigurationTarget.Global : true;
  Promise.resolve().then(() => c.update('codex.followUpQueueMode', 'steer', global)).catch(() => {}).finally(() => rewriting.delete(vscode));
}

/* The folder of Codex's VS Code extension as `vscode` reports it, or ''. */
function extensionPathOf(vscode) {
  try {
    const x = vscode.extensions && typeof vscode.extensions.getExtension === 'function' ? vscode.extensions.getExtension(CODEX_EXTENSION) : null;
    return x && typeof x.extensionPath === 'string' ? x.extensionPath : '';
  } catch (_) { return ''; }
}

function codexSettings(vscode, { zone } = {}) {
  const c = vscode.workspace.getConfiguration(brand.prefix);
  const trusted = vscode.workspace.isTrusted !== false;
  const byMode = tokenMode.onIn(tokenMode.modeNow(vscode), 'timeZone');
  let timeZone = '';
  try { timeZone = typeof zone === 'function' ? String(zone() || '') : ''; } catch (_) { timeZone = ''; }
  const followUp = c.get('codex.followUpQueueMode');
  if (followUp === 'interrupt') steerForInterrupt(vscode, c);
  const wakeUpsOff = wakeUpsOffOf(vscode, trusted);
  return {
    contextWindow: c.get('codex.contextWindow'),
    skillsListBudget: c.get('codex.skillsListBudget'),
    disabledSkills: c.get('codex.disabledSkills'),
    wakeUps: !wakeUpsOff,
    ...(wakeUpsOff ? { wakeUpsOff } : {}),
    detachedEndNotices: trusted && runs(vscode, 'detachedEndNotices'),
    resources: tokenMode.effective(vscode, RESOURCES) !== false,
    followUpQueueMode: followUpModeOf(followUp),
    reviewDelivery: c.get('codex.reviewDelivery') === 'detached' ? 'detached' : 'inline',
    tellTimeZone: byMode !== null ? byMode : c.get('tellCodexYourTimeZone', true) !== false,
    ...(timeZone ? { timeZone } : {}),
    ...(extensionPathOf(vscode) ? { extensionPath: extensionPathOf(vscode) } : {}),
    ...newSettings.newSettings(vscode, 'codex'),
  };
}

/* The settings codexSettings() reads, under agentTower.chat. */
const OWN = Object.freeze(['codex.contextWindow', 'codex.skillsListBudget', 'codex.disabledSkills', 'codex.reviewDelivery', 'codex.followUpQueueMode',
  'tellCodexYourTimeZone', 'resources']);

/* Whether a configuration change `e` may change what codexSettings() gives. */
function affects(e) {
  if (!e || typeof e.affectsConfiguration !== 'function') return false;
  return OWN.some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`)) || Object.values(KEYS).some((k) => e.affectsConfiguration(k))
    || e.affectsConfiguration(tokenMode.SETTING) || newSettings.affects(e, 'codex');
}

function onDidChangeSettings(vscode, fn) {
  const subs = [vscode.workspace.onDidChangeConfiguration((e) => { if (affects(e)) fn(); })];
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => fn()));
  if (vscode.extensions && typeof vscode.extensions.onDidChange === 'function') subs.push(vscode.extensions.onDidChange(() => fn()));
  return { dispose: () => { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { codexSettings, onDidChangeSettings, affects, followUpModeOf, extensionPathOf, KEYS };
