// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the token mode that only Agent Tower has; src/token-mode.js is the part every extension shares.
 *
 * An earlier install is told from a first one by whether globalState holds anything at start: every earlier version
 * wrote agentTower.hadDependents once an extension using it was installed. So create() must run before src/host.js first
 * looks for dependents, which writes it.
 */
const tokenMode = require('./token-mode');
const { claimAsk } = require('./request-limit');
const { SELF, SELF_NAME, nameList } = require('./dependents');
const noticeTime = require('./notice-time');

/* 'new' from a first install until a mode is asked for, then 'asked'; 'migrated' once an earlier install's settings
   have been looked at. With the chat pages a mode counts as asked for once it is chosen on their card, or the card is put
   away; without them, once the notice is shown. */
const START_KEY = 'agentTower.tokenModeStart';
/* What an earlier version can have written, looked for one by one when the memento cannot list its keys. */
const EARLIER_KEYS = ['agentTower.hadDependents', 'agentTower.toldAlone', 'agentTower.timeZone',
  'agentTower.webviewLimitAsked', 'agentTower.updateOffered'];
const COMMAND = 'agentTower.chooseTokenMode';
/* The handbook chapter on what each mode adds, which the first-install notice's Learn More opens. */
const TOKEN_COSTS = 'https://github.com/xnervwang/agent-tower/blob/main/docs/token-costs.md';
const MORE = 'Learn More';
/* One button for the list rather than one per mode: a notification shortens five buttons until none can be read. */
const CHOOSE = 'Choose a Mode...';
const ASK_HEAD = 'Some features add text to the agent\'s context and use tokens.';
const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || SELF_NAME);
const askText = (names) => `${ASK_HEAD} Choose which ${listOf(names)} features run. You can change this later from the token mode entry in the status bar.`;
/* The same words on the chat pages' card (chat/media/token-ask.js), its question as the title. */
const ASK_DETAIL = `${ASK_HEAD} You can change this later from the token mode entry in the status bar.`;
const cardWords = (names) => ({ title: `Choose which ${listOf(names)} features run`, detail: ASK_DETAIL });
/* The picks the card's Choose a Mode..., Learn More and Not now send, in that order (chat/src/host/token-ask.js). */
const PICKS = Object.freeze(['choose', 'more', 'later']);
/* Beside the Conversations entry, which has 100. */
const PRIORITY = 99;

/* The name to show for an extension: SELF_NAME for this one, else the displayName from its manifest (`seen` holds the
   dependents found installed), else its id. */
/* The placeholder of the list of modes: it names the extensions the mode is for while that fits. VS Code draws a quick
   pick's placeholder whole or cut off at the box's edge, with no ellipsis; the box is 62% of the window's width, at most
   600 px, and PLACEHOLDER_MAX characters fit in it from a window about 800 px wide. A longer one says "each extension"
   instead. */
const PLACEHOLDER_MAX = 60;
const EACH_PLACEHOLDER = 'What each extension may add to the agent\'s context';
function placeholderOf(names) {
  const named = `What ${nameList(names)} may add to the agent's context`;
  return names.length && names.length < 3 && named.length <= PLACEHOLDER_MAX ? named : EACH_PLACEHOLDER;
}
const nameOf = (id, seen = []) => (id === SELF ? SELF_NAME : (seen.find((d) => d.id === id) || {}).name || id);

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

/* Agent Tower's chat pages have a time-zone setting for each agent, and wake-up and detached-command settings for some.
   Where they differ, each is named with its agent, so the hover does not list Agent Tower both as adding a feature and
   as leaving it out. */
const CHAT_AGENT_OF = Object.freeze({ 'agentTower.chat.tellOpenCodeYourTimeZone': 'OpenCode', 'agentTower.chat.tellClaudeYourTimeZone': 'Claude Code',
  'agentTower.chat.tellCodexYourTimeZone': 'Codex', 'agentTower.chat.tellAntigravityYourTimeZone': 'Antigravity', 'agentTower.chat.codex.wakeUps': 'Codex', 'agentTower.chat.opencode.wakeUps': 'OpenCode',
  'agentTower.chat.codex.detachedEndNotices': 'Codex', 'agentTower.chat.claude.detachedEndNotices': 'Claude Code',
  'agentTower.chat.opencode.detachedEndNotices': 'OpenCode' });

/*
 * What runs in `mode`, as [on, off] lists of feature names, for the extensions in `installed` (ids), or for all of them
 * when that is empty. In Custom, a feature that is on in one extension and off in another is in both lists, with the
 * names; `seen` is what src/host.js's dependents() gives, for the names of the extensions.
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

/* The features the work plan plugin adds; wake-ups and the notices when a detached command stops come from the Codex
   engine of the chat pages (src/engines/codex/wakeup.js, background.js). */
const PLUGIN_FEATURES = Object.freeze(['workPlan', 'timeZone', 'conversationBrief', 'resources']);

/*
 * Show Status's line for the Codex conversations of the chat pages. Their work plan plugin is Agent Tower's, whose chat
 * settings decide what it adds as the plugin's config.json is written (chat/src/host/codex-work-plan.js KEYS,
 * src/engines/codex/plugin.js settingsValues). The engine sends the wake-ups and the notices when a detached command
 * stops as chat/src/host/codex-settings.js decides.
 */
function codexLine(vscode) {
  const mode = tokenMode.modeNow(vscode);
  const said = (id, on) => `${tokenMode.featureOf(id).name} ${on ? 'on' : 'off'}`;
  const engine = require('../chat/src/host/codex-settings').codexSettings(vscode);
  const keys = require('../chat/src/host/codex-work-plan').KEYS;
  const own = (key) => { const i = key.indexOf('.'); try { return vscode.workspace.getConfiguration(key.slice(0, i)).get(key.slice(i + 1), true); } catch (_) { return true; } };
  const runs = (id) => { const by = tokenMode.onIn(mode, id); return by !== null ? by : own(keys[id]) !== false; };
  return 'Token mode in Codex conversations: their work plan plugin is Agent Tower\'s; '
    + [...PLUGIN_FEATURES.map((id) => said(id, runs(id))), said('wakeUps', engine.wakeUps === true),
      said('detachedEndNotices', engine.detachedEndNotices === true)].join(', ');
}

/* The status bar entry's hover. */
function tipLines(mode, on, off) {
  return [
    `Token mode: ${tokenMode.labelOf(mode)}`,
    `Adds to the agent's context: ${on.length ? on.join(', ') : 'nothing'}`,
    ...(off.length ? [`Left out: ${off.join(', ')}`] : []),
    'Text shown only in VS Code costs no tokens.',
    'Click to choose another mode.',
  ];
}

/*
 * `host` is what src/host.js passes: vscode, context, say, trusted() and dependents(). `opts.home` is the shared folder
 * where one of several windows starting together claims the notice. `opts.chat` is set when Agent Tower's own chat pages
 * run: they use the mode as a dependent does, which makes Agent Tower one of the extensions it is for, and they ask for
 * it on their pages in place of the notice (pageAsk below).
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

  /* The first-install notice, shown once and only when the chat pages are not running. When several windows start
     together, only the one that creates this client's marker file in the shared folder asks. The marker names this
     extension too: other extensions that share the folder ask for their own setting under the same machine id. */
  const ask = async () => {
    if (opts.chat || closed || start !== 'new' || !memento || memento.get(START_KEY) !== 'new' || !host.trusted()) return '';
    if (!users().length) return '';
    /* The user's settings already hold a mode, such as one carried over from Agent Plus's agentPlus.tokenMode
       (chat/src/host/plus-settings.js): it counts as chosen. */
    if (inspect(tokenMode.SETTING).globalValue !== undefined) {
      start = 'asked';
      await memento.update(START_KEY, 'asked');
      say(`token mode: ${tokenMode.SETTING} is set already, so nothing is asked`);
      return '';
    }
    const mine = claimAsk(`token-mode:agent-tower:${(vscode.env && vscode.env.machineId) || ''}`, opts.home);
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
    return { mode, on, off };
  };
  const item = vscode.window.createStatusBarItem('agentTower.tokenMode', vscode.StatusBarAlignment.Right, PRIORITY);
  item.name = 'Agent Tower Token Mode';
  item.command = COMMAND;
  let shown = false;
  const paint = () => {
    if (closed) return;
    if (!shown) { item.hide(); return; }
    const { mode, on, off } = describe();
    /* The mode's short name after what it is the mode of, as VS Code's own Spaces: 4 says it: All alone does not say
       what it governs. */
    item.text = `$(dashboard) Token mode: ${(tokenMode.modeById(mode) || {}).short}`;
    item.tooltip = tipLines(mode, on, off).join('\n');
    item.show();
  };
  const watched = [tokenMode.SETTING, tokenMode.SKILL_SEARCH, ...tokenMode.SWITCHES.map((s) => s.key)];
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (watched.some((k) => e.affectsConfiguration(k))) paint(); }));

  /* The list of modes, the current one selected. Resolves to the mode picked, or '' when the list was closed. */
  const pickMode = async () => {
    const now = tokenMode.modeNow(vscode);
    const items = pickItems(now);
    const qp = vscode.window.createQuickPick();
    qp.title = 'Token mode';
    /* The extensions the mode is for, or this extension alone when there are none. */
    qp.placeholder = placeholderOf(users().length ? users().map((id) => nameOf(id, seen())) : [SELF_NAME]);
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
    /* Picking a mode here, even the one already set, answers a first install's question. */
    if (memento && memento.get(START_KEY) === 'new') await settle('a mode was chosen from the status bar, so nothing is asked');
    if (mode === tokenMode.CUSTOM) await openSwitches();
    return mode === now && mode !== tokenMode.CUSTOM ? '' : mode;
  };

  /*
   * The ask on the chat pages, in place of the notice. Nothing is asked as a window opens, reloads or installs this
   * extension: the first message sent from any chat page of the window puts the ask up (raiseAsk(), from
   * chat/src/host/token-ask.js), as a card over the message box of every chat page of the window, and the message goes
   * without waiting for an answer. Choose a Mode... opens the list of modes; a mode picked there, or Not now, answers
   * it for good, here and in each other window once it checks again (on its next message, or when it takes the focus).
   * Learn More opens the handbook and leaves the card up. A mode set in the user settings meanwhile, from the status
   * bar or by hand, answers it as well. pageAsk() is { title, detail, busy } while it is up, `busy` while its list is
   * open, and null otherwise; onDidChangeAsk(fn) calls fn whenever that may differ.
   */
  let raised = false, picking = false;
  const askers = new Set();
  const asked = () => { for (const fn of [...askers]) { try { fn(); } catch (_) { /* one listener failing leaves the others */ } } };
  const owed = () => !closed && !!memento && memento.get(START_KEY) === 'new' && host.trusted() && users().length > 0;
  const pageAsk = () => (opts.chat && raised && owed() ? { ...cardWords(users().map((id) => nameOf(id, seen()))), busy: picking } : null);
  /* The mode no longer needs asking for: `why` goes to the log, and the card leaves the pages. */
  async function settle(why) {
    const was = raised;
    raised = false;
    start = 'asked';
    if (memento && memento.get(START_KEY) === 'new') await memento.update(START_KEY, 'asked');
    say(`token mode: ${why}`);
    if (was) asked();
  }
  const raiseAsk = () => {
    if (!opts.chat || raised || !owed()) return false;
    /* A mode already in the user settings, such as one carried over from Agent Plus, counts as chosen. */
    if (inspect(tokenMode.SETTING).globalValue !== undefined) {
      settle(`${tokenMode.SETTING} is set already, so nothing is asked`).catch(() => {});
      return false;
    }
    raised = true;
    say('token mode: a chat page sent its first message, so its pages ask for a mode over the message box');
    asked();
    return true;
  };
  /* Resolves to the mode chosen, 'more', 'later', or '' when nothing was answered. */
  const answerAsk = async (pick) => {
    if (!PICKS.includes(pick) || picking || !pageAsk()) return '';
    if (pick === 'more') {
      await vscode.env.openExternal(vscode.Uri.parse(TOKEN_COSTS));
      say('token mode: Learn More, from the ask on the chat pages');
      return 'more';
    }
    if (pick === 'later') { await settle('the ask on the chat pages was put away, so the mode stays as it is'); return 'later'; }
    picking = true;
    asked();
    let mode = '';
    try {
      mode = await pickMode();
      if (mode) await cfg().update(tokenMode.NAME, mode, vscode.ConfigurationTarget.Global);
    } finally { picking = false; }
    if (!mode) { say('token mode: the list from the ask on the chat pages was closed'); asked(); return ''; }
    await settle(`the ask on the chat pages was answered with ${tokenMode.labelOf(mode)}`);
    if (mode === tokenMode.CUSTOM) await openSwitches();
    return mode;
  };
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!raised || picking || !e.affectsConfiguration(tokenMode.SETTING) || inspect(tokenMode.SETTING).globalValue === undefined) return;
    settle('a mode was set in the user settings, which answers the ask on the chat pages').catch(() => {});
  }));
  /* Answered in another window: this window's card goes when it next checks. */
  if (typeof vscode.window.onDidChangeWindowState === 'function') subs.push(vscode.window.onDidChangeWindowState((s) => { if (raised && s && s.focused) asked(); }));

  /* While the chat pages run, one more line says what reaches their Codex conversations, which the first one, the
     extensions' switches together, does not tell. Their Claude Code conversations' line is the Claude engine's own
     (src/engines/claude/index.js statusRows), read from what each Claude Code folder's plugin is given. */
  const statusLines = () => {
    const { mode, on } = describe();
    const first = `Token mode: ${tokenMode.labelOf(mode)} (agentTower.tokenMode); adds to the agent's context: ${on.join(', ') || 'nothing'}`;
    if (!opts.chat) return [first];
    let codex = '';
    try { codex = codexLine(vscode); } catch (e) { codex = `Token mode in Codex conversations: not worked out: ${(e && e.message) || e}`; }
    return [first, codex];
  };

  return {
    ask, choose, migrate, paint, statusLines, pageAsk, raiseAsk, answerAsk,
    onDidChangeAsk(fn) { if (typeof fn !== 'function') return { dispose() {} }; askers.add(fn); return { dispose: () => { askers.delete(fn); } }; },
    /* Shown while something uses this extension, as the views are. */
    setActive(on) { shown = !!on; paint(); },
    get start() { return start; },
    item,
    dispose() { closed = true; askers.clear(); for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } try { item.dispose(); } catch (_) { /* gone */ } },
  };
}

module.exports = { create, placeholderOf, PLACEHOLDER_MAX, pickItems, settingsQuery, features, tipLines, codexLine, START_KEY, EARLIER_KEYS, COMMAND, TOKEN_COSTS, MORE, CHOOSE,
  ASK_HEAD, askText, ASK_DETAIL, cardWords, PICKS, PRIORITY };
