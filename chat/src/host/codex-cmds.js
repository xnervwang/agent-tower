// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands, keys and settings Codex's own VS Code extension has around its panel, for the chat pages' Codex
 * conversations (the page's side is media/codex-cmds.js):
 *
 *   New Codex Conversation in the Sidebar   a new Codex conversation in the chat sidebar, whatever agent New
 *                                           Conversation starts
 *   Open Codex                              a new Codex conversation where agentTower.chat.tabBarButton opens one: in the
 *                                           sidebar with `sidebar`, else in a tab. It never brings forward one already
 *                                           open; the session list is where an open one is picked
 *   Open Codex Sidebar                      the editor title bar's Codex button with tabBarButton set to `sidebar`: the
 *                                           sidebar, with the Codex conversation it holds, else a new one in it
 *   Ctrl+N                                  in a Codex chat tab whose message box has the focus, a new Codex conversation
 *                                           in the sidebar, the tab staying as it is; elsewhere on a Codex tab, and in
 *                                           the sidebar while it shows a Codex conversation, the key is VS Code's. The
 *                                           context keys TAB_IN_FRONT, COMPOSER_FOCUS and SIDEBAR_CODEX say so to the
 *                                           key bindings
 *   Add File to Conversation                a file tab's context menu: the whole file, as @-reference, in the chat in front
 *   Implement with Codex                    a CodeLens over each TODO comment of a file (agentTower.chat.codex.
 *                                           commentCodeLens, while Codex's program is found and the workspace trusted):
 *                                           a new Codex conversation in the sidebar, in the workspace folder of the
 *                                           comment's file as Codex's own command starts it, is sent Codex's own
 *                                           request to implement the comment
 *   openOnStartup                           agentTower.chat.openOnStartup shows the chat sidebar once the window started
 *   Enter                                   agentTower.chat.codex.composerEnterBehavior, Codex's three: Enter sends
 *                                           (`enter`), Enter sends a single line and Ctrl or Cmd+Enter several
 *                                           (`cmdIfMultiline`), Ctrl or Cmd+Enter sends (`cmdAlways`). Unset, a Codex
 *                                           page follows agentTower.chat.useCtrlEnterToSend as the other pages do
 *   missing program                         whether the session list says Codex was not found (codexWanted): once Codex
 *                                           is the agent of new conversations, a model setting names a Codex model, or
 *                                           Codex has kept conversations on this machine (its CODEX_HOME's sessions)
 *   the sidebar's home page                 while Codex is the agent of new conversations, the home page has Codex's
 *                                           composer buttons (home()): the approval mode the conversation it starts
 *                                           gets, "+" with Files and folders and Plan mode. What it picked goes to the
 *                                           conversation before its first message (startInSidebar): the mode and plan
 *                                           mode as the conversation's own settings, the files with the message, an
 *                                           image as an image
 *
 * page(composer, { panel, post }) wraps a Codex page's part of src/host/codex-composer.js: the page says
 * 'codexCmdsReady' once loaded and 'codexComposerFocus' { on } as its message box gains or loses the focus; it hears
 * 'codexEnter' { behavior }.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const brand = require('../brand');
/* The approval mode menu's question and Learn more, as a Codex page's own menu has them. */
const CHROME = require('../../media/codex-chrome.js');

const COMMANDS = Object.freeze({
  newInSidebar: `${brand.prefix}.newCodexConversationInSidebar`,
  openCodex: `${brand.prefix}.openCodex`,
  openSidebar: `${brand.prefix}.openCodexSidebar`,
  addFile: `${brand.prefix}.addFileToConversation`,
  implementTodo: `${brand.prefix}.implementTodo`,
});
/* A Codex chat tab is the active editor. */
const TAB_IN_FRONT = `${brand.prefix}.codexTabInFront`;
/* The message box of a Codex chat tab has the focus. */
const COMPOSER_FOCUS = `${brand.prefix}.codexComposerFocus`;
/* The chat sidebar shows a Codex conversation. */
const SIDEBAR_CODEX = `${brand.prefix}.sidebarCodex`;
const LENS_TITLE = 'Implement with Codex';
/* A file longer than this gets no CodeLens: reading it for comments on each change would slow typing in it. */
const MAX_LENS_TEXT = 2000000;
const ENTER_BEHAVIORS = Object.freeze(['enter', 'cmdIfMultiline', 'cmdAlways']);
/* How long a message for a new conversation waits for it to open in this window. */
const OPEN_WAIT_MS = 20000;
/* The files the home page sends with its message, and the images among them sent as images, as large as the chat page
   attaches. */
const MAX_FILES = 50;
const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' });
/* How long the look at Codex's folder for kept conversations holds. */
const WANTED_MS = 60000;

/* A comment's text after `TODO`, `TODO:` or `TODO-` at its start, or null when it starts otherwise. */
const TODO = /^TODO\b[:-]?\s*/i;
function todoBody(text) {
  const t = String(text).trimStart();
  const m = TODO.exec(t);
  return m ? t.slice(m[0].length).trimEnd() : null;
}
/* A block comment's text without the blank first lines and the `*` that starts a JSDoc line. */
function blockText(text) {
  let r = String(text).replace(/^(?:[ \t]*\*?[ \t]*(?:\r?\n|$))+/, '').trimStart();
  if (r.startsWith('*')) r = r.slice(1).trimStart();
  return r;
}

/*
 * The TODO comments of a file's text, as Codex's extension finds them: `//`, `#` and `--` line comments and `/* *\/`
 * block comments whose text starts with TODO, outside strings in quotes or backticks. [{ index, body }]: where the
 * comment starts in the text, and what it asks for.
 */
function todoComments(text) {
  const s = String(text || '');
  const n = s.length;
  const out = [];
  const line = (at, from) => {
    const mark = s[at];
    let c = from;
    while (c < n && s[c] === mark) c++;
    let end = c;
    while (end < n && s[end] !== '\n' && s[end] !== '\r') end++;
    const body = todoBody(s.slice(c, end));
    if (body != null) out.push({ index: at, body });
    return end;
  };
  let quote = null;
  let escaped = false;
  let i = 0;
  while (i < n) {
    const ch = s[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; i++; continue; }
    if (ch === '/' && i + 1 < n) {
      const next = s[i + 1];
      if (next === '/') { i = line(i, i + 2); continue; }
      if (next === '*') {
        const close = s.indexOf('*/', i + 2);
        const body = todoBody(blockText(s.slice(i + 2, close === -1 ? n : close)));
        if (body != null) out.push({ index: i, body });
        i = close === -1 ? n : close + 2;
        continue;
      }
    } else if (ch === '#') { i = line(i, i + 1); continue; } else if (ch === '-' && i + 1 < n && s[i + 1] === '-') { i = line(i, i + 2); continue; }
    i++;
  }
  return out;
}

/* Codex's own request for a TODO comment, word for word. `file` is the file's path, `line` the comment's first line. */
function todoPrompt({ file, line, comment }) {
  return `Please implement the code as described by the comment on ${file}:${line}

The comment is:
${String(comment || '').trim()}

Replace the comment with your implementation.
Optimize for speed. Don't over-explore or over-check your work other than what is absolutely necessary to implement the comment.
Once you are done, remove the comment.`;
}

/* The status bar's words after the chat tabs VS Code did not restore were opened again. */
const droppedNote = (n) => `Reopened ${n} conversation tab${n === 1 ? '' : 's'} VS Code did not restore`;

/* A setting's value the user set, in any scope; undefined while it has only its default. */
function ownValue(config, key) {
  if (config && typeof config.inspect === 'function') {
    let i = null;
    try { i = config.inspect(key); } catch (_) { i = null; }
    if (!i) return undefined;
    return [i.workspaceFolderValue, i.workspaceValue, i.globalValue].find((v) => v !== undefined);
  }
  return config ? config.get(key) : undefined;
}

/* What Enter does in a Codex page's message box, one of ENTER_BEHAVIORS: agentTower.chat.codex.composerEnterBehavior
   when it is set, else agentTower.chat.useCtrlEnterToSend's `cmdAlways` or `enter`. */
function enterBehavior(config) {
  const own = ownValue(config, 'codex.composerEnterBehavior');
  if (ENTER_BEHAVIORS.includes(own)) return own;
  let ctrl = false;
  try { ctrl = config.get('useCtrlEnterToSend') === true; } catch (_) { ctrl = false; }
  return ctrl ? 'cmdAlways' : 'enter';
}

/*
 * deps:
 *   vscode, log(line)
 *   sidebar                 the chat sidebar (src/host/chat-sidebar.js): current(), show(), onDidChangeLook
 *   newConversationId(o)    index.js's: starts a conversation ({ engine, where, folder? }, `folder` the folder it
 *                           runs in, else the one New Conversation picks) and resolves with its id or ''
 *   manager                 the session manager: has(id), onDidChange
 *   deliver(id, text)       sends a message to a conversation open in this window
 *   toFrontChat(fn)         runs fn on the chat page in front, or on a new conversation's
 *   refsOfFiles(paths)      { refs, note }: the @-references of files (src/host/mentions.js)
 *   isChatTab(tab), sessionOfUri(uri), engineOf(id)
 *   codexFound()            true once Codex's program was found, false once it was looked for and not, else null
 *   codexHome()             optional: Codex's CODEX_HOME folder
 *   newEngine()             optional: the agent New Conversation starts ('codex', 'claude', 'opencode')
 *   codexEngine()           optional: Codex's engine, or null while it has not started
 *   conversationOf(id)      optional: the conversation `id` open in this window, or null
 */
function createCodexCmds(deps) {
  const { vscode } = deps;
  const log = typeof deps.log === 'function' ? deps.log : () => {};
  const config = () => vscode.workspace.getConfiguration(brand.prefix);
  const subs = [];
  const setContext = (key, on) => Promise.resolve(vscode.commands.executeCommand('setContext', key, on)).catch(() => {});
  const engineOf = (id) => { try { return id ? deps.engineOf(id) : ''; } catch (_) { return ''; } };
  const sidebarId = () => { try { return deps.sidebar.current() || ''; } catch (_) { return ''; } };

  /* Resolves true once conversation `id`, just started, is open in this window; false after OPEN_WAIT_MS. */
  function whenOpen(id) {
    return new Promise((resolve) => {
      let timer = null;
      let sub = null;
      const finish = () => {
        if (timer) clearTimeout(timer);
        if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } }
        timer = null;
        sub = null;
        if (!deps.manager.has(id)) { log(`codex commands: ${id} did not open in time for its first message`); resolve(false); return; }
        resolve(true);
      };
      if (deps.manager.has(id)) { finish(); return; }
      sub = deps.manager.onDidChange(() => { if (deps.manager.has(id)) finish(); });
      timer = setTimeout(finish, OPEN_WAIT_MS);
    });
  }
  /* The settings the home page picked for the conversation it started, set before its first message: the approval mode
     (which the engine then keeps for the next new conversation) and plan mode. */
  async function setUp(id, { mode = '', plan = false } = {}) {
    let conv = null;
    try { conv = typeof deps.conversationOf === 'function' ? deps.conversationOf(id) : null; } catch (_) { conv = null; }
    if (!conv || typeof conv.setOption !== 'function') return;
    const options = () => { try { return conv.options() || []; } catch (_) { return []; } };
    const offered = (oid, v) => options().some((o) => o && o.id === oid && Array.isArray(o.values) && o.values.some((x) => x && x.value === v));
    const now = (oid) => (options().find((o) => o && o.id === oid) || {}).value;
    try {
      if (mode && offered('mode', mode) && now('mode') !== mode) await conv.setOption('mode', mode);
      if (plan && offered('collaborationMode', 'plan') && now('collaborationMode') !== 'plan') await conv.setOption('collaborationMode', 'plan');
    } catch (e) { log(`codex commands: setting up ${id} failed: ${(e && e.message) || e}`); }
  }
  /* What the home page attached, as a message carries it: an image file up to MAX_IMAGE_BYTES as an image, the rest
     (and a larger image) as files the agent reads itself. Undefined when none. */
  function attachmentsOf(paths) {
    const images = [];
    const files = [];
    for (const p of paths) {
      const type = IMAGE_TYPES[path.extname(p).toLowerCase()];
      let bytes = null;
      if (type && images.length < MAX_IMAGES) {
        try { if (fs.statSync(p).size <= MAX_IMAGE_BYTES) bytes = fs.readFileSync(p); } catch (_) { bytes = null; }
      }
      if (bytes) images.push({ mediaType: type, data: bytes.toString('base64'), name: path.basename(p) });
      else files.push({ path: p, name: path.basename(p) });
    }
    return images.length || files.length ? { ...(images.length ? { images } : {}), ...(files.length ? { files } : {}) } : undefined;
  }
  /*
   * A new conversation in the sidebar, of `engine` ('' for the agent New Conversation starts), in `folder` when given,
   * sent `text` once it is open. From the home page also: `mode`, the approval mode, and `plan`, plan mode, set before the
   * message; `files`, absolute paths that go with it, which send it with no text.
   */
  async function startInSidebar({ engine = '', text = '', folder = '', mode = '', plan = false, files = [] } = {}) {
    const id = await deps.newConversationId({ engine, where: 'sidebar', ...(folder ? { folder } : {}) });
    if (!id) return '';
    const words = String(text || '');
    const paths = (Array.isArray(files) ? files : []).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, MAX_FILES);
    const settings = { mode: typeof mode === 'string' ? mode : '', plan: plan === true };
    if (!words.trim() && !paths.length && !settings.mode && !settings.plan) return id;
    if (!(await whenOpen(id))) return id;
    if (settings.mode || settings.plan) await setUp(id, settings);
    if (!words.trim() && !paths.length) return id;
    const extra = attachmentsOf(paths);
    try { if (extra) deps.deliver(id, words, extra); else deps.deliver(id, words); } catch (e) { log(`codex commands: sending to ${id} failed: ${(e && e.message) || e}`); }
    return id;
  }
  /* What the sidebar's home page draws of Codex's composer, while Codex is the agent of new conversations: the approval
     modes and the one a new conversation gets, with the menu's question and Learn more. Null otherwise. */
  async function home() {
    let engine = '';
    try { engine = typeof deps.newEngine === 'function' ? String(deps.newEngine() || '') : ''; } catch (_) { engine = ''; }
    if (engine !== 'codex') return null;
    const folders = vscode.workspace.workspaceFolders || [];
    const cwd = folders[0] && folders[0].uri ? folders[0].uri.fsPath : '';
    let given = null;
    try {
      const e = typeof deps.codexEngine === 'function' ? deps.codexEngine() : null;
      if (e && typeof e.newConversationMode === 'function') given = await e.newConversationMode({ cwd });
    } catch (err) { log(`codex commands: the mode of a new conversation: ${(err && err.message) || err}`); }
    const modes = given && Array.isArray(given.modes) ? given.modes.filter((m) => m && typeof m.value === 'string').map((m) => ({ value: m.value, name: String(m.name || m.value), description: String(m.description || '') })) : [];
    return { modes, mode: given && typeof given.mode === 'string' ? given.mode : '', title: CHROME.APPROVAL_TITLE, learn: CHROME.APPROVAL_LEARN };
  }
  const newInSidebar = () => startInSidebar({ engine: 'codex' }).then((id) => !!id);
  const tabBarButton = () => { try { return String(config().get('tabBarButton') || 'tab'); } catch (_) { return 'tab'; } };

  /* ── the context keys of the key bindings ── */
  let tabShown = null;
  const noteTab = () => {
    let on = false;
    try {
      const g = vscode.window.tabGroups.activeTabGroup;
      const t = g ? g.activeTab : undefined;
      on = !!t && deps.isChatTab(t) && engineOf(deps.sessionOfUri(t.input.uri)) === 'codex';
    } catch (_) { on = false; }
    if (on !== tabShown) { tabShown = on; setContext(TAB_IN_FRONT, on); }
  };
  let sidebarShown = null;
  const noteSidebar = () => {
    const on = engineOf(sidebarId()) === 'codex';
    if (on !== sidebarShown) { sidebarShown = on; setContext(SIDEBAR_CODEX, on); }
  };
  /* The page whose message box has the focus, of those that told; null for none. */
  let focusHolder = null;
  let focusShown = null;
  const noteFocus = () => {
    const on = !!focusHolder;
    if (on !== focusShown) { focusShown = on; setContext(COMPOSER_FOCUS, on); }
  };
  if (vscode.window.tabGroups && typeof vscode.window.tabGroups.onDidChangeTabs === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabs(noteTab));
  if (deps.sidebar && typeof deps.sidebar.onDidChangeLook === 'function') subs.push(deps.sidebar.onDidChangeLook(noteSidebar));
  if (deps.manager && typeof deps.manager.onDidChange === 'function') subs.push(deps.manager.onDidChange(() => { noteTab(); noteSidebar(); }));
  noteTab();
  noteSidebar();
  noteFocus();

  /* ── Implement with Codex over TODO comments ── */
  const lensChanged = new vscode.EventEmitter();
  subs.push(lensChanged);
  const lensOn = () => {
    if (vscode.workspace.isTrusted === false) return false;
    let on = true;
    try { on = config().get('codex.commentCodeLens', true) !== false; } catch (_) { on = true; }
    let found = null;
    try { found = typeof deps.codexFound === 'function' ? deps.codexFound() : null; } catch (_) { found = null; }
    return on && found === true;
  };
  const lenses = {
    onDidChangeCodeLenses: lensChanged.event,
    provideCodeLenses(doc, token) {
      if (!lensOn() || !doc || !doc.uri || doc.uri.scheme !== 'file') return [];
      const text = doc.getText();
      if (text.length > MAX_LENS_TEXT) return [];
      let folder = null;
      try { folder = typeof vscode.workspace.getWorkspaceFolder === 'function' ? vscode.workspace.getWorkspaceFolder(doc.uri) : null; } catch (_) { folder = null; }
      const out = [];
      for (const { index, body } of todoComments(text)) {
        if (token && token.isCancellationRequested) break;
        const at = doc.positionAt(index);
        out.push(new vscode.CodeLens(new vscode.Range(at, at), { title: LENS_TITLE, command: COMMANDS.implementTodo,
          arguments: [{ fileName: doc.uri.fsPath, cwd: folder ? folder.uri.fsPath : null, line: at.line + 1, comment: body }] }));
      }
      return out;
    },
  };
  if (vscode.languages && typeof vscode.languages.registerCodeLensProvider === 'function' && typeof vscode.CodeLens === 'function') {
    subs.push(vscode.languages.registerCodeLensProvider({ scheme: 'file' }, lenses));
  }
  async function implementTodo(arg) {
    const a = arg && typeof arg === 'object' ? arg : {};
    const file = typeof a.fileName === 'string' ? a.fileName : '';
    const line = Number(a.line) || 0;
    if (!file || !line || typeof a.comment !== 'string') return false;
    return !!(await startInSidebar({ engine: 'codex', text: todoPrompt({ file, line, comment: a.comment }), folder: folderOfFile(file) }));
  }
  /* The workspace folder `file` is in, as it is when the lens is clicked; '' for a file in none. */
  function folderOfFile(file) {
    let f = null;
    try { f = typeof vscode.workspace.getWorkspaceFolder === 'function' && vscode.Uri ? vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file)) : null; } catch (_) { f = null; }
    return f && f.uri && typeof f.uri.fsPath === 'string' ? f.uri.fsPath : '';
  }

  /* ── Add File to Conversation, from a file tab's context menu ── */
  function addFile(...args) {
    const uri = args.find((a) => a && typeof a === 'object' && typeof a.scheme === 'string' && typeof a.fsPath === 'string');
    const ed = vscode.window.activeTextEditor;
    const target = uri || (ed && ed.document ? ed.document.uri : null);
    if (!target || target.scheme !== 'file') return false;
    const { refs, note } = deps.refsOfFiles([target.fsPath]);
    if (!refs.length) { log(`add file: ${note}`); return false; }
    return deps.toFrontChat((c) => c.compose({ refs }));
  }

  /* ── the commands ── */
  const reg = (id, fn) => subs.push(vscode.commands.registerCommand(id, fn));
  reg(COMMANDS.newInSidebar, () => newInSidebar());
  reg(COMMANDS.openCodex, () => (tabBarButton() === 'sidebar' ? newInSidebar()
    : deps.newConversationId({ engine: 'codex', where: 'tab' }).then((id) => !!id)));
  reg(COMMANDS.openSidebar, async () => {
    if (engineOf(sidebarId()) === 'codex') { await deps.sidebar.show(); return true; }
    return newInSidebar();
  });
  reg(COMMANDS.addFile, (...args) => addFile(...args));
  reg(COMMANDS.implementTodo, (arg) => implementTodo(arg));

  const wantedChanged = new vscode.EventEmitter();
  subs.push(wantedChanged);

  /* ── the pages' Enter ── */
  const pages = new Set();
  const behaviorNow = () => { try { return enterBehavior(config()); } catch (_) { return 'enter'; } };
  const tellEnter = (p) => { try { p.post({ type: 'codexEnter', behavior: behaviorNow() }); } catch (_) { /* the page is gone */ } };

  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e || typeof e.affectsConfiguration !== 'function') return;
    if (e.affectsConfiguration(`${brand.prefix}.codex.commentCodeLens`)) lensChanged.fire();
    if (e.affectsConfiguration(`${brand.prefix}.codex.composerEnterBehavior`) || e.affectsConfiguration(`${brand.prefix}.useCtrlEnterToSend`)) for (const p of pages) tellEnter(p);
    if (['engine', 'model'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) wantedChanged.fire();
  }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => lensChanged.fire()));

  /* ── whether the session list says Codex was not found ── */
  let kept = null;
  const codexKept = () => {
    const now = Date.now();
    if (kept && now - kept.at < WANTED_MS) return kept.on;
    let home = '';
    try { home = typeof deps.codexHome === 'function' ? String(deps.codexHome() || '') : ''; } catch (_) { home = ''; }
    if (!home) home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
    let on = false;
    try { on = fs.statSync(path.join(home, 'sessions')).isDirectory(); } catch (_) { on = false; }
    kept = { at: now, on };
    return on;
  };
  function codexWanted() {
    let c = null;
    try { c = config(); } catch (_) { c = null; }
    if (c && String(c.get('engine') || '') === 'codex') return true;
    if (c && /^codex\//.test(String(c.get('model') || ''))) return true;
    return codexKept();
  }

  /* agentTower.chat.openOnStartup: the sidebar is shown once, as the window starts. */
  try {
    if (config().get('openOnStartup') === true && deps.sidebar && typeof deps.sidebar.show === 'function') {
      Promise.resolve().then(() => deps.sidebar.show()).catch((e) => log(`showing the chat sidebar at start: ${(e && e.message) || e}`));
    }
  } catch (_) { /* no setting to read */ }

  return {
    /*
     * A Codex page's part: `composer` is its codex-composer part (or null), whose onMessage and dispose then take this
     * part's messages first and let it go with the page; the composer part is returned, else this part on its own.
     * `panel` is the page's panel, the sidebar's when panel.inSidebar is true; `post(msg)` sends to the page.
     */
    page(composer, { panel = null, post = () => {} } = {}) {
      const me = { post };
      pages.add(me);
      const inSidebar = () => !!panel && panel.inSidebar === true;
      const focus = (on) => {
        if (on && !inSidebar()) focusHolder = me;
        else if (focusHolder === me) focusHolder = null;
        noteFocus();
      };
      let viewSub = null;
      if (panel && typeof panel.onDidChangeViewState === 'function') {
        try { viewSub = panel.onDidChangeViewState(() => { if (!panel.active) focus(false); }); } catch (_) { viewSub = null; }
      }
      const inner = composer ? { onMessage: composer.onMessage, dispose: composer.dispose } : null;
      const own = {
        onMessage(msg) {
          if (msg && msg.type === 'codexCmdsReady') { tellEnter(me); return true; }
          if (msg && msg.type === 'codexComposerFocus') { focus(msg.on === true); return true; }
          return inner && typeof inner.onMessage === 'function' ? inner.onMessage(msg) : false;
        },
        dispose() {
          pages.delete(me);
          focus(false);
          if (viewSub) { try { viewSub.dispose(); } catch (_) { /* gone */ } }
          if (inner && typeof inner.dispose === 'function') inner.dispose();
        },
      };
      if (!composer) return own;
      composer.onMessage = own.onMessage;
      composer.dispose = own.dispose;
      return composer;
    },
    startInSidebar,
    home,
    codexWanted,
    onDidChangeWanted: wantedChanged.event,
    /* Called when it is learnt whether Codex's program is there: the CodeLens follows. */
    foundChanged: () => lensChanged.fire(),
    dispose() { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } },
  };
}

module.exports = { createCodexCmds, todoComments, todoPrompt, enterBehavior, droppedNote, COMMANDS, TAB_IN_FRONT, COMPOSER_FOCUS, SIDEBAR_CODEX, LENS_TITLE, ENTER_BEHAVIORS, MAX_LENS_TEXT };
