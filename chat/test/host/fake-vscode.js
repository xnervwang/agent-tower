// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Before anything reads the home folder: tests that start the chat pages must not reach the real one. */
require('../../../test/lib/real-home').isolate();
/* A test process whose main thread is stuck in a synchronous call is ended, saying what it is stuck in
   (../hang-guard.js watch). */
const { within, watch, WAIT_MS } = require('../hang-guard');
watch();
/*
 * The parts of the VS Code API that src/host/ touches, enough to run it in Node: events, URIs, tab inputs, a tab model
 * the test drives, commands, settings, secrets, messages, quick picks (also one made with createQuickPick, which the
 * test answers through state.quickPick), webview panels, webview views (control.view(), the providers in state.views)
 * workspace trust (control.grantTrust()), file watchers (control.fileEvent()) and workspace folders
 * (control.setFolders()). A setting is read from state.workspaceConfig when that names it, else from state.config, the
 * user settings: inspect() gives both, and update() with ConfigurationTarget.Workspace writes the first. install() makes
 * require('vscode') return it. With state.strictCommands set, registering a command id that is still registered throws,
 * as VS Code does.
 */
const Module = require('module');
const path = require('path');

class EventEmitter {
  constructor() {
    this.listeners = new Set();
    this.event = (fn) => { this.listeners.add(fn); return { dispose: () => this.listeners.delete(fn) }; };
  }
  fire(e) { for (const fn of [...this.listeners]) fn(e); }
  dispose() { this.listeners.clear(); }
}

class Uri {
  constructor({ scheme = 'file', authority = '', path: p = '', query = '', fragment = '' }) {
    Object.assign(this, { scheme, authority, path: p, query, fragment });
  }
  static from(parts) { return new Uri(parts); }
  static file(p) { return new Uri({ scheme: 'file', path: p }); }
  static joinPath(base, ...parts) { return new Uri({ ...base, path: path.posix.join(base.path, ...parts) }); }
  get fsPath() { return this.path; }
  with(change) { return new Uri({ ...this, ...change }); }
  toString() { return `${this.scheme}:${this.authority ? '//' + this.authority : ''}${this.path}`; }
}

class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }
class ThemeIcon { constructor(id, color) { this.id = id; this.color = color; } }
class ThemeColor { constructor(id) { this.id = id; } }
class TreeItem { constructor(label, state) { this.label = label; this.collapsibleState = state; } }
class RelativePattern { constructor(base, pattern) { this.base = base; this.pattern = pattern; } }

/* A webview panel the test can make active, hide or close. */
function panel({ viewColumn = 1, active = true } = {}) {
  const viewState = new EventEmitter(), disposed = new EventEmitter();
  const p = {
    title: '', viewColumn, active, visible: true, revealed: 0,
    webview: { options: {}, html: '', posted: [], cspSource: 'vscode-resource:', asWebviewUri: (u) => u,
      postMessage: async (m) => { p.webview.posted.push(m); return true; },
      onDidReceiveMessage: (fn) => { p.heard.add(fn); return { dispose: () => p.heard.delete(fn) }; } },
    heard: new Set(),
    /* A message from the page. */
    fromPage(m) { for (const fn of [...p.heard]) fn(m); },
    onDidChangeViewState: viewState.event,
    onDidDispose: disposed.event,
    reveal(col) { p.revealed++; if (col) p.viewColumn = col; },
    setActive(on) { p.active = on; p.visible = p.visible || on; viewState.fire({ webviewPanel: p }); },
    dispose() { disposed.fire(); },
  };
  return p;
}

/* A webview view the test can show, hide or close; its title-bar description is `description`. */
function webviewView() {
  const visibility = new EventEmitter(), disposed = new EventEmitter();
  const v = {
    title: '', description: '', visible: true, shown: 0,
    webview: { options: {}, html: '', posted: [], cspSource: 'vscode-resource:', asWebviewUri: (u) => u,
      postMessage: async (m) => { v.webview.posted.push(m); return true; },
      onDidReceiveMessage: (fn) => { v.heard.add(fn); return { dispose: () => v.heard.delete(fn) }; } },
    heard: new Set(),
    fromPage(m) { for (const fn of [...v.heard]) fn(m); },
    onDidChangeVisibility: visibility.event,
    onDidDispose: disposed.event,
    show() { v.shown++; if (!v.visible) { v.visible = true; visibility.fire(); } },
    setVisible(on) { v.visible = on; visibility.fire(); },
    dispose() { disposed.fire(); },
  };
  return v;
}

function create() {
  const tabsChanged = new EventEmitter();
  const configChanged = new EventEmitter();
  const secretsChanged = new EventEmitter();
  const trustGranted = new EventEmitter();
  const foldersChanged = new EventEmitter();
  const groups =[{ viewColumn: 1, tabs: [], activeTab: null, isActive: true }];
  /* The chat checks drive the engines in this process; the conversation host has checks of its own
     (test/parts/98-agent-host.js). New conversations are OpenCode's, the fake backend's, rather than whichever agent's
     program auto would find on the machine running the checks. */
  const state = { commands: [], handlers: {}, registered: [], said: [], answers: [], config: { 'agentTower.chat.runInBackground': false, 'agentTower.chat.engine': 'opencode' }, workspaceConfig: {}, configWrites: [], secrets: new Map(),
    picks: [], pickAnswer: null, inputs: [], inputAnswer: undefined, extensions: new Map(), context: {}, progress: [],
    editors: {}, views: {}, trees: {}, log: [], closedTabs: [], treeProviders: {}, live: new Map(), unregistered: [], strictCommands: false, saves: 0, watchers: [] };
  /* Records each notification without the time ../src/notice-time.js puts before it; the time goes in `stamp`. */
  const say = (kind) => async (raw, ...rest) => {
    const buttons = rest.filter((b) => typeof b === 'string');
    const m = typeof raw === 'string' ? /^\[([^\]]+)\] /.exec(raw) : null;
    const message = m ? raw.slice(m[0].length) : raw;
    const entry = { kind, message, buttons, stamp: m ? m[1] : '' };
    /* A dialog's options, kept out of the entry's own fields so that checks comparing whole entries are unchanged. */
    const opts = rest.find((b) => b && typeof b === 'object' && !Array.isArray(b));
    Object.defineProperty(entry, 'options', { value: opts || null, enumerable: false });
    state.said.push(entry);
    for (const [match, pick] of state.answers) if (String(message).includes(match)) return pick;
    return undefined;
  };
  const vscode = {
    EventEmitter, Uri, TabInputCustom, TabInputText, TabInputWebview, ThemeIcon, ThemeColor, TreeItem, RelativePattern,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    QuickPickItemKind: { Separator: -1, Default: 0 },
    ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
    ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2 },
    window: {
      state: { focused: true },
      tabGroups: {
        get all() { return groups; },
        get activeTabGroup() { return groups.find((g) => g.isActive) || groups[0]; },
        onDidChangeTabs: tabsChanged.event,
        close: async (tabs) => { state.closedTabs.push(...[].concat(tabs)); return true; },
      },
      createOutputChannel: (name) => ({ name, info: (l) => state.log.push(l), appendLine: (l) => state.log.push(l), clear() {}, show() { state.shownChannel = name; }, dispose() {} }),
      /* VS Code shows a chat tab's page once resolveCustomEditor resolves, which is before its conversation has opened
         (chat/src/host/chat-editor.js resolveShown). The tests take the tab up once it has opened, as before, so the
         provider they are given resolves then too (whenOpened); `raw` is the provider as registered. Either wait that
         has not ended after WAIT_MS fails the call with an error naming it (../hang-guard.js within), without keeping
         the process alive for a caller that does not wait. */
      registerCustomEditorProvider: (viewType, provider, opts) => {
        const tabOf = (doc) => String((doc && doc.uri) || 'a document with no resource');
        const settled = typeof provider.whenOpened === 'function'
          ? Object.assign(Object.create(provider), { resolveCustomEditor: async (doc, panel, token) => {
            const r = await within(provider.resolveCustomEditor(doc, panel, token), WAIT_MS, `resolving the chat tab of ${tabOf(doc)} (resolveCustomEditor)`, { unref: true });
            await within(provider.whenOpened(doc), WAIT_MS, `the opening of the conversation of the chat tab of ${tabOf(doc)} (whenOpened)`, { unref: true });
            return r;
          } })
          : provider;
        state.editors[viewType] = { provider: settled, raw: provider, opts };
        return { dispose() {} };
      },
      registerWebviewViewProvider: (id, provider, opts) => { state.views[id] = { provider, opts }; return { dispose() {} }; },
      createTreeView: (id, opts) => {
        const shown = new EventEmitter();
        const view = { id, opts, message: undefined, onDidChangeVisibility: shown.event, dispose() {} };
        state.trees[id] = view;
        return view;
      },
      registerTreeDataProvider: (id, provider) => {
        const entry = { provider, disposed: false };
        state.treeProviders[id] = entry;
        return { dispose() { entry.disposed = true; } };
      },
      showInformationMessage: say('info'),
      showWarningMessage: say('warning'),
      showErrorMessage: say('error'),
      showQuickPick: async (items, opts) => { const list = await items; state.picks.push({ list, opts }); return state.pickAnswer ? state.pickAnswer(list) : undefined; },
      createQuickPick: () => {
        const accepted = new EventEmitter(), hidden = new EventEmitter();
        const qp = { items: [], selectedItems: [], activeItems: [], shown: false, disposed: false, onDidAccept: accepted.event, onDidHide: hidden.event,
          show() { qp.shown = true; }, hide() { if (qp.shown) { qp.shown = false; hidden.fire(); } }, dispose() { qp.disposed = true; },
          /* The user picks the item `fn` finds, or closes the pick when it finds none. */
          answer(fn) { const it = fn(qp.items); if (it) { qp.selectedItems = [it]; accepted.fire(); } else qp.hide(); } };
        state.quickPick = qp;
        return qp;
      },
      showInputBox: async (opts) => { state.inputs.push(opts); return typeof state.inputAnswer === 'function' ? state.inputAnswer(opts) : state.inputAnswer; },
      withProgress: async (opts, task) => { state.progress.push(opts); return task({ report() {} }, { isCancellationRequested: false }); },
    },
    commands: {
      executeCommand: async (cmd, ...args) => {
        state.commands.push([cmd, ...args]);
        if (cmd === 'setContext') state.context[args[0]] = args[1];
        if (state.handlers[cmd]) return state.handlers[cmd](...args);
        return undefined;
      },
      registerCommand: (id, fn) => {
        if (state.strictCommands && state.live.get(id)) throw new Error(`command '${id}' already exists`);
        state.registered.push(id);
        state.handlers[id] = fn;
        state.live.set(id, (state.live.get(id) || 0) + 1);
        let gone = false;
        return { dispose() {
          if (gone) return;
          gone = true;
          state.live.set(id, state.live.get(id) - 1);
          state.unregistered.push(id);
          if (state.handlers[id] === fn) delete state.handlers[id];
        } };
      },
    },
    extensions: { getExtension: (id) => state.extensions.get(id) },
    workspace: {
      isTrusted: true,
      workspaceFolders: [],
      getConfiguration: (section) => ({
        get: (k, d) => { const full = section ? `${section}.${k}` : k; return full in state.workspaceConfig ? state.workspaceConfig[full] : full in state.config ? state.config[full] : d; },
        inspect: (k) => {
          const full = section ? `${section}.${k}` : k;
          return { key: full, globalValue: state.config[full], workspaceValue: state.workspaceConfig[full] };
        },
        update: async (k, v, target) => {
          const full = section ? `${section}.${k}` : k;
          if (target === 2) state.workspaceConfig[full] = v; else state.config[full] = v;
          state.configWrites.push([full, v, target]);
          configChanged.fire({ affectsConfiguration: (s) => full === s || full.startsWith(s + '.') });
        },
      }),
      onDidChangeConfiguration: configChanged.event,
      onDidGrantWorkspaceTrust: trustGranted.event,
      saveAll: async () => { state.saves++; return true; },
      registerTextDocumentContentProvider: () => ({ dispose() {} }),
      onDidChangeWorkspaceFolders: foldersChanged.event,
      /* Kept in state.watchers; control.fileEvent() fires them. */
      createFileSystemWatcher: (pattern, ignoreCreate = false, ignoreChange = false, ignoreDelete = false) => {
        const heard = { create: new EventEmitter(), change: new EventEmitter(), delete: new EventEmitter() };
        const w = { pattern, ignores: { create: !!ignoreCreate, change: !!ignoreChange, delete: !!ignoreDelete }, disposed: false, heard,
          onDidCreate: heard.create.event, onDidChange: heard.change.event, onDidDelete: heard.delete.event,
          dispose() { w.disposed = true; } };
        state.watchers.push(w);
        return w;
      },
    },
    env: { clipboard: { writeText: async () => {} }, openExternal: async () => true },
  };
  const secrets = {
    get: async (k) => state.secrets.get(k),
    store: async (k, v) => { state.secrets.set(k, v); secretsChanged.fire({ key: k }); },
    delete: async (k) => { state.secrets.delete(k); secretsChanged.fire({ key: k }); },
    onDidChange: secretsChanged.event,
  };
  const control = {
    state,
    groups,
    secrets,
    panel,
    view: webviewView,
    /* Puts these tabs in the one group, `active` the index of the one in front (-1 for none). */
    setTabs(list, active = 0) {
      groups[0].tabs = list.map((t) => ({ label: t.label || '', input: t.input, isActive: false, group: groups[0] }));
      groups[0].activeTab = groups[0].tabs[active] || undefined;
      if (groups[0].activeTab) groups[0].activeTab.isActive = true;
      tabsChanged.fire({ opened: [], closed: [], changed: [] });
    },
    /* Says the tabs changed, after a check changed `groups` itself. */
    tabsChanged() { tabsChanged.fire({ opened: [], closed: [], changed: [] }); },
    /* Takes these tabs out of the group, as if the user closed them. */
    closeTabs(list) {
      const gone = groups[0].tabs.filter((t) => list.includes(t));
      groups[0].tabs = groups[0].tabs.filter((t) => !list.includes(t));
      if (!groups[0].tabs.includes(groups[0].activeTab)) groups[0].activeTab = groups[0].tabs[0];
      tabsChanged.fire({ opened: [], closed: gone, changed: [] });
    },
    /* A chat tab of conversation `sessionId`. Its resource is `uri` when given: the one its page was opened and
       resolved with, as VS Code keeps it on the tab. A tab in front whose resource no page of this extension host was
       resolved with is taken for one left behind by an extension host that stopped, and is closed and opened again a
       moment later (src/host/orphan-tabs.js). */
    chatTab(sessionId, uri = null) {
      return { label: 'chat', input: new TabInputCustom(uri || Uri.from({ scheme: 'agenttowerchat-session', path: `/${sessionId}` }), 'agentTower.chat.chat') };
    },
    fileTab(p) { return { label: path.basename(p), input: new TabInputText(Uri.file(p)) }; },
    /* The user trusts the workspace. */
    grantTrust() {
      vscode.workspace.isTrusted = true;
      trustGranted.fire();
    },
    setConfig(full, v) {
      state.config[full] = v;
      configChanged.fire({ affectsConfiguration: (s) => full === s || full.startsWith(s + '.') });
    },
    /* VS Code's file watcher reports `uri` ('create', 'change' or 'delete') to each watcher not disposed that does not
       ignore that kind; the watchers' globs are not matched. */
    fileEvent(kind, uri) {
      for (const w of [...state.watchers]) if (!w.disposed && !w.ignores[kind]) w.heard[kind].fire(uri);
    },
    /* Makes these paths the workspace folders and says so. */
    setFolders(paths) {
      const was = vscode.workspace.workspaceFolders || [];
      const now = paths.map((p, index) => ({ uri: Uri.file(p), name: path.basename(p), index }));
      vscode.workspace.workspaceFolders = now;
      foldersChanged.fire({ added: now.filter((f) => !was.some((w) => w.uri.fsPath === f.uri.fsPath)), removed: was.filter((w) => !paths.includes(w.uri.fsPath)) });
    },
  };
  return { vscode, control };
}

/* Makes require('vscode') return `vscode` from now on. */
function install(vscode) {
  const orig = Module._load;
  Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : orig.call(this, request, ...rest); };
}

module.exports = { create, install, EventEmitter, Uri };
