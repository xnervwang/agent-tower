// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's /permissions, /mcp, /skills and /instructions, the commands the Claude Code page has under those
 * names (src/host/claude-extras.js): the page's command menu lists them where it lists the Claude Code page's
 * (media/composer.js CLAUDE_ACTIONS). Each reads what OpenCode keeps on disk for the conversation's folder only when it
 * runs (the backend's savedData(), src/opencode/index.js), and shows it in VS Code's quick pick:
 *
 *   /permissions   the rules the request card's Allow in this project (OpenCode's Always allow) saved for the folder's project, the project named in the title; a rule's
 *                  Remove asks first, naming the project, and removes it, after which OpenCode asks again in every
 *                  conversation, those open now included. OpenCode 2 only.
 *   /mcp           the configured MCP servers, each with what it runs or where it connects and the file it is set in,
 *                  which a server's button opens; no connection state (only `opencode acp` knows it), and Add
 *                  server… asks for a name, where to keep it (the folder's configuration file or the global one), and
 *                  a command or a URL, then runs `opencode mcp add`. OpenCode 2; on OpenCode 1 /mcp shows
 *                  `opencode mcp list` as before (chat/index.js showMcp).
 *   /skills        the skills OpenCode finds for the folder, by where they come from; one picked opens its SKILL.md.
 *                  OpenCode 2 only.
 *   /instructions  the instruction files OpenCode reads for the folder, the folder's own and the global one under
 *                  headings of their own with their paths; where a folder has no AGENTS.md and OpenCode reads its
 *                  CLAUDE.md, that CLAUDE.md is the row, and editing it is editing what OpenCode reads. A file that is
 *                  not there opens as a new editor of that path, written only when the user saves it.
 *
 * deps: vscode, backend (savedData, detect), cwd() the conversation's folder, twoHere() whether OpenCode 2 is the one
 * in use, log, fail(what, err) to say an error, note(text, level) a line on the page: level 'success' for something
 * done, 'info' for nothing there to list.
 */
const os = require('os');
const path = require('path');
const longDialog = require('../../../src/long-dialog');

const COMMANDS = Object.freeze([
  { name: 'mcp', description: 'List and add MCP servers', icon: 'server', two: true },
  { name: 'instructions', description: 'Edit AGENTS.md files', icon: 'note', two: false },
  { name: 'permissions', description: 'View and remove saved permission rules', icon: 'law', two: true },
  { name: 'skills', description: 'List available skills', icon: 'library', two: true },
]);
const SCOPES = Object.freeze({ project: 'Project', global: 'Global', other: 'Other sources', builtin: 'Built in' });

/* `p` with the home folder as ~. */
function tilde(p, home = os.homedir()) {
  const s = String(p || '');
  return home && (s === home || s.startsWith(home + path.sep)) ? `~${s.slice(home.length)}` : s;
}

/* What Show MCP Servers writes for OpenCode 2: the servers of `got` (savedData 'mcpServers') for folder `cwd`, one a
   line with what it runs or where it connects and the file it is set in, and how to add one; no state. */
function serversText(got, cwd = '') {
  const servers = got && Array.isArray(got.servers) ? got.servers : [];
  const lines = [`OpenCode's MCP servers${cwd ? ` for ${tilde(cwd)}` : ''}, as its configuration sets them (${new Date().toLocaleString()}):`];
  if (!servers.length) lines.push('No MCP servers are configured.');
  const width = Math.max(0, ...servers.map((s) => s.name.length));
  for (const s of servers) {
    lines.push(`  ${s.name.padEnd(width)}  ${s.type === 'remote' ? 'remote' : 'local '}${s.disabled ? ' (disabled)' : ''}  ${s.type === 'remote' ? s.url : s.command.join(' ')}  [${s.file ? tilde(s.file) : 'inline configuration'}]`);
  }
  lines.push('', 'Each conversation connects them itself, so whether one is connected is not shown here.',
    'Add a server with /mcp on an OpenCode page, `opencode mcp add` in a terminal, or in OpenCode\'s configuration file.');
  return lines.join('\n');
}

/* How long after an editor opened for a pick the window may still put the focus back on the page the pick was opened
   from: on Windows the page's frame takes it back after the editor has it, as the window hands it back to the frame
   that had it before the pick. */
const REFOCUS_MS = 2000;
/* How long after the focus left the editor for no editor the file's tab is looked for before it is shown again. */
const SETTLE_MS = 100;

function createOpenCodeStore({ vscode, backend, cwd = () => '', twoHere = () => false, log = () => {}, fail = () => {}, note = () => {},
  refocusMs = REFOCUS_MS, settleMs = SETTLE_MS }) {
  const w = vscode.window;
  const folder = () => { const c = cwd(); return typeof c === 'string' ? c : ''; };
  const read = (op, args = {}) => backend.savedData(op, { cwd: folder(), ...args });
  const sep = (label) => ({ label, kind: vscode.QuickPickItemKind.Separator });
  const button = (icon, tooltip) => ({ iconPath: new vscode.ThemeIcon(icon), tooltip });

  /* A quick pick of `items`, resolved with the item picked or the button pressed ({ item, button }), or null.
     It resolves once the pick is hidden, not when the item is picked: hide() only asks the window to hide it, and the
     window, as it hides it, puts the focus back on what had it before, the conversation's page. An editor opened for
     the answer before that happens loses the focus to the page. */
  function pick({ title, placeholder, items }) {
    return new Promise((resolve) => {
      const q = w.createQuickPick();
      q.title = title;
      q.placeholder = placeholder || '';
      q.items = items;
      q.matchOnDescription = true;
      q.matchOnDetail = true;
      let answer = null;
      let ending = false;
      const end = (v) => { if (ending) return; ending = true; answer = v; q.hide(); };
      q.onDidAccept(() => end(q.selectedItems[0] ? { item: q.selectedItems[0] } : null));
      q.onDidTriggerItemButton((e) => end({ item: e.item, button: e.button }));
      q.onDidHide(() => { ending = true; q.dispose(); resolve(answer); });
      q.show();
    });
  }

  /* Opens `file` in an editor that has the focus, as the user picked it to edit it. */
  async function openFile(file) {
    const uri = vscode.Uri.file(file);
    let there = true;
    try { await vscode.workspace.fs.stat(uri); } catch (_) { there = false; }
    /* A file that is not there is opened as an editor of that path that nothing writes until it is saved. */
    const doc = await vscode.workspace.openTextDocument(there ? uri : uri.with({ scheme: 'untitled' }));
    const editor = await w.showTextDocument(doc, { preview: false, preserveFocus: false });
    if (!editor) return true;
    const again = () => Promise.resolve(w.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preview: false, preserveFocus: false }));
    /* The page the pick was opened from can still take the focus back as the editor opens; the editor is then shown
       again where it is, which gives it the focus. */
    if (w.activeTextEditor !== editor) { await again(); return true; }
    keepFocus(editor, again);
    return true;
  }
  /* For refocusMs after `editor` opened, the first time the focus leaves it for an editor that is not a text editor,
     such as the page, `again()` shows it again; the focus moved to another text editor is left there, and so is the
     file once no tab shows it: its tab closed, alone or with every editor, it stays closed. The page can take the focus
     back as its group becomes the active one while the file stays the active text editor, which the window then does
     not report as a change of the active text editor: an active group whose tab in front is not a text editor's (a
     webview's or a custom editor's, with a viewType) is taken as the focus gone to the page too. */
  function keepFocus(editor, again) {
    if (typeof w.onDidChangeActiveTextEditor !== 'function' || !(refocusMs > 0)) return;
    const key = String(editor.document.uri);
    const groups = w.tabGroups && Array.isArray(w.tabGroups.all) ? w.tabGroups : null;
    /* Whether a tab shows the file; a window with no tab groups to read is taken to show it. */
    const tabbed = () => !groups || groups.all.some((g) => g.tabs.some((t) => !!t.input && !!t.input.uri && String(t.input.uri) === key));
    /* Whether the active group shows a page, not a text editor, in front. */
    const pageInFront = () => {
      const t = groups && groups.activeTabGroup ? groups.activeTabGroup.activeTab : null;
      return !!t && !!t.input && typeof t.input.viewType === 'string';
    };
    const subs = [];
    let timer = null;
    const done = () => { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } clearTimeout(timer); };
    /* Closing every editor leaves no active editor too, and the window may drop the tabs just after saying so: the file
       is shown again only if, settleMs later, the focus is still on no text editor or on the page, and a tab still
       shows it. */
    const away = () => {
      done();
      const later = setTimeout(() => {
        if ((w.activeTextEditor === undefined || pageInFront()) && tabbed()) again().catch((err) => log(`opening ${editor.document.uri.fsPath} again: ${(err && err.message) || err}`));
      }, settleMs);
      if (later.unref) later.unref();
    };
    subs.push(w.onDidChangeActiveTextEditor((e) => {
      if (e === editor) return;
      if (e !== undefined) { done(); return; }
      away();
    }));
    if (groups && typeof groups.onDidChangeTabs === 'function') subs.push(groups.onDidChangeTabs(() => { if (!tabbed()) done(); }));
    if (groups && typeof groups.onDidChangeTabGroups === 'function') subs.push(groups.onDidChangeTabGroups(() => { if (pageInFront()) away(); }));
    timer = setTimeout(done, refocusMs);
    if (timer.unref) timer.unref();
  }

  /* ---------- /permissions ---------- */

  async function permissions() {
    let got;
    try { got = await read('permissions'); } catch (e) { fail('OpenCode\'s saved permission rules could not be read', e); return false; }
    for (;;) {
      const project = got.project;
      const scope = !project ? 'every project'
        : project.id === 'global' ? 'every folder outside a git repository' : `the project at ${tilde(project.directory)}`;
      if (!got.rules.length) {
        note(`OpenCode has no permission rules saved with Allow in this project for ${scope}.`, 'info');
        return true;
      }
      const items = got.rules.map((r) => ({ label: `${r.action}: ${r.resource}`, description: 'allowed',
        detail: r.created ? `Saved ${new Date(r.created).toLocaleString()}` : undefined, rule: r, buttons: [button('trash', 'Remove')] }));
      const chosen = await pick({ title: `Permission rules saved for ${scope}`, placeholder: 'Saved with Allow in this project. Pick one to remove it; you confirm first.', items });
      if (!chosen) return true;
      const r = chosen.item.rule;
      /* A rule is a command or a path of any length: the dialog keeps what fits on the screen (src/long-dialog.js). */
      const sure = await longDialog.ask(vscode, { message: `Remove the rule "${r.action}: ${r.resource}"?`,
        detail: `It allows this in ${scope}. Once it is removed, OpenCode asks before doing it again, in the conversations open now too.`, buttons: ['Remove'] });
      if (sure !== 'Remove') continue;
      try { await read('removePermission', { id: r.id }); } catch (e) { fail('The rule could not be removed', e); return false; }
      note(`Removed the permission rule "${r.action}: ${r.resource}". OpenCode asks again before doing that.`, 'success');
      try { got = await read('permissions'); } catch (e) { fail('OpenCode\'s saved permission rules could not be read', e); return false; }
    }
  }

  /* ---------- /mcp ---------- */

  async function addServer(got) {
    const taken = new Set(got.servers.map((s) => s.name));
    const name = await w.showInputBox({ title: 'Add MCP server (1/3)', prompt: 'A name for the server', placeHolder: 'my-server',
      validateInput: (v) => (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v) ? '' : 'Letters, digits, dots, dashes and underscores, starting with a letter or a digit') });
    if (!name) return false;
    const where = [];
    if (got.project) where.push({ label: 'This folder', description: tilde(got.project), detail: 'Only conversations in this folder use it', global: false, file: got.project });
    if (got.global) where.push({ label: 'Every folder', description: tilde(got.global), detail: "OpenCode's global configuration", global: true, file: got.global });
    const place = await w.showQuickPick(where, { title: 'Add MCP server (2/3)', placeHolder: taken.has(name) ? `Where to keep it: it replaces the server ${name} set there` : 'Where to keep it' });
    if (!place) return false;
    const kind = await w.showQuickPick([{ label: 'Local', detail: 'A command OpenCode starts', id: 'local' }, { label: 'Remote', detail: 'A URL OpenCode connects to', id: 'remote' }],
      { title: 'Add MCP server (3/3)', placeHolder: 'What the server is' });
    if (!kind) return false;
    const saved = require('../opencode/saved-data');
    const args = { name, global: place.global };
    if (kind.id === 'local') {
      const line = await w.showInputBox({ title: `Add MCP server ${name}`, prompt: 'The command that starts it, with its arguments; quote an argument that holds spaces',
        placeHolder: 'npx -y @modelcontextprotocol/server-filesystem .', validateInput: (v) => { const x = saved.splitWords(v); return x && x.length ? '' : 'A command'; } });
      if (!line) return false;
      args.command = saved.splitWords(line);
      const envLine = await w.showInputBox({ title: `Add MCP server ${name}`, prompt: 'Environment variables for it, as NAME=value (optional)',
        validateInput: (v) => (saved.pairs(saved.splitWords(v) || ['=']) ? '' : 'NAME=value, separated by spaces') });
      if (envLine === undefined) return false;
      if (envLine.trim()) args.environment = saved.pairs(saved.splitWords(envLine));
    } else {
      const url = await w.showInputBox({ title: `Add MCP server ${name}`, prompt: "The server's URL", placeHolder: 'https://example.com/mcp',
        validateInput: (v) => { try { return /^https?:$/.test(new URL(v).protocol) ? '' : 'An http:// or https:// URL'; } catch (_) { return 'An http:// or https:// URL'; } } });
      if (!url) return false;
      args.url = url;
      const headLine = await w.showInputBox({ title: `Add MCP server ${name}`, prompt: 'HTTP headers for it, as Name=value (optional)',
        validateInput: (v) => (saved.pairs(saved.splitWords(v) || ['=']) ? '' : 'Name=value, separated by spaces') });
      if (headLine === undefined) return false;
      if (headLine.trim()) args.headers = saved.pairs(saved.splitWords(headLine));
    }
    let r;
    try { r = await read('addMcpServer', args); } catch (e) { fail(`The MCP server ${name} could not be added`, e); return false; }
    note(`Added the MCP server ${name} to ${tilde((r && r.file) || place.file)}.`, 'success');
    return true;
  }

  async function mcp() {
    for (;;) {
      let got;
      try { got = await read('mcpServers'); } catch (e) { fail('OpenCode\'s MCP servers could not be read', e); return false; }
      const what = (s) => (s.type === 'remote' ? s.url : s.command.join(' '));
      const items = [{ label: '$(add) Add server…', add: true, alwaysShow: true }];
      if (got.servers.length) items.push(sep('Configured'));
      for (const s of got.servers) {
        items.push({ label: s.name, description: `${s.type === 'remote' ? 'remote' : 'local'}${s.disabled ? ', disabled' : ''}`, detail: `${what(s)}  ·  ${s.file ? tilde(s.file) : 'inline configuration'}`,
          server: s, buttons: s.file ? [button('go-to-file', 'Open the file it is set in')] : [] });
      }
      const chosen = await pick({ title: `MCP servers for ${tilde(folder()) || 'OpenCode'}`, items,
        placeholder: got.servers.length ? 'Set in OpenCode\'s configuration; each conversation connects to them itself' : 'OpenCode\'s configuration sets no MCP servers' });
      if (!chosen) return true;
      if (chosen.item.add) { await addServer(got); continue; }
      if (chosen.item.server && chosen.item.server.file) return openFile(chosen.item.server.file);
    }
  }

  /* ---------- /skills ---------- */

  async function skills() {
    let got;
    try { got = await read('skills'); } catch (e) { fail('OpenCode\'s skills could not be read', e); return false; }
    if (!got.skills.length) { note('OpenCode lists no skills for this folder.', 'info'); return true; }
    const items = [];
    let at = '';
    for (const s of got.skills) {
      if (s.scope !== at) { at = s.scope; items.push(sep(SCOPES[s.scope] || s.scope)); }
      const file = /^skill:\/\//.test(s.path) ? '' : s.path;
      items.push({ label: s.name, description: s.description, detail: file ? tilde(file) : undefined, file });
    }
    const chosen = await pick({ title: `Skills for ${tilde(folder()) || 'OpenCode'}`,
      placeholder: got.started ? 'Pick one to open its SKILL.md' : 'OpenCode was still loading its plugins: some skills may be missing', items });
    if (chosen && chosen.item.file) return openFile(chosen.item.file);
    return true;
  }

  /* ---------- /instructions ---------- */

  async function instructions() {
    let got;
    try { got = await read('instructions'); } catch (e) { fail('OpenCode\'s instruction files could not be found', e); return false; }
    const row = (r) => ({ label: path.basename(r.file), detail: tilde(r.file), file: r.file });
    const items = [];
    if (got.folders.length) {
      items.push(sep('Project'));
      const [first, ...rest] = got.folders;
      items.push({ ...row(first), description: first.standsIn ? 'OpenCode reads it here, as this folder has no AGENTS.md' : first.exists ? 'This folder' : 'This folder; none yet, so it opens as a new file' });
      for (const r of rest) items.push({ ...row(r), description: r.standsIn ? 'A folder above, read in place of its AGENTS.md' : 'A folder above' });
    }
    if (got.global) {
      items.push(sep('Global'));
      items.push({ ...row(got.global), description: got.global.standsIn ? 'OpenCode reads it, as it has no global AGENTS.md' : got.global.exists ? 'Every folder' : 'Every folder; none yet, so it opens as a new file' });
    }
    const chosen = await pick({ title: `Instructions for ${tilde(folder()) || 'OpenCode'}`, placeholder: 'Pick the file to edit', items });
    if (chosen && chosen.item.file) return openFile(chosen.item.file);
    return true;
  }

  const RUN = { permissions, mcp, skills, instructions };
  return {
    /* The page commands, as chat-panel.js pageCommands wants them. */
    pageCommands: () => { const two = twoHere(); return COMMANDS.filter((c) => two || !c.two).map(({ name, description, icon }) => ({ name, description, icon })); },
    runs: (name) => Object.prototype.hasOwnProperty.call(RUN, name) && (twoHere() || !COMMANDS.find((c) => c.name === name).two),
    /* /mcp on OpenCode 1 is chat/index.js's `opencode mcp list`. */
    run: (name) => (RUN[name] ? Promise.resolve().then(() => RUN[name]()).catch((e) => { log(`/${name}: ${(e && e.stack) || e}`); fail(`/${name} failed`, e); return false; }) : undefined),
  };
}

module.exports = { createOpenCodeStore, serversText, COMMANDS, tilde, REFOCUS_MS, SETTLE_MS };
