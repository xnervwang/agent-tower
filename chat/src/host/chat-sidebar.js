// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page in the side bar: a webview view that shows one conversation at a time, of any of the three agents.
 * VS Code 1.106 and later, Cursor aside, have a secondary side bar to contribute to, and the view is there
 * (VIEW_SECONDARY); earlier ones get it in an activity bar container of its own (VIEW), shown by the context key
 * NO_SECONDARY.
 *
 * A conversation goes into the view through the chat editor (src/host/chat-editor.js), as into a tab: the view is
 * wrapped in an object shaped like a webview panel (viewPanel), so the lock that keeps a conversation to one window, the
 * offer to take it over from another and the page itself work as they do in a tab. A conversation already in a tab of
 * this window is brought forward there instead, so that it is never on two pages here. Opening another conversation in
 * the view closes the one it had, as closing that one's tab would; so does closing the view, and taking the
 * conversation over from another window.
 *
 * The conversation shown is kept in the workspace state, so that the view opens it again after a reload or once the view
 * is shown again. With none, while New Conversation starts Claude Code or Codex (deps.standby), the view shows a new
 * conversation's page, as the Claude Code panel's sidebar does: one made for the view, whose program waits for the user
 * (src/ui/chat-panel.js waitToStart), kept in the workspace state as well and shown again while it has had no message,
 * which its first message makes the conversation shown. A Codex one has no thread (its standsBy()): its first message
 * starts another conversation in its place, which open() then shows, and it is never the conversation shown
 * (`startsAnew`). That one takes over the page the view has (inPlaceOf()), as a Claude Code one's first message leaves
 * its page where it is: its page is not loaded again (src/ui/chat-panel.js adoptsPage). What was picked on such a page
 * (noteStandbyPicks()) is kept with it, for the one made for the empty view after a reload. Until then the view has no
 * Close button, and while the conversation is made it shows the block a chat page opens with (src/ui/opening-splash.js),
 * for the agent New Conversation starts (standby.engine()).
 * Otherwise (OpenCode, Codex wanting a sign-in, none made) the view shows its home page, as Codex's sidebar does: Chats,
 * the three conversations of the history list (src/host/history-list.js) active last, which open in the view, and View
 * all (N), which opens that list; and a message box at the bottom whose message starts a conversation in the view, of
 * the agent New Conversation starts. Its send button with the box empty starts one with no message. Once another
 * agent's conversation is among the rows of Chats, each row starts with its agent's letter icon, as a new conversation
 * page's Recent sessions does (src/ui/agent-marks.js rowMarkSet), and on another agent's home page than Codex's the
 * box's placeholder names the agent, in the words of that agent's conversation page (src/ui/agent-marks.js askWords).
 *
 * While that agent is Codex (deps.home()), the home page has what Codex's own has around its message box, drawn by
 * media/codex-home.js, which the page embeds with codex-composer.js and codex-chrome.js: a settings button at the top
 * (Codex settings, Keyboard shortcuts), and under the box "+" and "@" (Files and folders, Goal, Plan mode, Codex's
 * plugins, the folder's files), "/" (Feedback, Goal, IDE context, Init, MCP, Plan mode, Status), the approval mode with
 * Codex's question and Learn more, the information and chime buttons a conversation's page has, the model and effort
 * with Codex's effort box, and IDE context while it is on, each button 28px and round as in Codex's composer. The files
 * picked show over the box, each with a button that takes it out, and go with the message together with the rest
 * (deps.start); the page's asks for plugins and files, IDE context turned on or off, the chimes muted or not, a value of
 * its information copied, the slash menu's Feedback, Init, MCP and Status, and the speeds of the model it runs or one
 * picked (homeSpeeds, homeSpeed), go to deps.ask, Init with what the page picked. While Codex has not listed its models
 * deps.home() says so (modelState 'loading' or 'failed', with `later` settling once they are listed or could not be,
 * when the page is told again), and the page's Retry loading models (homeRetryModels) tells it again. Its centre stays
 * empty: the page draws no Codex mark.
 *
 * On every agent's home page the message takes pictures, as a conversation's page does (media/home-attach.js): pasted
 * into the box, image files dropped from the system, picked with "+" (Codex's Files and folders, the images of what it
 * picks; elsewhere a "+" at the box's bottom left with Attach file, VS Code's open dialog, homeAttachPick, which takes
 * what a drop from the system takes, takeAttached), dragged
 * from VS Code's Explorer (homeDropFiles: on Codex's home page taken as files picked there, on another's made @
 * references as a conversation's page makes them, takeRefs), and drawn
 * with Sketch (media/sketch.js), whose row is in Codex's "+", "@" and "/" and in the other "+", and whose editor's
 * files the page loads from the extension the first time it opens (sketchParts(), `chatUri`). They go with the
 * message that starts the conversation (deps.start `images`), as many and as large as a conversation's page sends. A PDF
 * or a text file dropped from the system or picked with Attach file goes with it too (`documents`, every file dropped
 * on Codex's home page), and the @
 * references its words still name (`files`). A drag of files VS Code took from the page because Shift was not held
 * (homeDropHint) has VS Code say to hold Shift, naming the agent New Conversation starts, as a conversation's page has
 * it said (src/ui/chat-panel.js dropHint).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const newSettings = require('./new-settings');
const openingSplash = require('../ui/opening-splash');
const pageFiles = require('../ui/page-files');
/* The letter icons Chats starts its rows with and the words another agent's box asks in, as a conversation's page has
   them, without its code (../ui/agent-marks.js). */
const agentMarks = require('../ui/agent-marks');
const { pageUri } = require('../../../src/page-mark');
const homeAttach = require('../../media/home-attach.js');
const composer = require('../../media/composer.js');
const homeStarts = require('./home-starts');
const mentions = require('./mentions');
const { pickedDocument } = require('./picked-files');
const engineRegistry = require('../../../src/engines/registry');
/* Undo, Redo and Select All in the right-click menu of the home page's boxes (media/edit-keys.js). */
const editMenu = require('../../../src/edit-menu');

const VIEW = 'agentTower.chat.sidebar';
const VIEW_SECONDARY = 'agentTower.chat.sidebarSecondary';
const VIEWS = Object.freeze([VIEW, VIEW_SECONDARY]);
/* True where VS Code has no secondary side bar, so the view is in its own activity bar container. */
const NO_SECONDARY = 'agentTower.chat.noSecondarySidebar';
/* True while the view holds a conversation, for Close the Sidebar's Conversation in the Command Palette. */
const SHOWS = 'agentTower.chat.sidebarShows';
/* True while the view is on the screen, for Ctrl+N there (package.json), as Claude Code's claude-vscode.sideBarActive:
   VS Code sets no focusedView for a webview view's page. */
const ACTIVE = 'agentTower.chat.sideBarActive';
/* True while the view's page is the chat page that took the focus last (setAhead), so that Ctrl+N there is the view's. */
const AHEAD = 'agentTower.chat.sidebarAhead';
/* 'open' while the history list is open on the view's page, else 'closed': its title bar then has Hide Session History
   in place of Session History, as Claude Code's sidebar has it. */
const HISTORY = 'agentTower.chat.sidebarHistory';
const KEY = 'agentTower.chat.sidebarConversation';
/* The new conversation made for the empty view (deps.standby), as its start() gave it: { id, key, at, startsAnew?,
   picks? }, `picks` what was picked on its page (noteStandbyPicks()). */
const STANDBY_KEY = 'agentTower.chat.sidebarStandby';
/* The sidebar's home page, as the record of which page has the keyboard names it (page-keys.js). */
const HOME = Object.freeze({ page: 'sidebar home' });

/* The home page's words: the heading over the conversations active last, their link to the whole list, the message
   box's placeholder, and the send button's name. */
const EMPTY = 'Chats';
const VIEW_ALL = 'View all';
const PLACEHOLDER = 'Do anything';
const START = 'New Conversation';
const HINT = 'Or right-click a conversation in the Conversations sidebar and choose Open in Sidebar.';
/* Codex's home page: its buttons' names. */
const SETTINGS = 'Settings';
const ADD = 'Add files and more';
const CLEAR_GOAL = 'Clear goal';
const GOAL_WORD = 'Goal';
/* The information button's name, as on a conversation's page. */
const INFO = require('../../media/composer.js').INFO_TITLE;
/* The page files Codex's home page runs, embedded in the page: it loads no file of its own. The message box's keys are
   those of a conversation's page (composer.js, enter-keys.js, codex-cmds.js), and every box's editing keys and
   right-click menu too (edit-keys.js). */
const MEDIA = path.join(__dirname, '..', '..', 'media');
/* Sketch's entry and the home page's pictures come last: sketch.js reads the addresses of the editor's files from its
   own tag's data-sketch, as on a conversation's page. */
const EMBEDDED = Object.freeze(['kit.js', 'codex-composer.js', 'codex-chrome.js', 'slash-match.js', 'codex-home.js', 'edit-keys.js', 'composer.js', 'enter-keys.js', 'codex-cmds.js', 'signin-page.js', 'codex-signin.js', 'codex-mcp-reauth.js',
  'sketch.js', 'home-attach.js', 'home-starts.js', 'tower-tips.js']);
let embedded = null;
const embeddedScripts = () => {
  if (embedded === null) {
    embedded = EMBEDDED.map((f) => {
      try { return fs.readFileSync(path.join(MEDIA, f), 'utf8').replace(/<\/script/gi, '<\\/script'); } catch (_) { return ''; }
    });
  }
  return embedded;
};
/* The style sheets of a conversation's page the home page draws its parts with, each embedded whole, in this order (the
   page loads no file of its own): media/palette.css, each agent's colours, which the others and the history list's
   rows take theirs from; media/codex-feedback-dialog.css, the Share feedback dialog, which the home page
   builds as a conversation's page does (codex-composer.js feedbackDialog); media/codex-model-popup.css, the model
   popup (codex-chrome.js pickerShell); and media/codex-accent.css, the tokens of a Codex page's green, without the rule
   of codex-chat.css that points the theme's colours at them. The tokens take effect while the page is Codex's home
   page (its body's data-look, set on homeCodex), so that Codex's sign-in page over it gets the same green as in a tab
   (codex-signin.css), as do the home page's own buttons (emptyPage). A conversation's page loads each in its place
   among its sheets (src/ui/page-files.js STYLES). */
const HOME_STYLES = Object.freeze(['palette.css', 'codex-feedback-dialog.css', 'codex-model-popup.css', 'codex-accent.css']);
/* Each sheet the home page could not read, with why, for the sidebar to log (createChatSidebar homePage()): the page is
   drawn without it. */
const unread = [];
/* All of media/`file`, as the page's <style> can hold it; '' when it cannot be read, noted in `unread`. */
const sheet = (file) => {
  try { return fs.readFileSync(path.join(MEDIA, file), 'utf8').replace(/<\/style/gi, '<\\/style'); } catch (e) {
    unread.push(`media/${file} (${(e && e.message) || e})`);
    return '';
  }
};
/* All of media/signin-page.css, media/codex-signin.css and media/codex-mcp-reauth.css: Codex's sign-in page over the home
   page, on the shared sign-in page's look that comes first, and its prompt to reconnect an MCP server, as a
   conversation's page has it. */
const signInStyle = () => ['signin-page.css', 'codex-signin.css', 'codex-mcp-reauth.css'].map(sheet).join('\n');
/* All of media/sketch.css: Sketch's mark in the menus and the picture flying into its card. */
const sketchStyle = () => sheet('sketch.css');
/* All of media/tower-tips.css: the day's Agent Tower tip over the message box, its key caps and its link. */
const tipStyle = () => sheet('tower-tips.css');
let homeStyle = null;
/* HOME_STYLES one after another (each ends with a line break), then the sign-in page's, Sketch's and the tip's. */
const embeddedStyle = () => {
  if (homeStyle === null) homeStyle = `${HOME_STYLES.map(sheet).join('')}${signInStyle()}\n${sketchStyle()}\n${tipStyle()}`;
  return homeStyle;
};
/* The most files the home page holds for its message. */
const MAX_PICKED = 50;
/* The home page's asks that go to deps.ask. */
const ASKS = Object.freeze(['homePlugins', 'homeFiles', 'homeIde', 'homeSound', 'homeCopy', 'homeFeedback', 'homeMcp', 'homeStatus', 'homeInit', 'homeSignIn', 'homeMcpReauth', 'codexMcpReconnect', 'homeSpeeds', 'homeSpeed']);
/* The Learn more of Codex's Share feedback dialog: how OpenAI uses the feedback it gets. */
const FEEDBACK_LEARN = 'https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance';
/* The Learn more of Codex's dialog before Full access for a Cyber model: the auto-review settings, as Codex's own links. */
const CYBER_LEARN = 'https://learn.chatgpt.com/docs/sandboxing/auto-review#configuration';
/* How many of the conversations active last the home page lists. */
const RECENT = 3;
/*
 * The home page's Chats, from the history list's rows (src/session-history.js): { rows, total, more, mixed }, each row
 * { key, title, hover, time, mark, agent, other }. On Codex's home page (`codex`) they are Codex's conversations alone,
 * as Codex's own home page lists them: those running, waiting or with a reply nobody has read first, then those active
 * last, at least `recent` of them; each with when it was started, or in its place a mark, 'running' or 'unread', and
 * View all (`more`) only while Codex has more than are listed, `total` counting Codex's. Elsewhere the `recent`
 * conversations of every agent active last, with when each was. `agent` is the name of a row's agent, its source's
 * label in the list; `mixed`, that a row is another agent's than the home page's (`agent` of the options), when every
 * row starts with its agent's mark, and `other`, that this row is. Embedded in the page by its source, so it uses
 * nothing from here.
 */
function homeChats(list, { codex = false, recent = 3, now = Date.now(), age = () => '', agent = '' } = {}) {
  const all = (list && Array.isArray(list.rows) ? list.rows : []).filter((r) => r && typeof r.key === 'string');
  const names = {};
  for (const s of list && Array.isArray(list.sources) ? list.sources : []) if (s && typeof s.id === 'string') names[s.id] = String(s.label || '');
  const view = (r, time, mark) => ({ key: r.key, title: String(r.title || ''), hover: String(r.hover || r.title || ''), time, mark, agent: names[r.s] || '' });
  const marked = (rows) => {
    const mixed = rows.some((r) => r.agent !== agent);
    return { rows: rows.map((r) => ({ ...r, other: mixed && r.agent !== agent })), mixed };
  };
  if (!codex) {
    const rows = all.slice(0, recent).map((r) => view(r, String(r.time || ''), ''));
    return { ...marked(rows), total: Number(list && list.total) || rows.length, more: rows.length > 0 };
  }
  const own = all.filter((r) => r.s === 'codex');
  const state = (r) => (r.runs || r.needs ? 'running' : r.unread ? 'unread' : '');
  const first = own.filter((r) => state(r));
  const picked = first.concat(own.filter((r) => !state(r))).slice(0, Math.max(recent, first.length));
  const rows = picked.map((r) => view(r, state(r) || !(r.createdAt > 0) ? '' : String(age(r.createdAt, now) || ''), state(r)));
  return { rows: rows.map((r) => ({ ...r, other: false })), mixed: false, total: own.length, more: own.length > rows.length };
}
/*
 * A row of the home page's Chats (homeChats), made in document `doc`, with its agent's name in data-agent where it is
 * known: the agent's mark `mark` first where one is given (a copy of one the page's template holds), then its title,
 * and how long ago it was or its state in its place. A marked row tells a screen reader its title, the agent of another
 * agent's row, and its time or state, as a new conversation page's Recent sessions does (media/chat.js paintRecent).
 * Embedded in the page by its source, so it uses nothing from here.
 */
function homeRow(doc, r, mark) {
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'home-row';
  b.title = r.hover;
  if (r.agent) b.setAttribute('data-agent', r.agent);
  const t = doc.createElement('span'); t.className = 'home-title'; t.textContent = r.title;
  const w = doc.createElement('span'); w.className = 'home-time'; w.textContent = r.time;
  const said = r.mark === 'running' ? 'Running' : r.mark === 'unread' ? 'Unread' : '';
  if (r.mark) { w.className = 'home-time home-mark ' + r.mark; w.setAttribute('role', 'img'); w.setAttribute('aria-label', said); }
  if (mark) {
    b.append(mark);
    b.setAttribute('aria-label', [r.title, r.other ? r.agent : '', said || r.time].filter(Boolean).join(', '));
  }
  b.append(t, w);
  return b;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* Codex's home page's icons, drawn here: the home page loads no icon font. */
const GEAR = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.9 1.5h2.2l.4 1.8 1.2.5 1.6-1 1.5 1.5-1 1.6.5 1.2 1.8.4v2.2l-1.8.4-.5 1.2 1 1.6-1.5 1.5-1.6-1-1.2.5-.4 1.8H6.9l-.4-1.8-1.2-.5-1.6 1-1.5-1.5 1-1.6-.5-1.2-1.8-.4V6.9l1.8-.4.5-1.2-1-1.6 1.5-1.5 1.6 1 1.2-.5z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>';
const PLUS = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
/* The menus' and buttons' icons, for media/codex-home.js. */
const stroke = (d) => `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/* 16px, as Codex draws the home page's model button. */
const stroke16 = (d) => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICONS = Object.freeze({
  /* The home page's model button: a gauge whose needle points to the effort, from the lowest at the left to the highest
     at the right, as Codex's changes its icon with the effort. */
  'effort-minimal': stroke16('M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l-4.32 -1.57'),
  'effort-low': stroke16('M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l-2.96 -3.52'),
  'effort-medium': stroke16('M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l0.00 -4.60'),
  'effort-high': stroke16('M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l2.96 -3.52'),
  'effort-xhigh': stroke16('M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l4.32 -1.57'),

  clip: stroke('M10.5 4.5l-5 5a1.4 1.4 0 0 0 2 2l5.2-5.2a2.8 2.8 0 0 0-4-4L3.5 7.5a4.2 4.2 0 0 0 6 6l4-4'),
  target: stroke('M8 2.5a5.5 5.5 0 1 0 5.5 5.5M8 5.2A2.8 2.8 0 1 0 10.8 8M8 8l5-5M11 3h2v2'),
  bulb: stroke('M6 12.5h4M6.5 14h3M8 2a4 4 0 0 0-2.5 7.1c.4.4.7.9.7 1.4V11h3.6v-.5c0-.5.3-1 .7-1.4A4 4 0 0 0 8 2z'),
  plug: stroke('M6 2v3M10 2v3M4.5 5h7v2.5a3.5 3.5 0 0 1-7 0zM8 11v3'),
  file: stroke('M4 1.5h5l3 3v10H4zM9 1.5v3h3'),
  folder: stroke('M1.5 4.5V13h13V5.5H8L6.5 3.5h-5z'),
  reset: stroke('M3 8a5 5 0 1 0 1.5-3.5M3 2.5v3h3'),
  /* Icons for the toolbar's model and IDE context buttons while only their icons show; the approval mode's are Codex's
     own (media/codex-chrome.js modeButtonMark). */
  gauge: stroke('M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l2.8-3.8M4.2 9.8h.1M8 5.8v.1M11.8 9.8h.1'),
  code: stroke('M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5'),
  /* The slash menu's rows Codex's home page adds, and the notes' and the dialog's marks. */
  feedback: stroke('M3 2.5h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7l-3 2.5v-2.5H3a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM5 6h6M5 8.5h4'),
  doc: stroke('M4 1.5h5l3 3v10H4zM9 1.5v3h3M6 8h4M6 10.5h4'),
  server: stroke('M2.5 3h11v4h-11zM2.5 9h11v4h-11zM5 5h.1M5 11h.1'),
  status: stroke('M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l2-4'),
  info: stroke('M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8 7.5v4M8 5h.1'),
  close: stroke('M4 4l8 8M12 4l-8 8'),
  /* The round cross Codex's home page draws on a pill (media/codex-home.js CLEAR_MARK): Goal's under the pointer. */
  clear: '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="currentColor"/><path d="M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2" fill="none" stroke-width="1.4" stroke-linecap="round" style="stroke: var(--vscode-input-background)"/></svg>',
  plus: stroke('M8 4v8M4 8h8'),
  /* Attach file in the "+" of a home page other than Codex's, and the error sign of the banner that says what was left
     out (media/home-attach.js). */
  upload: stroke('M4.5 12.5h-.5a3 3 0 0 1-.3-6 4.2 4.2 0 0 1 8.2-.9 2.8 2.8 0 0 1 .6 5.6M8 8v6M5.8 10.2L8 8l2.2 2.2'),
  error: stroke('M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4'),
  check: stroke('M3.5 8.5l3 3 6-7'),
  chevron: stroke('M6 4l4 4-4 4'),
});
/* `extra`, when given, is the history list's part of the page: { csp, head, tail } (src/host/history-list.js pageParts).
   Without it the page has no list of conversations, and says how to open one in the view instead. Once every part of
   the page listens, the page says homeReady { page } (`page` names this drawing of it). */
/* The home page's message box key settings, which follow a conversation's page, until the host says others
   (homeKeys): Ctrl or Cmd with Enter to send (agentTower.chat.useCtrlEnterToSend), Ctrl+J as a new line
   (agentTower.chat.ctrlJInsertsNewline), and what Enter does while the page is Codex's (codex-cmds.js enterBehavior). */
const BOX_KEYS = Object.freeze({ ctrlEnter: false, ctrlJ: true, behavior: 'enter' });
const boxKeysOf = (k) => ({ ctrlEnter: !!k && k.ctrlEnter === true, ctrlJ: !k || k.ctrlJ !== false,
  behavior: k && ['enter', 'cmdIfMultiline', 'cmdAlways'].includes(k.behavior) ? k.behavior : BOX_KEYS.behavior });

/* `sketch`, when given, is where the Sketch editor's files load from: { csp, files } (sketchParts()); without it the
   page offers no Sketch. `tip`, when given, is what the host says of the day's Agent Tower tip
   (chat/src/host/tower-tip.js info()), which the page draws over its message box (media/tower-tips.js). `ask` is the
   message box's placeholder and name as the page is drawn: the words of the agent New Conversation starts (homeAgent),
   which homeCodex gives again once the page runs. */
function emptyPage(nonce = crypto.randomBytes(16).toString('base64'), extra = null, page = 0, keys = BOX_KEYS, sketch = null, tip = null, ask = PLACEHOLDER) {
  const from = (extra && extra.csp) || (sketch && sketch.csp) || '';
  const src = from ? `${from} ` : '';
  const sketchFiles = sketch && typeof sketch.files === 'string' ? sketch.files : '';
  const arrow = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${src}'unsafe-inline'; script-src ${src}'nonce-${nonce}'; img-src ${src}data:;">
<style>
html, body { height: 100%; margin: 0; }
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); display: flex; flex-direction: column; box-sizing: border-box; padding: 8px 12px 12px; }
#recent { flex: 0 0 auto; }
#recent[hidden] { display: none; }
.home-space:has(> #homeTip:not([hidden])) { display: flex; flex-direction: column; }
#homeTip { margin: auto 0 0; padding: 12px 0 10px; text-align: center; text-wrap: balance; line-height: 1.6; color: var(--vscode-descriptionForeground); }
#homeTip[hidden] { display: none; }
.home-head { color: var(--vscode-descriptionForeground); padding: 4px 0 6px; }
.home-row { display: flex; gap: 8px; align-items: baseline; width: 100%; padding: 4px 0; border: none; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.home-row:hover .home-title, .home-row:focus-visible .home-title { color: var(--vscode-textLink-activeForeground, var(--vscode-foreground)); }
.home-row:focus-visible, #all:focus-visible, #start:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
.home-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-time { flex: 0 0 auto; color: var(--vscode-descriptionForeground); }
/* A row's agent mark, once another agent's conversation is among the rows (homeRow), as a new conversation page's
   Recent sessions draws its own (chat-box.css #recent .recent-mark). */
#rows .recent-mark { flex: none; width: 14px; height: 14px; align-self: center; }
/* A mark with a drawing for each theme shows the theme's (chat-log.css .mark-light, .mark-dark). */
body.vscode-dark .mark-light, body.vscode-high-contrast:not(.vscode-high-contrast-light) .mark-light,
body:not(.vscode-dark):not(.vscode-high-contrast) .mark-dark, body.vscode-high-contrast-light .mark-dark { display: none; }
/* In place of the time on Codex's home page, a conversation's state: a turning ring while it runs, a dot while a reply
   waits to be read. */
.home-mark { align-self: center; width: 8px; height: 8px; box-sizing: border-box; border-radius: 50%; }
.home-mark.unread { background: var(--vscode-charts-blue, var(--vscode-focusBorder)); }
.home-mark.running { border: 1.5px solid color-mix(in srgb, var(--vscode-descriptionForeground) 35%, transparent); border-top-color: var(--vscode-descriptionForeground); animation: home-turn 0.8s linear infinite; }
@keyframes home-turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .home-mark.running { animation: none; } }
#all[hidden] { display: none; }
#all { border: none; background: none; padding: 4px 0; font: inherit; color: var(--vscode-descriptionForeground); cursor: pointer; }
#all:hover { color: var(--vscode-foreground); }
.home-space { flex: 1 1 auto; }
p.hint { color: var(--vscode-descriptionForeground); }
#home { position: relative; flex: 0 0 auto; border: 1px solid var(--vscode-input-border, var(--vscode-widget-border, transparent)); border-radius: 8px; background: var(--vscode-input-background); }
#home:focus-within { border-color: var(--vscode-focusBorder); }
#homeInput { display: block; box-sizing: border-box; width: 100%; min-height: 64px; max-height: 40vh; resize: none; border: none; outline: none; background: transparent; color: var(--vscode-input-foreground); font: inherit; padding: 10px 44px 10px 12px; }
#homeInput::placeholder { color: var(--vscode-input-placeholderForeground); }
#start { position: absolute; right: 8px; bottom: 8px; width: 28px; height: 28px; border: none; border-radius: 50%; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer;
  background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
#start:hover { background: var(--vscode-button-hoverBackground); }
/* On Codex's home page its send button, the main buttons of its Share feedback dialog and of its prompt to reconnect an
   MCP server, and the edge of the focused message box are in a Codex page's green, as on a Codex conversation's page
   (media/codex-accent.css, embedded below): the theme's button colours are pointed at the
   green on those parts alone. The keyboard's focus rings keep the theme's colour, as on a Codex page; a high contrast
   theme keeps its own colours. */
body[data-agent="Codex"]:not(.vscode-high-contrast) :is(#start, .cx-fb-cover, .cx-toasts) { --vscode-button-background: var(--cx-accent-fill); --vscode-button-foreground: var(--cx-on-accent); --vscode-button-hoverBackground: var(--cx-accent-hover); }
body[data-agent="Codex"]:not(.vscode-high-contrast) #home:focus-within { border-color: var(--cx-accent); }
.home-icon { position: absolute; top: 6px; right: 10px; width: 24px; height: 24px; border: none; border-radius: 4px; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer; background: none; color: var(--vscode-icon-foreground, var(--vscode-foreground)); }
.home-icon:hover, .home-tool:hover { background: var(--vscode-toolbar-hoverBackground); }
.home-icon[hidden], #homeTools[hidden], #homeChips[hidden] { display: none; }
#home.codex #homeInput { padding-bottom: 40px; }
/* The toolbar's buttons as Codex's composer has them: 28px high and round, side by side with no room between them, their
   words in 12px. */
#homeTools { position: absolute; left: 8px; bottom: 8px; display: flex; gap: 0; align-items: center; }
.home-tool { height: 28px; min-width: 28px; border: 1px solid transparent; border-radius: 9999px; padding: 0 6px; display: flex; align-items: center; justify-content: center; cursor: pointer; background: none; color: var(--vscode-descriptionForeground); font: inherit; font-size: 12px; line-height: 18px; box-sizing: border-box; }
#homeAdd { width: 28px; padding: 0; }
/* Goal as Codex's toolbar has it while a goal is set: its icon and the word in a pill, the icon a cross under the pointer. */
#homeGoal { gap: 4px; padding: 0 8px; }
#homeGoal .home-goal-icon, #homeGoal .home-goal-x { display: inline-flex; }
#homeGoal .home-goal-x, #homeGoal:hover .home-goal-icon { display: none; }
#homeGoal:hover .home-goal-x { display: inline-flex; }
#homeModel, #homeIde { padding: 0 8px; }
.home-tool.warn { color: var(--vscode-editorWarning-foreground, var(--vscode-foreground)); }
#homeChips { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 8px 0; }
.home-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; border: 1px solid var(--vscode-widget-border, transparent); border-radius: 4px; padding: 1px 2px 1px 6px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
.home-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-chip button { border: none; background: none; color: inherit; cursor: pointer; padding: 0 4px; font: inherit; }
/* The pictures going with the message, as a conversation's page draws them over its box (chat.css .att-chip.att-image):
   a thumbnail 24px by 18px, its name in 11px and × at the right end, on a light fill; in lines that share out the row
   among the cards, two lines of them in sight (three where the view has room to spare) and the rest a scroll away, a
   name cut short keeping its extension, as on a Claude Code page (claude-chat.css #attachments); and on Codex's home
   page in rows 8px apart, as on a Codex page (codex-messages.css). */
:root { --home-fill-control: color-mix(in srgb, var(--vscode-foreground) 10%, transparent); --home-fill-hover: color-mix(in srgb, var(--vscode-foreground) 14%, transparent);
  --home-hairline-strong: color-mix(in srgb, var(--vscode-foreground) 19%, transparent); }
body.vscode-light { --home-fill-control: color-mix(in srgb, var(--vscode-foreground) 7%, transparent); --home-fill-hover: color-mix(in srgb, var(--vscode-foreground) 11%, transparent); }
body.vscode-high-contrast { --home-fill-control: transparent; --home-fill-hover: transparent; --home-hairline-strong: var(--vscode-contrastBorder); }
#homeImages { display: flex; flex-wrap: wrap; gap: 4px; padding: 11px 14px 5px; }
#homeImages[hidden] { display: none; }
body:not([data-agent="Codex"]) #homeImages { --em: var(--vscode-chat-font-size, 13px); --spare: calc(100vh - 400px - 16 * var(--em)); box-sizing: border-box;
  max-height: calc(11px + 2 * 24px + 4px + 5px + clamp(0px, var(--spare) * 999, 28px)); overflow: hidden auto; scrollbar-width: thin; scroll-padding-top: 11px; scroll-snap-type: y mandatory; }
body[data-agent="Codex"] #homeImages { align-items: flex-end; gap: 8px; padding: 12px 12px 4px; }
#homeImages .att-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 260px; min-width: 0; overflow: hidden; box-sizing: border-box; height: 24px; padding: 0 0 0 2px; border: 1px solid transparent; border-radius: 4px; background: var(--home-fill-control); }
body:not([data-agent="Codex"]) #homeImages > .att-chip { --share: min(28 * var(--em), max(50% - 2px, min(100%, (22 * var(--em) + 4px - 100%) * 999))); flex: 1 1 var(--share); max-width: max-content; scroll-snap-align: start; }
body:not([data-agent="Codex"]) #homeImages[data-wide-chips] > .att-chip { flex-basis: min(100%, max(var(--share), 14 * var(--em) + 16px)); }
#homeImages .att-chip > :not(.att-name) { flex-shrink: 0; }
#homeImages .att-chip:hover { background: var(--home-fill-hover); }
#homeImages .att-chip[data-sketch] { cursor: pointer; }
#homeImages .att-chip:focus { outline: none; }
#homeImages .att-chip:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
#homeImages .att-chip img { width: 24px; height: 18px; object-fit: cover; object-position: top; border-radius: 2px; outline: 1px solid var(--home-hairline-strong); outline-offset: -1px; }
#homeImages .att-name { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 11px; }
#homeImages .att-name:has(> .att-name-start) { display: flex; }
#homeImages .att-name > .att-name-start { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: pre; }
#homeImages .att-name > .att-name-end { flex: none; white-space: pre; }
#homeImages .att-name > [data-whole-name]::before { content: "" / attr(data-whole-name); }
#homeImages .att-remove { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 22px; padding: 0; border: none; background: none; font: inherit; color: var(--vscode-descriptionForeground); cursor: pointer; }
#homeImages .att-remove:hover { color: var(--vscode-foreground); }
/* A file going with the message: its icon, its name and ×, as a conversation's page draws a file's card. */
#homeImages .att-chip.att-document { padding-left: 6px; }
#homeImages .home-doc-icon { display: inline-flex; width: 14px; height: 14px; color: var(--vscode-descriptionForeground); }
#homeImages .home-doc-icon svg { width: 14px; height: 14px; }
/* Words for a screen reader alone (media/home-attach.js tellReader). */
.live-say { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* The "+" of a home page other than Codex's, at the box's bottom left and drawn as a Claude Code or OpenCode page draws
   its own (chat.css .tool-btn, claude-composer-footer.css): 26px with rounded corners, in the text colour, the hover's
   fill also while its menu is open; the box keeps the room under its words for it and the send button. */
#homeAttach { position: absolute; left: 8px; bottom: 9px; width: 26px; height: 26px; min-width: 26px; padding: 0; border: none; border-radius: 6px; color: var(--vscode-foreground); }
#homeAttach:hover, #homeAttach[aria-expanded="true"] { background: var(--home-fill-hover); }
body.vscode-high-contrast #homeAttach:hover { background: transparent; outline: 1px dashed var(--vscode-contrastActiveBorder, var(--vscode-focusBorder)); outline-offset: -1px; }
#homeAttach[hidden], #homeNote[hidden] { display: none; }
#home.home-attaching #homeInput { padding-bottom: 40px; }
/* The model and the mode a conversation started here begins with, on a home page other than Codex's
   (media/home-starts.js), where a Claude Code or OpenCode page has them: the model after the "+", the mode before the
   send button, each its name at 12px on a 26px button with rounded corners, the hover's fill also while its menu is
   open; a name too long for half the box is cut with an ellipsis. */
.home-tool.home-start { position: absolute; bottom: 9px; display: block; height: 26px; max-width: calc(50% - 44px); padding: 0 6px; border: none; border-radius: 6px;
  line-height: 26px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--vscode-descriptionForeground); }
#homeStartModel { left: 38px; }
#homeStartMode { right: 40px; }
.home-tool.home-start:hover, .home-tool.home-start[aria-expanded="true"] { background: var(--home-fill-hover); color: var(--vscode-foreground); }
body.vscode-high-contrast .home-tool.home-start:hover { background: transparent; outline: 1px dashed var(--vscode-contrastActiveBorder, var(--vscode-focusBorder)); outline-offset: -1px; }
.home-tool.home-start[hidden] { display: none; }
#home.home-starting #homeInput { padding-bottom: 40px; }
#homeStartPop { width: calc(100vw - 24px); max-width: 320px; max-height: 60vh; overflow-y: auto; }
#homeAttachPop .home-item { align-items: center; }
#homeAttachPop .home-glyph { padding-top: 0; }
/* What a paste, a drop or Attach file left out, at the top of the box, as a Claude Code or OpenCode page says it: the
   error sign, the words with their first sentence brighter, and × to dismiss it. */
#homeNote { display: flex; align-items: flex-start; gap: 7px; padding: 8px 6px 8px 11px; border-bottom: 1px solid var(--home-hairline-strong); border-radius: 7px 7px 0 0;
  background: color-mix(in srgb, var(--vscode-errorForeground) 12%, var(--vscode-input-background)); font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
body.vscode-high-contrast #homeNote { background: transparent; }
#homeNote > .home-glyph { padding-top: 3px; color: var(--vscode-errorForeground); }
.home-note-text { flex: 1 1 auto; min-width: 0; }
.home-note-head { font-weight: 500; }
.home-note-x { flex: none; display: flex; align-items: center; padding: 2px 4px; border: none; border-radius: 4px; background: none; color: var(--vscode-descriptionForeground); cursor: pointer; }
.home-note-x:hover { color: var(--vscode-foreground); background: var(--home-fill-hover); }
.home-pop { position: fixed; z-index: 10; min-width: 200px; max-width: calc(100vw - 16px); padding: 4px; border: 1px solid var(--vscode-menu-border, var(--vscode-widget-border, transparent)); border-radius: 6px; background: var(--vscode-menu-background, var(--vscode-editorWidget-background)); color: var(--vscode-menu-foreground, var(--vscode-foreground)); box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0,0,0,.35)); }
.home-pop[hidden] { display: none; }
.home-pop-title { display: flex; gap: 8px; align-items: baseline; padding: 4px 8px 6px; color: var(--vscode-descriptionForeground); }
.home-pop-title button { border: none; background: none; padding: 0; font: inherit; color: var(--vscode-textLink-foreground); cursor: pointer; }
.home-item { display: flex; gap: 8px; align-items: flex-start; width: 100%; border: none; border-radius: 4px; padding: 5px 8px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.home-item:hover, .home-item:focus-visible { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-menu-selectionForeground, inherit); outline: none; }
.home-item .home-words { flex: 1 1 auto; display: flex; flex-direction: column; }
.home-item .home-desc { color: var(--vscode-descriptionForeground); font-size: 0.92em; }
.home-item .home-check { flex: 0 0 auto; width: 14px; }
/* Codex's message box from top to bottom as Codex's composer: 14px over the first line, two lines of 20px, 8px to the
   toolbar, 8px under it, the 1px border inside those; 16px from the foot of the page. */
#home.codex #homeInput { padding: 13px 44px 8px 11px; line-height: 20px; min-height: 61px; height: 61px; }
/* Codex's message box keeps 8px from the sides of the sidebar, where the conversations over it keep 12px: the room its
   toolbar has for the words of the model and IDE context is then Codex's. */
#home.codex { margin: 0 -4px 4px; }
#home.codex #homeTools { position: static; flex-wrap: wrap; padding: 0 43px 7px 7px; }
#home.codex #start { bottom: 7px; }
.home-tools-gap { flex: 1 1 auto; }
#homeGoal[hidden], #homeModel[hidden], #homeIde[hidden], #homeInfo[hidden], #homeSound[hidden], #homeInfoBox[hidden], .home-fit[hidden] { display: none; }
/* The information and chime buttons, as a conversation's page draws them, and the information box over the message box. */
#homeInfo, #homeSound { flex: 0 0 auto; width: 28px; padding: 0; font-size: 14px; }
/* The two stay 5px apart in the toolbar's row too, as on their own line. */
#homeTools #homeSound { margin-left: 5px; }
#homeSound.muted { opacity: 0.4; text-decoration: line-through; }
/* Where the toolbar's row has no room for them, the two buttons are on a line of their own under it, as Codex's composer
   puts the controls added to it, and the send button stays on the row. */
#homeToolsLine { display: flex; gap: 5px; align-items: center; padding: 0 7px 7px; }
#homeToolsLine[hidden] { display: none; }
#home.codex.home-two-lines #homeTools { padding-bottom: 0; }
#home.codex.home-two-lines #start { bottom: 35px; }
#homeInfoBox { position: absolute; bottom: calc(100% + 6px); z-index: 10; width: 400px; max-width: calc(100vw - 32px); box-sizing: content-box; padding: 8px 10px; font-size: 11px; line-height: 1.5; border: 1px solid var(--vscode-widget-border, transparent); border-radius: 5px; background: var(--vscode-editorWidget-background); color: var(--vscode-editorWidget-foreground, var(--vscode-foreground)); box-shadow: 0 4px 16px var(--vscode-widget-shadow, rgba(0,0,0,.35)); }
.home-info-row { display: flex; align-items: baseline; gap: 10px; padding: 2px 0; }
.home-info-label { flex: 0 0 72px; color: var(--vscode-descriptionForeground); }
.home-info-value { flex: 1 1 auto; min-width: 0; padding: 0; border: none; border-radius: 0; background: none; color: inherit; font: inherit; font-family: var(--vscode-editor-font-family, monospace); text-align: left; word-break: break-all; cursor: pointer; }
.home-info-value.copied { opacity: 0.6; }
/* As Codex's composer: the model and IDE context each in a box that keeps the room its words need while the row has it,
   and gives it up once it has not, when the button shows only its icon (its 1px slot then has none of its own); the
   approval mode only its icon while the page is no wider than 472px, where the footer of Codex's home page composer is
   440px. */
#home.codex #homeTools { flex-wrap: nowrap; }
.home-tool .home-ico { display: none; }
.home-ico { width: 16px; justify-content: center; }
/* IDE context has its icon before its words too, as Codex's composer draws it, and its hidden copy keeps room for both. */
#homeIde .home-ico { display: inline-flex; margin-right: 4px; }
#homeIdeFit .home-fit-size { padding-left: 29px; }
.home-words { white-space: nowrap; }
.home-fit { position: relative; display: flex; flex-direction: row-reverse; align-items: center; min-width: 28px; flex: 1 1 fit-content; }
.home-fit.home-fit-natural { flex: 0 1 auto; }
.home-fit-slot { container: home-fit / inline-size; height: 28px; width: 1px; min-width: 0; flex: 1 1 auto; }
.home-fit-in { position: absolute; inset: 0; display: flex; align-items: center; justify-content: flex-end; pointer-events: none; }
.home-fit-in > * { pointer-events: auto; flex-shrink: 0; }
.home-fit-size { visibility: hidden; max-width: 100%; flex-shrink: 0; overflow: hidden; white-space: nowrap; padding: 0 9px; font-size: 12px; line-height: 18px; }
/* The model's loading bar, Codex's 144px one, giving up room as the row has less, the button with it, as Codex's; its
   slot keeps 1px, so the button never turns to its icon. */
.home-fit.home-fit-loading .home-fit-size { width: 144px; box-sizing: content-box; }
.home-fit.home-fit-loading .home-fit-slot { min-width: 1px; }
.home-fit.home-fit-loading .home-fit-in > * { flex-shrink: 1; min-width: 0; }
@container home-fit (width < 1px) {
  .home-tool .home-words { display: none; }
  .home-tool .home-ico { display: inline-flex; }
  .home-tool { width: 28px; padding: 0; }
  #homeIde .home-ico { margin-right: 0; }
}
@media (max-width: 472px) {
  #homeMode .home-ico { display: inline-flex; }
  #homeMode .home-words { display: none; }
  #homeMode { flex: none; width: 30px; padding: 0 6px; }
}
.home-glyph { flex: 0 0 auto; display: inline-flex; width: 16px; justify-content: center; padding-top: 1px; color: var(--vscode-icon-foreground, var(--vscode-foreground)); }
/* The approval mode's icon takes the button's colour, so Full access's shows in the warning colour, as on Codex's
   panel. */
#homeMode .home-glyph { color: inherit; }
/* The model's gauge in the colour of Codex's lesser icons. */
#homeModel .home-glyph { color: var(--vscode-descriptionForeground); }
.home-pop.home-menu { width: calc(100vw - 24px); max-width: 420px; max-height: 60vh; overflow-y: auto; }
.home-group { padding: 6px 8px 2px; color: var(--vscode-descriptionForeground); font-size: 0.92em; }
.home-item.active { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-menu-selectionForeground, inherit); }
.home-words.home-line { flex-direction: row; gap: 6px; align-items: baseline; min-width: 0; overflow: hidden; white-space: nowrap; }
.home-line .home-desc { overflow: hidden; text-overflow: ellipsis; }
.home-hint-row { color: var(--vscode-descriptionForeground); }
/* The effort as Codex's slider draws it, in the model popup whose box, head and list are drawn by
   media/codex-model-popup.css, embedded below: the effort's name at 14px in the chart blue's tint. */
.home-effort-name { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--home-effort-tint); }
.home-pair-effort { color: var(--vscode-descriptionForeground); }
/* Codex's track: 24px, a faint fill of the text colour with a hairline inside and no focus ring; its stops 4px ticks
   (those under the fill lighter), each taking a click around it, and the effort a white 28px knob. */
.home-effort-track { position: relative; height: 24px; margin: 0; border-radius: 12px; background: color-mix(in srgb, var(--vscode-foreground) 10%, transparent); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--vscode-foreground) 8%, transparent); }
.home-effort-track:focus, .home-effort-track:focus-visible { outline: none; }
.home-effort-fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 12px; background: var(--vscode-charts-blue); }
.home-effort-stop { position: absolute; top: 50%; width: 4px; height: 4px; margin: 0; padding: 0; border: 0; border-radius: 50%; transform: translate(-50%, -50%); background: color-mix(in srgb, var(--vscode-descriptionForeground) 50%, transparent); opacity: 1; cursor: pointer; }
.home-effort-stop:not(.current)::before { content: ""; position: absolute; inset: -10px -8px; }
.home-effort-stop.filled { background: rgb(255 255 255 / 0.3); }
/* A stop under the pointer twice its size and a shade darker, as Codex's, but not while the track is pressed (codex-chrome.js pickerDrag). */
.home-effort-track:not([data-pointer-down="true"]) .home-effort-stop:not(.current):hover { transform: translate(-50%, -50%) scale(2); filter: brightness(.85); }
.home-effort-stop.current { width: 28px; height: 28px; background: #fff; border: 0.5px solid color-mix(in oklab, var(--vscode-foreground) 12%, transparent); box-shadow: 0 0 2px rgb(0 0 0 / 0.1); box-sizing: border-box; }
.home-tip { position: fixed; z-index: 11; max-width: 260px; padding: 4px 8px; border: 1px solid var(--vscode-widget-border, transparent); border-radius: 4px; background: var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background)); color: var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground)); }
.home-tip-sub { color: var(--vscode-descriptionForeground); }
/* A hover centred on its button, its lines centred too, and a key drawn as a small button in it. */
.home-tip.home-tip-center { text-align: center; }
.home-tip-key { display: inline-block; margin: 0 2px; padding: 0 4px; border: 1px solid var(--vscode-widget-border, color-mix(in srgb, var(--vscode-foreground) 20%, transparent)); border-radius: 4px; background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); font-size: 11px; line-height: 16px; }
#home.codex #start { right: 7px; }
/* The slash menu's arrow on MCP, and MCP's list as Codex's home page draws it, none to pick: 8px from the page's sides
   and 4px over the message box, each server two lines 42px apart, its name and whether it is on at 12px, how it signs
   in under them at 11px, the whole row dimmed to half. */
.home-sub { flex: 0 0 auto; margin-left: auto; padding-left: 6px; color: var(--vscode-descriptionForeground); }
.home-pop.home-mcp { width: calc(100vw - 26px); margin-top: 2px; padding: 4px; border: 1px solid color-mix(in srgb, var(--vscode-foreground) 8%, transparent); border-radius: 16px; background: var(--vscode-input-background, var(--vscode-editorWidget-background)); box-shadow: none; font-size: 12px; line-height: 1.42857; }
.home-mcp-row { padding: 4px 8px; color: var(--vscode-descriptionForeground); opacity: 0.5; cursor: default; }
.home-mcp-line { display: flex; gap: 8px; align-items: center; min-width: 0; white-space: nowrap; }
.home-mcp-name { min-width: 0; max-width: 60%; overflow: hidden; text-overflow: ellipsis; }
.home-mcp-state { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.home-mcp-auth { padding-top: 2px; font-size: 11px; line-height: 1.33333; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Status's box over the message box, as Codex's /status draws it there: its rows in the editor's font, one under the
   other, its foot on the message box's edge; however long an error it says, its rows scroll and Close stays in view. */
.home-status { position: absolute; left: 13px; right: 13px; bottom: 100%; box-sizing: border-box; display: flex; flex-direction: column; max-height: 60vh; container-type: inline-size; padding: 8px 12px 10px; border: 1px solid color-mix(in srgb, var(--vscode-foreground) 5%, transparent); border-bottom: none; border-radius: 12px 12px 0 0; background: var(--vscode-input-background); color: var(--vscode-foreground); }
.home-status-head { display: flex; flex: none; justify-content: space-between; align-items: center; margin-bottom: 6px; color: var(--vscode-descriptionForeground); }
.home-status-close { border: none; background: none; padding: 0; font: inherit; color: var(--vscode-descriptionForeground); cursor: pointer; }
.home-status-close:hover { color: var(--vscode-foreground); }
.home-status-rows { display: grid; grid-template-columns: 1fr; row-gap: 4px; min-height: 0; overflow-y: auto; overflow-wrap: anywhere; font-family: var(--vscode-editor-font-family, monospace); font-size: 11px; line-height: 1.625; }
/* Wide enough, its labels and values in two columns, as Codex's. */
@container (min-width: 384px) { .home-status-rows { grid-template-columns: max-content minmax(0, 1fr); column-gap: 16px; } .home-status-section, .home-status-rows > .home-status-value:only-child { grid-column: 1 / -1; } }
.home-status-label { color: var(--vscode-descriptionForeground); }
.home-status-value.warn { color: var(--vscode-editorWarning-foreground, var(--vscode-foreground)); }
.home-status-section { font-weight: 600; }
/* Each agent's colours, the Share feedback dialog, the model popup and a Codex page's green: the same sheets a
   conversation's page has (HOME_STYLES), then Codex's sign-in page's and Sketch's. */
${embeddedStyle()}
/* A note at the top of the page, as Codex's home page gives one. */
.home-toast { position: fixed; top: 8px; left: 8px; right: 8px; z-index: 30; display: flex; gap: 10px; align-items: flex-start; box-sizing: border-box; padding: 12px 14px; border: 1px solid color-mix(in srgb, var(--vscode-foreground) 8%, transparent); border-radius: 12px; background: var(--vscode-editorWidget-background, var(--vscode-input-background)); color: var(--vscode-foreground); box-shadow: 0 8px 24px rgb(0 0 0 / 0.3); }
.home-toast .home-glyph { padding-top: 2px; color: var(--vscode-descriptionForeground); }
.home-toast-text { flex: 1 1 auto; min-width: 0; line-height: 1.6; }
.home-toast-x { flex: 0 0 auto; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; border: none; border-radius: 4px; background: none; color: var(--vscode-descriptionForeground); cursor: pointer; padding: 0; }
/* Persistent apart from the track, as on Codex's slider: a round button 8px after it, with Codex's infinity mark; while
   it is the effort, the track and the button are one band in Persistent's colours, each stop a faint dot, and the
   effort's name in its colour. */
/* Codex's colours for Ultra and Persistent, from the theme's chart purple and blue as Codex derives them (the same as a
   conversation's page, media/codex-chrome.css). */
:root { --home-chart-purple: var(--vscode-charts-purple, #b180d7); --home-chart-blue: var(--vscode-charts-blue, #59a4f9);
  --home-purple-deep: color-mix(in srgb, var(--home-chart-purple) 36%, black); --home-persistent: color-mix(in srgb, var(--home-chart-purple) 52%, black);
  --home-persistent-text: color-mix(in srgb, var(--home-chart-purple) 50%, white); --home-effort-tint: color-mix(in srgb, var(--home-chart-blue) 25%, white); }
body.vscode-light, body.vscode-high-contrast-light { --home-persistent-text: var(--home-persistent); --home-effort-tint: color-mix(in srgb, var(--home-chart-blue) 68%, black); }
.home-effort-name.home-max { color: var(--home-chart-purple); }
.home-effort-track.max .home-effort-fill { background: linear-gradient(90deg, color-mix(in srgb, var(--home-chart-blue) 60%, var(--home-chart-purple)), var(--home-chart-purple) 55%, color-mix(in srgb, var(--home-chart-purple) 72%, var(--home-chart-blue))); }
.home-effort-track.max .home-effort-stop:not(.current) { opacity: 0; transform: translate(-50%, -50%) scale(0.75); }
.home-effort-row { display: flex; align-items: center; gap: 8px; }
/* The band's lights are laid over it. */
.home-effort-row { position: relative; }
.home-effort-row .home-effort-track { flex: 1 1 auto; margin-right: 0; }
.home-effort-persistent { position: relative; z-index: 1; flex: none; display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin: 0; padding: 0; border: 1px solid color-mix(in srgb, var(--vscode-foreground) 12%, transparent); border-radius: 50%; background: #fff; color: rgb(0 0 0 / 0.6); cursor: pointer; box-sizing: border-box; }
body.vscode-light .home-effort-persistent:not(.current), body.vscode-high-contrast-light .home-effort-persistent:not(.current) { color: color-mix(in srgb, var(--vscode-foreground) 60%, transparent); }
.home-effort-persistent.current { border-color: transparent; color: var(--home-persistent); }
.home-effort-row.orbit { border-radius: 14px; background: linear-gradient(90deg, var(--home-purple-deep) 0% 20%, var(--home-persistent) 43%, var(--home-purple-deep) 65% 84%, var(--home-persistent) 100%); }
.home-effort-row.orbit .home-effort-track { background: transparent; box-shadow: none; }
.home-effort-row.orbit .home-effort-fill { display: none; }
.home-effort-row.orbit .home-effort-stop { width: 4px; height: 4px; background: rgb(255 255 255 / 0.3); opacity: 1; }
.home-effort-sparks { position: absolute; left: 0; top: 50%; width: 100%; height: 24px; transform: translateY(-50%); pointer-events: none; }
.home-effort-name.home-orbit { color: var(--home-persistent-text); }
</style>${extra && extra.head ? extra.head : ''}</head>
<body data-look="panel"${tip ? ` data-tower-tip="${esc(JSON.stringify(tip)).replace(/"/g, '&quot;')}"` : ''}><button id="homeSettings" class="home-icon" type="button" hidden title="${esc(SETTINGS)}" aria-label="${esc(SETTINGS)}" aria-haspopup="menu">${GEAR}</button>
<div id="recent" hidden><div id="empty" class="home-head">${esc(EMPTY)}</div><div id="rows"></div><button id="all" type="button"></button><template id="agentMarks">${agentMarks.rowMarkSet()}</template></div>
<div class="home-space">${extra ? '' : `<p class="hint">${esc(HINT)}</p>`}<p id="homeTip" hidden></p></div>
<form id="home"><div id="homeNote" role="alert" hidden><span class="home-glyph">${ICONS.error}</span><span class="home-note-text"></span><button class="home-note-x" type="button" title="${esc(homeAttach.WORDS.dismiss)}" aria-label="${esc(homeAttach.WORDS.dismiss)}">${ICONS.close}</button></div><div id="homeChips" hidden></div><div id="homeImages" hidden></div><textarea id="homeInput" rows="3" placeholder="${esc(ask)}" aria-label="${esc(ask)}"></textarea><button id="homeAttach" class="home-tool" type="button" title="${esc(homeAttach.WORDS.add)}" aria-label="${esc(homeAttach.WORDS.add)}" aria-haspopup="menu" hidden>${PLUS}</button><button id="homeStartModel" class="home-tool home-start" type="button" aria-haspopup="menu" hidden></button><button id="homeStartMode" class="home-tool home-start" type="button" aria-haspopup="menu" hidden></button><div id="homeTools" hidden><button id="homeAdd" class="home-tool" type="button" aria-label="${esc(ADD)}" aria-haspopup="menu">${PLUS}</button><button id="homeMode" class="home-tool" type="button" aria-haspopup="menu"></button><button id="homeInfo" class="home-tool" type="button" title="${esc(INFO)}" aria-label="${esc(INFO)}" hidden>&#8505;</button><button id="homeSound" class="home-tool" type="button" hidden>&#9834;</button><button id="homeGoal" class="home-tool" type="button" aria-label="${esc(CLEAR_GOAL)}" hidden><span class="home-goal-icon" aria-hidden="true">${ICONS.target}</span><span class="home-goal-x" aria-hidden="true">${ICONS.clear}</span><span class="home-goal-word">${esc(GOAL_WORD)}</span></button><span class="home-tools-gap"></span><span id="homeModelFit" class="home-fit" hidden><span class="home-fit-slot"><span class="home-fit-in"><button id="homeModel" class="home-tool" type="button" aria-haspopup="dialog" hidden></button></span></span><span class="home-fit-size" aria-hidden="true"></span></span><span id="homeIdeFit" class="home-fit home-fit-natural" hidden><span class="home-fit-slot"><span class="home-fit-in"><button id="homeIde" class="home-tool" type="button" aria-pressed="true" hidden>IDE context</button></span></span><span class="home-fit-size" aria-hidden="true">IDE context</span></span></div><div id="homeToolsLine" hidden></div><button id="start" type="submit" title="${esc(START)}" aria-label="${esc(START)}">${arrow}</button><div id="homeInfoBox" role="dialog" hidden></div></form>
<div id="homePop" class="home-pop" role="menu" hidden></div><div id="homeAttachPop" class="home-pop" role="menu" hidden></div><div id="homeStartPop" class="home-pop" role="menu" hidden></div>
${embeddedScripts().map((code, i) => `<script nonce="${nonce}"${EMBEDDED[i] === 'sketch.js' && sketchFiles ? ` data-sketch="${esc(sketchFiles).replace(/"/g, '&quot;')}"` : ''}>${code}</script>`).join('')}
<script nonce="${nonce}">const vscode = acquireVsCodeApi();
window.ChatVsCodeApi = () => vscode;
const box = document.getElementById('homeInput');
const C = window.ChatComposer, EK = window.EnterKeys;
const MAC = /Mac/.test(navigator.platform || '');
/* Select All, Undo and Redo in every box but the message box, whose own keydown takes them, and every box's right-click
   menu, as VS Code's own boxes have them (media/edit-keys.js). */
if (window.EditKeys) window.EditKeys.install(document, { mac: MAC, codex: () => document.body.dataset.look === 'codex', post: (m) => vscode.postMessage(m) });
/* \`next\` in the box, the caret at \`caret\`, through the browser's editing so that Undo takes it back, as a conversation's
   page puts in what its lists pick (media/chat.js putBox); false where the browser would not. */
const putIn = (next, caret) => {
  const edit = C && C.boxEdit(box.value, next);
  let done = !edit;
  if (edit) {
    box.focus();
    box.setSelectionRange(edit.start, edit.end);
    try { done = document.execCommand(edit.insert ? 'insertText' : 'delete', false, edit.insert) === true; } catch (_) { done = false; }
    if (box.value !== next) { box.value = next; done = false; }
  }
  box.setSelectionRange(caret, caret);
  return done;
};
/* The pictures that go with the message and Sketch (media/home-attach.js), made after Codex's part, whose "+", "@"
   and "/" offer Sketch through it. */
let HA = null;
/* Codex's part of the page (media/codex-home.js): what it picked goes with the message. */
const CX = window.CodexHome ? window.CodexHome.create({ api: vscode, box, put: putIn, icons: ${JSON.stringify(ICONS)}, kit: () => window.agentTowerKit,
  sketch: { row: () => (HA ? HA.sketchRow() : false), offered: () => !!HA && HA.sketchOffered(), open: () => { if (HA) HA.openSketch(); } } }) : null;
HA = window.HomeAttach ? window.HomeAttach.create({ doc: document, win: window, api: vscode, box, C, Sketch: window.ChatSketch || null, icons: ${JSON.stringify({ upload: ICONS.upload, plus: ICONS.plus, file: ICONS.file })},
  codex: { toast: (t) => { if (CX) CX.toast(t); }, goal: () => !!CX && CX.goalOn(), holdDialog: window.CodexChrome ? window.CodexChrome.holdDialog : null } }) : null;
/* The mode and the model a conversation started here begins with, on a home page other than Codex's
   (media/home-starts.js). */
const HS = window.HomeStarts ? window.HomeStarts.create({ doc: document, win: window, api: vscode, box,
  buttons: { mode: document.getElementById('homeStartMode'), model: document.getElementById('homeStartModel') }, pop: document.getElementById('homeStartPop') }) : null;
const go = () => {
  const carried = HA ? HA.message(box.value) : { images: [], documents: [], files: [] };
  vscode.postMessage({ type: 'start', text: box.value, ...(CX ? CX.picks(box.value) : {}), ...(HS ? HS.picks() : {}), ...(carried.images.length ? { images: carried.images } : {}),
    ...(carried.documents.length ? { documents: carried.documents } : {}), ...(carried.files.length ? { refs: carried.files } : {}) });
  box.value = '';
};
window.addEventListener('message', (ev) => { if (CX) CX.onMessage(ev.data); if (HA) HA.onMessage(ev.data); if (HS) HS.onMessage(ev.data); });
/* Codex's prompt to reconnect an MCP server whose sign-in expired, as on a conversation's page (media/codex-mcp-reauth.js). */
const RA = window.CodexMcpReauth ? window.CodexMcpReauth.create({ api: vscode, document, el: (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; },
  icon: (n) => { const e = document.createElement('span'); e.className = 'home-glyph'; e.innerHTML = (${JSON.stringify({ info: ICONS.info, close: ICONS.close })})[n] || ''; return e; } }) : null;
window.addEventListener('message', (ev) => { const m = ev.data; if (!RA || !m) return; if (m.type === 'homeCodex' && m.on) vscode.postMessage({ type: 'homeMcpReauth' }); else RA.onMessage(m); });
/* On Codex's home page the right-click menu has New Chat in ChatGPT Sidebar (package.json webview/context); on its
   sign-in page it does not. */
window.addEventListener('message', (ev) => { const m = ev.data; if (!m || m.type !== 'homeCodex') return; const html = document.documentElement;
  if (m.on && !m.signIn) html.dataset.vscodeContext = JSON.stringify({ agentTowerCodexNewChatMenu: true }); else delete html.dataset.vscodeContext;
  if (m.on) document.body.dataset.agent = 'Codex'; else delete document.body.dataset.agent;
  document.body.dataset.look = m.on ? 'codex' : 'panel'; });
document.getElementById('home').addEventListener('submit', (e) => { e.preventDefault(); go(); });
/* The message box's keys, as a conversation's page has them (media/chat.js): Select All, Undo and Redo done in the box,
   since VS Code gives Undo and Redo to the chat tab in front, when it is one, rather than to this view; Alt+Enter, and
   Ctrl+J except on Codex's home page, a new line; Enter or Ctrl+Enter (Cmd+Enter on a Mac) sends by the settings,
   Codex's own on its home page. While one of its lists is open, Codex's part takes the keys. */
let boxKeys = ${JSON.stringify(boxKeysOf(keys))};
window.addEventListener('message', (ev) => { const m = ev.data; if (m && m.type === 'homeKeys') boxKeys = { ctrlEnter: m.ctrlEnter === true, ctrlJ: m.ctrlJ !== false, behavior: String(m.behavior || 'enter') }; });
let chordSecond = false;
const chords = EK.chordWatch();
document.addEventListener('keydown', (e) => { chordSecond = chords(e); }, true);
/* On a Mac Ctrl+F and Ctrl+P in the box move its caret and go no further, as on a conversation's page; Codex's home page
   leaves them to VS Code, as Codex's own does. */
document.addEventListener('keydown', (e) => { if (document.body.dataset.look !== 'codex' && EK.macFieldKey(e, MAC, document.activeElement)) e.stopPropagation(); });
box.addEventListener('keydown', (e) => {
  const codex = document.body.dataset.look === 'codex';
  if (C.selectAllKey(e, MAC)) { e.preventDefault(); e.stopPropagation(); box.select(); return; }
  const history = C.historyKey(e, MAC, codex);
  if (history) { e.preventDefault(); e.stopPropagation(); if (window.EditKeys) window.EditKeys.history(box, history, document); else document.execCommand(history); return; }
  const listed = !!(CX && CX.menuOpen());
  if (EK.altEnterKey(e) && !listed) { e.preventDefault(); EK.newLineIn(box, document); return; }
  if (EK.ctrlJKey(e) && EK.takesCtrlJ(codex ? 'codex' : 'panel', boxKeys.ctrlJ)) {
    e.preventDefault();
    if (!EK.ctrlJGoesOn(MAC, chordSecond)) e.stopPropagation();
    EK.newLineIn(box, document);
    return;
  }
  if (listed) return;
  const ctrlEnter = document.body.dataset.agent === 'Codex' && window.CodexCmds ? window.CodexCmds.sendsWithCtrl(boxKeys.behavior, box.value, boxKeys.ctrlEnter) : boxKeys.ctrlEnter;
  if (C.enterAction({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, composing: e.isComposing || e.keyCode === 229, ctrlEnter }) === 'send') { e.preventDefault(); go(); }
});
const recent = document.getElementById('recent'), rowsEl = document.getElementById('rows'), all = document.getElementById('all');
all.addEventListener('click', () => { if (window.ChatHistory) window.ChatHistory.open('top'); });
const homeChats = ${homeChats.toString()};
const homeRow = ${homeRow.toString()};
/* chatsAgent: the agent New Conversation starts, whose home page this is (homeCodex: Codex, else its \`agent\`). */
let chatList = null, chatsCodex = false, chatsAgent = '';
/* A copy of agent \`name\`'s mark from the page's template, or null where it has none. */
const marksEl = document.getElementById('agentMarks');
const markOf = (name) => {
  const s = marksEl && marksEl.content ? [...marksEl.content.children].find((x) => x.getAttribute('data-agent') === name) : null;
  return s ? s.cloneNode(true) : null;
};
const drawChats = () => {
  if (!chatList) return;
  const kit = window.agentTowerKit;
  const c = homeChats(chatList, { codex: chatsCodex, recent: ${RECENT}, now: Date.now(), age: kit && typeof kit.age === 'function' ? kit.age : () => '', agent: chatsAgent });
  rowsEl.replaceChildren(...c.rows.map((r) => {
    const b = homeRow(document, r, c.mixed ? markOf(r.agent) : null);
    b.addEventListener('click', () => vscode.postMessage({ type: 'historyPick', key: r.key }));
    return b;
  }));
  all.textContent = '${esc(VIEW_ALL)} (' + c.total + ')';
  all.hidden = !c.more;
  recent.hidden = !c.rows.length;
  if (c.rows.length && !chatsListed) { chatsListed = true; paintTip(); }
};
/* The day's Agent Tower tip over the message box (media/tower-tips.js), once a message has been sent from an Agent
   Tower page or the view lists conversations; the host says it again when one of its settings changes (homeTip). */
const TT = window.TowerTips, tipEl = document.getElementById('homeTip');
let tipInfo = TT ? TT.infoOf(document.body.dataset.towerTip) : null, chatsListed = false;
function paintTip() {
  if (!TT || !tipEl || !tipInfo) return;
  tipEl.hidden = !TT.paint({ p: tipEl, doc: document, info: { ...tipInfo, sent: tipInfo.sent || chatsListed }, now: new Date(), mac: MAC,
    open: (href) => vscode.postMessage({ type: 'openLink', href }) });
}
paintTip();
window.addEventListener('message', (ev) => { const m = ev.data; if (TT && m && m.type === 'homeTip') { tipInfo = TT.infoOf(m.tip); paintTip(); } });
window.addEventListener('message', (ev) => {
  const m = ev.data;
  if (m && m.type === 'homeCodex') { chatsCodex = m.on === true; chatsAgent = chatsCodex ? 'Codex' : String(m.agent || ''); drawChats(); return; }
  if (!m || m.type !== 'historyRows' || !m.list || !Array.isArray(m.list.rows)) return;
  chatList = m.list;
  drawChats();
});
window.addEventListener('focus', () => vscode.postMessage({ type: 'pageFocused' }));
window.addEventListener('blur', () => vscode.postMessage({ type: 'pageBlurred' }));
/* The box takes the keyboard's focus as the page loads only when the page has it already, and when VS Code gives the
   page the focus with nothing on it focused, as the chat page's box does (media/chat.js focusBack): the view restored
   as the window reloads would otherwise take the focus away from wherever it is in the window. */
const homeFocus = () => { const a = document.activeElement; if (!a || a === document.body || a === document.documentElement) box.focus(); };
window.addEventListener('focus', () => setTimeout(homeFocus, 0));
if (document.hasFocus()) box.focus();
/* After Codex's sign-in page, which joins the page's messages once the page is parsed (media/codex-signin.js). */
const homeReady = () => vscode.postMessage({ type: 'homeReady', page: ${Number(page) || 0} });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', homeReady, { once: true }); else homeReady();</script>${extra && extra.tail ? extra.tail : ''}</body></html>`;
}

/* Where the home page's Sketch editor loads its files from, as a conversation's page does (src/ui/chat-panel.js html(),
   page-files.js sketchFiles): { csp, files, roots }, the content security policy's source, the addresses for
   media/sketch.js's data-sketch and the folders they are in, for the webview's localResourceRoots; the package's
   bundle where it is built. null without the chat pages' folder `chatUri`. */
function sketchParts(vscode, webview, chatUri) {
  if (!vscode || !vscode.Uri || !chatUri || !webview || typeof webview.asWebviewUri !== 'function') return null;
  const withBundle = pageFiles.bundled(chatUri.fsPath);
  const dir = (k) => vscode.Uri.joinPath(chatUri, ...pageFiles.FOLDERS[k]);
  const has = (k, f) => { try { return fs.existsSync(path.join(dir(k).fsPath, f)); } catch (_) { return false; } };
  const uri = (k, f) => String(pageUri(webview, vscode.Uri.joinPath(dir(k), f))).replace(/"/g, '%22');
  const files = pageFiles.sketchFiles({ uri, has, withBundle });
  return { csp: webview.cspSource, files, roots: [withBundle ? 'bundle' : 'media', 'polygon-clipping'].map(dir) };
}
/* The image types a home page's picked files go as pictures in, and the largest read, which the page makes smaller as it
   does a pasted one, as a conversation's page (src/ui/chat-panel.js pickAttachments, src/host/codex-chrome.js pick). */
const IMAGE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' });
const IMAGE_READ_MAX = composer.IMAGE_READ_MAX;
/* Of the absolute paths `picked`, the images as the page takes them ({ name, dataUrl }, or { name, size } for one larger
   than IMAGE_READ_MAX), and the rest: { images, empty, others }, `empty` the names of the empty images and `others` those of
   the other files; with `others` true, `others` holds the paths of every file that does not go as a picture, an empty
   or too large image among them, in their order, as a Codex page's Files and folders sends those as files. */
async function picturesOf(picked, { others = false } = {}) {
  const images = [], empty = [], rest = [];
  for (const p of picked) {
    const name = path.basename(p);
    const type = IMAGE_TYPES[path.extname(p).toLowerCase()];
    let size = -1;
    if (type) { try { size = (await fs.promises.stat(p)).size; } catch (_) { size = -1; } }
    if (type && size === 0) { if (others) rest.push(p); else empty.push(name); continue; }
    if (type && size > IMAGE_READ_MAX) { if (others) rest.push(p); else images.push({ name, size }); continue; }
    let bytes = null;
    if (type && size > 0) { try { bytes = await fs.promises.readFile(p); } catch (_) { bytes = null; } }
    if (bytes && bytes.length) images.push({ name, dataUrl: `data:${type};base64,${bytes.toString('base64')}` });
    else rest.push(others ? p : name);
  }
  return { images, empty, others: rest };
}

/* Whether this VS Code can show the view in its secondary side bar (1.106 and later). Cursor, whose secondary side bar
   holds its own chat, never does, as Codex's extension has it; `appName` is vscode.env.appName. */
function hasSecondary(version, appName = '') {
  if (String(appName || '').toLowerCase().includes('cursor')) return false;
  const [major, minor] = String(version || '').split('.').map(Number);
  return major > 1 || (major === 1 && minor >= 106);
}

/*
 * A webview view in the shape of the webview panel the chat editor and the chat page use: `active` and `visible` are
 * whether the view is visible, a change of that is onDidChangeViewState, the title goes in the view's description, and
 * reveal() shows the view. dispose() takes the conversation out of the view, not the view itself.
 */
function viewPanel(vscode, view, show) {
  const changed = new vscode.EventEmitter(), disposed = new vscode.EventEmitter();
  let gone = false;
  const subs = [view.onDidChangeVisibility(() => { if (!gone) changed.fire({ webviewPanel: panel }); })];
  const panel = {
    inSidebar: true,
    get webview() { return view.webview; },
    get visible() { return !gone && view.visible === true; },
    get active() { return !gone && view.visible === true; },
    get title() { return view.description || ''; },
    set title(t) { if (!gone) view.description = String(t || ''); },
    iconPath: undefined,
    viewColumn: undefined,
    reveal(_column, preserveFocus) { if (!gone) show(preserveFocus === true); },
    onDidChangeViewState: changed.event,
    onDidDispose: disposed.event,
    get disposed() { return gone; },
    dispose() {
      if (gone) return;
      gone = true;
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
      try { disposed.fire(); } finally { disposed.dispose(); changed.dispose(); }
    },
  };
  return panel;
}

/*
 * deps:
 *   vscode
 *   editor          the chat editor (resolveCustomEditor(document, panel)), which opens the conversation in a panel
 *   uriOf(id)       the conversation's agenttowerchat-session URI
 *   tabOf(id)       the panel of the conversation in this window, or null
 *   memo            the workspace state, which keeps the conversation shown
 *   start({ text, images?, mode?, plan?, goal?, files?, model?, effort?, ide?, mentions? })  starts a conversation
 *                   in the view, for the home page's message box, and sends it `text` when that is not blank, with
 *                   `images`, the pictures that go with it ({ mediaType, data, name }, home-attach.js fromPage); from Codex's
 *                   home page also the approval mode, plan mode, whether the words are its goal, the absolute paths of
 *                   the files picked for it, the model ('codex/…', one the page was told of) and effort it runs,
 *                   whether IDE context goes with the message, and the plugins named in it
 *   history         optional: the history list for the home page, { parts(webview), attach(webview, { always }) }
 *   home()          optional: a Promise of what Codex's home page draws, { modes, mode, title, learn, model?, ide?,
 *                   tools?, init? }, while Codex is the agent of new conversations, else of null (src/host/codex-cmds.js
 *                   home()); `init` true where the slash menu offers Init
 *   ask(m)          optional: a Promise of the answer to the home page's homePlugins, homeFiles, homeIde, homeSound,
 *                   homeCopy, homeFeedback, homeMcp, homeStatus or homeInit, or of null
 *                   (src/host/codex-cmds.js homeAsk())
 *   standby         optional: { key(), start(kept), engine() } for the empty view while it is a new conversation's page: key()
 *                   names the choices a conversation New Conversation starts is made with, '' while the view shows its
 *                   home page instead; start(kept) resolves { id, key, at, startsAnew? } of the conversation to show,
 *                   `kept` the one it gave before or null, or null when the view shows its home page after all;
 *                   startsAnew true for one whose first message starts another conversation in its place; `kept`
 *                   has the picks noted for it since (noteStandbyPicks()); engine(), optional, the agent New Conversation
 *                   starts, whose opening block the view shows while start() makes the conversation
 *   keys            optional: the extension's record of which of its pages has the keyboard (page-keys.js), told
 *                   when the home page takes the keyboard and lets it go
 *   boxKeys()       optional: the settings of the home page's message box keys, { ctrlEnter, ctrlJ, behavior }
 *                   (BOX_KEYS), drawn into the page; boxKeysChanged() sends the new settings to the home page while
 *                   it is shown
 *   chatUri         optional: the chat pages' folder, which the home page's Sketch editor loads its files from
 *                   (sketchParts()); without it the home page offers no Sketch
 *   towerTip        optional: the day's Agent Tower tip (chat/src/host/tower-tip.js), drawn over the home page's
 *                   message box; tipChanged() sends its new info() to the home page while it is shown
 *   log(line)       optional
 */
function createChatSidebar({ vscode, editor, uriOf, tabOf, memo = null, start = () => {}, history = null, home = null, ask = null, standby = null, keys = null, boxKeys = null, chatUri = null, towerTip = null, starts = null, log = () => {} }) {
  const secondary = hasSecondary(vscode.version, vscode.env && vscode.env.appName);
  const viewId = secondary ? VIEW_SECONDARY : VIEW;
  let view = null;
  let viewSubs = [];
  /* The conversation the view holds (its panel), and its id, kept also while the view is not built. */
  let holder = null;
  let shown = memo && typeof memo.get === 'function' ? String(memo.get(KEY, '') || '') : '';
  let blankSub = null;
  let blankEdit = null;
  let flagged = null;
  /* Waiting for VS Code to build the view, which it does after the command that shows it has returned. */
  const builtWaiters = new Set();
  /* Fired when the view is shown or hidden, takes or lets go of a conversation, or comes in front of the chat tabs or
     goes behind them. */
  const lookChanged = new vscode.EventEmitter();
  /* Whether the view is the chat page brought forward after every chat tab, as the Claude Code panel's Next and Previous
     Session step from the chat page focused last: set when the view shows a conversation, is brought forward or its page
     takes the focus; cleared when a chat tab comes forward or its page takes the focus (tabInFront(), pageFocused()). */
  let ahead = false;
  const setAhead = (on) => {
    if (ahead === on) return;
    ahead = on;
    /* For Ctrl+N (package.json): VS Code's part focus keys do not tell a webview view's page from a chat tab's. */
    Promise.resolve(vscode.commands.executeCommand('setContext', AHEAD, on)).catch(() => {});
    lookChanged.fire();
  };

  /* Whether the view holds the conversation made for its empty view (standby) before its first message; `standAnew`
     while that one's first message starts another in its place; `heir` { from, text } while one is being started for
     the first message of conversation `from` (inPlaceOf()). */
  let standing = false;
  let standAnew = false;
  let heir = null;
  let standSub = null;
  /* That conversation as standby.start() gave it last, kept for the view's empty page while it has had no message. */
  let kept = memo && typeof memo.get === 'function' ? memo.get(STANDBY_KEY, null) : null;
  if (!kept || typeof kept !== 'object' || typeof kept.id !== 'string') kept = null;
  const keepStandby = (k) => {
    kept = k;
    if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(STANDBY_KEY, k || undefined)).catch(() => {});
  };
  const flag = () => {
    lookChanged.fire();
    const on = !!holder && !standing;
    if (on === flagged) return;
    flagged = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', SHOWS, on)).catch(() => { flagged = null; });
  };
  let shownFlag = null;
  const markShown = () => {
    const on = !!view && view.visible === true;
    if (on === shownFlag) return;
    shownFlag = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', ACTIVE, on)).catch(() => { shownFlag = null; });
  };
  /* Whether the history list is open on the view's page, as the page says (src/host/history-list.js); the context key
     is set once it opens, and closed again after. */
  let historyOpen = false;
  const markHistory = (open) => {
    if (open === historyOpen) return;
    historyOpen = open;
    Promise.resolve(vscode.commands.executeCommand('setContext', HISTORY, open ? 'open' : 'closed')).catch(() => { historyOpen = null; });
  };
  /* A page's word that its history list opened or closed; any page the view loads starts with it closed. */
  const historyHeard = (m) => { if (m && (m.type === 'historyOpen' || m.type === 'historyClose' || m.type === 'historyReady')) markHistory(m.type === 'historyOpen'); };
  const remember = (id) => {
    shown = id;
    if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(KEY, id || undefined)).catch(() => {});
  };
  let blankHistory = null;
  /* The home page the view shows, { page, said }, `said` the last homeCodex posted to it; null while it shows another
     page. VS Code hands a page that loads slowly the messages posted to it before it has loaded (its webview's load
     timeout), so that one posted before the page's script runs is lost: when the page says homeReady, it is posted to
     it again. */
  let homeShown = null;
  let homePages = 0;
  const offBlank = () => {
    homeShown = null;
    if (blankSub) { try { blankSub.dispose(); } catch (_) { /* gone */ } blankSub = null; }
    if (blankEdit) { try { blankEdit.dispose(); } catch (_) { /* gone */ } blankEdit = null; }
    if (blankHistory) { try { blankHistory.dispose(); } catch (_) { /* gone */ } blankHistory = null; }
  };
  /* The empty view: a new conversation's page while standby.key() names one, else the home page. */
  function blank() {
    if (!view) return;
    offBlank();
    view.description = '';
    if (standbyKey()) { stand(); return; }
    homePage();
  }
  const standbyKey = () => {
    if (!standby || typeof standby.key !== 'function') return '';
    try { return String(standby.key() || ''); } catch (e) { log(`the sidebar's new conversation: ${(e && e.message) || e}`); return ''; }
  };
  /* Shows the conversation standby.start() gives, the one kept while it still may be, on the empty page meanwhile;
     the home page when none comes. */
  let standSeq = 0;
  let making = false;
  function stand() {
    const w = view.webview;
    let engine = '';
    try { engine = typeof standby.engine === 'function' ? String(standby.engine() || '') : ''; } catch (_) { engine = ''; }
    w.html = openingSplash.page({ engine, place: 'sidebar' });
    const n = ++standSeq;
    making = true;
    Promise.resolve().then(() => standby.start(kept)).catch((e) => { log(`starting the sidebar's new conversation: ${(e && e.message) || e}`); return null; }).then((k) => {
      if (n !== standSeq) return;
      making = false;
      const made = !!k && typeof k.id === 'string' && !!k.id;
      /* Kept also when the view went to another conversation meanwhile, for its empty page next time. */
      if (made && k !== kept) keepStandby(k);
      if (!view || view.webview !== w || holder) return;
      if (!made) { homePage(); return; }
      shown = k.id;
      attach(k.id, true, k.startsAnew === true);
      /* The agent or the choices of new conversations changed while it was made: the view follows them now. */
      if (typeof k.key === 'string' && k.key !== standbyKey()) restand();
    });
  }
  /* The conversation made for the empty view had its first message: it is the conversation shown from now on. */
  function promote() {
    if (!standing) return;
    standing = false;
    offStand();
    keepStandby(null);
    remember(shown);
    flag();
  }
  const offStand = () => { if (standSub) { try { standSub.dispose(); } catch (_) { /* gone */ } standSub = null; } };
  /* New conversations start another agent, model or folder: an empty view that shows a page for the earlier choices,
     or the home page where a new conversation's page is wanted now, is drawn again. Not while one is being made, whose
     start() reads the choices once it has looked for the agents' programs. */
  function restand() {
    if (!view || making) return;
    if (standing) {
      if (kept && kept.key === standbyKey()) return;
      drop();
      shown = '';
      blank();
    } else if (!holder && standbyKey()) blank();
  }
  function homePage() {
    let extra = null;
    try { extra = history ? history.parts(view.webview) : null; } catch (e) { log(`the sidebar's history list: ${(e && e.message) || e}`); extra = null; }
    let sketch = null;
    try { sketch = sketchParts(vscode, view.webview, chatUri); } catch (e) { log(`the sidebar's Sketch: ${(e && e.message) || e}`); sketch = null; }
    const roots = [...(extra && extra.roots ? extra.roots : []), ...(sketch ? sketch.roots : [])]
      .filter((u, i, all) => all.findIndex((x) => String((x && x.fsPath) || x) === String((u && u.fsPath) || u)) === i);
    view.webview.options = roots.length ? { enableScripts: true, localResourceRoots: roots } : { enableScripts: true };
    const shownNow = { page: ++homePages, said: null };
    homeShown = shownNow;
    view.webview.html = emptyPage(undefined, extra, shownNow.page, boxKeysNow(), sketch, tipNow(), homeAgent().ask);
    for (const what of unread.splice(0)) log(`the sidebar's home page is drawn without ${what}`);
    const w = view.webview;
    /* What Codex's home page picked for its message: only while it is Codex's, and only files that are absolute paths. */
    const picked = (m) => {
      const models = homeInfo && homeInfo.model && Array.isArray(homeInfo.model.models) ? homeInfo.model.models : [];
      const model = homeInfo && typeof m.model === 'string' && models.some((x) => x && x.id === m.model) ? m.model : '';
      return homeInfo ? {
        ...(typeof m.mode === 'string' && homeInfo.modes.some((x) => x.value === m.mode) ? { mode: m.mode } : {}),
        ...(m.plan === true ? { plan: true } : {}),
        ...(m.goal === true ? { goal: true } : {}),
        ...(Array.isArray(m.files) ? { files: m.files.filter((f) => typeof f === 'string' && path.isAbsolute(f)).slice(0, MAX_PICKED) } : {}),
        ...(model ? { model, ...(typeof m.effort === 'string' && /^[a-z]{1,20}$/.test(m.effort) ? { effort: m.effort } : {}) } : {}),
        ...(typeof m.ide === 'boolean' ? { ide: m.ide } : {}),
        ...(Array.isArray(m.mentions) ? { mentions: m.mentions.slice(0, MAX_PICKED) } : {}),
      } : {};
    };
    blankEdit = editMenu.watch(w);
    blankSub = w.onDidReceiveMessage((m) => {
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'homeReady') {
        if (m.page === shownNow.page && homeShown === shownNow && view && view.webview === w && !holder) {
          for (const said of [shownNow.said, shownNow.starts && shownNow.starts.said]) if (said) Promise.resolve(w.postMessage(said)).catch(() => {});
        }
        return;
      }
      historyHeard(m);
      if (m.type === 'start') {
        if (towerTip && typeof towerTip.noteSent === 'function') { try { towerTip.noteSent(); } catch (_) { /* the tip's record only */ } }
        const text = typeof m.text === 'string' ? m.text.slice(0, 200000) : '';
        const codex = picked(m);
        const images = homeAttach.fromPage(m.images);
        const documents = homeAttach.documentsFromPage(m.documents, composer);
        /* The @ references the words name go with the message as files named with @ do from a conversation's page. */
        const refs = (Array.isArray(m.refs) ? m.refs : []).map((r) => r && r.path).filter((f) => typeof f === 'string' && path.isAbsolute(f));
        const files = [...new Set([...(codex.files || []), ...refs])].slice(0, MAX_PICKED);
        /* On a home page other than Codex's, the mode and the model its box picked, among those the page was told of. */
        const startPicks = homeStarts.picksOf(shownNow.starts && shownNow.starts.told, m);
        Promise.resolve().then(() => start({ text, ...codex, ...(homeInfo ? {} : startPicks), ...(files.length ? { files } : {}), ...(images.length ? { images } : {}), ...(documents.length ? { documents } : {}) }))
          .catch((e) => log(`starting a conversation in the sidebar: ${(e && e.message) || e}`));
      } else if (m.type === 'openLink') {
        /* The day's tip's link to the handbook (media/tower-tips.js), which opens in the browser. */
        const href = typeof m.href === 'string' ? m.href : '';
        if (/^https:\/\/github\.com\/xnervwang\/agent-tower\//.test(href)) Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(href))).catch(() => {});
      } else if (m.type === 'homePick') pickFiles(w);
      else if (m.type === 'homeAttachPick') pickAttachments(w);
      /* Files dragged from VS Code's Explorer or an editor tab, as the page read their paths (media/home-attach.js
         dropPaths): Codex's home page takes them as its Files and folders does; another's puts them in the box as @
         references, as a conversation's page does (takeRefs). */
      else if (m.type === 'homeDropFiles') {
        const given = [...new Set((Array.isArray(m.paths) ? m.paths : []).filter((x) => typeof x === 'string' && x && x.length <= 1024 && !/[\0\r\n]/.test(x) && path.isAbsolute(x)))];
        const chosen = given.slice(0, MAX_PICKED);
        const more = given.length - chosen.length;
        if (chosen.length) Promise.resolve().then(() => (homeInfo ? takeFiles(w, chosen) : takeRefs(w, chosen, more))).catch((e) => log(`the home page's dropped files: ${(e && e.message) || e}`));
      }
      /* A drag of files VS Code took from the home page because Shift was not held (media/composer.js shiftHint). */
      else if (m.type === 'homeDropHint') {
        let engine = '';
        try { engine = typeof standby.engine === 'function' ? String(standby.engine() || '') : ''; } catch (_) { engine = ''; }
        const win = vscode.window;
        if (win && typeof win.showInformationMessage === 'function') {
          Promise.resolve(win.showInformationMessage(composer.shiftHintWords(engineRegistry.labelOf(engine) || brand.displayName))).catch(() => {});
        }
      }
      else if (ASKS.includes(m.type) && homeInfo && typeof ask === 'function') {
        /* Init takes what the page picked, as a message does; the Share feedback report only its own fields. */
        const asked = m.type === 'homeInit' ? { type: 'homeInit', ...picked(m) }
          : m.type === 'homeFeedback' ? { type: 'homeFeedback', ...(m.open === true ? { open: true } : { classification: m.classification, reason: m.reason, includeLogs: m.includeLogs === true }) } : m;
        Promise.resolve().then(() => ask(asked)).then((r) => {
          if (r && view && view.webview === w && !holder) return w.postMessage(r);
          return null;
        }).catch((e) => log(`the home page's ${m.type}: ${(e && e.message) || e}`));
      }
      /* Retry loading models: the page is told again, Codex asked for its models again. */
      else if (m.type === 'homeRetryModels') tellHome();
      /* The home page took the focus, or let it go; a conversation's chat page tells pageFocused(). */
      else if (m.type === 'pageFocused') { setAhead(true); if (keys) keys.took(HOME); }
      else if (m.type === 'pageBlurred') { if (keys) keys.left(HOME); }
      else if (m.type === 'homeSettings') {
        const run = m.id === 'shortcuts' ? ['workbench.action.openGlobalKeybindings', brand.prefix.split('.')[0]] : m.id === 'settings' ? [`${brand.prefix}.openCodexSettings`] : null;
        if (run) Promise.resolve(vscode.commands.executeCommand(...run)).catch((e) => log(`the home page's settings: ${(e && e.message) || e}`));
      } else if (m.type === 'homeLearn' && homeInfo && vscode.env && vscode.Uri) {
        /* The approval mode menu's Learn more, the Share feedback dialog's, or that of Full access for a Cyber model. */
        const url = m.what === 'feedback' ? FEEDBACK_LEARN : m.what === 'fullAccessCyber' ? CYBER_LEARN : homeInfo.learn;
        if (/^https:\/\/\S+$/.test(url || '')) Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch((e) => log(`opening ${url}: ${(e && e.message) || e}`));
      }
    });
    /* The home page lists the conversations active last whether or not the history list is open over it. */
    if (extra && history) blankHistory = history.attach(view.webview, { always: true });
    tellHome();
  }
  /* The current key settings for the home page's message box (boxKeys()), or BOX_KEYS when they cannot be read. */
  const boxKeysNow = () => { try { return boxKeysOf(typeof boxKeys === 'function' ? boxKeys() : null); } catch (_) { return BOX_KEYS; } };
  const tipNow = () => { try { return towerTip && typeof towerTip.info === 'function' ? towerTip.info() || null : null; } catch (_) { return null; } };
  /* What Codex's home page draws, as last told to the page, or null while it is another agent's. */
  let homeInfo = null;
  let homeSeq = 0;
  /* The agent New Conversation starts, by its name, for another agent's home page ({ agent, ask }, {} where none is
     known): how far the page makes a large picture smaller is that agent's (media/composer.js imageFit), and the
     message box asks in the words of its conversation page (askWords), Codex's in its home page's own. */
  function homeAgent() {
    let engine = '';
    try { engine = standby && typeof standby.engine === 'function' ? String(standby.engine() || '') : ''; } catch (_) { engine = ''; }
    const agent = engine ? engineRegistry.labelOf(engine) : '';
    return agent ? { agent, ask: engine === 'codex' ? PLACEHOLDER : agentMarks.askWords(engine, agent) } : {};
  }
  function tellHome() {
    if (!view || holder || typeof home !== 'function') return;
    const w = view.webview;
    const n = ++homeSeq;
    Promise.resolve().then(() => home()).catch((e) => { log(`the sidebar's home page: ${(e && e.message) || e}`); return null; }).then((info) => {
      if (n !== homeSeq || !view || view.webview !== w || holder) return;
      homeInfo = info && Array.isArray(info.modes) ? info : null;
      const said = homeInfo ? { type: 'homeCodex', on: true, modes: homeInfo.modes, mode: homeInfo.mode, title: homeInfo.title, learn: !!homeInfo.learn,
        ...(homeInfo.model ? { model: homeInfo.model } : {}), ...(typeof homeInfo.ide === 'boolean' ? { ide: homeInfo.ide } : {}), ...(homeInfo.tools ? { tools: homeInfo.tools } : {}),
        ...(homeInfo.init === true ? { init: true } : {}), ...(['loading', 'failed'].includes(homeInfo.modelState) ? { modelState: homeInfo.modelState } : {}),
        ...(homeInfo.signIn === true ? { signIn: true } : {}) }
        : { type: 'homeCodex', on: false, ...homeAgent() };
      if (homeShown) homeShown.said = said;
      Promise.resolve(w.postMessage(said)).catch(() => {});
      /* On another agent's home page, what a conversation started from it begins with, for its box's mode and model
         buttons (starts(), src/host/home-starts.js), once known: the page's first message picks among them. */
      if (!homeInfo && typeof starts === 'function') tellStarts(w, n, homeShown);
      /* Codex's models still loading: the page is told again once they are listed or could not be. */
      if (homeInfo && homeInfo.later && typeof homeInfo.later.then === 'function') homeInfo.later.then(() => { if (n === homeSeq) tellHome(); });
    });
  }
  function tellStarts(w, n, shownNow) {
    let engine = '';
    try { engine = standby && typeof standby.engine === 'function' ? String(standby.engine() || '') : ''; } catch (_) { engine = ''; }
    if (!engine || engine === 'codex') return;
    Promise.resolve().then(() => starts(engine)).catch((e) => { log(`what the sidebar's home page starts with: ${(e && e.message) || e}`); return null; }).then((s) => {
      if (n !== homeSeq || !view || view.webview !== w || holder) return;
      const told = { mode: (s && s.mode) || null, model: (s && s.model) || null };
      const said = { type: 'homeStarts', ...told };
      if (shownNow) shownNow.starts = { told, said };
      Promise.resolve(w.postMessage(said)).catch(() => {});
    });
  }
  /* Files and folders on Codex's home page: VS Code's open dialog, files and folders at once. An image goes with the
     message as a picture, as on a Codex page (src/host/codex-chrome.js pick), the rest as the files it names. */
  async function pickFiles(w) {
    const win = vscode.window;
    if (!win || typeof win.showOpenDialog !== 'function') return;
    const folders = (vscode.workspace && vscode.workspace.workspaceFolders) || [];
    let uris = null;
    try {
      uris = await win.showOpenDialog({ canSelectFiles: true, canSelectFolders: true, canSelectMany: true, openLabel: 'Add', ...(folders[0] ? { defaultUri: folders[0].uri } : {}) });
    } catch (e) { log(`the home page's files and folders: ${(e && e.message) || e}`); return; }
    await takeFiles(w, (Array.isArray(uris) ? uris : []).map((u) => u && u.fsPath).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, MAX_PICKED));
  }
  /* The absolute paths `chosen` on Codex's home page: the images as pictures, the rest as the files it names. */
  async function takeFiles(w, chosen) {
    const { images, others } = await picturesOf(chosen, { others: true });
    const items = others.map((p) => ({ path: p, name: path.basename(p) || p }));
    if ((items.length || images.length) && view && view.webview === w && !holder) Promise.resolve(w.postMessage({ type: 'homePicked', items, ...(images.length ? { images } : {}) })).catch(() => {});
  }
  /* Attach file on a home page other than Codex's: VS Code's open dialog, as a Claude Code or OpenCode page's Attach
     file (src/ui/chat-panel.js pickAttachments), the files picked read by takeAttached. */
  async function pickAttachments(w) {
    const win = vscode.window;
    if (!win || typeof win.showOpenDialog !== 'function') return;
    let uris = null;
    try {
      uris = await win.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: true, openLabel: 'Attach', title: 'Attach files from your computer' });
    } catch (e) { log(`the home page's Attach file: ${(e && e.message) || e}`); return; }
    const chosen = (Array.isArray(uris) ? uris : []).map((u) => u && u.fsPath).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, MAX_PICKED);
    if (chosen.length) await takeAttached(w, chosen);
  }
  /* The absolute paths `chosen` dragged from the Explorer to a home page other than Codex's: @ references, as a
     conversation's page makes them (mentions.refsOfFiles), whose words the page puts into its box ('homeRefs'), with the
     note that names those left out and `more`, how many past MAX_PICKED were not looked at. */
  function takeRefs(w, chosen, more = 0) {
    const folders = ((vscode.workspace && vscode.workspace.workspaceFolders) || []).filter((f) => f && f.uri && f.uri.scheme === 'file').map((f) => f.uri.fsPath);
    /* Each path as VS Code names the file on this machine (Uri.fsPath: on Windows with back slashes and a lower-case
       drive letter), as a conversation's page hands its drop to refsOfFiles (chat/index.js addFiles). */
    const { refs, note } = mentions.refsOfFiles(chosen.map((p) => vscode.Uri.file(p).fsPath), { folders, more, max: MAX_PICKED });
    const sent = refs.map((r) => ({ path: r.path, name: r.name, rel: r.rel, token: r.token }));
    if (view && view.webview === w && !holder) Promise.resolve(w.postMessage({ type: 'homeRefs', refs: sent, note })).catch(() => {});
  }
  /* The absolute paths `chosen` picked with Attach file on a home page other than Codex's, told apart as a
     conversation's page's Attach file tells them (src/ui/chat-panel.js pickAttachments) for what the home page takes
     from the computer, the same as for a drop (media/home-attach.js TAKES): the images read (one too large by its size
     alone), each PDF or text file read (picked-files.js pickedDocument; one empty, or past the limits by its size
     alone), and the names of the empty files and the others, which the page names as left out in a drop's words. */
  async function takeAttached(w, chosen) {
    const images = [], documents = [], empty = [], unsupported = [], sizes = [];
    for (const p of chosen) {
      const one = await picturesOf([p]);
      if (one.images.length || one.empty.length) { images.push(...one.images); empty.push(...one.empty); continue; }
      const d = await pickedDocument(p, homeAttach.TAKES.other, sizes);
      if (d && !d.size) empty.push(d.name);
      else if (d) documents.push(d);
      else unsupported.push(path.basename(p));
    }
    if (view && view.webview === w && !holder) Promise.resolve(w.postMessage({ type: 'homeAttachPicked', images, ...(documents.length ? { documents } : {}),
      ...(empty.length || unsupported.length ? { refused: { empty, unsupported } } : {}) })).catch(() => {});
  }
  /* The agent, the model or effort of an agent's new conversations (new-settings.js), or Claude Code's starting mode
     changed (standby.key()): the empty view is drawn again, and the home page switches to or from Codex's. */
  const confSub = vscode.workspace && typeof vscode.workspace.onDidChangeConfiguration === 'function'
    ? vscode.workspace.onDidChangeConfiguration((e) => { if (e && typeof e.affectsConfiguration === 'function' && (['engine', 'claude.initialPermissionMode'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`)) || newSettings.affects(e))) { restand(); tellHome(); } })
    : null;
  /* Shows the view, which builds it when it has not been: VS Code then calls resolveWebviewView.
     The view's own page for a new conversation, already shown, that is to take the keyboard (the + in its title bar on
     that page) is asked once more FOCUS_AGAIN_MS later, while it still shows that page. VS Code's webview reads whether
     it has the focus only every 250 ms (its pre/index.html trackFocus): the click on the title bar takes the focus from
     the page, and when that read lands between the click and the view's focus, the blur it reports comes after the
     focus and VS Code does not pass the focus on into the page, which then has no keyboard until it is clicked. */
  const FOCUS_AGAIN_MS = 400;
  let focusAgain = null;
  function showView(preserveFocus = false) {
    if (view && preserveFocus) { try { view.show(true); return Promise.resolve(); } catch (_) { /* by the command */ } }
    const ownPage = () => !!view && view.visible === true && !!holder && standing;
    const shown = ownPage();
    return Promise.resolve(vscode.commands.executeCommand(`${viewId}.focus`)).catch((e) => {
      log(`showing the chat sidebar: ${(e && e.message) || e}`);
      if (view) { try { view.show(preserveFocus); } catch (_) { /* not shown */ } }
    }).then(() => {
      if (!shown) return;
      clearTimeout(focusAgain);
      focusAgain = setTimeout(() => {
        focusAgain = null;
        if (ownPage()) Promise.resolve(vscode.commands.executeCommand(`${viewId}.focus`)).catch(() => {});
      }, FOCUS_AGAIN_MS);
      if (focusAgain && typeof focusAgain.unref === 'function') focusAgain.unref();
    });
  }
  /* Takes the conversation out of the view; the chat editor then lets it go as when its tab closes. */
  function drop() {
    const p = holder;
    holder = null;
    markHistory(false);
    standing = false;
    standAnew = false;
    offStand();
    if (p) { try { p.dispose(); } catch (e) { log(`closing the sidebar's conversation: ${(e && e.message) || e}`); } }
    flag();
  }
  /* `asStandby`: the conversation made for the empty view (stand()), before its first message; `anew`: one whose first
     message starts another conversation in its place (standby.start()'s `startsAnew`); `adopt` { text }: the page the
     view has is that one's, which this conversation takes over as it is, its first message `text` shown on it as it
     sends (src/ui/chat-panel.js adoptsPage). */
  function attach(id, asStandby = false, anew = false, adopt = null) {
    offBlank();
    const p = viewPanel(vscode, view, (keep) => { if (!keep) setAhead(true); showView(keep); });
    if (adopt) p.adoptsPage = { text: String(adopt.text || '') };
    holder = p;
    standing = asStandby === true;
    standAnew = standing && anew === true;
    /* Its page's program waits for the user meanwhile (src/ui/chat-panel.js waitToStart), and its first message makes
       it the conversation shown; or, `anew`, the conversation started for that message is opened in the view (open()),
       and this one is never kept as the one shown. */
    p.waitsToStart = () => holder === p && standing;
    /* Its own page's first message, not one sent on the page shown before, which stays on the screen while this one's
       loads (its ChatPanel's ownsMessage, src/ui/chat-panel.js). */
    if (standing && !anew) standSub = view.webview.onDidReceiveMessage((m) => { if (m && m.type === 'send' && holder === p && (typeof p.ownsMessage !== 'function' || p.ownsMessage(m))) promote(); });
    flag();
    /* Taken out from elsewhere, as by a takeover from another window: the view goes back to its empty page, which does
       not show the empty view's conversation again. */
    p.onDidDispose(() => {
      if (holder !== p) return;
      holder = null;
      if (standing) { standing = false; standAnew = false; offStand(); keepStandby(null); }
      remember('');
      flag();
      blank();
    });
    log(`showing ${id} in the sidebar`);
    Promise.resolve().then(() => editor.resolveCustomEditor({ uri: uriOf(id) }, p))
      .catch((e) => log(`opening ${id} in the sidebar failed: ${(e && e.stack) || e}`));
  }

  const provider = {
    resolveWebviewView(v) {
      if (view && view !== v) drop();
      for (const d of viewSubs) { try { d.dispose(); } catch (_) { /* gone */ } }
      view = v;
      viewSubs = [v.onDidChangeVisibility(() => { markShown(); lookChanged.fire(); }), v.onDidDispose(() => {
        if (view !== v) return;
        view = null;
        markShown();
        markHistory(false);
        offBlank();
        /* The conversation leaves the view as with a closed tab, and opens again when the view is shown again: the
           empty view's own, as the empty view's. */
        const keep = standing ? '' : shown;
        drop();
        shown = keep;
      })];
      markShown();
      if (shown) attach(shown);
      else blank();
      for (const w of [...builtWaiters]) w(v.webview);
    },
  };

  return {
    provider,
    viewId,
    secondary,
    /* The conversation the view holds, or ''. */
    current: () => (holder ? shown : ''),
    /* Shows the view, which builds it when it has not been; then webview() is its page's, for the history list. */
    show: () => showView(),
    webview: () => (view ? view.webview : null),
    /* Whether the history list is open on the view's page. noteHistory(m) takes the messages of the conversation page
       the view holds, which that page's own listener passes on, as the home page's messages are taken here: the list
       opening or closing. */
    historyOpen: () => historyOpen === true,
    noteHistory: (m) => historyHeard(m),
    /* The view's webview once VS Code has built the view, or null after `ms`. */
    whenBuilt(ms = 5000) {
      if (view) return Promise.resolve(view.webview);
      return new Promise((resolve) => {
        const done = (w) => { clearTimeout(timer); builtWaiters.delete(done); resolve(w); };
        const timer = setTimeout(() => done(null), ms);
        builtWaiters.add(done);
      });
    },
    /* The conversation the view holds while the view is on the screen, or ''. */
    visibleOne: () => (holder && holder.visible ? shown : ''),
    /* fn() when visibleOne() or aheadOne() may have changed. */
    onDidChangeLook: lookChanged.event,
    /* While the view is on the screen and is the chat page brought forward after every chat tab: the conversation it
       holds, or '' when it holds none; otherwise null. */
    aheadOne: () => (ahead && view && view.visible === true ? (holder ? shown : '') : null),
    /* A chat tab came forward: the view is behind it now. */
    tabInFront: () => setAhead(false),
    /* The chat page of `panel` took the focus: the view is in front of the chat tabs when that is its own page, else
       behind them. */
    pageFocused: (panel) => setAhead(!!panel && panel === holder),
    /* Whether `panel` is the view's. */
    isSidebar: (panel) => !!panel && panel === holder,
    /*
     * Opens conversation `id` in the view and shows it. One in a tab of this window is brought forward there instead.
     * Resolves true once the view has it, or shows it in its tab.
     */
    async open(id) {
      if (typeof id !== 'string' || !id) return false;
      const tab = tabOf(id);
      if (tab && tab !== holder) { setAhead(false); tab.reveal(tab.viewColumn); return true; }
      setAhead(true);
      if (holder && shown === id) { await showView(); return true; }
      /* The one started for the first message of a conversation in the view that starts another (inPlaceOf()), the
         empty view's or one opened in it: it takes over that one's page, which, the empty view's, is not kept for the
         empty view any more. */
      const heirOf = heir && holder && shown === heir.from && view ? heir : null;
      const emptyViews = standAnew;
      heir = null;
      drop();
      if (heirOf && emptyViews) keepStandby(null);
      remember(id);
      if (view) attach(id, false, false, heirOf);
      await showView();
      return true;
    },
    /* The next conversation open() shows is the one started for the first message `text` of conversation `from`, one
       in the view whose first message starts another in its place: it takes over that one's page. null when none is
       being started any more. */
    inPlaceOf(from, { text = '' } = {}) {
      heir = typeof from === 'string' && from ? { from, text: String(text || '') } : null;
    },
    /* What was picked on the page of conversation `id`, the empty view's one kept for it (standby.start()'s), kept with
       it for the next start(kept), as after a reload: { model?, effort?, plan?, channel? }. */
    noteStandbyPicks(id, picks) {
      if (!kept || kept.id !== id || !picks || typeof picks !== 'object') return;
      if (JSON.stringify(kept.picks || null) === JSON.stringify(picks)) return;
      keepStandby({ ...kept, picks: { ...picks } });
    },
    /* Posts `msg` to Codex's home page while the view shows it, as IDE context turned on another chat page
       ({ type: 'homeIdeState', on }) or the chimes muted there ({ type: 'homeTools', info, sound }); false when it
       does not. */
    tellHomePage(msg) {
      if (!view || holder || !homeInfo || !msg || typeof msg.type !== 'string') return false;
      Promise.resolve(view.webview.postMessage(msg)).catch(() => {});
      return true;
    },
    boxKeysChanged() {
      if (!view || holder || !homeShown) return;
      Promise.resolve(view.webview.postMessage({ type: 'homeKeys', ...boxKeysNow() })).catch(() => {});
    },
    tipChanged() {
      const tip = tipNow();
      if (!view || holder || !homeShown || !tip) return;
      Promise.resolve(view.webview.postMessage({ type: 'homeTip', tip })).catch(() => {});
    },
    /* Draws the home page anew from home(), as after Codex was signed in on it; where a new conversation's page is
       wanted now (standby.key()), the empty view is drawn again, which shows that page once one is made. */
    refreshHome() {
      if (view && !holder && !making && standbyKey()) { blank(); return; }
      tellHome();
    },
    /* Codex wants a sign-in now, as after Log out: the empty view is drawn again, a new conversation's page that has
       had no first message let go of, so that it shows the home page, Codex's sign-in page while one is wanted. */
    signInWanted() {
      if (!view || making) return;
      if (standing) { drop(); shown = ''; blank(); } else if (!holder) blank();
    },
    /* The conversation made for the empty view while the view shows it before its first message, or ''. */
    standbyOne: () => (holder && standing ? shown : ''),
    /* That conversation while it was made with the choices New Conversation makes one with now (standby.key()) and,
       with `engine` given, New Conversation starts that agent (standby.engine()); else ''. The view's + takes it for
       the new conversation it asks for (chat/index.js newConversationId `keepsOwn`). */
    newStandbyOne(engine = '') {
      if (!view || !holder || !standing || making || !kept || kept.id !== shown) return '';
      const key = standbyKey();
      if (!key || kept.key !== key) return '';
      if (engine) {
        let now = '';
        try { now = typeof standby.engine === 'function' ? String(standby.engine() || '') : ''; } catch (_) { now = ''; }
        if (now !== engine) return '';
      }
      return shown;
    },
    /* The agent New Conversation starts may have changed, as once its programs were looked for: the empty view
       follows it. */
    newEngineChanged() { restand(); tellHome(); },
    /* Closes the conversation the view holds. False when it holds none, or only the empty view's own. */
    close() {
      if (standing || (!holder && !shown)) return false;
      drop();
      remember('');
      blank();
      return true;
    },
    dispose() {
      offBlank();
      clearTimeout(focusAgain);
      for (const d of viewSubs) { try { d.dispose(); } catch (_) { /* gone */ } }
      viewSubs = [];
      if (confSub) { try { confSub.dispose(); } catch (_) { /* gone */ } }
      lookChanged.dispose();
    },
  };
}

module.exports = { createChatSidebar, viewPanel, hasSecondary, emptyPage, homeChats, homeRow, sketchParts, picturesOf, HOME_STYLES, VIEW, VIEW_SECONDARY, VIEWS, NO_SECONDARY, SHOWS, HISTORY, KEY, STANDBY_KEY, EMPTY, START, HINT, VIEW_ALL, PLACEHOLDER, RECENT };
