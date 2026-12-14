// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page in the side bar: a webview view that shows one conversation at a time, of any of the three agents.
 * VS Code 1.106 and later have a secondary side bar to contribute to, and the view is there (VIEW_SECONDARY); earlier
 * ones get it in an activity bar container of its own (VIEW), shown by the context key NO_SECONDARY.
 *
 * A conversation goes into the view through the chat editor (src/host/chat-editor.js), as into a tab: the view is
 * wrapped in an object shaped like a webview panel (viewPanel), so the lock that keeps a conversation to one window, the
 * offer to take it over from another and the page itself work as they do in a tab. A conversation already in a tab of
 * this window is brought forward there instead, so that it is never on two pages here. Opening another conversation in
 * the view closes the one it had, as closing that one's tab would; so does closing the view, and taking the
 * conversation over from another window.
 *
 * The conversation shown is kept in the workspace state, so that the view opens it again after a reload or once the view
 * is shown again. With none, the view shows its home page, as Codex's sidebar does: Chats, the three conversations of
 * the history list (src/host/history-list.js) active last, which open in the view, and View all (N), which opens that
 * list; and a message box at the bottom whose message starts a conversation in the view, of the agent New Conversation
 * starts. Its send button with the box empty starts one with no message.
 *
 * While that agent is Codex (deps.home()), the home page has what Codex's own has around its message box: a settings
 * button at the top (Codex settings, Keyboard shortcuts), and under the box "+" (Files and folders, Plan mode) and the
 * approval mode, with Codex's question and Learn more. The files picked show over the box, each with a button that
 * takes it out, and go with the message together with the mode and plan mode (deps.start). Its centre stays empty: the
 * page draws no Codex mark.
 */
const crypto = require('crypto');
const path = require('path');
const brand = require('../brand');

const VIEW = 'agentTower.chat.sidebar';
const VIEW_SECONDARY = 'agentTower.chat.sidebarSecondary';
const VIEWS = Object.freeze([VIEW, VIEW_SECONDARY]);
/* True where VS Code has no secondary side bar, so the view is in its own activity bar container. */
const NO_SECONDARY = 'agentTower.chat.noSecondarySidebar';
/* True while the view holds a conversation, for its Close button. */
const SHOWS = 'agentTower.chat.sidebarShows';
const KEY = 'agentTower.chat.sidebarConversation';
/* The home page's words: the heading over the conversations active last, their link to the whole list, the message
   box's placeholder, and the send button's name. */
const EMPTY = 'Chats';
const VIEW_ALL = 'View all';
const PLACEHOLDER = 'Do anything';
const START = 'New Conversation';
const HINT = 'Or right-click a conversation in the Conversations sidebar and choose Open in Sidebar.';
/* Codex's home page: its buttons' names, and the rows of its settings and "+" menus. */
const SETTINGS = 'Settings';
const ADD = 'Add files and more';
const SETTINGS_ROWS = Object.freeze([{ id: 'settings', label: 'Codex settings' }, { id: 'shortcuts', label: 'Keyboard shortcuts' }]);
const ADD_ROWS = Object.freeze([{ id: 'files', label: 'Files and folders' }, { id: 'plan', label: 'Plan mode' }]);
/* The most files the home page holds for its message. */
const MAX_PICKED = 50;
/* How many of the conversations active last the home page lists. */
const RECENT = 3;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* Codex's home page's icons, drawn here: the home page loads no icon font. */
const GEAR = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.9 1.5h2.2l.4 1.8 1.2.5 1.6-1 1.5 1.5-1 1.6.5 1.2 1.8.4v2.2l-1.8.4-.5 1.2 1 1.6-1.5 1.5-1.6-1-1.2.5-.4 1.8H6.9l-.4-1.8-1.2-.5-1.6 1-1.5-1.5 1-1.6-.5-1.2-1.8-.4V6.9l1.8-.4.5-1.2-1-1.6 1.5-1.5 1.6 1 1.2-.5z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>';
const PLUS = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
/* `extra`, when given, is the history list's part of the page: { csp, head, tail } (src/host/history-list.js pageParts).
   Without it the page has no list of conversations, and says how to open one in the view instead. */
function emptyPage(nonce = crypto.randomBytes(16).toString('base64'), extra = null) {
  const src = extra && extra.csp ? `${extra.csp} ` : '';
  const arrow = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${src}'unsafe-inline'; script-src ${src}'nonce-${nonce}';${src ? ` img-src ${src}data:;` : ''}">
<style>
html, body { height: 100%; margin: 0; }
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); display: flex; flex-direction: column; box-sizing: border-box; padding: 8px 12px 12px; }
#recent { flex: 0 0 auto; }
#recent[hidden] { display: none; }
.home-head { color: var(--vscode-descriptionForeground); padding: 4px 0 6px; }
.home-row { display: flex; gap: 8px; align-items: baseline; width: 100%; padding: 4px 0; border: none; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.home-row:hover .home-title, .home-row:focus-visible .home-title { color: var(--vscode-textLink-activeForeground, var(--vscode-foreground)); }
.home-row:focus-visible, #all:focus-visible, #start:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
.home-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-time { flex: 0 0 auto; color: var(--vscode-descriptionForeground); }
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
.home-icon { position: absolute; top: 6px; right: 10px; width: 24px; height: 24px; border: none; border-radius: 4px; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer; background: none; color: var(--vscode-icon-foreground, var(--vscode-foreground)); }
.home-icon:hover, .home-tool:hover { background: var(--vscode-toolbar-hoverBackground); }
.home-icon[hidden], #homeTools[hidden], #homeChips[hidden] { display: none; }
#home.codex #homeInput { padding-bottom: 40px; }
#homeTools { position: absolute; left: 8px; bottom: 8px; display: flex; gap: 4px; align-items: center; }
.home-tool { height: 26px; min-width: 26px; border: none; border-radius: 4px; padding: 0 6px; display: flex; align-items: center; justify-content: center; cursor: pointer; background: none; color: var(--vscode-descriptionForeground); font: inherit; }
.home-tool.warn { color: var(--vscode-editorWarning-foreground, var(--vscode-foreground)); }
#homeChips { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 8px 0; }
.home-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; border: 1px solid var(--vscode-widget-border, transparent); border-radius: 4px; padding: 1px 2px 1px 6px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
.home-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-chip button { border: none; background: none; color: inherit; cursor: pointer; padding: 0 4px; font: inherit; }
.home-pop { position: fixed; z-index: 10; min-width: 200px; max-width: calc(100vw - 16px); padding: 4px; border: 1px solid var(--vscode-menu-border, var(--vscode-widget-border, transparent)); border-radius: 6px; background: var(--vscode-menu-background, var(--vscode-editorWidget-background)); color: var(--vscode-menu-foreground, var(--vscode-foreground)); box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0,0,0,.35)); }
.home-pop[hidden] { display: none; }
.home-pop-title { display: flex; gap: 8px; align-items: baseline; padding: 4px 8px 6px; color: var(--vscode-descriptionForeground); }
.home-pop-title button { border: none; background: none; padding: 0; font: inherit; color: var(--vscode-textLink-foreground); cursor: pointer; }
.home-item { display: flex; gap: 8px; align-items: flex-start; width: 100%; border: none; border-radius: 4px; padding: 5px 8px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.home-item:hover, .home-item:focus-visible { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-menu-selectionForeground, inherit); outline: none; }
.home-item .home-words { flex: 1 1 auto; display: flex; flex-direction: column; }
.home-item .home-desc { color: var(--vscode-descriptionForeground); font-size: 0.92em; }
.home-item .home-check { flex: 0 0 auto; width: 14px; }
</style>${extra && extra.head ? extra.head : ''}</head>
<body><button id="homeSettings" class="home-icon" type="button" hidden title="${esc(SETTINGS)}" aria-label="${esc(SETTINGS)}" aria-haspopup="menu">${GEAR}</button>
<div id="recent" hidden><div id="empty" class="home-head">${esc(EMPTY)}</div><div id="rows"></div><button id="all" type="button"></button></div>
<div class="home-space">${extra ? '' : `<p class="hint">${esc(HINT)}</p>`}</div>
<form id="home"><div id="homeChips" hidden></div><textarea id="homeInput" rows="3" placeholder="${esc(PLACEHOLDER)}" aria-label="${esc(PLACEHOLDER)}"></textarea><div id="homeTools" hidden><button id="homeAdd" class="home-tool" type="button" title="${esc(ADD)}" aria-label="${esc(ADD)}" aria-haspopup="menu">${PLUS}</button><button id="homeMode" class="home-tool" type="button" aria-haspopup="menu"></button></div><button id="start" type="submit" title="${esc(START)}" aria-label="${esc(START)}">${arrow}</button></form>
<div id="homePop" class="home-pop" role="menu" hidden></div>
<script nonce="${nonce}">const vscode = acquireVsCodeApi();
window.ChatVsCodeApi = () => vscode;
const box = document.getElementById('homeInput');
/* Codex's home page: its modes, the mode, plan mode and the files picked for the message (homeCodex, homePicked). */
const H = { codex: null, mode: '', plan: false, files: [] };
const homeForm = document.getElementById('home'), tools = document.getElementById('homeTools'), gear = document.getElementById('homeSettings');
const addBtn = document.getElementById('homeAdd'), modeBtn = document.getElementById('homeMode'), chips = document.getElementById('homeChips'), pop = document.getElementById('homePop');
const picks = () => (H.codex ? { mode: H.mode, plan: H.plan, files: H.files.map((f) => f.path) } : {});
const go = () => { vscode.postMessage({ type: 'start', text: box.value, ...picks() }); box.value = ''; H.plan = false; H.files = []; paintHome(); };
const ADD_ROWS = ${JSON.stringify(ADD_ROWS)}, SETTINGS_ROWS = ${JSON.stringify(SETTINGS_ROWS)};
const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const modeName = (v) => { const m = ((H.codex && H.codex.modes) || []).find((x) => x.value === v); return m ? m.name.replace(/\s*\(config\.toml\)\s*$/, '') : ''; };
function paintHome() {
  const on = !!H.codex;
  gear.hidden = !on; tools.hidden = !on; homeForm.classList.toggle('codex', on);
  modeBtn.textContent = modeName(H.mode);
  modeBtn.hidden = !modeBtn.textContent;
  modeBtn.classList.toggle('warn', H.mode === 'full-access');
  modeBtn.setAttribute('aria-label', 'Approval mode: ' + modeBtn.textContent);
  const list = on ? [...(H.plan ? [{ key: 'plan', label: 'Plan mode' }] : []), ...H.files.map((f, i) => ({ key: 'f' + i, label: f.name, title: f.path }))] : [];
  chips.replaceChildren(...list.map((c) => {
    const chip = node('span', 'home-chip');
    const name = node('span', '', c.label);
    if (c.title) chip.title = c.title;
    const x = node('button', '', '\u00d7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Remove ' + c.label);
    x.addEventListener('click', () => { if (c.key === 'plan') H.plan = false; else H.files.splice(Number(c.key.slice(1)), 1); paintHome(); box.focus(); });
    chip.append(name, x);
    return chip;
  }));
  chips.hidden = !list.length;
}
let popFor = null;
function closePop(refocus) { if (pop.hidden) return; pop.hidden = true; pop.replaceChildren(); const a = popFor; popFor = null; if (a) a.setAttribute('aria-expanded', 'false'); if (refocus && a) a.focus(); }
/* rows: [{ id, label, description?, current? }]; head: { text, learn } of the mode menu. */
function openPop(anchor, rows, onPick, { above = false, head = null } = {}) {
  const again = popFor === anchor;
  closePop(false);
  if (again) return;
  if (head) {
    const t = node('div', 'home-pop-title');
    t.append(node('span', '', head.text));
    if (head.learn) { const l = node('button', '', 'Learn more'); l.type = 'button'; l.addEventListener('click', () => { closePop(false); vscode.postMessage({ type: 'homeLearn' }); }); t.append(l); }
    pop.append(t);
  }
  for (const r of rows) {
    const b = node('button', 'home-item');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    const words = node('span', 'home-words');
    words.append(node('span', 'home-name', r.label));
    if (r.description) words.append(node('span', 'home-desc', r.description));
    b.append(words, node('span', 'home-check', r.current ? '\u2713' : ''));
    b.addEventListener('click', () => { closePop(true); onPick(r); });
    pop.append(b);
  }
  popFor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  pop.hidden = false;
  const a = anchor.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(above ? a.left : a.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = Math.max(8, above ? a.top - pop.offsetHeight - 6 : a.bottom + 4) + 'px';
  const first = pop.querySelector('.home-item');
  if (first) first.focus();
}
gear.addEventListener('click', () => openPop(gear, SETTINGS_ROWS, (r) => vscode.postMessage({ type: 'homeSettings', id: r.id })));
addBtn.addEventListener('click', () => openPop(addBtn, ADD_ROWS.map((r) => (r.id === 'plan' ? { ...r, description: H.plan ? 'Turn plan mode off' : 'Turn plan mode on', current: H.plan } : r)), (r) => {
  if (r.id === 'files') vscode.postMessage({ type: 'homePick' });
  else { H.plan = !H.plan; paintHome(); box.focus(); }
}, { above: true }));
modeBtn.addEventListener('click', () => openPop(modeBtn, ((H.codex && H.codex.modes) || []).map((m) => ({ id: m.value, label: m.name, description: m.description, current: m.value === H.mode })),
  (r) => { H.mode = r.id; paintHome(); box.focus(); }, { above: true, head: H.codex ? { text: H.codex.title, learn: !!H.codex.learn } : null }));
document.addEventListener('mousedown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !(popFor && popFor.contains(e.target))) closePop(false); }, true);
document.addEventListener('keydown', (e) => {
  if (pop.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); closePop(true); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const items = [...pop.querySelectorAll('.home-item')];
  const i = items.indexOf(document.activeElement);
  const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
  if (next) next.focus();
}, true);
window.addEventListener('message', (ev) => {
  const m = ev.data;
  if (!m) return;
  if (m.type === 'homeCodex') {
    H.codex = m.on === true ? { modes: Array.isArray(m.modes) ? m.modes : [], title: String(m.title || ''), learn: m.learn === true } : null;
    if (H.codex && !H.codex.modes.some((x) => x.value === H.mode)) H.mode = typeof m.mode === 'string' ? m.mode : '';
    if (!H.codex) { closePop(false); H.plan = false; H.files = []; }
    paintHome();
  } else if (m.type === 'homePicked' && H.codex && Array.isArray(m.items)) {
    for (const f of m.items) if (f && typeof f.path === 'string' && !H.files.some((x) => x.path === f.path) && H.files.length < ${MAX_PICKED}) H.files.push({ path: f.path, name: String(f.name || f.path) });
    paintHome();
    box.focus();
  }
});
document.getElementById('home').addEventListener('submit', (e) => { e.preventDefault(); go(); });
box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); go(); } });
const recent = document.getElementById('recent'), rowsEl = document.getElementById('rows'), all = document.getElementById('all');
all.addEventListener('click', () => { if (window.ChatHistory) window.ChatHistory.open('top'); });
window.addEventListener('message', (ev) => {
  const m = ev.data;
  if (!m || m.type !== 'historyRows' || !m.list || !Array.isArray(m.list.rows)) return;
  const rows = m.list.rows.filter((r) => r && typeof r.key === 'string').slice(0, ${RECENT});
  rowsEl.replaceChildren(...rows.map((r) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'home-row';
    b.title = String(r.hover || r.title || '');
    const t = document.createElement('span'); t.className = 'home-title'; t.textContent = String(r.title || '');
    const w = document.createElement('span'); w.className = 'home-time'; w.textContent = String(r.time || '');
    b.append(t, w);
    b.addEventListener('click', () => vscode.postMessage({ type: 'historyPick', key: r.key }));
    return b;
  }));
  all.textContent = '${esc(VIEW_ALL)} (' + (Number(m.list.total) || rows.length) + ')';
  recent.hidden = !rows.length;
});
box.focus();</script>${extra && extra.tail ? extra.tail : ''}</body></html>`;
}

/* Whether this VS Code can show the view in its secondary side bar (1.106 and later). */
function hasSecondary(version) {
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
 *   start({ text, mode?, plan?, files? })  starts a conversation in the view, for the home page's message box, and
 *                   sends it `text` when that is not blank; from Codex's home page also the approval mode, plan mode and
 *                   the absolute paths of the files picked for it
 *   history         optional: the history list for the home page, { parts(webview), attach(webview, { always }) }
 *   home()          optional: a Promise of what Codex's home page draws, { modes, mode, title, learn }, while Codex is the
 *                   agent of new conversations, else of null (src/host/codex-cmds.js home())
 *   log(line)       optional
 */
function createChatSidebar({ vscode, editor, uriOf, tabOf, memo = null, start = () => {}, history = null, home = null, log = () => {} }) {
  const secondary = hasSecondary(vscode.version);
  const viewId = secondary ? VIEW_SECONDARY : VIEW;
  let view = null;
  let viewSubs = [];
  /* The conversation the view holds (its panel), and its id, kept also while the view is not built. */
  let holder = null;
  let shown = memo && typeof memo.get === 'function' ? String(memo.get(KEY, '') || '') : '';
  let blankSub = null;
  let flagged = null;
  /* Waiting for VS Code to build the view, which it does after the command that shows it has returned. */
  const builtWaiters = new Set();
  /* Fired when the view is shown or hidden, or takes or lets go of a conversation. */
  const lookChanged = new vscode.EventEmitter();

  const flag = () => {
    lookChanged.fire();
    const on = !!holder;
    if (on === flagged) return;
    flagged = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', SHOWS, on)).catch(() => { flagged = null; });
  };
  const remember = (id) => {
    shown = id;
    if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(KEY, id || undefined)).catch(() => {});
  };
  let blankHistory = null;
  const offBlank = () => {
    if (blankSub) { try { blankSub.dispose(); } catch (_) { /* gone */ } blankSub = null; }
    if (blankHistory) { try { blankHistory.dispose(); } catch (_) { /* gone */ } blankHistory = null; }
  };
  function blank() {
    if (!view) return;
    offBlank();
    view.description = '';
    let extra = null;
    try { extra = history ? history.parts(view.webview) : null; } catch (e) { log(`the sidebar's history list: ${(e && e.message) || e}`); extra = null; }
    view.webview.options = extra && extra.roots ? { enableScripts: true, localResourceRoots: extra.roots } : { enableScripts: true };
    view.webview.html = emptyPage(undefined, extra);
    const w = view.webview;
    blankSub = w.onDidReceiveMessage((m) => {
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'start') {
        const text = typeof m.text === 'string' ? m.text.slice(0, 200000) : '';
        /* What Codex's home page picked: only while it is Codex's, and only files that are absolute paths. */
        const codex = homeInfo ? {
          ...(typeof m.mode === 'string' && homeInfo.modes.some((x) => x.value === m.mode) ? { mode: m.mode } : {}),
          ...(m.plan === true ? { plan: true } : {}),
          ...(Array.isArray(m.files) ? { files: m.files.filter((f) => typeof f === 'string' && path.isAbsolute(f)).slice(0, MAX_PICKED) } : {}),
        } : {};
        Promise.resolve().then(() => start({ text, ...codex })).catch((e) => log(`starting a conversation in the sidebar: ${(e && e.message) || e}`));
      } else if (m.type === 'homePick') pickFiles(w);
      else if (m.type === 'homeSettings') {
        const run = m.id === 'shortcuts' ? ['workbench.action.openGlobalKeybindings', brand.prefix.split('.')[0]] : m.id === 'settings' ? [`${brand.prefix}.openCodexSettings`] : null;
        if (run) Promise.resolve(vscode.commands.executeCommand(...run)).catch((e) => log(`the home page's settings: ${(e && e.message) || e}`));
      } else if (m.type === 'homeLearn' && homeInfo && /^https:\/\/\S+$/.test(homeInfo.learn || '') && vscode.env && vscode.Uri) {
        Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(homeInfo.learn))).catch((e) => log(`opening ${homeInfo.learn}: ${(e && e.message) || e}`));
      }
    });
    /* The home page lists the conversations active last whether or not the history list is open over it. */
    if (extra && history) blankHistory = history.attach(view.webview, { always: true });
    tellHome();
  }
  /* What Codex's home page draws, as last told to the page, or null while it is another agent's. */
  let homeInfo = null;
  let homeSeq = 0;
  function tellHome() {
    if (!view || holder || typeof home !== 'function') return;
    const w = view.webview;
    const n = ++homeSeq;
    Promise.resolve().then(() => home()).catch((e) => { log(`the sidebar's home page: ${(e && e.message) || e}`); return null; }).then((info) => {
      if (n !== homeSeq || !view || view.webview !== w || holder) return;
      homeInfo = info && Array.isArray(info.modes) ? info : null;
      Promise.resolve(w.postMessage(homeInfo ? { type: 'homeCodex', on: true, modes: homeInfo.modes, mode: homeInfo.mode, title: homeInfo.title, learn: !!homeInfo.learn }
        : { type: 'homeCodex', on: false })).catch(() => {});
    });
  }
  /* Files and folders on Codex's home page: VS Code's open dialog, files and folders at once. */
  async function pickFiles(w) {
    const win = vscode.window;
    if (!win || typeof win.showOpenDialog !== 'function') return;
    const folders = (vscode.workspace && vscode.workspace.workspaceFolders) || [];
    let uris = null;
    try {
      uris = await win.showOpenDialog({ canSelectFiles: true, canSelectFolders: true, canSelectMany: true, openLabel: 'Add', ...(folders[0] ? { defaultUri: folders[0].uri } : {}) });
    } catch (e) { log(`the home page's files and folders: ${(e && e.message) || e}`); return; }
    const items = (Array.isArray(uris) ? uris : []).map((u) => u && u.fsPath).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, MAX_PICKED)
      .map((p) => ({ path: p, name: path.basename(p) || p }));
    if (items.length && view && view.webview === w && !holder) Promise.resolve(w.postMessage({ type: 'homePicked', items })).catch(() => {});
  }
  /* The agent of new conversations changed: the home page is Codex's, or no longer. */
  const confSub = vscode.workspace && typeof vscode.workspace.onDidChangeConfiguration === 'function'
    ? vscode.workspace.onDidChangeConfiguration((e) => { if (e && typeof e.affectsConfiguration === 'function' && ['engine', 'model'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) tellHome(); })
    : null;
  /* Shows the view, which builds it when it has not been: VS Code then calls resolveWebviewView. */
  function showView(preserveFocus = false) {
    if (view && preserveFocus) { try { view.show(true); return Promise.resolve(); } catch (_) { /* by the command */ } }
    return Promise.resolve(vscode.commands.executeCommand(`${viewId}.focus`)).catch((e) => {
      log(`showing the chat sidebar: ${(e && e.message) || e}`);
      if (view) { try { view.show(preserveFocus); } catch (_) { /* not shown */ } }
    });
  }
  /* Takes the conversation out of the view; the chat editor then lets it go as when its tab closes. */
  function drop() {
    const p = holder;
    holder = null;
    if (p) { try { p.dispose(); } catch (e) { log(`closing the sidebar's conversation: ${(e && e.message) || e}`); } }
    flag();
  }
  function attach(id) {
    offBlank();
    const p = viewPanel(vscode, view, (keep) => { showView(keep); });
    holder = p;
    flag();
    /* Taken out from elsewhere, as by a takeover from another window: the view goes back to its empty page. */
    p.onDidDispose(() => {
      if (holder !== p) return;
      holder = null;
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
      viewSubs = [v.onDidChangeVisibility(() => lookChanged.fire()), v.onDidDispose(() => {
        if (view !== v) return;
        view = null;
        offBlank();
        /* The conversation leaves the view as with a closed tab, and opens again when the view is shown again. */
        const keep = shown;
        drop();
        shown = keep;
      })];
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
    /* fn() when visibleOne() may have changed. */
    onDidChangeLook: lookChanged.event,
    /* Whether `panel` is the view's. */
    isSidebar: (panel) => !!panel && panel === holder,
    /*
     * Opens conversation `id` in the view and shows it. One in a tab of this window is brought forward there instead.
     * Resolves true once the view has it, or shows it in its tab.
     */
    async open(id) {
      if (typeof id !== 'string' || !id) return false;
      const tab = tabOf(id);
      if (tab && tab !== holder) { tab.reveal(tab.viewColumn); return true; }
      if (holder && shown === id) { await showView(); return true; }
      drop();
      remember(id);
      if (view) attach(id);
      await showView();
      return true;
    },
    /* Closes the conversation the view holds. False when it holds none. */
    close() {
      if (!holder && !shown) return false;
      drop();
      remember('');
      blank();
      return true;
    },
    dispose() {
      offBlank();
      for (const d of viewSubs) { try { d.dispose(); } catch (_) { /* gone */ } }
      viewSubs = [];
      if (confSub) { try { confSub.dispose(); } catch (_) { /* gone */ } }
      lookChanged.dispose();
    },
  };
}

module.exports = { createChatSidebar, viewPanel, hasSecondary, emptyPage, VIEW, VIEW_SECONDARY, VIEWS, NO_SECONDARY, SHOWS, KEY, EMPTY, START, HINT, VIEW_ALL, PLACEHOLDER, RECENT };
