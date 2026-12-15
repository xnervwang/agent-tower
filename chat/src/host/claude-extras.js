// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what a Claude Code page adds as Claude Code's own panel has it (media/claude-extras.js), from the
 * fields, calls and events the Claude Code engine gives a conversation (src/engines/claude/extras.js):
 *
 *   - the session's changes: the totals go to the page ('claudeChanges') when the page loads and on each
 *     `sessionChanges` event; its +N −M button ('claudeReview') opens them in a multi-file diff, the files as they were
 *     before the conversation first changed them on the left and as they are now on the right, titled
 *     "Changes: <title>". Its title bar's Show Latest Changes (the refreshSessionChanges command) counts them again, and
 *     Review Session Changes opens them for the conversation in front;
 *   - the prompt cache's record ('claudeCache'), from which the page tells how long the cache stays warm;
 *   - the Hooks, Permission rules, Status, Sandbox, Skills, Memory and Plugins dialogs: /hooks, /permissions, /status,
 *     /sandbox, /skills, /memory and /plugin open them, /instructions the Memory dialog at its Instructions page, and
 *     /rewind the page's list of your messages to go back to before one of (Rewind to before…), which needs nothing from
 *     here ('claudeOpenDialog' { kind, page }), and the page asks for what fills them ('claudeDialog' { kind, seq }),
 *     which comes back under the same seq. The plugins come in two answers: the installed ones and the marketplaces
 *     first, then the marketplaces' other plugins, which take Claude Code a while to list;
 *   - the dialogs' changes ('claudeOp' { seq, kind, ... }, answered with 'claudeOpDone' { seq, kind, ok, data, error }):
 *     a plugin installed for a scope, uninstalled with or without its data, turned on or off, listed with the size of one
 *     plugin's data, a marketplace added, removed or refreshed, the programs told to load their plugins again, and this
 *     conversation's program restarted (the engine's installPlugin, uninstallPlugin, setPluginEnabled, listPlugins,
 *     addMarketplace, removeMarketplace, refreshMarketplace, reloadPlugins and the conversation's restartProgram); a
 *     sandbox setting (setSandboxSetting) and a skill's state (setSkillState); a hook added, changed or removed (editHook), a permission
 *     rule added or removed (addPermissionRules, removePermissionRule), a memory switch (setMemorySetting), a memory read,
 *     written or deleted (readMemoryFile, writeMemoryFile, deleteMemoryFile), a memory or a CLAUDE.md shown in the
 *     editor (memoryFileToOpen) and a memory folder in the file manager (memoryFolderToOpen), and the settings file a
 *     hook edit's refusal names opened; and this conversation's MCP servers read again (mcpStatus), which the dialog
 *     does while a plugin's server is connecting. After a CLAUDE.md is opened, the notice that the session reads it when
 *     it starts offers Restart Claude, which saves the memory files opened from the dialog first. The plugin calls name
 *     the conversation, whose program's MCP statuses the lists they read come with. `data` is what the call read back;
 *     `error` is { message, code, failure, detail, result } as the engine gave it;
 *   - what Show MCP Servers writes for a Claude Code conversation (mcpText): its program's MCP servers, worded as the
 *     Status dialog words them;
 *   - auto mode: the engine's autoMode() ('claudeAuto'), sent again whenever it changes; the page's answer to the offer
 *     ('claudeAutoAnswer') and to a Continue / Stop card ('claudeRespondDialog'). Each page that loads tells the engine
 *     that pages draw that card (setUserDialogs), so that the programs started after it put it to the user.
 */
const fs = require('fs');
const path = require('path');
const noticeTime = require('../shared/notice-time');
const page = require('../../media/claude-extras');

const CHANGES_SCHEME = 'agenttowerchat-changes';
const CHANGES_LIST_SCHEME = 'agenttowerchat-changes-list';
/* The changes tabs the refreshSessionChanges command shows on, by their multi-diff source, and those of them whose
   conversation changed files since they opened, on which it is enabled. */
const CHANGES_TABS_KEY = 'agentTower.chat.changesTabs';
const OLD_TABS_KEY = 'agentTower.chat.oldChangesTabs';
const DIALOG_KINDS = Object.freeze(['auto_mode_server_fallback']);
/* The characters of a conversation's title in its changes tab's title. */
const TITLE_MAX = 24;
/* The most text one multi-file diff holds; the files past it are named as not compared. */
const DIFF_BUDGET = 32 * 1024 * 1024;
/* How many opened sets of changes keep their texts; an older tab says it is out of date. */
const KEEP_SETS = 4;
const SKIPPED = Object.freeze({ tooLarge: ' because it’s too large', binary: ' because it isn’t text', unknown: ' because its earlier version wasn’t kept' });
/* The dialogs' commands, in the order of the Customize part of Claude Code's command menu, with its words; `page` is the
   page of the dialog a command opens at (Instructions is the Memory dialog's second). */
const COMMANDS = Object.freeze([
  { name: 'hooks', kind: 'hooks', call: 'hooksInfo', description: 'View and edit hooks', icon: 'symbol-event' },
  { name: 'permissions', kind: 'permissions', call: 'permissionRulesInfo', description: 'View and edit permission rules', icon: 'law' },
  { name: 'status', kind: 'status', call: 'statusInfo', description: 'Show version, account, model, MCP servers, and setup warnings', icon: 'pulse' },
  { name: 'sandbox', kind: 'sandbox', call: 'sandboxInfo', description: "Show the sandbox's mode, exclusions and restrictions", icon: 'shield' },
  { name: 'skills', kind: 'skills', call: 'skillsInfo', description: 'List available skills', icon: 'library' },
  { name: 'memory', kind: 'memory', call: 'memoryInfo', description: 'View and manage what Claude remembers about this project', icon: 'book' },
  { name: 'instructions', kind: 'memory', call: 'memoryInfo', page: 'instructions', description: 'Edit CLAUDE.md files', icon: 'note' },
  { name: 'plugin', kind: 'plugins', call: '', description: 'List installed plugins and marketplaces', icon: 'extensions' },
  { name: 'rewind', kind: 'rewind', call: '', description: 'Go back to before one of your messages', icon: 'discard' },
]);
const MAX_ERROR = 2000;

/* The texts of the changes tabs open now, by their documents' uri; the sets in the order they were opened. */
const docs = new Map();
const sets = [];
let registered = null;
let users = 0;
const instances = new Set();

function acquire(vscode) {
  if (!registered) {
    registered = vscode.workspace.registerTextDocumentContentProvider(CHANGES_SCHEME, {
      provideTextDocumentContent: (uri) => {
        const key = uri.toString();
        return docs.has(key) ? docs.get(key) : 'This tab is out of date. Close it and review the changes again.';
      },
    });
  }
  users++;
}
function release() {
  if (--users > 0 || !registered) return;
  registered.dispose();
  registered = null;
  docs.clear();
  sets.length = 0;
}
function publishTabs(vscode) {
  Promise.resolve(vscode.commands.executeCommand('setContext', CHANGES_TABS_KEY, sets.map((s) => s.source))).catch(() => {});
  Promise.resolve(vscode.commands.executeCommand('setContext', OLD_TABS_KEY, sets.filter((s) => s.stale).map((s) => s.source))).catch(() => {});
}
/* "Changes: <title>", the title cut at TITLE_MAX characters, as Claude Code's panel names the tab. */
function changesTitle(title) {
  const chars = [...String(title || '').replace(/\s+/g, ' ').trim()];
  return chars.length ? `Changes: ${chars.slice(0, TITLE_MAX).join('')}${chars.length > TITLE_MAX ? '…' : ''}` : 'Session changes';
}
/* The information line for the files that could not be compared: "Couldn’t compare a.png because it isn’t text." */
function skippedLine(skipped) {
  if (!skipped.length) return '';
  const [first, ...rest] = skipped;
  const more = rest.length ? ` and ${rest.length} more file${rest.length === 1 ? '' : 's'}` : '';
  const why = !rest.length ? SKIPPED[first.state] || '' : '';
  return `Couldn’t compare ${path.basename(first.path)}${more}${why}.`;
}
const messageOf = (e) => String((e && e.message) || e || 'unknown').slice(0, MAX_ERROR);
/* The most of an error's `result` that goes to the page, as JSON. */
const RESULT_MAX = 20000;
/* A plain object's JSON copy at most `max` long, or undefined. */
const plainOf = (v, max) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  try { const s = JSON.stringify(v); return s.length <= max ? JSON.parse(s) : undefined; } catch (_) { return undefined; }
};
/* An error as the page gets it: its message, its code, a plugin write's `failure`, and a settings edit's `detail` (the
   program's own words) and `result` (a hook edit's refusal, naming the settings file). */
const errorFor = (e) => {
  const failure = plainOf(e && e.failure, RESULT_MAX);
  const result = plainOf(e && e.result, RESULT_MAX);
  return { message: messageOf(e), code: typeof (e && e.code) === 'string' ? e.code : '',
    ...(failure ? { failure } : {}), ...(typeof (e && e.detail) === 'string' && e.detail ? { detail: e.detail.slice(0, MAX_ERROR) } : {}), ...(result ? { result } : {}) };
};
/* The files a hook edit's refusal may open: a settings file of Claude Code's. */
const SETTINGS_FILE = /^settings(\.local)?\.json$/;
/* How long a rule or a memory may be, as the engine takes them. */
const RULE_MAX = 10000;
const MEMORY_MAX = 1024 * 1024;
const SCOPE_NAMES = Object.freeze(['user', 'project', 'local']);
const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');

/*
 * conversation  the page's Claude Code conversation
 * engine()      the Claude Code engine, or null while it has not started
 * post(msg)     posts to the page
 * title()       the conversation's title now
 * active()      whether the page is the editor in front (Review Session Changes picks it)
 * Returns { pageCommands(), runs(name), run(name), onEvent(ev), onMessage(msg), review(), dispose() }, or null for a
 * conversation whose engine gives none of this.
 */
function createClaudeExtras({ vscode, conversation, engine = () => null, post, title = () => '', active = () => false, log = () => {} }) {
  const conv = conversation;
  if (!conv || typeof conv.readSessionChanges !== 'function') return null;
  const has = (name) => typeof conv[name] === 'function';
  const read = (name) => { try { return has(name) ? conv[name]() : null; } catch (_) { return null; } };
  const say = (m) => { try { post(m); } catch (_) { /* the page has gone */ } };
  const eng = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  let disposed = false;
  let lastAuto = '';
  let opened = 0;

  acquire(vscode);
  const self = {};
  instances.add(self);

  const totals = (t) => ({ count: t && Number(t.count) > 0 ? Number(t.count) : t && Array.isArray(t.files) ? t.files.length : 0,
    added: (t && Number(t.added)) || 0, removed: (t && Number(t.removed)) || 0 });
  const modeNow = () => {
    const o = (Array.isArray(read('options')) ? read('options') : []).find((x) => x && x.id === 'mode');
    return o ? String(o.value || '') : '';
  };
  function postAuto(force) {
    const auto = read('autoMode');
    const key = JSON.stringify([auto, modeNow()]);
    if (!force && key === lastAuto) return;
    lastAuto = key;
    say({ type: 'claudeAuto', auto: auto && typeof auto === 'object' ? auto : null, mode: modeNow() });
  }
  function tellDialogs() {
    const e = eng();
    if (e && typeof e.setUserDialogs === 'function') Promise.resolve().then(() => e.setUserDialogs(DIALOG_KINDS.slice())).catch((err) => log(`the dialog kinds could not be given to Claude Code: ${messageOf(err)}`));
  }

  function ready() {
    say({ type: 'claudeChanges', ...totals(read('sessionChanges')) });
    say({ type: 'claudeCache', record: read('promptCache'), opened: true });
    postAuto(true);
    tellDialogs();
  }

  /* Opens the session's changes in a multi-file diff, replacing the tab `replaces` (a set of an earlier opening). */
  async function review(replaces) {
    let sum;
    try { sum = await conv.readSessionChanges(); } catch (e) { say({ type: 'note', text: `The session's changes could not be read: ${messageOf(e)}` }); return 'failed'; }
    const files = (sum && Array.isArray(sum.files) ? sum.files : []).filter((f) => f && typeof f.path === 'string' && f.path);
    say({ type: 'claudeChanges', ...totals({ count: files.length, added: sum && sum.added, removed: sum && sum.removed }) });
    if (!files.length) {
      Promise.resolve(noticeTime.info(vscode, 'No changes to show for this session.')).catch(() => {});
      return 'empty';
    }
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const uris = [];
    const resources = [];
    const skipped = files.filter((f) => SKIPPED[f.state]);
    let budget = DIFF_BUDGET;
    for (const f of files.filter((x) => !SKIPPED[x.state])) {
      let t = null;
      try { t = await conv.sessionChangeText(f.path); } catch (_) { t = null; }
      const before = t && typeof t.before === 'string' ? t.before : null;
      const now = t && typeof t.now === 'string' ? t.now : null;
      const size = (before ? before.length : 0) + (now ? now.length : 0);
      if (!t || (before == null && now == null) || size > budget) { skipped.push({ ...f, state: size > budget ? 'tooLarge' : f.state }); continue; }
      budget -= size;
      /* Both sides keep the file's own path, which the diff names it by and takes its language from; the opening and
         the side go in the query, as Claude Code's panel writes them. */
      const side = (which, text) => {
        const uri = vscode.Uri.from({ scheme: CHANGES_SCHEME, path: vscode.Uri.file(f.path).path, query: `${id}/${which}` });
        docs.set(uri.toString(), text);
        uris.push(uri.toString());
        return uri;
      };
      resources.push({ originalUri: before != null ? side('before', before) : undefined, modifiedUri: now != null ? side('now', now) : undefined });
    }
    if (resources.length) {
      const source = vscode.Uri.from({ scheme: CHANGES_LIST_SCHEME, path: `/${id}` });
      sets.push({ id, source: source.toString(), uris, owner: self });
      while (sets.length > KEEP_SETS) for (const u of sets.shift().uris) docs.delete(u);
      publishTabs(vscode);
      opened++;
      await vscode.commands.executeCommand('_workbench.openMultiDiffEditor', { multiDiffSourceUri: source, title: changesTitle(title()), resources });
      if (replaces) closeTabsOf(replaces);
    }
    const line = skippedLine(skipped);
    if (line) Promise.resolve(noticeTime.info(vscode, line)).catch(() => {});
    return resources.length ? (skipped.length ? 'partial' : 'opened') : 'empty';
  }
  /* Closes the tabs of an earlier set of changes, once its replacement is open. */
  function closeTabsOf(set) {
    const groups = vscode.window && vscode.window.tabGroups ? vscode.window.tabGroups : null;
    if (!groups) return;
    const mine = (u) => u && u.scheme === CHANGES_SCHEME && String(u.query || '').startsWith(`${set.id}/`);
    const tabs = groups.all.flatMap((g) => g.tabs).filter((t) => {
      const diffs = t.input && Array.isArray(t.input.textDiffs) ? t.input.textDiffs : null;
      return diffs && diffs.some((d) => mine(d.original) || mine(d.modified));
    });
    if (tabs.length) Promise.resolve(groups.close(tabs, true)).catch(() => {});
  }

  /* What fills dialog `kind` ('status', 'sandbox', 'skills', 'plugins', 'hooks', 'permissions' or 'memory'), sent to the
     page under `seq`. */
  async function fill(kind, seq, again = false) {
    const answer = (fields) => { if (!disposed) say({ type: 'claudeDialog', kind, seq, ...(again ? { again: true } : {}), ...fields }); };
    if (kind === 'plugins') {
      const e = eng();
      if (!e || typeof e.listPlugins !== 'function') { answer({ state: 'ready', data: null, error: 'Claude Code has not started yet.' }); return; }
      const ask = (available) => e.listPlugins({ cwd: conv.cwd || '', channel: channelNow(), available, ...(available ? {} : { conversation: conv.id }) });
      let first;
      try { first = await ask(false); } catch (err) { answer({ state: 'ready', data: null, error: messageOf(err) }); return; }
      answer({ state: 'ready', data: first, more: !(first && first.error) });
      if (first && first.error) return;
      try {
        const all = await ask(true);
        answer({ state: 'more', data: { available: all && Array.isArray(all.available) ? all.available : [], ...(all && all.error ? { error: String(all.error).slice(0, MAX_ERROR) } : {}) } });
      } catch (err) { answer({ state: 'more', data: { available: [], error: messageOf(err) } }); }
      return;
    }
    const c = COMMANDS.find((x) => x.kind === kind);
    if (!c || !has(c.call)) { answer({ state: 'ready', data: null, error: 'Claude Code does not give this here.' }); return; }
    try {
      const data = await conv[c.call]();
      answer({ state: 'ready', data: data && typeof data === 'object' ? data : null, ...(data && data.error ? { error: String(data.error).slice(0, MAX_ERROR) } : !data ? { error: 'Claude Code gave nothing.' } : {}) });
    } catch (err) { answer({ state: 'ready', data: null, error: messageOf(err) }); }
  }
  /* One change of a dialog's, `kind` with the page's `m`: resolves to what it read back. */
  async function change(kind, m) {
    const e = eng();
    /* The conversation goes with each plugin call, so that the list read back has its program's MCP servers' statuses. */
    const where = { cwd: conv.cwd || '', channel: channelNow(), conversation: conv.id };
    const id = str(m.id);
    const scope = SCOPE_NAMES.includes(m.scope) ? m.scope : undefined;
    const need = (name) => { if (!e || typeof e[name] !== 'function') throw Object.assign(new Error('Claude Code has not started yet.'), { code: 'unavailable' }); return e; };
    const own = (name) => { if (!has(name)) throw Object.assign(new Error('Claude Code does not give this here.'), { code: 'unavailable' }); };
    switch (kind) {
      case 'pluginInstall': return need('installPlugin').installPlugin({ id, scope: scope || 'user', ...where });
      case 'pluginUninstall': return need('uninstallPlugin').uninstallPlugin({ id, scope, keepData: m.keepData === true, ...where });
      case 'pluginEnable': return need('setPluginEnabled').setPluginEnabled({ id, enabled: m.enabled === true, ...(scope ? { scope } : {}), ...where });
      case 'pluginList': return need('listPlugins').listPlugins({ ...where, ...(id ? { dataSizeOf: id } : {}) });
      case 'pluginReload': return need('reloadPlugins').reloadPlugins();
      case 'marketAdd': return need('addMarketplace').addMarketplace({ source: str(m.source, 2000), ...where });
      case 'marketRemove': return need('removeMarketplace').removeMarketplace({ name: str(m.name, 200), ...where });
      case 'marketRefresh': return need('refreshMarketplace').refreshMarketplace({ name: str(m.name, 200), ...where });
      case 'mcpStatus': {
        /* The servers alone (mcpStatus), which does not start the program; an engine without it gives them with Status. */
        const r = has('mcpStatus') ? await conv.mcpStatus() : (own('statusInfo'), await conv.statusInfo());
        if (!r || r.error || !Array.isArray(r.mcpServers)) throw Object.assign(new Error(String((r && r.error) || 'Claude Code gave nothing.')), { code: 'unavailable' });
        return { mcpServers: r.mcpServers };
      }
      case 'restart': own('restartProgram'); return conv.restartProgram();
      case 'sandbox': own('setSandboxSetting'); return conv.setSandboxSetting(m.edit && typeof m.edit === 'object' ? m.edit : {});
      case 'skill': own('setSkillState'); return conv.setSkillState(str(m.name), str(m.state, 40));
      case 'hookEdit': own('editHook'); return conv.editHook(m.edit && typeof m.edit === 'object' ? m.edit : {});
      case 'ruleAdd': own('addPermissionRules');
        return conv.addPermissionRules((Array.isArray(m.rules) ? m.rules : []).slice(0, 100).map((r) => str(r, RULE_MAX)), str(m.behavior, 10), str(m.destination, 40));
      case 'ruleRemove': own('removePermissionRule'); return conv.removePermissionRule(str(m.rule, RULE_MAX), str(m.behavior, 10), str(m.source, 40));
      case 'memorySetting': own('setMemorySetting'); return conv.setMemorySetting(str(m.setting, 40), m.enabled === true);
      case 'memoryRead': own('readMemoryFile'); return conv.readMemoryFile(rowOf(m.row));
      case 'memoryWrite': {
        own('writeMemoryFile');
        const row = rowOf(m.row);
        const r = await conv.writeMemoryFile(row, str(m.content, MEMORY_MAX + 1), m.version);
        if (isIndex(row)) restartNotice('its memory index', 'Restart Claude');
        return r;
      }
      case 'memoryDelete': own('deleteMemoryFile'); return conv.deleteMemoryFile(rowOf(m.row), m.version);
      case 'memoryOpen': {
        /* A memory of the list: read first, which checks it is one the dialog lists, then shown in the editor. */
        own('readMemoryFile');
        const row = rowOf(m.row);
        await conv.readMemoryFile(row);
        await openMemory(row.path);
        if (isIndex(row)) restartNotice('its memory index', 'After editing, restart Claude');
        return { path: row.path };
      }
      case 'instructionsOpen': {
        own('memoryFileToOpen');
        const r = await conv.memoryFileToOpen(rowOf(m.row));
        await openMemory(r.path);
        restartNotice('instruction files', 'After editing, restart Claude');
        return r;
      }
      case 'memoryFolderOpen': {
        own('memoryFolderToOpen');
        const r = await conv.memoryFolderToOpen(rowOf(m.row));
        if (r && r.path && !r.missing) {
          try { await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(r.path)); } catch (_) { throw new Error(`Couldn’t show ${r.path} in a file manager on this machine.`); }
        }
        return r;
      }
      case 'settingsFileOpen': {
        const file = str(m.file, 4096);
        if (!path.isAbsolute(file) || !SETTINGS_FILE.test(path.basename(file))) throw Object.assign(new Error('Not a settings file.'), { code: 'invalid' });
        await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
        return true;
      }
      default: throw Object.assign(new Error('Not a change this dialog makes.'), { code: 'invalid' });
    }
  }
  const CHANGES = Object.freeze(['pluginInstall', 'pluginUninstall', 'pluginEnable', 'pluginList', 'pluginReload', 'marketAdd', 'marketRemove', 'marketRefresh', 'mcpStatus',
    'restart', 'sandbox', 'skill', 'hookEdit', 'ruleAdd', 'ruleRemove', 'memorySetting', 'memoryRead', 'memoryWrite', 'memoryDelete', 'memoryOpen',
    'instructionsOpen', 'memoryFolderOpen', 'settingsFileOpen']);
  /* A row of the Memory dialog as the page sends it back: a copy of its plain fields. */
  const rowOf = (row) => plainOf(row, RESULT_MAX) || {};
  /* The memory files this conversation opened in the editor, by path, with the file each was (as Claude Code's panel
     keeps them): the ones Restart Claude saves first. */
  const openedMemory = new Map();
  /* A file as the panel tells one from another: a plain file of one link, by its device and inode. */
  const identityOf = (p) => { try { const s = fs.lstatSync(p); return s.isFile() && s.nlink === 1 ? `${s.dev}:${s.ino}` : ''; } catch (_) { return ''; } };
  async function openMemory(p) {
    if (typeof p !== 'string' || !path.isAbsolute(p)) throw Object.assign(new Error(`${p} is not an absolute memory file path`), { code: 'invalid' });
    const id = identityOf(p);
    if (id) openedMemory.set(p, id);
    await vscode.window.showTextDocument(vscode.Uri.file(p), { preview: false });
  }
  /* Saves the opened memory files the editor has changes of; one that is another file now is not saved, and says so. */
  async function saveOpened() {
    const kept = [];
    const dropped = [];
    for (const [p, id] of openedMemory) {
      if (identityOf(p) === id) kept.push(p);
      else { openedMemory.delete(p); dropped.push(p); }
    }
    const docs = (vscode.workspace && Array.isArray(vscode.workspace.textDocuments) ? vscode.workspace.textDocuments : [])
      .filter((d) => d && d.isDirty && d.uri && d.uri.scheme === 'file');
    const changed = [];
    for (const d of docs) {
      if (kept.includes(d.uri.fsPath)) { if (!(await d.save())) throw new Error(`${d.uri.fsPath} could not be saved`); }
      else if (dropped.includes(d.uri.fsPath)) changed.push(d.uri.fsPath);
    }
    if (changed.length) throw new Error(`${changed.join(', ')} changed on disk after it was opened and was not saved`);
  }
  /* The memory index, which the session reads when it starts, as the other memories are not. */
  const isIndex = (row) => row.name === 'MEMORY.md';
  /* As Claude Code's panel does after an instruction file or the memory index is opened, and after the index is saved:
     says the session reads it when it starts, and on Restart Claude saves the opened memory files and restarts the
     program. */
  function restartNotice(what, lead) {
    Promise.resolve(noticeTime.info(vscode, `Claude reads ${what} when a session starts. ${lead} to apply changes to the current session.`, 'Restart Claude'))
      .then(async (pick) => {
        if (pick !== 'Restart Claude' || disposed) return;
        try { await saveOpened(); } catch (e) { say({ type: 'note', text: `${messageOf(e)}, so Claude restarted with the file as last saved.` }); }
        try { if (has('restartProgram')) await conv.restartProgram(); } catch (e) { say({ type: 'note', text: `Couldn’t restart Claude: ${messageOf(e)}` }); }
      }, () => {});
  }
  const channelNow = () => {
    const o = (Array.isArray(read('options')) ? read('options') : []).find((x) => x && x.id === 'channel');
    return o ? String(o.value || '') : '';
  };
  const shown = () => COMMANDS.filter((c) => !c.call || has(c.call));

  Object.assign(self, {
    owns: (set) => set.owner === self,
    active,
    /* The slash commands this part adds to the page's own: Claude Code's are commands of its terminal. */
    pageCommands: () => shown().map((c) => ({ name: c.name, description: c.description, icon: c.icon, over: true })),
    runs: (name) => shown().some((c) => c.name === name),
    run(name) {
      const c = shown().find((x) => x.name === name);
      if (!c) return undefined;
      say({ type: 'claudeOpenDialog', kind: c.kind, ...(c.page ? { page: c.page } : {}) });
      return true;
    },
    onEvent(ev) {
      if (!ev || typeof ev.type !== 'string' || disposed) return;
      if (ev.type === 'sessionChanges') {
        say({ type: 'claudeChanges', ...totals(ev) });
        const mine = sets.filter((x) => x.owner === self && !x.stale);
        for (const x of mine) x.stale = true;
        if (mine.length) publishTabs(vscode);
      }
      else if (ev.type === 'promptCache') {
        const { type, ...record } = ev;
        say({ type: 'claudeCache', record });
      }
      if (ev.type === 'options' || ev.type === 'turnEnd' || ev.type === 'turnStart' || ev.type === 'usage') postAuto(false);
    },
    /* True for a message of this part's, which it takes. */
    onMessage(msg) {
      if (!msg || typeof msg.type !== 'string' || disposed) return false;
      if (msg.type === 'claudeReady') { ready(); return true; }
      if (msg.type === 'claudeReview') { review().catch((e) => log(`opening the session's changes failed: ${messageOf(e)}`)); return true; }
      if (msg.type === 'claudeDialog') {
        const kind = String(msg.kind || '');
        if (['status', 'sandbox', 'skills', 'plugins', 'hooks', 'permissions', 'memory'].includes(kind)) fill(kind, Number(msg.seq) || 0, msg.again === true);
        return true;
      }
      if (msg.type === 'claudeAutoAnswer') {
        const choice = ['accept', 'decline', 'later'].includes(msg.choice) ? msg.choice : '';
        if (!choice || !has('answerAutoDefault')) return true;
        Promise.resolve().then(() => conv.answerAutoDefault(choice)).catch((e) => say({ type: 'note', text: `Auto mode could not be set as the default: ${messageOf(e)}` }))
          .then(() => { lastAuto = JSON.stringify([read('autoMode'), modeNow()]); say({ type: 'claudeAuto', auto: read('autoMode'), mode: modeNow(), answered: true }); });
        return true;
      }
      if (msg.type === 'claudeOp') {
        const kind = CHANGES.includes(msg.kind) ? msg.kind : '';
        const seq = Number(msg.seq) || 0;
        const done = (fields) => { if (!disposed) say({ type: 'claudeOpDone', seq, kind, ...fields }); };
        Promise.resolve().then(() => change(kind, msg)).then((data) => done({ ok: true, data: data === undefined ? null : data }),
          (err) => { log(`a Claude Code dialog's ${kind || 'change'} failed: ${messageOf(err)}`); done({ ok: false, error: errorFor(err) }); });
        return true;
      }
      if (msg.type === 'claudeRespondDialog') {
        const id = typeof msg.requestId === 'string' ? msg.requestId.slice(0, 200) : '';
        const choice = typeof msg.choice === 'string' ? msg.choice.slice(0, 40) : '';
        if (id && choice && has('respondDialog')) Promise.resolve().then(() => conv.respondDialog(id, choice)).catch((e) => log(`answering a dialog failed: ${messageOf(e)}`));
        return true;
      }
      return false;
    },
    review,
    opened: () => opened,
    dispose() {
      if (disposed) return;
      disposed = true;
      instances.delete(self);
      for (let i = sets.length - 1; i >= 0; i--) if (sets[i].owner === self) { for (const u of sets[i].uris) docs.delete(u); sets.splice(i, 1); }
      publishTabs(vscode);
      release();
    },
  });
  return self;
}

/* Show Latest Changes on a changes tab (its multi-diff source `uri`): the changes of the conversation that opened it,
   counted again, in its place. False when no open page opened it. */
function refreshTab(uri) {
  const key = uri ? String(uri) : '';
  const set = sets.find((s) => s.source === key);
  const owner = set && [...instances].find((x) => x.owns(set));
  if (!owner) return false;
  owner.review(set).catch(() => {});
  return true;
}
/* Review Session Changes: the changes of the Claude Code conversation in front, else of the one open alone. */
function reviewActive(vscode) {
  const list = [...instances];
  const pick = list.find((x) => { try { return x.active(); } catch (_) { return false; } }) || (list.length === 1 ? list[0] : null);
  if (!pick) {
    Promise.resolve(noticeTime.info(vscode, 'No open Claude Code session to review. Open one first.')).catch(() => {});
    return false;
  }
  pick.review().catch(() => {});
  return true;
}

/*
 * Tells the Claude Code engine, when the window starts, which dialog kinds its pages draw (setUserDialogs), so that the
 * programs started after it put auto mode's Continue / Stop to the user. The engine may not be there yet, or run in a
 * conversation host that has not said which calls it takes: then it is tried again every `retryMs`, `tries` times.
 * Returns { dispose() }.
 */
function announceDialogs({ engine, log = () => {}, retryMs = 2000, tries = 30 }) {
  let timer = null;
  let disposed = false;
  const attempt = (left) => {
    if (disposed) return;
    let e = null;
    try { e = engine(); } catch (_) { e = null; }
    if (e && typeof e.setUserDialogs === 'function') {
      Promise.resolve().then(() => e.setUserDialogs(DIALOG_KINDS.slice())).catch((err) => log(`the dialog kinds could not be given to Claude Code: ${messageOf(err)}`));
      return;
    }
    if (left <= 0) return;
    timer = setTimeout(() => attempt(left - 1), retryMs);
    if (timer.unref) timer.unref();
  };
  attempt(tries);
  return { dispose() { disposed = true; clearTimeout(timer); } };
}

/* What Show MCP Servers writes for conversation `conv` titled `title`: its program's MCP servers with their states, as the
   page's Status dialog words them (statusSections). mcpStatus does not start the program; when it gives none, statusInfo
   reads them as /status does, starting the program if it is not running. */
async function mcpText(conv, { title = '', now = Date.now() } = {}) {
  const head = `Claude Code MCP servers${title ? ` (${title})` : ''}, ${new Date(now).toLocaleString()}`;
  const has = (name) => !!conv && typeof conv[name] === 'function';
  if (!has('mcpStatus') && !has('statusInfo')) return `${head}\n\nClaude Code has not started in this window.`;
  const read = async (name) => { try { return await conv[name](); } catch (e) { return { error: String((e && e.message) || e) }; } };
  let r = has('mcpStatus') ? await read('mcpStatus') : null;
  const servers = (x) => (x && !x.error && Array.isArray(x.mcpServers) ? x.mcpServers : null);
  if ((!servers(r) || !servers(r).length) && has('statusInfo')) r = await read('statusInfo');
  if (!servers(r)) return `Claude Code could not list its MCP servers: ${String((r && r.error) || 'Claude Code gave nothing.')}`;
  const section = page.statusSections({ mcpServers: servers(r) }).find((x) => x.title === 'MCP servers');
  const rows = section ? section.rows.map((x) => `  ${x.label}  ${x.value}`) : [];
  return [head, '', ...(rows.length ? rows : ['  (none)']), '', 'Add a server with `claude mcp add` in a terminal, or in the project\'s .mcp.json.'].join('\n');
}

module.exports = { createClaudeExtras, mcpText, announceDialogs, refreshTab, reviewActive, changesTitle, skippedLine, CHANGES_SCHEME, CHANGES_LIST_SCHEME, CHANGES_TABS_KEY, OLD_TABS_KEY, DIALOG_KINDS, COMMANDS };
