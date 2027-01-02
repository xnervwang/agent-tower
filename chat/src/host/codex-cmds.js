// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands, keys and settings Codex's own VS Code extension has around its panel, for the chat pages' Codex
 * conversations (the page's side is media/codex-cmds.js), and its link over TODO comments for the agent the user picks:
 *
 *   New Chat in ChatGPT Sidebar             a new Codex conversation's page in the chat sidebar, whatever agent New
 *                                           Conversation starts, which starts no thread before its first message
 *                                           (codexPage)
 *   Open Codex                              a new Codex conversation where agentTower.chat.tabBarButton opens one: in the
 *                                           sidebar with `sidebar`, as New Chat in ChatGPT Sidebar, else in a tab, one
 *                                           that waits for its first message there too. It never brings forward one
 *                                           already open; the session list is where an open one is picked
 *   Open Codex Sidebar                      the sidebar, with the Codex conversation it holds, else a new Codex
 *                                           conversation's page in it, as New Chat in ChatGPT Sidebar. The editor title
 *                                           bar's Codex button with tabBarButton set to `sidebar` runs it as Agent
 *                                           Tower: Open Codex Sidebar (tabBarSidebar), a name of the kind Claude
 *                                           Code gives its title bar buttons: Codex's extension has a button named Open
 *                                           Codex Sidebar on that bar
 *   Ctrl+N                                  in a Codex chat tab whose message box has the focus, and in the sidebar while
 *                                           it shows a Codex conversation, a new Codex conversation in the sidebar, the
 *                                           tab staying as it is, as Codex's own key does in its view; elsewhere on a
 *                                           Codex tab the key is VS Code's. The context keys TAB_IN_FRONT, COMPOSER_FOCUS
 *                                           and SIDEBAR_CODEX say so to the key bindings
 *   Add File to Codex Chat                  a file tab's context menu: the whole file, as @-reference, in the chat in front
 *   Implement with Codex                    a CodeLens over each TODO comment of a file of any length, for the agent
 *                                           agentTower.chat.commentCodeLens picks (LENS_AGENTS; Codex unless it is set,
 *                                           none with `off`), while that agent's program is found and the workspace
 *                                           trusted, its title naming the agent (Implement with Claude Code, Codex or
 *                                           OpenCode): a new conversation of that agent in the sidebar, in the workspace
 *                                           folder of the comment's file as Codex's own command starts it, is sent
 *                                           Codex's own request to implement the comment; none for a file in no
 *                                           workspace folder. A Codex one is from implement_todo (its threadSource and
 *                                           its first turn's turnTrigger). One provider serves the three agents: the
 *                                           file is read once for each time VS Code asks for its lenses, and not at all
 *                                           while no lens can show
 *   Open Codex Command Menu                 VS Code's command palette, as Codex's own command opens it
 *   openOnStartup                           agentTower.chat.openOnStartup shows the chat sidebar once the window started
 *   Enter                                   agentTower.chat.codex.composerEnterBehavior, Codex's three: Enter sends
 *                                           (`enter`), Enter sends a single line and Ctrl or Cmd+Enter several
 *                                           (`cmdIfMultiline`), Ctrl or Cmd+Enter sends (`cmdAlways`). Unset, a Codex
 *                                           page follows agentTower.chat.useCtrlEnterToSend as the other pages do
 *   missing program                         whether the session list says Codex was not found (codexWanted): once Codex
 *                                           is the agent of new conversations, a model is set for new Codex conversations, or
 *                                           Codex has kept conversations on this machine (its CODEX_HOME's sessions)
 *   the sidebar's home page                 while Codex is the agent of new conversations and the sidebar's empty view
 *                                           shows its home page (Codex wants a sign-in, or no new conversation's page
 *                                           could be made: src/host/chat-sidebar.js standby), the home page has Codex's
 *                                           composer buttons (home(), media/codex-home.js): the approval mode the
 *                                           conversation it starts gets, "+" and "@" with Files and folders, Goal, Plan
 *                                           mode, Codex's plugins for the window's folder and the folder's files
 *                                           (homeAsk), the model and effort it runs (while Codex lists its models,
 *                                           that they load or could not be listed) and the speeds of that model
 *                                           (homeAsk), IDE context, and the information and chime buttons a
 *                                           conversation's page has (homeTools). What it picked
 *                                           goes to the conversation (startInSidebar): the model and effort as it
 *                                           starts, the mode and plan mode as its own settings before its first
 *                                           message, which carries the files (an image as an image), the plugins named
 *                                           in it and, while IDE context is on, the editor's state; with Goal the words
 *                                           are the conversation's goal, its first message "/goal <the words>" as on
 *                                           Codex's page
 *
 * page(composer, { panel, post, waiting }) wraps a Codex page's part of src/host/codex-composer.js: the page says
 * 'codexCmdsReady' once loaded and 'codexComposerFocus' { on } as its message box gains or loses the focus; it hears
 * 'codexEnter' { behavior, followUp } and 'codexPlace' { where: 'tab' | 'sidebar' }, where the page is, whose background it takes.
 * While Codex has no credentials and its provider takes an OpenAI sign-in, a page in a tab whose conversation waits for
 * its first message (`waiting()`) shows the same sign-in page as the home page (media/codex-signin.js), as Codex's own
 * tab does. Like the home page, it listens for homeCodex { on, signIn } and the sign-in's states, and sends homeSignIn
 * until Codex is signed in.
 * followUp is 'queue' or 'steer', agentTower.chat.codex.followUpQueueMode as Codex's page reads it ('interrupt' is 'steer'),
 * by which the page names its send button while a turn runs; the page hears 'codexEnter' again when that setting changes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const brand = require('../brand');
const engineRegistry = require('../../../src/engines/registry');
const { pluginsForPage, mentionsOf, statusForPage, feedbackOf, FEEDBACK_KINDS, SEND } = require('./codex-composer');
const { serverForPage, hiddenForPage } = require('./codex-chrome');
const { createCodexMcpReauth } = require('./codex-mcp-reauth');
const { followUpModeOf } = require('./codex-settings');

/* The home page's MCP rows, as Codex's home page lists them: only the servers Codex's status list has (`listed`), by
   name, a server whose sign-in Codex does not know said to support none, as Codex's list says it. */
function homeServers(list) {
  return (Array.isArray(list) ? list : []).filter((s) => s && s.listed !== false).map((s) => {
    const row = serverForPage(s);
    return row && !row.how && s.authStatus === 'unknown' ? { ...row, how: 'Auth unsupported' } : row;
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)).slice(0, MAX_SERVERS);
}
const { initOffered, hasAgentsFile, INIT_PROMPT, INIT_EXISTS } = require('../../../src/engines/codex/review-init');
/* The approval mode menu's question and Learn more, as a Codex page's own menu has them. */
const CHROME = require('../../media/codex-chrome.js');
/* How long the home page waits for Codex to list its models before it says they are loading. */
const HOME_MODEL_WAIT_MS = 1500;
/* The most MCP servers the home page's MCP list shows. */
const MAX_SERVERS = 100;

const COMMANDS = Object.freeze({
  newInSidebar: `${brand.prefix}.newCodexConversationInSidebar`,
  openCodex: `${brand.prefix}.openCodex`,
  openSidebar: `${brand.prefix}.openCodexSidebar`,
  tabBarSidebar: `${brand.prefix}.tabBarOpenCodexSidebar`,
  addFile: `${brand.prefix}.addFileToConversation`,
  implementTodo: `${brand.prefix}.implementTodo`,
  commandMenu: `${brand.prefix}.openCodexCommandMenu`,
});
/* A Codex chat tab is the active editor. */
const TAB_IN_FRONT = `${brand.prefix}.codexTabInFront`;
/* The message box of a Codex chat tab has the focus. */
const COMPOSER_FOCUS = `${brand.prefix}.codexComposerFocus`;
/* The chat sidebar shows a Codex conversation. */
const SIDEBAR_CODEX = `${brand.prefix}.sidebarCodex`;
/* The engine ids agentTower.chat.commentCodeLens can name (src/engines/registry.js commentLens), each with the agent
   name the TODO link shows; the setting's only other value is `off`. */
const LENS_AGENTS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.filter((d) => d.commentLens).map((d) => [d.id, d.label])));
const LENS_SETTING = 'commentCodeLens';
const LENS_DEFAULT = 'codex';
const lensTitle = (engine) => `Implement with ${LENS_AGENTS[engine] || LENS_AGENTS[LENS_DEFAULT]}`;
/* Maps a value of agentTower.chat.commentCodeLens to its engine id; '' for `off` or a value the setting does not take. */
const lensAgentOf = (v) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(LENS_AGENTS, v) ? v : '');
/* Where the conversations Implement with Codex starts come from, and what starts their first turn, as Codex names them. */
const IMPLEMENT_TODO = 'implement_todo';
const ENTER_BEHAVIORS = Object.freeze(['enter', 'cmdIfMultiline', 'cmdAlways']);
/* How long a message for a new conversation waits for it to open in this window. */
const OPEN_WAIT_MS = 20000;
/* The files the home page sends with its message, and the images among them sent as images, as large as the chat page
   attaches. */
const MAX_FILES = 50;
const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' });
/* The type a folder among those files is named with, as a conversation's page names one (src/ui/chat-panel.js). */
const FOLDER_TYPE = 'application/x-directory';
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

/* The status bar's words after the chat tabs VS Code did not restore were opened again: "Codex tabs" when `engines`,
   the agents of the tabs reopened, are all Codex, "Claude Code tabs" when they are all Claude, as each agent's own
   extension words it, else "conversation tabs": the agents with an extension of their own (src/engines/registry.js
   officialExtension). */
const DROPPED_AGENT_WORDS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.filter((d) => d.officialExtension).map((d) => [d.id, d.label])));
const droppedNote = (n, engines = []) => {
  const one = Array.isArray(engines) && engines.length > 0 && engines.every((e) => e === engines[0]) ? engines[0] : null;
  const agent = (one && Object.prototype.hasOwnProperty.call(DROPPED_AGENT_WORDS, one) && DROPPED_AGENT_WORDS[one]) || 'conversation';
  return `Reopened ${n} ${agent} tab${n === 1 ? '' : 's'} VS Code did not restore`;
};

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
 *   sidebar                 the chat sidebar (src/host/chat-sidebar.js): current(), show(), open(id), close(),
 *                           onDidChangeLook, and tellHomePage(msg) for its home page
 *   newConversationId(o)    index.js's: starts a conversation ({ engine, where, folder?, viewColumn?, replaces? },
 *                           `folder` the folder it runs in, else the one New Conversation picks, `viewColumn` the
 *                           group of a tab, `replaces` the one that waited it is started in place of) and resolves with
 *                           its id or ''; with `waits` a Codex one that waits for its first message, with no thread
 *   manager                 the session manager: has(id), onDidChange
 *   deliver(id, text)       sends a message to a conversation open in this window
 *   toFrontChat(fn)         runs fn on the chat page in front, or on a new conversation's
 *   refsOfFiles(paths)      { refs, note }: the @-references of files (src/host/mentions.js)
 *   isChatTab(tab), sessionOfUri(uri), engineOf(id)
 *   codexFound()            true once Codex's program was found, false once it was looked for and not, else null
 *   lookProgram(engine)     optional: Promise of whether the program of `engine` ('claude' or 'opencode') is there, true
 *                           or false, null when that cannot be told; asked the first time a lens of that agent is
 *                           wanted, and again after lookAgain() or a change of the settings that name its program
 *   lensReady               optional: a Promise the lens waits for before it shows, such as copying over the value of
 *                           the setting it replaces (src/host/renamed-settings.js)
 *   codexHome()             optional: Codex's CODEX_HOME folder
 *   newEngine()             optional: the agent New Conversation starts ('codex', 'claude', 'opencode')
 *   codexEngine()           optional: Codex's engine, or null while it has not started
 *   conversationOf(id)      optional: the conversation `id` open in this window, or null
 *   tellPage(id, msg)       optional: posts `msg` to the page of conversation `id` once it is ready
 *   newModel()              optional: what new Codex conversations start with besides config.toml: { model, effort,
 *                           efforts }, the model ('codex/…' or '') and effort the settings of new conversations fix, and
 *                           the efforts used last by model (src/engines/start-choice.js)
 *   findFiles(query)        optional: Promise of the window's files for an @ ([{ path, rel, name, folder? }])
 *   ideContext              optional: the IDE context switch every chat page shares, { on(), set(on), text(cwd) }
 *   sound                   optional: the chimes every chat page shares, { on(), set(on) }, which the home page's
 *                           chime button mutes and unmutes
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
     (and a larger image) as files the agent reads itself, a folder named as one, as a conversation's page sends it
     (src/ui/chat-panel.js extraOf). Undefined when none. */
  function attachmentsOf(paths) {
    const images = [];
    const files = [];
    for (const p of paths) {
      const type = IMAGE_TYPES[path.extname(p).toLowerCase()];
      let bytes = null;
      if (type && images.length < MAX_IMAGES) {
        try { if (fs.statSync(p).size <= MAX_IMAGE_BYTES) bytes = fs.readFileSync(p); } catch (_) { bytes = null; }
      }
      let dir = false;
      if (!bytes) { try { dir = fs.statSync(p).isDirectory(); } catch (_) { dir = false; } }
      if (bytes) images.push({ mediaType: type, data: bytes.toString('base64'), name: path.basename(p) });
      else files.push({ path: p, name: path.basename(p), ...(dir ? { mimeType: FOLDER_TYPE } : {}) });
    }
    return images.length || files.length ? { ...(images.length ? { images } : {}), ...(files.length ? { files } : {}) } : undefined;
  }
  /*
   * A new conversation in the sidebar, of `engine` ('' for the agent New Conversation starts), in `folder` when given,
   * sent `text` once it is open. From the home page also: `mode`, the approval mode, and `plan`, plan mode, set before the
   * message, on another agent's home page the mode its box picked (deps.startMode), and `model`, the model picked there,
   * which newConversationId takes for a model of the conversation's agent; `files`, absolute paths that go with it, `images`, the pictures the page attached ({ mediaType, data,
   * name }, at most MAX_IMAGES with the images of `files`), and `documents`, the PDF, text and other files it attached
   * ({ kind, name, mediaType, data }), any of which sends it with no text. Where the conversation takes no images (its
   * attachments()), the pictures do not go with the message: they go to its page as images picked with Attach file
   * (deps.tellPage, 'attachPicked'), which says it in its own words, as it says it of any picture it cannot take; so
   * do the names of the files of a kind it does not take, which its page says it left out. `source`, as Codex names what started a
   * conversation (implement_todo), is the conversation's threadSource and its first turn's turnTrigger. From the page of
   * the sidebar's conversation that waited for this one's first message: `channel`, the channel picked there,
   * `extra`, what goes with the message as that page made it (images, files, mentions, the IDE's state), in place of
   * `files`, `mentions` and `ide`, and `name`, the name it was given there, which this one has from the start: its
   * title from when it opens, and the name its first message gives it (the message's extra.threadName); `replaces`,
   * that conversation's id; and, for that page in a tab, `where` 'tab' and `viewColumn`, its group, where this one opens
   * in place of the sidebar.
   */
  async function startInSidebar({ engine = '', text = '', folder = '', mode = '', plan = false, files = [], images = [], documents = [], model = '', effort = '', goal = false, ide = null, mentions = [], source = '',
    channel = '', extra: given = null, name = '', replaces = '', where = 'sidebar', viewColumn = 0 } = {}) {
    const asked = typeof model === 'string' && /^\S+$/.test(model) ? { model, ...(typeof effort === 'string' && effort ? { effort } : {}) } : {};
    const calledAs = typeof name === 'string' ? name.trim() : '';
    const place = where === 'tab' ? { where: 'tab', ...(Number.isInteger(viewColumn) && viewColumn > 0 ? { viewColumn } : {}) } : { where: 'sidebar' };
    const id = await deps.newConversationId({ engine, ...place, ...(folder ? { folder } : {}), ...asked, ...(source ? { threadSource: source } : {}),
      ...(typeof channel === 'string' && channel ? { channel } : {}), ...(calledAs ? { title: calledAs } : {}), ...(typeof replaces === 'string' && replaces ? { replaces } : {}),
      /* Started for a goal, it keeps Codex's goal tools (the engine's createSession opts.goal). */
      ...(goal === true && String(text || '').trim() ? { goal: true } : {}) });
    if (!id) return '';
    const words = String(text || '');
    const paths = (Array.isArray(files) ? files : []).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, MAX_FILES);
    const made = given && typeof given === 'object' && Object.keys(given).length ? { ...given } : null;
    let pics = made ? [] : (Array.isArray(images) ? images : []).filter((i) => i && typeof i.data === 'string' && i.data && typeof i.mediaType === 'string').slice(0, MAX_IMAGES);
    let docs = made ? [] : (Array.isArray(documents) ? documents : []).filter((d) => d && typeof d.data === 'string' && d.data && ['pdf', 'text', 'file'].includes(d.kind));
    const settings = { mode: typeof mode === 'string' ? mode : '', plan: plan === true };
    if (!words.trim() && !paths.length && !made && !pics.length && !docs.length && !settings.mode && !settings.plan) return id;
    if (!(await whenOpen(id))) return id;
    /* Another agent's mode, which its page sets its own way (Edit automatically is the window's choice), goes through
       the window; Codex's is its approval mode here. */
    if (settings.mode && engineOf(id) !== 'codex' && typeof deps.startMode === 'function') await Promise.resolve(deps.startMode(id, settings.mode)).catch((e) => log(`codex commands: the mode of ${id}: ${(e && e.message) || e}`));
    else if (settings.mode || settings.plan) await setUp(id, settings);
    /* With Goal the words are the conversation's goal, which Codex then works toward: as Codex's page starts a
       conversation with a goal, its first message is "/goal <the goal>", and the goal is set after it. */
    const asGoal = goal === true && !!words.trim();
    if (pics.length && !takesImages(id)) {
      log(`codex commands: ${id} takes no images, so the ${pics.length} picture(s) of its first message go to its page instead`);
      const back = pics.map((i) => ({ name: String(i.name || 'image'), dataUrl: `data:${i.mediaType};base64,${i.data}` }));
      if (typeof deps.tellPage === 'function') Promise.resolve().then(() => deps.tellPage(id, { type: 'attachPicked', images: back })).catch((e) => log(`codex commands: telling the page of ${id}: ${(e && e.message) || e}`));
      pics = [];
    }
    /* The files of a kind the conversation does not take are named to its page, which says it left them out. */
    const taken = docs.filter((d) => takesDocument(id, d.kind));
    if (taken.length < docs.length && typeof deps.tellPage === 'function') {
      const unsupported = docs.filter((d) => !taken.includes(d)).map((d) => String(d.name || 'a file'));
      log(`codex commands: ${id} takes none of ${unsupported.length} file(s) of its first message`);
      Promise.resolve().then(() => deps.tellPage(id, { type: 'attachPicked', refused: { unsupported } })).catch((e) => log(`codex commands: telling the page of ${id}: ${(e && e.message) || e}`));
    }
    docs = taken;
    if (!words.trim() && !paths.length && !made && !pics.length && !docs.length) return id;
    const extra = made || { ...(attachmentsOf(paths) || {}) };
    if (pics.length) extra.images = [...(extra.images || []), ...pics.map((i) => ({ mediaType: i.mediaType, data: i.data, name: String(i.name || 'image') }))].slice(0, MAX_IMAGES);
    if (docs.length) extra.documents = docs.map((d) => ({ kind: d.kind, name: String(d.name || 'Document'), mediaType: String(d.mediaType || ''), data: d.data }));
    const named = made ? [] : mentionsOf(mentions);
    if (named.length) extra.mentions = named;
    const context = !made && ide === true ? ideText(folder) : '';
    if (context) extra.ideContext = context;
    if (source) extra.turnTrigger = source;
    if (calledAs) extra.threadName = calledAs;
    const said = asGoal ? `/goal ${words.trim()}` : words;
    try { if (Object.keys(extra).length) deps.deliver(id, said, extra); else deps.deliver(id, said); } catch (e) { log(`codex commands: sending to ${id} failed: ${(e && e.message) || e}`); }
    if (asGoal) {
      try {
        const e = typeof deps.codexEngine === 'function' ? deps.codexEngine() : null;
        if (e && typeof e.setGoal === 'function') await e.setGoal(id, { objective: words.trim(), status: 'active' });
      } catch (e) { log(`codex commands: setting the goal of ${id} failed: ${(e && e.message) || e}`); }
    }
    return id;
  }
  /* Whether conversation `id` takes a file of kind `kind` ('pdf', 'text', or 'file' for any other), as its page offers
     them (its attachments()): a PDF or a text file where it takes that kind, another file where it takes every file. */
  function takesDocument(id, kind) {
    let conv = null;
    try { conv = typeof deps.conversationOf === 'function' ? deps.conversationOf(id) : null; } catch (_) { conv = null; }
    if (!conv || typeof conv.attachments !== 'function') return false;
    try { const a = conv.attachments() || {}; return kind === 'file' ? a.anyFile === true : a[kind] === true || a.anyFile === true; } catch (_) { return false; }
  }
  /* Whether conversation `id` takes images, as its page offers them (its attachments()); true where it does not say. */
  function takesImages(id) {
    let conv = null;
    try { conv = typeof deps.conversationOf === 'function' ? deps.conversationOf(id) : null; } catch (_) { conv = null; }
    if (!conv || typeof conv.attachments !== 'function') return true;
    try { const a = conv.attachments(); return !a || a.images !== false; } catch (_) { return true; }
  }
  /* The editor's state as Codex is told it, for a message from the home page while IDE context is on. */
  function ideText(folder) {
    const ic = deps.ideContext;
    if (!ic || typeof ic.text !== 'function') return '';
    const folders = vscode.workspace.workspaceFolders || [];
    const cwd = folder || (folders[0] && folders[0].uri ? folders[0].uri.fsPath : '');
    try { return String(ic.text(cwd) || ''); } catch (_) { return ''; }
  }
  const homeFolder = () => { const folders = vscode.workspace.workspaceFolders || []; return folders[0] && folders[0].uri ? folders[0].uri.fsPath : ''; };
  const codexEngine = () => { try { return typeof deps.codexEngine === 'function' ? deps.codexEngine() : null; } catch (_) { return null; } };
  /* The home page's information and chime buttons, as a conversation's page has them: each left out where its
     setting (agentTower.chat.infoButton, .chimeButton) turns it off, and whether the chimes are on. */
  function homeTools() {
    const on = (k) => { try { return config().get(k, true) !== false; } catch (_) { return true; } };
    let chimes = true;
    try { chimes = deps.sound && typeof deps.sound.on === 'function' ? deps.sound.on() !== false : true; } catch (_) { chimes = true; }
    return { info: on('infoButton'), sound: { shown: !!(deps.sound && typeof deps.sound.set === 'function') && on('chimeButton'), on: chimes } };
  }
  /* The home page's asks: Codex's plugins for the window's folder (homePlugins), the files for the words after an @
     (homeFiles), IDE context turned on or off (homeIde), the chimes muted or not (homeSound), a value of its
     information box copied (homeCopy), and its slash menu's Feedback (homeFeedback: { open: true } for the dialog's
     kinds, else the report to send), MCP (homeMcp), Status (homeStatus) and Init (homeInit, with what the page picked).
     Resolves with the answer to post, or null. */
  async function homeAsk(m) {
    const seq = Number(m && m.seq) || 0;
    if (m && m.type === 'homePlugins') {
      const e = codexEngine();
      if (!e || typeof e.pluginList !== 'function') return { type: 'homePlugins', seq, plugins: [] };
      try { const r = await e.pluginList({ cwd: homeFolder() }); return { type: 'homePlugins', seq, plugins: pluginsForPage(r && r.plugins) }; } catch (err) {
        log(`codex commands: the home page's plugins: ${(err && err.message) || err}`);
        return { type: 'homePlugins', seq, plugins: [] };
      }
    }
    if (m && m.type === 'homeFiles' && typeof m.query === 'string') {
      const query = m.query.slice(0, 200);
      let files = [];
      /* A search that failed is said so, for the page to say it could not search as Codex's page says it. */
      let error = '';
      try { files = typeof deps.findFiles === 'function' ? await deps.findFiles(query) : []; } catch (err) {
        error = String((err && err.message) || err || 'unknown error').slice(0, 400);
        log(`codex commands: the home page's files: ${error}`);
      }
      return { type: 'homeFiles', seq, query, ...(error ? { error } : {}), files: (Array.isArray(files) ? files : []).filter((f) => f && typeof f.path === 'string').slice(0, 50)
        .map((f) => ({ path: f.path, rel: String(f.rel || f.name || ''), name: String(f.name || path.basename(f.path)), ...(f.folder ? { folder: true } : {}) })) };
    }
    if (m && m.type === 'homeIde' && typeof m.on === 'boolean' && deps.ideContext && typeof deps.ideContext.set === 'function') {
      try { await deps.ideContext.set(m.on); } catch (err) { log(`codex commands: IDE context: ${(err && err.message) || err}`); }
    }
    if (m && m.type === 'homeSound' && typeof m.on === 'boolean' && deps.sound && typeof deps.sound.set === 'function') {
      try { deps.sound.set(m.on); } catch (err) { log(`codex commands: the chimes: ${(err && err.message) || err}`); }
      return { type: 'homeTools', ...homeTools() };
    }
    if (m && m.type === 'homeCopy' && typeof m.text === 'string' && vscode.env && vscode.env.clipboard) {
      try { await vscode.env.clipboard.writeText(m.text.slice(0, 2000)); } catch (err) { log(`codex commands: copying: ${(err && err.message) || err}`); }
    }
    if (m && m.type === 'homeFeedback') return m.open === true ? { type: 'homeFeedbackOpen', kinds: await feedbackKinds() } : { type: 'homeFeedbackDone', ...(await homeFeedback(m)) };
    if (m && (m.type === 'homeSpeeds' || m.type === 'homeSpeed')) return { type: 'homeSpeeds', seq, speeds: await homeSpeeds(m) };
    if (m && m.type === 'homeMcp') return { type: 'homeMcp', seq, ...(await homeMcp()) };
    if (m && m.type === 'homeStatus') return { type: 'homeStatus', ...(await homeStatus(m)) };
    if (m && m.type === 'homeInit') return homeInit(m);
    if (m && m.type === 'homeSignIn') return homeSignIn(m);
    /* The prompt to reconnect an MCP server whose sign-in expired, as a conversation's page has it. */
    if (m && m.type === 'homeMcpReauth') { homeReauth().ready(); return null; }
    if (m && m.type === 'codexMcpReconnect') { homeReauth().onMessage(m); return null; }
    return null;
  }
  /* The speeds the home page's model popup offers for the model it names (m.model), after the one m.tier picks
     ('homeSpeed', null for standard speed): { tiers: [{ id, name, description }], selected } or null without any. */
  async function homeSpeeds(m) {
    const e = codexEngine();
    if (!e || typeof e.serviceTiers !== 'function') return null;
    const word = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    try {
      if (m.type === 'homeSpeed' && typeof e.setServiceTier === 'function') await e.setServiceTier({ cwd: homeFolder(), tier: word(m.tier, 80) || null });
      const st = await e.serviceTiers({ cwd: homeFolder(), model: word(m.model, 200) });
      const tiers = st && st.available === true && Array.isArray(st.tiers) ? st.tiers.filter((t) => t && word(t.id, 80)).slice(0, 8)
        .map((t) => ({ id: word(t.id, 80), name: word(t.name, 80) || word(t.id, 80), description: word(t.description, 200) })) : [];
      return tiers.length ? { tiers, selected: word(st.selected, 80) || null } : null;
    } catch (err) {
      log(`codex commands: the home page's speeds: ${(err && err.message) || err}`);
      return null;
    }
  }
  let reauthPart = null;
  const homeReauth = () => {
    if (!reauthPart) {
      reauthPart = createCodexMcpReauth({ conversation: { id: '' }, engine: codexEngine, post: (msg) => homeSays(msg), vscode, log });
      subs.push({ dispose: () => reauthPart.dispose() });
    }
    return reauthPart;
  };
  /*
   * The sign-in page of the home page (media/codex-signin.js), while Codex has no credentials and its provider takes an
   * OpenAI sign-in: Codex's own sign-in with ChatGPT or a device code, whose page opens in the browser, or with an API
   * key, which Codex keeps (src/engines/codex/sign-in.js). Its 'envKey' gets the key OPENAI_API_KEY holds, as Codex's
   * page fills its box with it; 'accepted' keeps that the step after a sign-in was seen, for each way of signing in,
   * as Codex's page shows it once. The ChatGPT sign-in's pending state carries its URL, which the page shows to copy;
   * a sign-in that fails comes back to the page as an idle state with the reason in `error`, which the page shows over
   * its question, and in no note besides.
   */
  const SIGNED_KEY = `${brand.prefix}.codexSignInSeen`;
  const seenKinds = () => { try { const v = deps.memo && typeof deps.memo.get === 'function' ? deps.memo.get(SIGNED_KEY, []) : []; return Array.isArray(v) ? v.filter((k) => k === 'chatgpt' || k === 'apiKey') : []; } catch (_) { return []; } };
  /* The sign-in begun here and not ended: { loginId, kind }. */
  let signing = null;
  const openUrl = (url) => { if (/^https:\/\/\S+$/i.test(url) && url.length <= 8000) Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch((err) => log(`codex commands: opening ${url.split('?')[0]}: ${(err && err.message) || err}`)); };
  const failedState = (err) => ({ type: 'homeSignInState', state: 'idle', error: `Sign-in failed: ${String((err && err.message) || err || 'Unknown error').slice(0, 300)}` });
  async function homeSignIn(m) {
    const e = codexEngine();
    const how = String((m && m.how) || '');
    if (how === 'refresh') { if (deps.sidebar && typeof deps.sidebar.refreshHome === 'function') deps.sidebar.refreshHome(); return null; }
    if (how === 'open') { openUrl(typeof m.url === 'string' ? m.url : ''); return null; }
    if (how === 'copy') {
      if (typeof m.text === 'string' && m.text && vscode.env && vscode.env.clipboard) {
        try { await vscode.env.clipboard.writeText(m.text.slice(0, 64)); return { type: 'homeToast', text: 'Copied device code' }; } catch (err) { log(`codex commands: copying the device code: ${(err && err.message) || err}`); }
      }
      return null;
    }
    if (how === 'envKey') return { type: 'homeSignInKey', value: typeof process.env.OPENAI_API_KEY === 'string' ? process.env.OPENAI_API_KEY.slice(0, 1000) : '' };
    if (how === 'accepted') {
      const kind = m.kind === 'apiKey' ? 'apiKey' : 'chatgpt';
      const seen = seenKinds();
      if (!seen.includes(kind) && deps.memo && typeof deps.memo.update === 'function') Promise.resolve(deps.memo.update(SIGNED_KEY, [...seen, kind])).catch(() => {});
      return null;
    }
    if (!e || typeof e.signInStart !== 'function') return { type: 'homeSignInState', state: 'idle' };
    followSignIn();
    if (how === 'cancel') {
      const loginId = String((m && m.loginId) || (signing && signing.loginId) || '');
      signing = null;
      if (loginId && typeof e.signInCancel === 'function') await e.signInCancel({ loginId }).catch(() => false);
      return { type: 'homeSignInState', state: 'idle' };
    }
    if (how === 'apiKey') {
      try {
        await e.signInApiKey({ apiKey: typeof m.apiKey === 'string' ? m.apiKey : '' });
        signing = null;
        return { type: 'homeSignInState', state: 'done', kind: 'apiKey', accepted: seenKinds() };
      } catch (err) {
        return failedState(err);
      }
    }
    if (how === 'chatgpt' || how === 'deviceCode') {
      try {
        const r = await e.signInStart({ how });
        signing = { loginId: String(r.loginId || ''), kind: 'chatgpt' };
        openUrl(String(r.url || ''));
        return how === 'chatgpt' ? { type: 'homeSignInState', state: 'pending', loginId: signing.loginId, url: String(r.url || '') }
          : { type: 'homeSignInState', state: 'device', loginId: signing.loginId, userCode: String(r.userCode || ''), url: String(r.url || '') };
      } catch (err) {
        signing = null;
        return failedState(err);
      }
    }
    return null;
  }
  /* Codex says a sign-in ended: the one begun on the home page ends there, and the home page is drawn anew when it was
     the page's or another way signed Codex in. */
  let signSub = null;
  function followSignIn() {
    if (signSub) return;
    const e = codexEngine();
    if (!e || typeof e.onDidChangeSignIn !== 'function') return;
    try {
      signSub = e.onDidChangeSignIn((c) => {
        const mine = signing && c && c.loginId && c.loginId === signing.loginId;
        if (mine) {
          signing = null;
          if (c.success) signInSays({ type: 'homeSignInState', state: 'done', kind: 'chatgpt', accepted: seenKinds() });
          else signInSays(c.error ? failedState(c.error) : { type: 'homeSignInState', state: 'idle' });
        } else if (c && c.success && !signing) {
          if (deps.sidebar && typeof deps.sidebar.refreshHome === 'function') deps.sidebar.refreshHome();
          for (const p of [...signInPages]) void signInAgain(p);
        }
      });
      if (signSub && typeof signSub.dispose === 'function') subs.push(signSub);
    } catch (_) { signSub = null; }
  }
  /* The sign-in pages open in tabs (page() below), kept as { post }: a sign-in's state goes to each of them as well as
     to the home page. */
  const signInPages = new Set();
  const signInSays = (msg) => {
    homeSays(msg);
    for (const p of signInPages) { try { p.post(msg); } catch (_) { /* the page is gone */ } }
  };
  /* Whether Codex wants a sign-in now: false where that cannot be learnt. */
  async function signInNeeded() {
    const e = codexEngine();
    if (!e || typeof e.signInState !== 'function') return false;
    followAccount();
    try { return (await e.signInState({})).needed === true; } catch (err) { log(`codex commands: whether Codex is signed in: ${(err && err.message) || err}`); return false; }
  }
  /* Page `p` in a tab shows the sign-in page while Codex wants a sign-in, and the conversation's page once it is
     signed in. */
  async function signInAgain(p) {
    const needed = await signInNeeded();
    if (needed) { signInPages.add(p); followSignIn(); } else signInPages.delete(p);
    try { p.post({ type: 'homeCodex', on: true, signIn: needed }); } catch (_) { /* the page is gone */ }
  }
  /* Handles a homeSignIn from the sign-in page in a tab and answers that page. Once the sign-in is done and the
     notice that follows it accepted, the tab shows the conversation's page; the device code's toast becomes the
     page's note. */
  async function tabSignIn(p, m) {
    if (m && m.how === 'refresh') { await signInAgain(p); return; }
    const said = await homeSignIn(m);
    if (!said) return;
    try { p.post(said.type === 'homeToast' ? { type: 'note', text: String(said.text || '') } : said); } catch (_) { /* the page is gone */ }
  }
  /* Codex's account changed: once it wants a sign-in where it did not, as after Log out, the sidebar's empty view is
     drawn again while Codex is the agent of new conversations, so that it shows Codex's sign-in page, as Codex's page
     goes to its sign-in page; signed in again, followSignIn() draws it back. */
  let accountSub = null;
  let wanted = false;
  let wantSeq = 0;
  function followAccount() {
    if (accountSub) return;
    const e = codexEngine();
    if (!e || typeof e.onDidChangeAccountInfo !== 'function' || typeof e.signInState !== 'function') return;
    try {
      accountSub = e.onDidChangeAccountInfo(() => { void signInWanted(e); }) || null;
      if (accountSub && typeof accountSub.dispose === 'function') subs.push(accountSub);
    } catch (_) { accountSub = null; }
  }
  async function signInWanted(e) {
    const n = ++wantSeq;
    let needed = false;
    try { needed = (await e.signInState({})).needed === true; } catch (_) { return; }
    if (n !== wantSeq) return;
    const was = wanted;
    wanted = needed;
    if (!needed || was) return;
    followSignIn();
    if (newEngineNow() === 'codex' && deps.sidebar && typeof deps.sidebar.signInWanted === 'function') deps.sidebar.signInWanted();
  }
  /* The kinds of the home page's Share feedback dialog: Codex's, else the six its page has. */
  async function feedbackKinds() {
    const e = codexEngine();
    try {
      const list = e && typeof e.feedbackKinds === 'function' ? await e.feedbackKinds() : null;
      const kinds = (Array.isArray(list) ? list : []).filter((k) => k && typeof k.id === 'string' && k.id && typeof k.label === 'string' && k.label)
        .map((k) => ({ id: k.id.slice(0, 40), label: k.label.slice(0, 80) }));
      return kinds.length ? kinds : FEEDBACK_KINDS.map((k) => ({ ...k }));
    } catch (_) { return FEEDBACK_KINDS.map((k) => ({ ...k })); }
  }
  /* The home page's Share feedback, sent as a conversation's page sends it once the user says yes to sending it to
     OpenAI, with no conversation: the report and, with includeLogs, Codex's logs. */
  async function homeFeedback(m) {
    const fields = feedbackOf(m, await feedbackKinds());
    if (fields.error) return { ok: false, error: fields.error };
    const e = codexEngine();
    if (!e || typeof e.sendFeedback !== 'function') return { ok: false, error: 'Codex has not started yet.' };
    const what = fields.includeLogs ? 'your report and Codex\'s diagnostic logs' : 'your report';
    const yes = await vscode.window.showWarningMessage('Send this feedback to OpenAI?', { modal: true, detail: `Codex sends ${what} to OpenAI, where they can be used to improve Codex.` }, SEND);
    if (yes !== SEND) return { ok: false, cancelled: true };
    try {
      const r = await e.sendFeedback({ cwd: homeFolder(), ...fields });
      const id = r && typeof r.feedbackId === 'string' ? r.feedbackId.slice(0, 200) : '';
      /* The dialog turns into Codex's Feedback submitted box, with the report's ID (codex-composer.js feedbackDialog). */
      return { ok: true, feedbackId: id };
    } catch (err) {
      log(`codex commands: the home page's feedback: ${(err && err.message) || err}`);
      return { ok: false, error: String((err && err.message) || err).slice(0, 400) };
    }
  }
  /* The home page's MCP list: Codex's MCP servers for the window's folder by name, each on or off and how it signs in. */
  async function homeMcp() {
    const e = codexEngine();
    if (!e || typeof e.mcpServers !== 'function') return { servers: [], error: 'Codex has not started in this window' };
    try {
      const r = await e.mcpServers({ cwd: homeFolder() });
      const servers = homeServers(r && r.servers);
      return { servers };
    } catch (err) {
      log(`codex commands: the home page's MCP servers: ${(err && err.message) || err}`);
      return { servers: [], error: String((err && err.message) || err).slice(0, 400) };
    }
  }
  /* The home page's /status: what Codex's /status shows with no conversation, the account's rate limits, the limit
     named for the model the home page has picked (m.model) among them. */
  async function homeStatus(m) {
    const e = codexEngine();
    if (!e || typeof e.statusInfo !== 'function') return { error: 'Codex has not started yet.' };
    const model = m && typeof m.model === 'string' ? m.model.slice(0, 200) : '';
    try { return { status: statusForPage(await e.statusInfo('', { model })), now: Date.now() }; } catch (err) { return { error: String((err && err.message) || err).slice(0, 400) }; }
  }
  /* The home page's /init: with an AGENTS.md in the window's folder already, nothing is sent and the page says so; else a
     new conversation is sent Codex's request to write one, with what the home page picked, as Codex's home page submits
     its composer with that request in place of its words. */
  async function homeInit(m) {
    const folder = homeFolder();
    if (!initOffered(folder, os.homedir())) return null;
    if (hasAgentsFile(folder)) return { type: 'homeToast', text: INIT_EXISTS };
    const o = m && typeof m === 'object' ? m : {};
    await startInSidebar({ text: INIT_PROMPT, mode: o.mode, plan: o.plan === true, files: o.files, model: o.model, effort: o.effort, ide: typeof o.ide === 'boolean' ? o.ide : null, mentions: o.mentions });
    return null;
  }
  /* The home page follows IDE context turned on another chat page at once, as Codex's does. */
  const homeSays = (msg) => { try { if (deps.sidebar && typeof deps.sidebar.tellHomePage === 'function') deps.sidebar.tellHomePage(msg); } catch (_) { /* no home page */ } };
  if (deps.ideContext && typeof deps.ideContext.onDidChange === 'function') {
    const sub = deps.ideContext.onDidChange((on) => homeSays({ type: 'homeIdeState', on: on === true }));
    if (sub && typeof sub.dispose === 'function') subs.push(sub);
  }
  /* And the chimes muted on another chat page, or its buttons turned off in the settings. */
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e && typeof e.affectsConfiguration === 'function' && ['chime', 'infoButton', 'chimeButton'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) homeSays({ type: 'homeTools', ...homeTools() });
  }));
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
      /* With the conversation host, the calls below come with the host's hello and answer through a connection: the
         view connects first, as making a conversation would, within the connection's time limit. */
      if (e && typeof e.connect === 'function') await e.connect();
      if (e && typeof e.newConversationMode === 'function') given = await e.newConversationMode({ cwd });
    } catch (err) { log(`codex commands: the mode of a new conversation: ${(err && err.message) || err}`); }
    const modes = given && Array.isArray(given.modes) ? given.modes.filter((m) => m && typeof m.value === 'string').map((m) => ({ value: m.value, name: String(m.name || m.value), description: String(m.description || '') })) : [];
    /* The model and effort the new conversation runs, the models Codex lists, and Codex's default; while Codex has not
       listed its models within HOME_MODEL_WAIT_MS the page says they are loading (`modelState`) and `later` settles
       once they are listed or could not be, and without them that they could not be listed. */
    let model = null;
    let modelState = '';
    let later = null;
    try {
      const e = typeof deps.codexEngine === 'function' ? deps.codexEngine() : null;
      const given = typeof deps.newModel === 'function' ? deps.newModel() : null;
      const named = given && typeof given === 'object' ? given : {};
      if (e && typeof e.newConversationModel === 'function') {
        const asked = Promise.resolve(e.newConversationModel({ cwd, model: /^codex\//.test(String(named.model || '')) ? String(named.model) : '',
          effort: String(named.effort || ''), efforts: named.efforts && typeof named.efforts === 'object' ? named.efforts : {} }));
        const waiting = {};
        const first = await Promise.race([asked, new Promise((ok) => setTimeout(() => ok(waiting), HOME_MODEL_WAIT_MS))]);
        if (first === waiting) { modelState = 'loading'; later = asked.then(() => {}, () => {}); } else model = first;
        /* A model Codex does not list, as one config.toml names that model/list marks hidden: its name and efforts from
           Codex's catalog, as a conversation's page has them (codex-chrome.js hiddenForPage); Custom for one it does not
           have. */
        const unlisted = model && typeof model.model === 'string' && model.model && !(Array.isArray(model.models) ? model.models : []).some((x) => x && x.id === model.model);
        if (unlisted && typeof e.catalogModel === 'function') {
          const hidden = hiddenForPage(await Promise.resolve(e.catalogModel({ model: model.model })).catch((err) => { log(`codex commands: the new conversation's model in Codex's catalog: ${(err && err.message) || err}`); return null; }));
          if (hidden) model = { ...model, hidden };
        }
      }
    } catch (err) { modelState = 'failed'; log(`codex commands: the model of a new conversation: ${(err && err.message) || err}`); }
    let ide = null;
    try { ide = deps.ideContext && typeof deps.ideContext.on === 'function' ? deps.ideContext.on() !== false : null; } catch (_) { ide = null; }
    /* Codex with no credentials whose provider takes an OpenAI sign-in: the home page is its sign-in page. */
    let signIn = false;
    try {
      const e = typeof deps.codexEngine === 'function' ? deps.codexEngine() : null;
      followAccount();
      if (e && typeof e.signInState === 'function') { signIn = (await e.signInState({})).needed === true; wanted = signIn; if (signIn) followSignIn(); }
    } catch (err) { log(`codex commands: whether Codex is signed in: ${(err && err.message) || err}`); }
    return { modes, mode: given && typeof given.mode === 'string' ? given.mode : '', title: CHROME.APPROVAL_TITLE, learn: CHROME.APPROVAL_LEARN,
      ...(model && typeof model.model === 'string' && model.model ? { model: modelForPage(model) } : {}), ...(modelState ? { modelState } : {}), ...(later ? { later } : {}),
      ...(ide !== null ? { ide } : {}), tools: homeTools(), init: initOffered(cwd, os.homedir()), ...(signIn ? { signIn: true } : {}) };
  }
  /* newConversationModel()'s answer as the home page takes it, every field checked. */
  function modelForPage(m) {
    const word = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
    return {
      model: word(m.model), effort: word(m.effort, 40),
      models: (Array.isArray(m.models) ? m.models : []).filter((x) => x && typeof x.id === 'string').slice(0, 200)
        .map((x) => ({ id: word(x.id), name: word(x.name) || word(x.id), efforts: (Array.isArray(x.efforts) ? x.efforts : []).filter((v) => typeof v === 'string').slice(0, 12).map((v) => v.slice(0, 40)), defaultEffort: word(x.defaultEffort, 40) })),
      def: m.def && typeof m.def.model === 'string' ? { model: word(m.def.model), effort: word(m.def.effort, 40) } : null,
      ...(m.hidden && typeof m.hidden === 'object' && hiddenForPage({ ...m.hidden, hidden: true }) ? { hidden: hiddenForPage({ ...m.hidden, hidden: true }) } : {}),
    };
  }
  /* Whether conversation `id` waits for its first message with no thread (its standsBy()). */
  const waits = (id) => {
    let c = null;
    try { c = typeof deps.conversationOf === 'function' ? deps.conversationOf(id) : null; } catch (_) { c = null; }
    try { return !!c && typeof c.standsBy === 'function' && c.standsBy() === true; } catch (_) { return false; }
  };
  const newEngineNow = () => { try { return typeof deps.newEngine === 'function' ? String(deps.newEngine() || '') : ''; } catch (_) { return ''; } };
  /*
   * The sidebar on a new Codex conversation's page, which starts no thread before its first message, as Codex's own
   * sidebar opens on its new chat page and starts the conversation with the first message sent there: Codex's
   * thread/start takes no id of ours, and the thread it starts runs config.toml's MCP servers from then on. While Codex
   * is the agent of new conversations that page is the sidebar's empty view (src/host/chat-sidebar.js standby), for
   * which the view lets go of what it holds; otherwise it is a Codex conversation made for the view that waits for its
   * first message (newConversationId's `waits`), whose first message starts the conversation in its place, as the
   * empty view's does, and which opens again as it was where the view shows it again after a restart. `keep`: a Codex
   * conversation the view holds stays, as Open Codex Sidebar shows it; otherwise only one that waits for its first
   * message stays. Resolves whether the view has the page.
   */
  async function codexPage({ keep = false } = {}) {
    const sidebar = deps.sidebar;
    const held = sidebarId();
    if (held && engineOf(held) === 'codex' && (keep || waits(held))) { await sidebar.show(); return true; }
    if (newEngineNow() === 'codex') {
      sidebar.close();
      await sidebar.show();
      return true;
    }
    const id = await deps.newConversationId({ engine: 'codex', where: 'none', waits: true });
    if (!id) return false;
    return !!(await sidebar.open(id));
  }
  const newInSidebar = () => codexPage();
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
  if (deps.manager && typeof deps.manager.onDidChange === 'function') subs.push(deps.manager.onDidChange(() => { noteTab(); noteSidebar(); followAccount(); }));
  noteTab();
  noteSidebar();
  noteFocus();

  /* ── Implement with Claude Code, Codex or OpenCode over TODO comments ── */
  const lensChanged = new vscode.EventEmitter();
  subs.push(lensChanged);
  /* Until deps.lensReady settles the lens shows nowhere, so that a value carried over from the setting it replaces is
     the one it first follows. */
  let lensReady = !deps.lensReady;
  if (!lensReady) {
    Promise.resolve(deps.lensReady).catch(() => {}).then(() => { lensReady = true; lensChanged.fire(); });
  }
  /* For Claude Code and OpenCode, by engine id, whether the program was found: { found }, true or false, null while the
     look is under way or when it cannot be told. */
  const looks = new Map();
  const programFound = (engine) => {
    if (engine === 'codex') { try { return typeof deps.codexFound === 'function' ? deps.codexFound() : null; } catch (_) { return null; } }
    const had = looks.get(engine);
    if (had) return had.found;
    const look = { found: null };
    looks.set(engine, look);
    Promise.resolve().then(() => (typeof deps.lookProgram === 'function' ? deps.lookProgram(engine) : null)).catch(() => null).then((v) => {
      if (looks.get(engine) !== look) return;
      look.found = typeof v === 'boolean' ? v : null;
      if (look.found) lensChanged.fire();
    });
    return null;
  };
  const lookAgain = () => {
    if (!looks.size) return;
    looks.clear();
    lensChanged.fire();
  };
  /* The engine whose lens shows now, or '' when none does. */
  const lensAgent = () => {
    if (!lensReady || vscode.workspace.isTrusted === false) return '';
    let engine = LENS_DEFAULT;
    try { engine = lensAgentOf(config().get(LENS_SETTING, LENS_DEFAULT)); } catch (_) { engine = LENS_DEFAULT; }
    return engine && programFound(engine) === true ? engine : '';
  };
  const lenses = {
    onDidChangeCodeLenses: lensChanged.event,
    provideCodeLenses(doc, token) {
      if (!doc || !doc.uri || doc.uri.scheme !== 'file') return [];
      const engine = lensAgent();
      if (!engine) return [];
      const text = doc.getText();
      let folder = null;
      try { folder = typeof vscode.workspace.getWorkspaceFolder === 'function' ? vscode.workspace.getWorkspaceFolder(doc.uri) : null; } catch (_) { folder = null; }
      const title = lensTitle(engine);
      const out = [];
      for (const { index, body } of todoComments(text)) {
        if (token && token.isCancellationRequested) break;
        const at = doc.positionAt(index);
        out.push(new vscode.CodeLens(new vscode.Range(at, at), { title, command: COMMANDS.implementTodo,
          arguments: [{ fileName: doc.uri.fsPath, cwd: folder ? folder.uri.fsPath : null, line: at.line + 1, comment: body, engine }] }));
      }
      return out;
    },
  };
  if (vscode.languages && typeof vscode.languages.registerCodeLensProvider === 'function' && typeof vscode.CodeLens === 'function') {
    subs.push(vscode.languages.registerCodeLensProvider({ scheme: 'file' }, lenses));
  }
  /* A comment's file outside every workspace folder has no project for the conversation to run in: as with Codex's own
     command, none is started and the output channel says why. The conversation runs on the lens's agent
     (`engine`), or on Codex when the call gives none. */
  async function implementTodo(arg) {
    const a = arg && typeof arg === 'object' ? arg : {};
    const file = typeof a.fileName === 'string' ? a.fileName : '';
    const line = Number(a.line) || 0;
    if (!file || !line || typeof a.comment !== 'string') return false;
    const engine = lensAgentOf(a.engine) || LENS_DEFAULT;
    const folder = folderOfFile(file);
    if (!folder) { log(`${lensTitle(engine)}: no project root found for ${file}`); return false; }
    return !!(await startInSidebar({ engine, text: todoPrompt({ file, line, comment: a.comment }), folder, ...(engine === 'codex' ? { source: IMPLEMENT_TODO } : {}) }));
  }
  /* The workspace folder `file` is in, as it is when the lens is clicked; '' for a file in none. */
  function folderOfFile(file) {
    let f = null;
    try { f = typeof vscode.workspace.getWorkspaceFolder === 'function' && vscode.Uri ? vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file)) : null; } catch (_) { f = null; }
    return f && f.uri && typeof f.uri.fsPath === 'string' ? f.uri.fsPath : '';
  }

  /* ── Add File to Codex Chat, from a file tab's context menu ── */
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
    : deps.newConversationId({ engine: 'codex', where: 'tab', waits: true }).then((id) => !!id)));
  reg(COMMANDS.openSidebar, () => codexPage({ keep: true }));
  reg(COMMANDS.tabBarSidebar, () => codexPage({ keep: true }));
  reg(COMMANDS.addFile, (...args) => addFile(...args));
  reg(COMMANDS.implementTodo, (arg) => implementTodo(arg));
  /* Open Codex Command Menu, as Codex's own: VS Code's command palette. */
  reg(COMMANDS.commandMenu, () => vscode.commands.executeCommand('workbench.action.showCommands'));

  const wantedChanged = new vscode.EventEmitter();
  subs.push(wantedChanged);

  /* ── the pages' Enter ── */
  const pages = new Set();
  const behaviorNow = () => { try { return enterBehavior(config()); } catch (_) { return 'enter'; } };
  const followUpNow = () => { try { return followUpModeOf(config().get('codex.followUpQueueMode')); } catch (_) { return 'queue'; } };
  const tellEnter = (p) => { try { p.post({ type: 'codexEnter', behavior: behaviorNow(), followUp: followUpNow() }); } catch (_) { /* the page is gone */ } };

  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e || typeof e.affectsConfiguration !== 'function') return;
    if (e.affectsConfiguration(`${brand.prefix}.${LENS_SETTING}`)) { looks.clear(); lensChanged.fire(); }
    /* Settings that point at the Claude Code or OpenCode program. */
    if (['claude.channels', 'opencode.path', 'opencode.environment'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) lookAgain();
    if (e.affectsConfiguration(`${brand.prefix}.codex.composerEnterBehavior`) || e.affectsConfiguration(`${brand.prefix}.useCtrlEnterToSend`)
      || e.affectsConfiguration(`${brand.prefix}.codex.followUpQueueMode`)) for (const p of pages) tellEnter(p);
    if (['engine', 'model'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) wantedChanged.fire();
  }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => lensChanged.fire()));
  /* Claude Code's program ships in its extension's folder, so installing or removing an extension can change whether
     that program is found. */
  if (vscode.extensions && typeof vscode.extensions.onDidChange === 'function') subs.push(vscode.extensions.onDidChange(() => lookAgain()));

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
    if (c && String(c.get('codexNewConversationModel') || '').trim()) return true;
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
    page(composer, { panel = null, post = () => {}, waiting = () => false } = {}) {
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
          /* Once loaded, the page hears its Enter and where it is: Codex's page takes the background of where it is,
             the editor's in a tab and the side bar's in the sidebar. */
          if (msg && msg.type === 'codexCmdsReady') {
            tellEnter(me);
            try { post({ type: 'codexPlace', where: inSidebar() ? 'sidebar' : 'tab' }); } catch (_) { /* the page is gone */ }
            let fresh = false;
            try { fresh = !inSidebar() && waiting() === true; } catch (_) { fresh = false; }
            if (fresh) void signInAgain(me);
            return true;
          }
          if (msg && msg.type === 'codexComposerFocus') { focus(msg.on === true); return true; }
          if (msg && msg.type === 'homeSignIn') {
            if (signInPages.has(me)) void tabSignIn(me, msg).catch((err) => log(`codex commands: the sign-in page in a tab: ${(err && err.message) || err}`));
            return true;
          }
          return inner && typeof inner.onMessage === 'function' ? inner.onMessage(msg) : false;
        },
        dispose() {
          pages.delete(me);
          signInPages.delete(me);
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
    homeAsk,
    codexWanted,
    onDidChangeWanted: wantedChanged.event,
    /* Called when it is learnt whether Codex's program is there: the CodeLens follows. */
    foundChanged: () => lensChanged.fire(),
    /* Called when another agent's program may have come or gone, such as after OpenCode was downloaded: the CodeLens
       looks for it again. */
    lookAgain,
    dispose() { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } },
  };
}

module.exports = { createCodexCmds, homeServers, todoComments, todoPrompt, enterBehavior, droppedNote, lensTitle, lensAgentOf, COMMANDS, TAB_IN_FRONT, COMPOSER_FOCUS, SIDEBAR_CODEX,
  LENS_AGENTS, LENS_SETTING, LENS_DEFAULT, ENTER_BEHAVIORS, IMPLEMENT_TODO };
