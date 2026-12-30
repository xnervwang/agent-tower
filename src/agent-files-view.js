// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Agent Files view, in the Agent Tower side bar below the Work plan (container agentTower): the skills, rules,
 * agents, commands and prompts the agents read (src/agent-files.js scan()), in three groups: User, under the home
 * folder; one Workspace group for each folder of the window's workspace; and Plugins, by plugin. Each group lists its
 * folders, each named by its path (under the home folder from ~, in a workspace from the workspace folder) and
 * described by the agents that read it and, for a symbolic link, where it points; under a folder are its skills and
 * files. An item's hover gives its front matter's description and its path.
 *
 * The view is read when it is shown and on Refresh, never watched: the first time VS Code asks for its rows, in place,
 * and after that each time it is shown again and on Refresh, redrawn only when what it read differs from what it drew.
 * A redraw takes VS Code's handles of the rows away until the rows are asked for again, and a row clicked open in
 * between finds none and stays closed; VS Code asks for the rows as the view is first shown, so a redraw then would
 * catch the first click, and one for nothing each time the view is shown again would too. It runs where the extension runs: in a remote window on the remote machine
 * (extensionKind workspace), so it reads and changes that machine's files.
 *
 * Commands: Open (a click: the file, a skill's SKILL.md; for a plugin's item, with a notice that the plugin installed it
 * and a plugin update overwrites it), New Skill and New Rule (from the title bar into a folder picked from
 * agent-files.js targets(), or from a folder's own button into it), Rename, Delete, Reveal in Folder and Copy Path.
 * Rename and Delete are not offered for a plugin's items and refuse them. Delete asks first, then moves the item to the
 * trash of the window's file system; a remote window's has none (VS Code's file service refuses useTrash there), and the
 * item then goes to Agent Tower's trash on its own file system (resources.js trashDirFor), which is emptied after
 * `trashDays` days; when neither takes it nothing is deleted. Reveal in Folder opens the system's file manager, which a
 * remote window other than WSL has none of for the remote machine's files, so it is not offered there. In Restricted
 * Mode, New Skill, New Rule, Rename and Delete say so and change nothing.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const files = require('./agent-files');
const registry = require('./engines/registry');
const noticeTime = require('./notice-time');
const longDialog = require('./long-dialog');

const VIEW_ID = 'agentTower.agentFiles';
const COMMANDS = Object.freeze({
  refresh: 'agentTower.agentFiles.refresh',
  newSkill: 'agentTower.agentFiles.newSkill',
  newRule: 'agentTower.agentFiles.newRule',
  open: 'agentTower.agentFiles.open',
  rename: 'agentTower.agentFiles.rename',
  remove: 'agentTower.agentFiles.delete',
  reveal: 'agentTower.agentFiles.reveal',
  copyPath: 'agentTower.agentFiles.copyPath',
});
/* The rows' context values, which package.json's menus read. */
const CONTEXT = Object.freeze({
  group: 'agentTowerAgentFiles.group',
  plugin: 'agentTowerAgentFiles.plugin',
  folder: 'agentTowerAgentFiles.folder',
  skillsFolder: 'agentTowerAgentFiles.folder.skills',
  rulesFolder: 'agentTowerAgentFiles.folder.rules',
  pluginFolder: 'agentTowerAgentFiles.pluginFolder',
  skill: 'agentTowerAgentFiles.skill',
  file: 'agentTowerAgentFiles.file',
  pluginItem: 'agentTowerAgentFiles.pluginItem',
});
const EMPTY = 'No skills, rules, agents, commands or prompts of Claude Code, Codex, Antigravity or OpenCode were found.';
const RESTRICTED = 'Agent Tower changes nothing in Restricted Mode.';
const PLUGIN_NOTE = (name, plugin) => `${name} was installed by the plugin ${plugin}: a plugin update overwrites it.`;
const KIND_WORDS = Object.freeze({ skill: 'skills', rule: 'rules', agent: 'agents', command: 'commands', prompt: 'prompts' });

const within = (p, dir) => { const r = path.relative(dir, p); return !!dir && (r === '' || (!!r && !r.startsWith('..') && !path.isAbsolute(r))); };

class AgentFilesProvider {
  /* `read()` gives scan()'s groups; `home` the home folder the paths are shown from. */
  constructor(vscode, { read, home = os.homedir() } = {}) {
    this.vscode = vscode;
    this.read = read;
    this.home = home;
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
    this.groups = [];
    this.drawn = '';
    this.view = null;
    this.reads = 0;
    this.redraws = 0;
  }

  /* Reads the folders again; draws them again when they differ from what is drawn, unless `quiet`, as when VS Code is
     asking for the rows itself. */
  refresh(quiet = false) {
    let groups = [];
    try { groups = this.read() || []; } catch (_) { groups = []; }
    this.groups = groups;
    this.reads++;
    if (this.view) this.view.message = this.shown().length ? undefined : EMPTY;
    let now = '';
    try { now = JSON.stringify(groups); } catch (_) { now = String(this.reads); }
    const changed = now !== this.drawn;
    this.drawn = now;
    if (changed && !quiet) { this.redraws++; this.changed.fire(); }
    return groups;
  }

  /* The groups with something in them. */
  shown() { return this.groups.filter((g) => (g.kind === 'plugins' ? g.plugins.length : g.folders.length)); }

  /* `p` from the home folder (~/...), or as it is. */
  display(p) {
    if (!p) return '';
    if (within(p, this.home)) { const r = path.relative(this.home, p); return r ? `~${path.sep}${r}` : '~'; }
    return p;
  }

  labelOfFolder(f, g) {
    if (g.kind === 'workspace' && within(f.path, g.folder)) return path.relative(g.folder, f.path) || path.basename(g.folder) || f.path;
    if (f.plugin && g.root && within(f.path, g.root)) return path.relative(g.root, f.path) || path.basename(f.path);
    return this.display(f.path);
  }

  readersText(readers) {
    return registry.ENGINES.map((d) => d.id).map((id) => {
      const kinds = [...new Set(readers.filter((r) => r.engine === id).map((r) => KIND_WORDS[r.kind] || r.kind))];
      return kinds.length ? `${registry.labelOf(id)} (${kinds.join(', ')})` : '';
    }).filter(Boolean).join(', ');
  }

  getChildren(el) {
    if (!el && !this.reads) this.refresh(true);
    if (!el) return this.shown().map((g) => ({ type: 'group', g }));
    if (el.type === 'group') {
      if (el.g.kind === 'plugins') return el.g.plugins.map((p) => ({ type: 'plugin', g: el.g, p }));
      return el.g.folders.map((f) => ({ type: 'folder', g: el.g, f }));
    }
    if (el.type === 'plugin') return el.p.folders.map((f) => ({ type: 'folder', g: Object.assign({}, el.g, { root: el.p.root }), f, p: el.p }));
    if (el.type === 'folder') return el.f.items.map((it) => ({ type: 'item', g: el.g, f: el.f, it, p: el.p || null }));
    return [];
  }

  getTreeItem(el) {
    const vscode = this.vscode;
    const S = vscode.TreeItemCollapsibleState || { None: 0, Collapsed: 1, Expanded: 2 };
    if (el.type === 'group') {
      const g = el.g;
      const several = this.groups.filter((x) => x.kind === 'workspace').length > 1;
      const label = g.kind === 'user' ? 'User' : g.kind === 'plugins' ? 'Plugins' : 'Workspace';
      const item = new vscode.TreeItem(label, S.Expanded);
      item.id = `agentFiles/${g.id}`;
      item.description = g.kind === 'user' ? '~' : g.kind === 'workspace' ? (several ? path.basename(g.folder) : '') : '';
      item.tooltip = g.kind === 'user' ? `Under ${g.base}` : g.kind === 'workspace' ? `In ${g.folder}` : 'Installed by the agents\' plugins';
      item.contextValue = CONTEXT.group;
      item.iconPath = new vscode.ThemeIcon(g.kind === 'user' ? 'account' : g.kind === 'plugins' ? 'extensions' : 'root-folder');
      return item;
    }
    if (el.type === 'plugin') {
      const p = el.p;
      const item = new vscode.TreeItem(p.name, S.Collapsed);
      item.id = `agentFiles/plugins/${p.engine}/${p.id}`;
      item.description = registry.labelOf(p.engine);
      item.tooltip = `${p.id}\n${p.root}`;
      item.contextValue = CONTEXT.plugin;
      item.iconPath = new vscode.ThemeIcon('extensions');
      return item;
    }
    if (el.type === 'folder') {
      const f = el.f;
      const item = new vscode.TreeItem(this.labelOfFolder(f, el.g), f.items.length ? S.Collapsed : S.None);
      item.id = `agentFiles/${el.g.id}/${el.p ? `${el.p.engine}/${el.p.id}/` : ''}${f.real}`;
      const who = f.engines.map((e) => registry.labelOf(e)).join(', ');
      item.description = [who, f.link ? `→ ${this.display(f.link)}` : ''].filter(Boolean).join(' ');
      const lines = [f.path, `Read by ${this.readersText(f.readers)}`];
      for (const other of f.paths.slice(1)) lines.push(`Also reached as ${other}`);
      if (f.link) lines.push(`A link to ${f.link}`);
      item.tooltip = lines.join('\n');
      item.contextValue = el.p ? CONTEXT.pluginFolder : f.creates === 'skill' ? CONTEXT.skillsFolder : f.creates === 'rule' ? CONTEXT.rulesFolder : CONTEXT.folder;
      item.iconPath = new vscode.ThemeIcon(f.link ? 'file-symlink-directory' : 'folder');
      return item;
    }
    const it = el.it;
    const item = new vscode.TreeItem(it.name, S.None);
    item.id = `agentFiles/${el.g.id}/${el.p ? `${el.p.engine}/${el.p.id}/` : ''}${el.f.real}/${it.name}`;
    item.description = it.link ? `→ ${this.display(it.link)}` : '';
    const lines = [];
    if (it.description) lines.push(it.description, '');
    lines.push(it.file);
    if (it.link) lines.push(`A link to ${it.link}`);
    if (it.plugin) lines.push(`Installed by the plugin ${it.plugin}`);
    item.tooltip = lines.join('\n');
    item.contextValue = it.plugin ? CONTEXT.pluginItem : it.dir ? CONTEXT.skill : CONTEXT.file;
    if (it.dir) item.iconPath = new vscode.ThemeIcon('book');
    else item.resourceUri = vscode.Uri.file(it.file);
    item.command = { command: COMMANDS.open, title: 'Open', arguments: [el] };
    return item;
  }
}

/*
 * Creates the view and its commands. `host` is { vscode, trusted(), say, home, env, folders(): the workspace folders'
 * paths, trashDirFor(p): Agent Tower's trash folder for `p`, trashDays }. Returns { provider, view, dispose, run },
 * `run` the commands by name, for the tests.
 */
function createAgentFilesView(host) {
  const { vscode, trusted = () => true, say = () => {}, home = os.homedir(), env = process.env, platform = process.platform,
    folders = () => [], trashDirFor = null, trashDays = 7 } = host;
  const ctx = () => ({ home, env, platform, folders: folders() });
  const provider = new AgentFilesProvider(vscode, { read: () => files.scan(ctx()), home });
  const view = vscode.window.createTreeView(VIEW_ID, { treeDataProvider: provider, showCollapseAll: true });
  provider.view = view;
  const info = (t, ...b) => { try { return Promise.resolve(noticeTime.info(vscode, t, ...b)).catch(() => undefined); } catch (_) { return Promise.resolve(); } };
  const warn = (t, ...b) => { try { return Promise.resolve(noticeTime.warning(vscode, t, ...b)).catch(() => undefined); } catch (_) { return Promise.resolve(); } };
  const ask = async (opts) => { try { return await vscode.window.showInputBox(opts); } catch (_) { return undefined; } };
  const restricted = () => { if (trusted()) return false; info(RESTRICTED); return true; };
  /* The row a command was given: a view element, or { path } naming an item's file or skill folder, or a folder. */
  const elementOf = (arg) => {
    if (arg && arg.type) return arg;
    const p = arg && typeof arg === 'object' ? arg.path : typeof arg === 'string' ? arg : '';
    if (!p) return null;
    const walk = (els) => {
      for (const el of els) {
        if (el.type === 'item' && (el.it.file === p || el.it.dir === p)) return el;
        if (el.type === 'folder' && el.f.path === p) return el;
        const kids = el.type === 'item' ? [] : provider.getChildren(el);
        const hit = walk(kids);
        if (hit) return hit;
      }
      return null;
    };
    return walk(provider.getChildren());
  };
  const opened = async (file) => {
    try { await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false }); } catch (e) { warn(`Couldn’t open ${file}: ${(e && e.message) || e}`); }
  };

  async function open(arg) {
    const el = elementOf(arg);
    if (!el || el.type !== 'item') return 'gone';
    await opened(el.it.file);
    if (el.it.plugin) info(PLUGIN_NOTE(el.it.name, el.it.plugin));
    return el.it.plugin ? 'plugin' : 'opened';
  }

  /* The folder a new skill or rule goes in, { dir, ruleText }: the folder row it was asked on, or one picked; null for
     none. */
  async function folderFor(arg, kind) {
    const el = elementOf(arg);
    if (el && el.type === 'folder' && el.f.creates === kind && !el.p) return { dir: el.f.path, ruleText: el.f.ruleText || '' };
    const list = files.targets(ctx(), kind);
    if (!list.length) { info(`No agent here reads ${KIND_WORDS[kind]} from a folder Agent Tower can make one in.`); return null; }
    const picks = list.map((t) => ({ label: provider.display(t.dir), description: t.engines.map((e) => registry.labelOf(e)).join(', '),
      detail: t.there ? undefined : 'Not there yet: it will be made', target: t }));
    let pick;
    try { pick = await vscode.window.showQuickPick(picks, { placeHolder: kind === 'skill' ? 'The skills folder of the new skill' : 'The rules folder of the new rule', matchOnDescription: true }); } catch (_) { pick = undefined; }
    return pick ? { dir: pick.target.dir, ruleText: pick.target.ruleText || '' } : null;
  }

  async function newSkill(arg) {
    if (restricted()) return 'restricted';
    const at = await folderFor(arg, 'skill');
    if (!at) return 'cancelled';
    const { dir } = at;
    const name = await ask({ title: 'New Skill', prompt: `The skill's name, its folder's name in ${provider.display(dir)}`, placeHolder: 'my-skill',
      validateInput: (v) => files.badSkillName(v, dir) || undefined });
    if (!name) return 'cancelled';
    const desc = await ask({ title: 'New Skill', prompt: 'What the skill does and when the agent should use it', placeHolder: 'Description',
      validateInput: (v) => (!String(v || '').trim() ? 'Give the skill a description.' : String(v).length > files.DESCRIPTION_MAX ? `At most ${files.DESCRIPTION_MAX} characters.` : undefined) });
    if (!desc) return 'cancelled';
    let file;
    try { file = files.newSkill(dir, name, desc); } catch (e) { warn(`Couldn’t make the skill ${name}: ${(e && e.message) || e}`); return 'failed'; }
    provider.refresh();
    await opened(file);
    return 'made';
  }

  async function newRule(arg) {
    if (restricted()) return 'restricted';
    const at = await folderFor(arg, 'rule');
    if (!at) return 'cancelled';
    const { dir } = at;
    const name = await ask({ title: 'New Rule', prompt: `The rule's file name in ${provider.display(dir)}`, placeHolder: 'my-rule.md',
      validateInput: (v) => (String(v || '').trim() ? files.badFileName(files.ruleFile(v), dir) : 'Give the rule a name.') || undefined });
    if (!name) return 'cancelled';
    let file;
    try { file = files.newRule(dir, name, at.ruleText); } catch (e) { warn(`Couldn’t make the rule ${name}: ${(e && e.message) || e}`); return 'failed'; }
    provider.refresh();
    await opened(file);
    return 'made';
  }

  async function rename(arg) {
    if (restricted()) return 'restricted';
    const el = elementOf(arg);
    if (!el || el.type !== 'item') return 'gone';
    const it = el.it;
    if (it.plugin) { info(PLUGIN_NOTE(it.name, it.plugin)); return 'plugin'; }
    const skill = !!it.dir;
    const was = path.basename(skill ? it.dir : it.file);
    const parent = path.dirname(skill ? it.dir : it.file);
    const ext = path.extname(was);
    const name = await ask({ title: skill ? 'Rename Skill' : 'Rename', prompt: skill ? 'The skill\'s new name: its folder and the name in its SKILL.md' : 'The new file name',
      value: was, valueSelection: [0, skill || !ext ? was.length : was.length - ext.length],
      validateInput: (v) => (v === was ? undefined : (skill ? files.badSkillName(v, parent) : files.badFileName(ext && !path.extname(v) ? v + ext : v, parent)) || undefined) });
    if (!name || name === was) return 'cancelled';
    try {
      if (skill) files.renameSkill(it.dir, name);
      else files.renameFile(it.file, name);
    } catch (e) { warn(`Couldn’t rename ${was}: ${(e && e.message) || e}`); return 'failed'; }
    provider.refresh();
    return 'renamed';
  }

  /* `p` into the window's trash, else Agent Tower's: { how: 'trash' | 'own', where } or { how: '', reason }. */
  async function toTrash(p) {
    let reason = '';
    try {
      await vscode.workspace.fs.delete(vscode.Uri.file(p), { recursive: true, useTrash: true });
      let st = null;
      try { st = fs.lstatSync(p); } catch (_) { st = null; }
      if (!st) return { how: 'trash', where: '' };
    } catch (e) { reason = String((e && e.message) || e); }
    if (typeof trashDirFor === 'function') {
      const top = trashDirFor(p);
      const slot = path.join(top, `${Date.now()}-${process.pid}-${Math.floor(Math.random() * 1e6)}`);
      try {
        fs.mkdirSync(slot, { recursive: true });
        fs.renameSync(p, path.join(slot, path.basename(p)));
        return { how: 'own', where: top };
      } catch (e) {
        try { fs.rmdirSync(slot); } catch (_) { /* left for the trash's emptying */ }
        reason = String((e && e.message) || e);
      }
    }
    return { how: '', reason };
  }

  async function remove(arg) {
    if (restricted()) return 'restricted';
    const el = elementOf(arg);
    if (!el || el.type !== 'item') return 'gone';
    const it = el.it;
    if (it.plugin) { info(PLUGIN_NOTE(it.name, it.plugin)); return 'plugin'; }
    const target = it.dir || it.file;
    const what = it.dir ? `the skill ${it.name}` : it.name;
    let pick;
    try {
      pick = await longDialog.ask(vscode, { message: `Delete ${what}?`, detail: `${target}${it.dir ? ' and everything in it' : ''} goes to the trash.`, buttons: ['Move to Trash'] });
    } catch (_) { pick = undefined; }
    if (pick !== 'Move to Trash') return 'cancelled';
    const r = await toTrash(target);
    provider.refresh();
    if (r.how === 'trash') { info(`Moved ${what} to the trash.`); return 'trashed'; }
    if (r.how === 'own') {
      say(`agent files: ${target} went to Agent Tower's trash in ${r.where}, as this window's file system has no trash`);
      info(`Moved ${what} to Agent Tower's trash in ${r.where}, as this window has no trash; it is emptied after ${trashDays} days.`);
      return 'ownTrash';
    }
    warn(`Couldn’t move ${what} to a trash, so it was not deleted: ${r.reason || 'no trash took it'}`);
    return 'kept';
  }

  const pathOf = (el) => (el.type === 'item' ? el.it.dir || el.it.file : el.type === 'folder' ? el.f.path : el.type === 'plugin' ? el.p.root : '');

  async function reveal(arg) {
    const el = elementOf(arg);
    const p = el && pathOf(el);
    if (!p) return 'gone';
    if (vscode.env && vscode.env.remoteName && vscode.env.remoteName !== 'wsl') {
      info(`This window is on ${vscode.env.remoteName}, and its file manager cannot show ${p}.`);
      return 'remote';
    }
    try { await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(p)); } catch (e) { warn(`Couldn’t reveal ${p}: ${(e && e.message) || e}`); return 'failed'; }
    return 'revealed';
  }

  async function copyPath(arg) {
    const el = elementOf(arg);
    const p = el && (el.type === 'item' ? el.it.file : pathOf(el));
    if (!p) return 'gone';
    await vscode.env.clipboard.writeText(p);
    return 'copied';
  }

  const run = { open, newSkill, newRule, rename, remove, reveal, copyPath, refresh: () => { provider.refresh(); return 'read'; } };
  const subs = [view];
  for (const [k, id] of Object.entries(COMMANDS)) subs.push(vscode.commands.registerCommand(id, (...a) => run[k](...a)));
  if (typeof view.onDidChangeVisibility === 'function') subs.push(view.onDidChangeVisibility((e) => { if (e && e.visible && provider.reads) provider.refresh(); }));
  return { provider, view, run, dispose: () => { for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { AgentFilesProvider, createAgentFilesView, VIEW_ID, COMMANDS, CONTEXT, EMPTY, RESTRICTED, PLUGIN_NOTE };
