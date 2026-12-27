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
 *
 * The Codex extension it replaces named its settings codexPlus.*, and before that codexExtras.* (CODEX_PREFIXES, the
 * first found winning), and those carried over are in CODEX_TAKEN, the same way; the older prefix also had the two of
 * OLD_ONLY, with the same effect as the Claude ones. A page setting both extensions had goes to the one setting the chat
 * pages share, and is carried from the Claude one when both were set. codexPlus.deleteArchivedAfterDays is carried as
 * codexDeleteDays() says. Not carried: codexPlus.contextMeter, which off showed Codex's own meter where the chat pages'
 * setting shows none; and the main switch, loadRestoredTabs and
 * manageCodexUpdates, which Agent Tower has no setting for. Nor those of the older prefix that the newer one dropped:
 * the ones of its own session list (sessionList, sessionsInWorkspaceOnly, hideBackgroundSessions,
 * recentClosedSessions), which covered Codex's conversations alone where Agent Tower's list holds every agent's;
 * openButtonTarget, later tabBarButton there, whose counterpart here also governs what is not Codex's; and
 * newConversationGroup, waitingInStatusBar, sendAnswers, patchCodex, installWorkPlanPlugin and codexHome, which Agent
 * Tower has no setting of the same effect for. Once skillsListBudget and disabledSkills are carried over, the Codex engine
 * writes them into config.toml, where that extension left the same values, and keeps them as its own
 * (src/engines/codex/skill-settings.js), so that putting them back from here takes them out again.
 *
 * OpenCode Agent Plus named its settings opencodeAgentPlus.*. All of them but two are carried to the Agent Tower
 * setting of the same name under agentTower.chat (OPENCODE_TAKEN); the two left out are loadRestoredTabs, which Agent
 * Tower has no setting for, and its model. A page setting more than one of the three had is carried from the first of
 * Claude Code Plus, Codex Plus and OpenCode Agent Plus that set it: with OpenCode Agent Plus last, a user whose other
 * settings were carried before its own were looked for ends with the same values as one who starts now. Its model, the
 * one its new conversations started with, becomes the OpenCode model picked last, the first of the OpenCode pages'
 * Recent models, which only new OpenCode conversations take (OPENCODE_MODEL, src/host/models.js KEPT_KEY). It does not
 * go to agentTower.chat.openCodeNewConversationModel, which stays as the user set it. The model is carried at most once
 * (recorded in KEPT under that key), only if it is an OpenCode model, and only while Agent Tower has none for new
 * OpenCode conversations (none was picked, and no model is set for them).
 *
 * The core settings of Agent Plus, which the other three depend on, were agentPlus.*. Each goes to the Agent Tower
 * setting of the same name under agentTower (AGENTPLUS_TAKEN), ahead of the others: two of them also exist under the
 * older Claude Code Plus prefixes (OLD_ONLY), and Agent Plus holds the newer value.
 *
 * Where the extensions set one shared setting to different values, the first one's is taken, and `tell` says once which
 * settings those were, whose value was taken and what the others had.
 *
 * Values the old extensions' window settings have in this workspace's settings (a folder's .vscode/settings.json or the
 * .code-workspace file) are carried too, once per workspace (recorded in KEPT_HERE, in the workspace state). Each goes
 * into the same file under its Agent Tower name, when that Agent Tower setting is also a window setting and this
 * workspace has not set it. Before the first such write the file is copied into
 * ~/.agent-tower-migration/workspace-settings-<time>/, as the migration keeps everything it changes, and `tell` names
 * the file and the copy. The old keys stay in the file. A folder's own value in a multi-root workspace is not carried.
 *
 * Agent Tower's machine settings (the OpenCode path, the permission switch, the environment, the Bedrock profile and
 * Region) are, in a remote window, read from the remote machine's settings and written there, never to or from the local
 * user settings, while the global state is the local one every window shares. So each machine is taken on its own
 * (keptAs: the remote and its host name in the key), and the old value is the remote machine's: inspect()'s
 * globalRemoteValue where VS Code gives it; else its globalValue while OpenCode Agent Plus runs in this extension host
 * and declares the setting for the machine, as VS Code then reads it from the remote settings alone. Otherwise
 * globalValue may be the local machine's, and nothing is carried.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { engineOfModel } = require('../../../src/engines/index');
const { KEPT_KEY: OPENCODE_MODEL_KEY } = require('./models');
const { lastOpenCodeModel, keepOpenCodePick } = require('./recent-models');

const PREFIXES = Object.freeze(['claudeCodePlus.', 'claudeCodeWorkPlan.', 'claudeCodeExtras.']);
const OLD_ONLY = Object.freeze({ conversations: 'agentTower.conversationsView', webviewRequestLimit: 'agentTower.webviewRequestLimit' });
const CODEX_PREFIXES = Object.freeze(['codexPlus.', 'codexExtras.']);
const CODEX_PREFIX = CODEX_PREFIXES[0];
const SELF = 'xnervwang.agent-tower';
const KEPT = 'agentTower.chat.plusSettingsTaken';
const KEPT_HERE = 'agentTower.chat.plusSettingsTakenHere';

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
  reopenDroppedTabs: 'agentTower.chat.reopenDroppedTabs',
  rememberModelPerConversation: 'agentTower.chat.rememberModelPerConversation',
  rememberEffortPerConversation: 'agentTower.chat.rememberEffortPerConversation',
  sessionPinsMarginDays: 'agentTower.sessions.claudeCleanupMarginDays',
  workPlan: 'agentTower.chat.workPlan',
  conversationBrief: 'agentTower.chat.conversationBrief',
  tellClaudeYourTimeZone: 'agentTower.chat.tellClaudeYourTimeZone',
  detachedEndNotices: 'agentTower.chat.claude.detachedEndNotices',
});

/* Agent Tower's setting for each of the replaced Codex extension's, by the name after its prefix. */
const CODEX_TAKEN = Object.freeze({
  contextWindow: 'agentTower.chat.codex.contextWindow',
  skillsListBudget: 'agentTower.chat.codex.skillsListBudget',
  disabledSkills: 'agentTower.chat.codex.disabledSkills',
  wakeUps: 'agentTower.chat.codex.wakeUps',
  detachedEndNotices: 'agentTower.chat.codex.detachedEndNotices',
  tellCodexYourTimeZone: 'agentTower.chat.tellCodexYourTimeZone',
  workPlan: 'agentTower.chat.workPlan',
  conversationBrief: 'agentTower.chat.conversationBrief',
  workPlanOfferMinTurns: 'agentTower.chat.workPlanOfferMinTurns',
  workPlanOfferMinToolCalls: 'agentTower.chat.workPlanOfferMinToolCalls',
  workPlanQuietWhenReplyMatches: 'agentTower.chat.workPlanQuietWhenReplyMatches',
  reopenDroppedTabs: 'agentTower.chat.reopenDroppedTabs',
  replyImages: 'agentTower.chat.replyImages',
  timestamps: 'agentTower.chat.timestamps',
  replyDuration: 'agentTower.chat.replyDuration',
  turnFigures: 'agentTower.chat.turnFigures',
  conversationNavigation: 'agentTower.chat.conversationNavigation',
  userMessageColor: 'agentTower.chat.userMessageColor',
  userMessageEdge: 'agentTower.chat.userMessageEdge',
  foldedMessageLines: 'agentTower.chat.foldedMessageLines',
  supervisorBadgeLanguage: 'agentTower.chat.supervisorBadgeLanguage',
  lowContextOutline: 'agentTower.chat.lowContextOutline',
  conversationLinks: 'agentTower.chat.conversationLinks',
  planBar: 'agentTower.chat.planBar',
  chime: 'agentTower.chat.chime',
  chimeButton: 'agentTower.chat.chimeButton',
  infoButton: 'agentTower.chat.infoButton',
});

const OPENCODE_PREFIX = 'opencodeAgentPlus.';
const OPENCODE_ID = 'xnervwang.opencode-agent-plus';

/* Agent Tower's setting for each of OpenCode Agent Plus's, by the name after its prefix. */
const OPENCODE_TAKEN = Object.freeze(Object.fromEntries(['openCodeModels', 'autosave', 'attachOpenFile', 'attachSelection',
  'useCtrlEnterToSend', 'showFixActions', 'opencode.path', 'opencode.askPermissions', 'opencode.environment', 'todoList', 'bedrock.profile',
  'bedrock.region', 'workPlan', 'planBar', 'conversationLinks', 'supervisorBadgeLanguage', 'foldedMessageLines', 'focusView', 'pinPrompt',
  'conversationBrief', 'tellOpenCodeYourTimeZone'].map((name) => [name, `agentTower.chat.${name}`])));

/* The name of OpenCode Agent Plus's model setting, without the prefix; its value goes to OPENCODE_MODEL_KEY in the
   global state. */
const OPENCODE_MODEL = 'model';

const AGENTPLUS_PREFIX = 'agentPlus.';

/* Agent Plus's settings, named without the prefix, each carried to the setting of the same name under agentTower. Its
   limit of messages between two conversations counted them in a row, which Agent Tower does not, so it stays behind. */
const AGENTPLUS_TAKEN = Object.freeze(Object.fromEntries(['tokenMode', 'skillSearch', 'workPlanView', 'conversationsView', 'notifications.enabled',
  'notifications.finished', 'notifications.waiting', 'webviewRequestLimit', 'sessions.archiveAfterDays', 'sessions.deleteArchived',
  'sessions.deleteAfterDays', 'sessions.recentlyClosed', 'sessions.hideBackground', 'temporaryConversations.deleteAfterMinutes']
  .map((name) => [name, `agentTower.${name}`])));

const LABELS = Object.freeze({ claudeCodePlus: 'Claude Code Plus', claudeCodeWorkPlan: 'Claude Code Plus', claudeCodeExtras: 'Claude Code Plus',
  codexPlus: 'Codex Plus', codexExtras: 'Codex Plus', opencodeAgentPlus: 'OpenCode Agent Plus', agentPlus: 'Agent Plus' });
const labelOf = (key) => LABELS[String(key).split('.')[0]] || String(key).split('.')[0];

const MACHINE = new Set(['machine', 'machine-overridable']);
/* The scopes of a setting a workspace can hold. */
const WINDOWED = new Set(['', 'window', 'resource', 'language-overridable']);

/*
 * codexPlus.deleteArchivedAfterDays, the days after which that extension deleted Codex's archived conversations, 0 for
 * never, as { to, value } for the setting it becomes, or { to, why } when it is not carried. Agent Tower's settings
 * govern every agent's archived conversations, so it is carried only where it keeps them longer than they would be kept
 * otherwise: 0 turns agentTower.sessions.deleteArchived off, and more days than agentTower.sessions.deleteAfterDays's
 * default become that setting, at most its maximum. Fewer days are not carried, nor that extension's default of 30 days
 * the user did not set.
 */
const CODEX_DELETE_DAYS = 'deleteArchivedAfterDays';
function codexDeleteDays(v, props) {
  const schema = props['agentTower.sessions.deleteAfterDays'] || {};
  const def = Number(schema.default) || 90, max = Number(schema.maximum) || 3650;
  if (v === 0) return { to: 'agentTower.sessions.deleteArchived', value: false };
  if (!Number.isInteger(v) || v < 0) return { to: 'agentTower.sessions.deleteAfterDays', why: 'that is not a number of days' };
  if (v <= def) return { to: 'agentTower.sessions.deleteAfterDays', why: `Agent Tower keeps archived conversations of every agent ${def} days` };
  return { to: 'agentTower.sessions.deleteAfterDays', value: Math.min(v, max) };
}

/* Whether `v` fits the setting `schema` (a property of package.json): its type, its values, its range, and for a list
   or a map the type of each item or value. */
function fits(v, schema) {
  if (!schema) return false;
  const types = [].concat(schema.type || []);
  const typeOk = types.some((t) => (t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v)
    : t === 'array' ? Array.isArray(v) : t === 'object' ? !!v && typeof v === 'object' && !Array.isArray(v) : typeof v === t));
  if (!typeOk) return false;
  if (Array.isArray(schema.enum) && !schema.enum.includes(v)) return false;
  if (typeof v === 'number' && ((typeof schema.minimum === 'number' && v < schema.minimum) || (typeof schema.maximum === 'number' && v > schema.maximum))) return false;
  if (Array.isArray(v) && schema.items && schema.items.type && !v.every((x) => fits(x, schema.items))) return false;
  const each = schema.additionalProperties;
  if (v && typeof v === 'object' && !Array.isArray(v) && each && typeof each === 'object' && each.type && !Object.values(v).every((x) => fits(x, each))) return false;
  return true;
}

/* The properties of the settings of the extension `id` running in this extension host, from its package.json. */
function propsOf(vscode, id = SELF) {
  try {
    const ext = vscode.extensions && vscode.extensions.getExtension(id);
    const conf = ext && ext.packageJSON && ext.packageJSON.contributes ? ext.packageJSON.contributes.configuration : null;
    return Object.assign({}, ...[].concat(conf || []).map((c) => (c && c.properties) || {}));
  } catch (_) { return {}; }
}

/* The file VS Code writes a workspace setting to: the saved .code-workspace file, else the first folder's
   .vscode/settings.json; '' for none, as with no folder or an untitled workspace. */
function workspaceSettingsFile(vscode) {
  const ws = vscode.workspace.workspaceFile;
  if (ws) return ws.scheme === 'file' ? ws.fsPath : '';
  const f = (vscode.workspace.workspaceFolders || [])[0];
  return f && f.uri && f.uri.scheme === 'file' ? path.join(f.uri.fsPath, '.vscode', 'settings.json') : '';
}

/* Copies `file` into a new folder under `home`/.agent-tower-migration, keeping the file's full path inside it, and
   returns the copy's path; '' when the file does not exist. Throws when the copy cannot be made. */
function backUp(file, home) {
  if (!fs.existsSync(file)) return '';
  const base = path.join(home, '.agent-tower-migration', `workspace-settings-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  const to = path.join(base, path.resolve(file).replace(/^([A-Za-z]):/, '$1'));
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  fs.copyFileSync(file, to);
  return to;
}

/**
 * Carries the settings over. `state` is the extension's global state (get, update) and `workspaceState` the
 * workspace's; without it no workspace value is carried. `tell(text)` shows a notice. Resolves to what it set, as
 * [[from, to, value]]: `to` is an Agent Tower setting, or OPENCODE_MODEL_KEY in the global state for OpenCode Agent
 * Plus's model, and an entry set in the workspace's settings has a fourth item, { workspace: true }. Never rejects.
 */
async function takePlusSettings({ vscode, state, workspaceState = null, log = () => {}, tell = () => {}, props = propsOf(vscode), host = os.hostname(),
  home = os.homedir() }) {
  const done = [];
  try {
    const conf = vscode.workspace.getConfiguration();
    const kept = new Set(Array.isArray(state.get(KEPT)) ? state.get(KEPT).filter((k) => typeof k === 'string') : []);
    const before = kept.size;
    const remote = String((vscode.env && vscode.env.remoteName) || '');
    const onMachine = (to) => !!remote && MACHINE.has(String((props[to] || {}).scope || ''));
    const keptAs = (to) => (onMachine(to) ? `${to}@${remote}:${host}` : to);
    const userValue = (key, to, ext) => {
      const i = conf.inspect(key);
      if (!i || !onMachine(to)) return i ? i.globalValue : undefined;
      if ('globalRemoteValue' in i) return i.globalRemoteValue;
      if (ext && MACHINE.has(String((propsOf(vscode, ext)[key] || {}).scope || ''))) return i.globalValue;
      if (i.globalValue !== undefined) log(`not carried over: ${key}, as VS Code does not tell here whether it is set on this machine`);
      return undefined;
    };
    const all = [...Object.entries(AGENTPLUS_TAKEN).map(([name, to]) => [name, to, [AGENTPLUS_PREFIX]]),
      ...Object.entries(TAKEN).map(([name, to]) => [name, to, PREFIXES]), ...Object.entries(OLD_ONLY).map(([name, to]) => [name, to, PREFIXES.slice(1)]),
      ...Object.entries(CODEX_TAKEN).map(([name, to]) => [name, to, CODEX_PREFIXES]),
      ...Object.entries(OLD_ONLY).map(([name, to]) => [name, to, CODEX_PREFIXES.slice(1)]),
      ...Object.entries(OPENCODE_TAKEN).map(([name, to]) => [name, to, [OPENCODE_PREFIX], OPENCODE_ID])];
    /* For each setting not carried before, the values the extensions had, so the notice can list those that differ. */
    const offered = new Map();
    const keptBefore = new Set(kept);
    for (const [name, to, prefixes, ext] of all) {
      const as = keptAs(to);
      if (keptBefore.has(as)) continue;
      const found = prefixes.map((p) => ({ key: p + name, value: userValue(p + name, to, ext) })).find((o) => o.value !== undefined);
      if (found) { if (!offered.has(to)) offered.set(to, []); offered.get(to).push(found); }
      if (kept.has(as) || !found) continue;
      const now = conf.inspect(to);
      kept.add(as);
      if (now && now.globalValue !== undefined) continue;
      if (!fits(found.value, props[to])) {
        log(`not carried over: ${found.key} is ${JSON.stringify(found.value)}, which ${to} does not take`);
        continue;
      }
      try {
        await conf.update(to, found.value, vscode.ConfigurationTarget.Global);
        done.push([found.key, to, found.value]);
      } catch (e) { kept.delete(as); log(`carrying ${found.key} over to ${to} failed: ${(e && e.message) || e}`); }
    }
    /* OpenCode Agent Plus's model, as the OpenCode model picked last (above). */
    const ocModel = OPENCODE_PREFIX + OPENCODE_MODEL;
    const ocInspect = kept.has(OPENCODE_MODEL_KEY) ? null : conf.inspect(ocModel);
    if (ocInspect && ocInspect.globalValue !== undefined) {
      const v = ocInspect.globalValue;
      const name = typeof v === 'string' ? v.trim() : '';
      const picked = lastOpenCodeModel(state);
      /* The model set for new OpenCode conversations, or one agentTower.chat.model named before it is carried there. */
      const setting = String(conf.get('agentTower.chat.openCodeNewConversationModel') || '').trim();
      const older = String(conf.get('agentTower.chat.model') || '').trim();
      kept.add(OPENCODE_MODEL_KEY);
      if (picked || setting || (older && engineOfModel(older) === 'opencode')) { /* Agent Tower's own stays */ }
      else if (!name || engineOfModel(name) !== 'opencode') log(`not carried over: ${ocModel} is ${JSON.stringify(v)}, which is not an OpenCode model`);
      else {
        try {
          await keepOpenCodePick(state, { model: name });
          done.push([ocModel, OPENCODE_MODEL_KEY, name]);
        } catch (e) { kept.delete(OPENCODE_MODEL_KEY); log(`carrying ${ocModel} over failed: ${(e && e.message) || e}`); }
      }
    }
    const days = CODEX_PREFIXES.map((p) => { const i = conf.inspect(p + CODEX_DELETE_DAYS); return { key: p + CODEX_DELETE_DAYS, value: i ? i.globalValue : undefined }; })
      .find((o) => o.value !== undefined);
    const mapped = days ? codexDeleteDays(days.value, props) : null;
    if (mapped && !kept.has(mapped.to)) {
      kept.add(mapped.to);
      const now = conf.inspect(mapped.to);
      if (now && now.globalValue !== undefined) { /* the user's own value stays */ }
      else if (mapped.why) log(`not carried over: ${days.key} is ${JSON.stringify(days.value)}: ${mapped.why}`);
      else {
        try {
          await conf.update(mapped.to, mapped.value, vscode.ConfigurationTarget.Global);
          done.push([days.key, mapped.to, mapped.value]);
        } catch (e) { kept.delete(mapped.to); log(`carrying ${days.key} over to ${mapped.to} failed: ${(e && e.message) || e}`); }
      }
    }
    if (kept.size !== before) await state.update(KEPT, [...kept].sort());
    if (done.length) log(`carried over from the extensions Agent Tower replaces: ${done.map(([from, to]) => `${from} -> ${to}`).join(', ')}`);
    const differing = [];
    for (const [from, to, value] of done) {
      const others = (offered.get(to) || []).filter((o) => o.key !== from && JSON.stringify(o.value) !== JSON.stringify(value));
      if (others.length) differing.push(`${to} from ${labelOf(from)} (${others.map((o) => `${labelOf(o.key)} had ${JSON.stringify(o.value)}`).join(', ')})`);
    }
    if (differing.length) {
      tell(`The extensions it replaces had different values for ${differing.length === 1 ? 'a setting' : 'some settings'} the chat pages share. It took the value of the first that set ${differing.length === 1 ? 'it' : 'each'}: ${differing.join('; ')}.`);
    }
    if (workspaceState) done.push(...await takeWorkspaceValues({ vscode, conf, workspaceState, all, props, log, tell, home }));
  } catch (e) { log(`carrying the replaced extensions' settings over failed: ${(e && e.message) || e}`); }
  return done;
}

/* Copies this workspace's values of the old extensions' settings into the same settings file (see the top). */
async function takeWorkspaceValues({ vscode, conf, workspaceState, all, props, log, tell, home }) {
  const done = [];
  const file = workspaceSettingsFile(vscode);
  if (!file || !vscode.ConfigurationTarget || vscode.ConfigurationTarget.Workspace === undefined) return done;
  const kept = new Set(Array.isArray(workspaceState.get(KEPT_HERE)) ? workspaceState.get(KEPT_HERE).filter((k) => typeof k === 'string') : []);
  const before = kept.size;
  const wanted = [];
  for (const [name, to, prefixes] of all) {
    if (kept.has(to) || wanted.some((w) => w.to === to) || !WINDOWED.has(String((props[to] || {}).scope || ''))) continue;
    const found = prefixes.map((p) => { const i = conf.inspect(p + name); return { key: p + name, value: i ? i.workspaceValue : undefined }; }).find((o) => o.value !== undefined);
    if (!found) continue;
    kept.add(to);
    const now = conf.inspect(to);
    if (now && now.workspaceValue !== undefined) continue;
    if (!fits(found.value, props[to])) { log(`not carried over in this workspace: ${found.key} is ${JSON.stringify(found.value)}, which ${to} does not take`); continue; }
    wanted.push({ ...found, to });
  }
  let copy = '';
  if (wanted.length) {
    try { copy = backUp(file, home); } catch (e) {
      log(`not carrying this workspace's settings of the extensions Agent Tower replaces over: copying ${file} first failed: ${(e && e.message) || e}`);
      return done;
    }
  }
  for (const w of wanted) {
    try {
      await conf.update(w.to, w.value, vscode.ConfigurationTarget.Workspace);
      done.push([w.key, w.to, w.value, { workspace: true }]);
    } catch (e) { kept.delete(w.to); log(`carrying ${w.key} over to ${w.to} in this workspace failed: ${(e && e.message) || e}`); }
  }
  if (kept.size !== before) await workspaceState.update(KEPT_HERE, [...kept].sort());
  if (done.length) {
    log(`carried over in this workspace's settings (${file}): ${done.map(([from, to]) => `${from} -> ${to}`).join(', ')}`);
    tell(`Agent Tower copied ${done.length === 1 ? 'a setting' : `${done.length} settings`} of the extensions it replaces into this workspace's settings, ${file}: ${done.map(([, to]) => to).join(', ')}. The old settings stay there.${copy ? ` The file as it was is in ${copy}.` : ''}`);
  }
  return done;
}

module.exports = { takePlusSettings, fits, codexDeleteDays, workspaceSettingsFile, backUp, TAKEN, OLD_ONLY, CODEX_TAKEN, OPENCODE_TAKEN, AGENTPLUS_TAKEN, PREFIXES,
  CODEX_PREFIXES, CODEX_PREFIX, OPENCODE_PREFIX, OPENCODE_ID, OPENCODE_MODEL, AGENTPLUS_PREFIX, KEPT, KEPT_HERE };
