// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Resources view in the Conversations panel (agentTowerPanel): what a conversation registered as its own
 * (src/resources.js). That is the conversation of the row selected in the Conversations view beside it, and while no
 * conversation's row is selected there, the one in front, which the Work plan view shows. It is in the panel only while some conversation on
 * this machine has registered something (the context key SHOWN, which the view's `when` in package.json reads): VS Code
 * gives each view of a panel at least 200 pixels, so a third view would take that room from the Conversations and Answer
 * views even with nothing to list, and in a panel too narrow for the three it is cut off at the panel's right edge. The
 * view is read again when the conversation it lists changes, on each pass of the window's tick (a conversation registers
 * from its own process), and at once after this extension takes something out of a registration (resources.js
 * onDidChange): a deletion of a conversation in the session list, Remove Now, Unregister. Each item is named by the last part of its path and
 * described by its kind and size, or `missing`; its hover gives the whole path, when it was registered, its note and the
 * other conversations that hold it too. A folder's size is counted after the item is drawn, up to SIZE_MS or
 * SIZE_ENTRIES entries, and then written "≥".
 *
 * Two buttons on each item. Remove Now (agentTower.resources.removeNow) asks first, naming the other conversations that
 * hold it, removes it as a deletion does (resources.js remove: git worktree remove for a worktree, else the trash), and
 * takes it out of every registration that held it; it is offered only for an item this machine made. Unregister
 * (agentTower.resources.unregister) takes it out of this conversation's registration and leaves it on disk. In
 * Restricted Mode both say so and do nothing.
 */
const path = require('path');
const { sizeLabel, keyOf } = require('./resources');
const noticeTime = require('./notice-time');
const longDialog = require('./long-dialog');

const VIEW_ID = 'agentTower.resources';
const REMOVE_NOW = 'agentTower.resources.removeNow';
const UNREGISTER = 'agentTower.resources.unregister';
const MINE = 'agentTowerResource.mine';
const THEIRS = 'agentTowerResource.other';
const EMPTY = 'No resources registered by the conversation in front.';
const EMPTY_SELECTED = 'No resources registered by the conversation selected in Conversations.';
const NONE = 'No conversation is selected in Conversations or in front.';
const RESTRICTED = 'Agent Tower changes nothing in Restricted Mode.';
const SHOWN = 'agentTower.resourcesShown';

class ResourcesProvider {
  /*
   * `resources` is src/resources.js createResources(); `titleOf(sourceId, sessionId)` a conversation's title, quoted;
   * `hostname()` this machine's name; `workspace()` this window's folders.
   */
  constructor(vscode, { resources, titleOf = (s, id) => `“${id}”`, hostname = () => require('os').hostname(), workspace = () => [] } = {}) {
    this.vscode = vscode;
    this.resources = resources;
    this.titleOf = titleOf;
    this.hostname = hostname;
    this.workspace = workspace;
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
    this.front = { sourceId: '', sessionId: '' };
    this.chosen = { sourceId: '', sessionId: '' };
    /* The conversation the items drawn belong to, which the two buttons act for, and whether it is the selected one. */
    this.listed = { sourceId: '', sessionId: '', selected: false };
    this.items = [];
    this.readOnly = false;
    this.sizes = new Map();
    this.reading = 0;
    this.view = null;
    this.shown = undefined;
  }

  /* The conversation the view lists: the one selected in the Conversations view, or while none is, the one in front. */
  target() { return this.chosen.sessionId ? this.chosen : this.front; }

  /* The conversation in front, and the one selected in the Conversations view (none: empty ids). Each returns whether
     the view is read again, which it is when the conversation it lists changes. */
  setFront(sourceId, sessionId) { return this.set('front', sourceId, sessionId); }
  setChosen(sourceId, sessionId) { return this.set('chosen', sourceId, sessionId); }

  set(which, sourceId, sessionId) {
    const s = String(sourceId || ''), id = String(sessionId || '');
    if (s === this[which].sourceId && id === this[which].sessionId) return false;
    const before = this.target();
    this[which] = { sourceId: s, sessionId: id };
    const now = this.target();
    if (now.sourceId === before.sourceId && now.sessionId === before.sessionId) return false;
    this.sizes = new Map();
    this.refresh();
    return true;
  }

  /* Reads the registration again, then counts the sizes; resolves once the items are drawn. */
  async refresh() {
    const n = ++this.reading;
    const selected = !!this.chosen.sessionId;
    const { sourceId, sessionId } = this.target();
    let items = [], readOnly = false;
    if (sourceId && sessionId) {
      try {
        const [p] = await this.resources.plan([{ sourceId, sessionId }], { workspace: this.workspace() });
        items = p ? p.items : [];
        readOnly = !!(p && p.readOnly);
      } catch (_) { items = []; }
    }
    if (n !== this.reading) return;
    this.listed = { sourceId, sessionId, selected };
    this.items = items;
    this.readOnly = readOnly;
    this.showIn(typeof this.resources.anyRegistered === 'function' ? this.resources.anyRegistered() : true);
    this.paintMessage();
    this.changed.fire();
    await Promise.all(items.filter((it) => !it.missing && !this.sizes.has(it.path)).map((it) => this.resources.sizeOf(it.path).then((s) => {
      if (n !== this.reading) return;
      this.sizes.set(it.path, s);
      this.changed.fire(it);
    }, () => {})));
  }

  /* Puts the view in the panel or takes it out, once each time that changes. */
  showIn(shown) {
    if (shown === this.shown) return;
    this.shown = shown;
    try { Promise.resolve(this.vscode.commands.executeCommand('setContext', SHOWN, shown)).catch(() => {}); } catch (_) { /* no context keys here */ }
  }

  paintMessage() {
    if (!this.view) return;
    this.view.message = !this.listed.sessionId ? NONE : this.items.length ? undefined : this.listed.selected ? EMPTY_SELECTED : EMPTY;
  }

  getChildren(element) { return element ? [] : this.items; }

  getTreeItem(it) {
    const vscode = this.vscode;
    const item = new vscode.TreeItem(path.basename(it.path) || it.path, vscode.TreeItemCollapsibleState ? vscode.TreeItemCollapsibleState.None : 0);
    item.id = `resources/${it.path}`;
    const size = this.sizes.get(it.path);
    item.description = it.missing ? 'missing' : [it.kind, size ? sizeLabel(size) : ''].filter(Boolean).join(' · ');
    const mine = !!(it.entry && it.entry.machine && it.entry.machine === this.hostname());
    item.contextValue = mine && !it.missing ? MINE : THEIRS;
    const lines = [it.path];
    if (it.entry && it.entry.added) lines.push(`Registered ${it.entry.added}`);
    if (it.entry && it.entry.note) lines.push(it.entry.note);
    if (it.entry && it.entry.from) lines.push(`From ${this.titleOfKey(it.entry.from)}`);
    if (it.holders && it.holders.length) lines.push(`Also held by ${it.holders.map((h) => this.titleOf(h.sourceId, h.sessionId)).join(', ')}`);
    if (it.entry && it.entry.machine && !mine) lines.push(`Made on ${it.entry.machine}`);
    if (it.missing) lines.push('It is no longer there.');
    item.tooltip = lines.join('\n');
    item.iconPath = new vscode.ThemeIcon(it.kind === 'worktree' ? 'git-branch' : it.kind === 'file' ? 'file' : 'folder');
    return item;
  }

  titleOfKey(key) {
    const s = String(key || '');
    const i = s.indexOf(':');
    return i > 0 ? this.titleOf(s.slice(0, i), s.slice(i + 1)) : this.titleOf('claude-code', s);
  }
}

/*
 * Creates the view and its two commands. `host` is { vscode, resources, trusted(), say, titleOf, hostname, workspace }.
 * Returns { provider, view, dispose, removeNow, unregister }.
 */
function createResourcesView(host) {
  const { vscode, resources, trusted = () => true, say = () => {} } = host;
  const provider = new ResourcesProvider(vscode, host);
  const view = vscode.window.createTreeView(VIEW_ID, { treeDataProvider: provider });
  provider.view = view;
  provider.paintMessage();
  const info = (t) => { try { return Promise.resolve(noticeTime.info(vscode, t)).catch(() => undefined); } catch (_) { return Promise.resolve(); } };
  const warn = (t) => { try { return Promise.resolve(noticeTime.warning(vscode, t)).catch(() => undefined); } catch (_) { return Promise.resolve(); } };
  const itemOf = (arg) => (arg && provider.items.includes(arg) ? arg : provider.items.find((it) => arg && it.path === (arg.path || arg)) || null);

  /* Remove Now: one item this machine made, after a modal question naming the others that hold it. */
  async function removeNow(arg) {
    if (!trusted()) { info(RESTRICTED); return 'restricted'; }
    const it = itemOf(arg);
    const { sourceId, sessionId } = provider.listed;
    if (!it || !sessionId) return 'gone';
    if (provider.readOnly) { warn('A newer Agent Tower wrote this registration, so this one only reads it.'); return 'readOnly'; }
    if (it.missing) {
      await resources.unregister(sourceId, sessionId, [it.path]).catch(() => 0);
      await provider.refresh();
      info(`${it.path} is no longer there; it is no longer registered.`);
      return 'missing';
    }
    if (!it.entry || it.entry.machine !== provider.hostname()) { warn(`${it.path} was made on ${(it.entry && it.entry.machine) || 'another machine'}. Remove it there.`); return 'elsewhere'; }
    const others = it.holders || [];
    const detail = [it.kind === 'worktree' ? `git worktree remove takes it out of ${it.entry.repo}; a worktree with changes is kept.` : 'It goes to the trash.',
      ...(others.length ? [`${others.map((h) => provider.titleOf(h.sourceId, h.sessionId)).join(', ')} also ${others.length === 1 ? 'holds' : 'hold'} it, and will no longer.`] : [])].join(' ');
    let pick;
    try { pick = await longDialog.ask(vscode, { message: `Remove ${it.path} now?`, detail, buttons: ['Remove'] }); } catch (_) { pick = undefined; }
    if (pick !== 'Remove') return 'cancelled';
    const [r] = await resources.removeAll([Object.assign({}, it, { locked: false })]);
    if (!r || r.outcome !== 'removed') {
      warn(`Couldn’t remove ${it.path}: ${(r && r.reason) || 'it could not be removed'}`);
      await provider.refresh();
      return 'kept';
    }
    for (const c of [{ sourceId, sessionId }, ...others]) {
      try { await resources.unregister(c.sourceId, c.sessionId, [it.path]); } catch (e) { say(`resources: unregistering ${it.path} from ${keyOf(c.sourceId, c.sessionId)}: ${(e && e.message) || e}`); }
    }
    await provider.refresh();
    info(r.how === 'deleted outright' ? `Deleted ${it.path} outright: its file system has no trash.` : `Removed ${it.path}.`);
    return 'removed';
  }

  /* Unregister: out of this conversation's registration only; nothing on disk changes. */
  async function unregister(arg) {
    if (!trusted()) { info(RESTRICTED); return 'restricted'; }
    const it = itemOf(arg);
    const { sourceId, sessionId } = provider.listed;
    if (!it || !sessionId) return 'gone';
    try { await resources.unregister(sourceId, sessionId, [it.path]); } catch (e) {
      warn(`Couldn’t unregister ${it.path}: ${(e && e.message) || e}`);
      return 'refused';
    }
    await provider.refresh();
    return 'unregistered';
  }

  /* The edits that come together, as Remove Now's of each conversation that held an item, are read once. */
  let again = 0;
  const readAgain = () => { if (!again) again = setTimeout(() => { again = 0; provider.refresh().catch(() => {}); }, 0); };
  const subs = [view, vscode.commands.registerCommand(REMOVE_NOW, removeNow), vscode.commands.registerCommand(UNREGISTER, unregister),
    ...(typeof resources.onDidChange === 'function' ? [resources.onDidChange(readAgain)] : []), { dispose: () => { clearTimeout(again); again = 0; } }];
  return { provider, view, removeNow, unregister, dispose: () => { for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { ResourcesProvider, createResourcesView, VIEW_ID, REMOVE_NOW, UNREGISTER, MINE, THEIRS, EMPTY, EMPTY_SELECTED, NONE, SHOWN };
