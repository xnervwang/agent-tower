// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the token mode that only Agent Tower has; src/token-mode.js is the part every extension shares.
 *
 * An earlier install is told from a first one by whether globalState holds anything at start: every earlier version
 * wrote agentTower.hadDependents once an extension using it was installed, and agentTower.oldSettingsAdopted in its first
 * trusted window. So create() must run before src/host.js first looks for dependents, which writes the first of those.
 */
const tokenMode = require('./token-mode');
const { claimAsk } = require('./request-limit');
const { SELF, SELF_NAME, KNOWN, nameList } = require('./dependents');
const noticeTime = require('./notice-time');
const switchRecord = require('./switch-record');

/* 'new' from a first install until the notice is shown, then 'asked'; 'migrated' once an earlier install's settings
   have been looked at. */
const START_KEY = 'agentTower.tokenModeStart';
/* What an earlier version can have written, looked for one by one when the memento cannot list its keys. */
const EARLIER_KEYS = ['agentTower.hadDependents', 'agentTower.oldSettingsAdopted', 'agentTower.toldAlone', 'agentTower.timeZone',
  'agentTower.webviewLimitAsked', 'agentTower.updateOffered'];
const COMMAND = 'agentTower.chooseTokenMode';
/* The handbook chapter on what each mode adds, which the first-install notice's Learn More opens. */
const TOKEN_COSTS = 'https://github.com/xnervwang/vscode-agent-tower/blob/main/docs/token-costs.md';
const MORE = 'Learn More';
/* One button for the list rather than one per mode: a notification shortens five buttons until none can be read. */
const CHOOSE = 'Choose a Mode...';
const ASK_HEAD = 'Some features add text to the agent\'s context and use tokens.';
const askText = (names) => {
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || SELF_NAME;
  return `${ASK_HEAD} Choose which ${list} features run. You can change this later from the token mode entry in the status bar.`;
};
/* Beside the Conversations entry, which has 100. */
const PRIORITY = 99;

/* The name to show for an extension: SELF_NAME for this one, its marketplace name when it is in KNOWN, else the
   displayName from its manifest (`seen` holds the dependents found installed), else its id. */
const nameOf = (id, seen = []) => (id === SELF ? SELF_NAME
  : (KNOWN.find((k) => k.id === id) || seen.find((d) => d.id === id) || {}).name || id);

/* The four items of the status bar's list. The tick for the mode in effect goes in the description: an icon before the
   name would push the name to the right of the line under it. */
function pickItems(now) {
  return tokenMode.MODES.map((m) => ({ label: m.label, description: [m.note, m.id === now ? '$(check) current' : ''].filter(Boolean).join(' · '),
    detail: m.detail, mode: m.id }));
}

/* The Settings editor's search for the feature settings of the extensions in `installed` (ids), or of all of them. */
function settingsQuery(installed = []) {
  const keys = tokenMode.SWITCHES.filter((s) => !installed.length || installed.includes(s.extension)).map((s) => s.key);
  return `@id:${keys.join(',')}`;
}

/* Notes the work plan plugin adds whenever it is loaded. They have no setting of their own, and the plugin is loaded in
   every mode but Interface. */
const PLUGIN_NOTES = Object.freeze(['image note', 'supervisor note']);
/* Skill search ends the hover's list. At auto it is on only where an agent cuts its skill list, so it is
   marked (auto). */
const SKILL_SEARCH_NAME = 'skill search';
const skillSearchItem = (value) => (value === 'auto' ? `${SKILL_SEARCH_NAME} (auto)` : SKILL_SEARCH_NAME);

/* Agent Tower's chat pages have a time-zone setting for each agent. Where they differ, each is named with its agent,
   so the hover does not list Agent Tower both as adding the note and as leaving it out. */
const CHAT_AGENT_OF = Object.freeze({ 'agentTower.chat.tellOpenCodeYourTimeZone': 'OpenCode', 'agentTower.chat.tellClaudeYourTimeZone': 'Claude Code',
  'agentTower.chat.tellCodexYourTimeZone': 'Codex' });

/*
 * What runs in `mode`, as [on, off] lists of feature names, for the extensions in `installed` (ids), or for all of them
 * when that is empty. In Custom, a feature that is on in one extension and off in another is in both lists, with the
 * names; `seen` is what src/host.js's dependents() gives, for the names of extensions not in KNOWN.
 */
function features(mode, value, installed = [], seen = []) {
  const switches = tokenMode.SWITCHES.filter((s) => !installed.length || installed.includes(s.extension));
  const on = [], off = [];
  for (const f of tokenMode.FEATURES) {
    const mine = switches.filter((s) => s.feature === f.id);
    if (!mine.length) continue;
    const by = tokenMode.onIn(mode, f.id);
    const yes = mine.filter((s) => (by === null ? value(s) : by));
    const no = mine.filter((s) => !yes.includes(s));
    const split = (s) => yes.some((x) => x.extension === s.extension) && no.some((x) => x.extension === s.extension);
    const label = (s) => {
      const name = nameOf(s.extension, seen);
      return split(s) && CHAT_AGENT_OF[s.key] ? `${name} for ${CHAT_AGENT_OF[s.key]}` : name;
    };
    const named = (list) => `${f.name} (${[...new Set(list.map(label))].join(', ')})`;
    if (!no.length) on.push(f.name);
    else if (!yes.length) off.push(f.name);
    else { on.push(named(yes)); off.push(named(no)); }
  }
  (tokenMode.unloadsPlugin(mode) ? off : on).push(...PLUGIN_NOTES);
  return [on, off];
}

/*
 * The agents the chat pages run, and whether their conversations get the features above, all of which the work plan
 * plugin adds. A Plus extension that depends on this one installs the plugin for its own agent. The chat pages install
 * it for OpenCode always. An agent whose part the machine's switch record (src/switch-record.js) no longer gives to its
 * Plus extension gets it from the Agent Tower that moved the part: the chat pages, for claude and for codex alike
 * (chat/src/host/claude-work-plan.js, codex-work-plan.js). `whileLegacy` is what holds while the part is legacy and
 * the Plus extension is not installed: true, the chat pages install it all the same; null, it cannot be told, since
 * Claude Code can still be loading the plugin Claude Code Plus registered until the chat pages take its part over;
 * false, nothing installs it.
 */
const AGENTS = Object.freeze([
  { name: 'OpenCode', extension: 'xnervwang.opencode-agent-plus', part: 'opencode', whileLegacy: true },
  { name: 'Claude Code', extension: 'xnervwang.claude-code-plus', part: 'claude', whileLegacy: null },
  { name: 'Codex', extension: 'xnervwang.codex-plus', part: 'codex', whileLegacy: false },
].map((a) => Object.freeze(a)));

/* The names of the agents in AGENTS whose conversations get none of the features: `users` holds the ids of the
   extensions the mode is for, `stateOf(part)` gives the switch record's state of a part. */
function agentsLeftOut(users, stateOf) {
  return AGENTS.filter((a) => a.whileLegacy === false && !users.includes(a.extension) && stateOf(a.part) === 'legacy')
    .map((a) => a.name);
}

/* The features the work plan plugin adds; wake-ups and the notices when a detached command stops come from the Codex
   engine of the chat pages (src/engines/codex/wakeup.js, background.js). */
const PLUGIN_FEATURES = Object.freeze(['workPlan', 'timeZone', 'conversationBrief']);
const CODEX_PLUS = 'xnervwang.codex-plus';

/*
 * Show Status's line for the Codex conversations of the chat pages, by whose work plan plugin Codex has. The switch
 * record's codex part `state` says whose: legacy leaves it to Codex Plus, whose own settings then decide what the plugin
 * adds, and nobody's when Codex Plus is not installed here (`codexPlus` false); any other state gives it to Agent Tower,
 * whose chat settings decide it as the plugin's config.json is written (chat/src/host/codex-work-plan.js KEYS,
 * src/engines/codex/plugin.js settingsValues). The engine sends wake-ups set through Agent Tower's plugin only, and the
 * notices when a detached command stops whoever has the plugin, as chat/src/host/codex-settings.js decides.
 */
function codexLine(vscode, { state, codexPlus }) {
  const mode = tokenMode.modeNow(vscode);
  const said = (id, on) => `${tokenMode.featureOf(id).name} ${on ? 'on' : 'off'}`;
  const engine = require('../chat/src/host/codex-settings').codexSettings(vscode);
  const notices = said('detachedEndNotices', engine.detachedEndNotices === true);
  const head = 'Token mode in Codex conversations: ';
  if (state !== 'legacy') {
    const keys = require('../chat/src/host/codex-work-plan').KEYS;
    const own = (key) => { const i = key.indexOf('.'); try { return vscode.workspace.getConfiguration(key.slice(0, i)).get(key.slice(i + 1), true); } catch (_) { return true; } };
    const runs = (id) => { const by = tokenMode.onIn(mode, id); return by !== null ? by : own(keys[id]) !== false; };
    return `${head}their work plan plugin is Agent Tower's (the switch record's codex part is ${state}); `
      + [...PLUGIN_FEATURES.map((id) => said(id, runs(id))), said('wakeUps', engine.wakeUps === true), notices].join(', ');
  }
  if (codexPlus) {
    const switches = PLUGIN_FEATURES.map((id) => tokenMode.SWITCHES.find((s) => s.extension === CODEX_PLUS && s.feature === id)).filter(Boolean);
    return `${head}their work plan plugin is Codex Plus's (the switch record's codex part is legacy), whose settings give `
      + `${switches.map((s) => said(s.feature, tokenMode.effective(vscode, s.key) !== false)).join(', ')}; `
      + `${said('wakeUps', false)}, as Agent Tower sends only those set through its own plugin; ${notices}`;
  }
  return `${head}no work plan plugin, as the switch record's codex part leaves it to Codex Plus, which is not installed here; ${notices}`;
}

/* The status bar entry's hover. `without` names the agents whose conversations Agent Tower's work plan plugin is not
   in. The line says only that: a Plus extension installed in another editor, or disabled in this window, can still have
   its agent load its own plugin, and what the chat pages' engine sends without the plugin, such as Codex's notices when
   a detached command stops, still comes. */
function tipLines(mode, on, off, without = []) {
  return [
    `Token mode: ${tokenMode.labelOf(mode)}`,
    `Adds to the agent's context: ${on.length ? on.join(', ') : 'nothing'}`,
    ...(off.length ? [`Left out: ${off.join(', ')}`] : []),
    ...(without.length ? [`Agent Tower's work plan plugin is not in ${nameList(without)} conversations.`] : []),
    'What the extensions show in VS Code costs no tokens.',
    'Click to choose another mode.',
  ];
}

/*
 * `host` is what src/host.js passes: vscode, context, say, trusted() and dependents(). `opts.home` is the shared folder
 * where one of several windows starting together claims the notice. `opts.chat` is set when Agent Tower's own chat pages
 * run: they use the mode as a dependent does, so Agent Tower is then one of the extensions the mode is for.
 * `opts.switchHome`, for tests, is the folder of the switch record (src/switch-record.js's homeDir by default).
 */
function create(host, opts = {}) {
  const { vscode, context, say } = host;
  const memento = context.globalState;
  const cfg = () => vscode.workspace.getConfiguration(tokenMode.SECTION);
  const inspect = (key) => {
    const i = key.indexOf('.');
    try { return vscode.workspace.getConfiguration(key.slice(0, i)).inspect(key.slice(i + 1)) || {}; } catch (_) { return {}; }
  };
  const subs = [];
  let closed = false;

  /* ── First install or earlier one ── */
  let start = memento ? memento.get(START_KEY) : 'asked';
  if (!start) {
    const kept = typeof memento.keys === 'function' ? memento.keys() : EARLIER_KEYS.filter((k) => memento.get(k) !== undefined);
    start = kept.some((k) => k !== START_KEY) ? 'earlier' : 'new';
    if (start === 'new') Promise.resolve(memento.update(START_KEY, 'new')).catch(() => {});
    say(start === 'new' ? 'token mode: a first install, so a mode is asked for once'
      : 'token mode: installed before, so the earlier settings are looked at once and nothing is asked');
  }

  /*
   * An earlier install's feature settings were the only way to turn a feature off, and All features, the default,
   * would override them. If any of them is set away from its default, the mode becomes Custom, unless a mode was
   * already chosen. Only user settings count: every one of these is an application setting, which VS Code reads from
   * there alone.
   */
  let migrating = null;
  const seen = () => (typeof host.dependents === 'function' ? host.dependents() : []);
  /* The extensions the mode is for, by id: the dependents, then Agent Tower itself while its chat pages run. */
  const users = () => { const ids = seen().map((d) => d.id); return opts.chat ? [...ids, SELF] : ids; };
  /* Custom chosen by hand opens the Settings editor on the settings it hands each feature to. */
  const openSwitches = () => Promise.resolve(vscode.commands.executeCommand('workbench.action.openSettings', settingsQuery(users())))
    .catch((e) => say(`token mode: opening the settings: ${(e && e.message) || e}`));
  const migrate = () => {
    if (migrating || start !== 'earlier' || closed || !host.trusted()) return migrating;
    migrating = (async () => {
      const set = tokenMode.SWITCHES.filter((s) => { const v = inspect(s.key).globalValue; return v !== undefined && v !== s.default; });
      if (set.length && inspect(tokenMode.SETTING).globalValue === undefined) {
        await cfg().update(tokenMode.NAME, tokenMode.CUSTOM, vscode.ConfigurationTarget.Global);
        say(`token mode: set to Custom, since ${set.map((s) => s.key).join(', ')} ${set.length === 1 ? 'was' : 'were'} changed before`);
      }
      await memento.update(START_KEY, 'migrated');
      start = 'migrated';
    })().catch((e) => { say(`token mode: looking at the earlier settings: ${(e && e.message) || e}`); migrating = null; });
    return migrating;
  };
  migrate();
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => migrate()));

  /* The first-install notice, shown once. When several windows start together, only the one that creates this client's
     marker file in the shared folder asks. */
  const ask = async () => {
    if (closed || start !== 'new' || !memento || memento.get(START_KEY) !== 'new' || !host.trusted()) return '';
    if (!users().length) return '';
    const mine = claimAsk(`token-mode:${(vscode.env && vscode.env.machineId) || ''}`, opts.home);
    start = 'asked';
    await memento.update(START_KEY, 'asked');
    if (!mine) { say('token mode: another window of this client is asking for the mode'); return ''; }
    const pick = await noticeTime.info(vscode, askText(users().map((id) => nameOf(id, seen()))), CHOOSE, MORE);
    const mode = pick === CHOOSE ? await pickMode() : '';
    if (mode) await cfg().update(tokenMode.NAME, mode, vscode.ConfigurationTarget.Global);
    if (mode === tokenMode.CUSTOM) await openSwitches();
    else if (pick === MORE) await vscode.env.openExternal(vscode.Uri.parse(TOKEN_COSTS));
    say(`token mode: the first-install notice was ${mode ? `answered with ${tokenMode.labelOf(mode)}`
      : pick === MORE ? 'answered with Learn More' : pick === CHOOSE ? 'answered with the list, which was closed' : 'closed'}`);
    return mode || pick || '';
  };

  /* ── The status bar entry ── */
  const value = (s) => tokenMode.effective(vscode, s.key);
  const describe = () => {
    const mode = tokenMode.modeNow(vscode);
    const [on, off] = features(mode, value, users(), seen());
    const search = tokenMode.skillSearchValue(vscode);
    (search === 'off' ? off : on).push(skillSearchItem(search));
    /* Said only while the chat pages run, which can hold a conversation with any of the agents, and only when the
       mode adds something. */
    const without = opts.chat && on.length ? agentsLeftOut(users(), (part) => switchRecord.read(part, { home: opts.switchHome })) : [];
    return { mode, on, off, without };
  };
  const item = vscode.window.createStatusBarItem('agentTower.tokenMode', vscode.StatusBarAlignment.Right, PRIORITY);
  item.name = 'Agent Tower Token Mode';
  item.command = COMMAND;
  let shown = false;
  const paint = () => {
    if (closed) return;
    if (!shown) { item.hide(); return; }
    const { mode, on, off, without } = describe();
    item.text = `$(dashboard) ${(tokenMode.modeById(mode) || {}).short}`;
    item.tooltip = tipLines(mode, on, off, without).join('\n');
    item.show();
  };
  const watched = [tokenMode.SETTING, tokenMode.SKILL_SEARCH, ...tokenMode.SWITCHES.map((s) => s.key)];
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (watched.some((k) => e.affectsConfiguration(k))) paint(); }));
  /* The agents left out are read from the switch record, which another window or the take-over command can move. */
  if (opts.chat) subs.push(switchRecord.watch(() => paint(), { home: opts.switchHome }));

  /* The list of modes, the current one selected. Resolves to the mode picked, or '' when the list was closed. */
  const pickMode = async () => {
    const now = tokenMode.modeNow(vscode);
    const items = pickItems(now);
    const qp = vscode.window.createQuickPick();
    qp.title = 'Token mode';
    /* The extensions the mode is for by name, all known ones when there are none; three names no longer fit the box. */
    const names = users().length ? users().map((id) => nameOf(id, seen())) : KNOWN.map((k) => k.name);
    qp.placeholder = names.length < 3 ? `What ${nameList(names)} may add to the agent's context` : 'What each extension may add to the agent\'s context';
    qp.matchOnDetail = true;
    qp.items = items;
    qp.activeItems = items.filter((i) => i.mode === now);
    const picked = await new Promise((resolve) => {
      qp.onDidAccept(() => { resolve(qp.selectedItems[0] || qp.activeItems[0]); qp.hide(); });
      qp.onDidHide(() => resolve(undefined));
      qp.show();
    });
    qp.dispose();
    return picked ? picked.mode : '';
  };

  /* The list behind the entry. Resolves to the mode chosen, or '' when the list was closed or the same one picked.
     Picking Custom, even when it is the mode already, opens the feature settings. */
  const choose = async () => {
    const now = tokenMode.modeNow(vscode);
    const mode = await pickMode();
    if (!mode) return '';
    if (mode !== now) {
      await cfg().update(tokenMode.NAME, mode, vscode.ConfigurationTarget.Global);
      say(`token mode: ${tokenMode.labelOf(mode)}, chosen from the status bar`);
    }
    if (mode === tokenMode.CUSTOM) await openSwitches();
    return mode === now && mode !== tokenMode.CUSTOM ? '' : mode;
  };

  /* While the chat pages run, a second line says what reaches their Codex conversations, which the first one, the
     extensions' switches together, does not tell. */
  const statusLines = () => {
    const { mode, on, without } = describe();
    const first = `Token mode: ${tokenMode.labelOf(mode)} (agentTower.tokenMode); adds to the agent's context: ${on.join(', ') || 'nothing'}`;
    if (!opts.chat) return [first];
    let codex = '';
    try {
      codex = codexLine(vscode, { state: switchRecord.read('codex', { home: opts.switchHome }), codexPlus: users().includes(CODEX_PLUS) });
    } catch (e) { codex = `Token mode in Codex conversations: not worked out: ${(e && e.message) || e}`; }
    const others = without.filter((name) => name !== 'Codex');
    return [first + (others.length ? `; Agent Tower's work plan plugin is not in ${nameList(others)} conversations` : ''), codex];
  };

  return {
    ask, choose, migrate, paint, statusLines,
    /* Shown while something uses this extension, as the views are. */
    setActive(on) { shown = !!on; paint(); },
    get start() { return start; },
    item,
    dispose() { closed = true; for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } try { item.dispose(); } catch (_) { /* gone */ } },
  };
}

module.exports = { create, pickItems, settingsQuery, features, tipLines, codexLine, AGENTS, agentsLeftOut, START_KEY, EARLIER_KEYS, COMMAND, TOKEN_COSTS, MORE, CHOOSE, ASK_HEAD, askText, PRIORITY };
