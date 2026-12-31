// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what a Codex conversation's chat page has around its log and message box, as Codex's own page has
 * them (chat/media/codex-chrome.js draws them):
 *
 *   Copy deeplink        the header's Copy menu: the conversation's link in the form Codex's own pages open,
 *                        codex://threads/<thread id>; Copy as Markdown and Copy working directory there too, each
 *                        written here and said to the page as written or not, for the words Codex's page says then
 *   the Settings menu    how Codex is signed in (the engine's authState()), sent once the page has loaded and again
 *                        each time the account changes, for the rows over Codex settings; Log out, Codex's Log out
 *                        command for the conversation's channel; Sign in with ChatGPT, the sidebar's Codex page; and
 *                        the user ID its email row copies
 *   a reply's …          each turn's auto-review and memory citations (turnEnd's autoReview and memoryCitations), those
 *                        of the conversation's record and those its pages heard, once the page has loaded, then each
 *                        as its turn ends
 *   Keyboard shortcuts   the header's settings menu: VS Code's Keyboard Shortcuts editor, showing this extension's own
 *   Files and folders    the "+" and "@" menu: VS Code's open dialog, files and folders at once; an image picked goes
 *                        back to the page as an image, read here, and the rest as the paths the page adds as it adds
 *                        the files dropped on it
 *   MCP                  the slash menu's MCP submenu: the MCP servers of Codex's status list by name, whether each
 *                        is on and how it signs in, as the home page's list has them (src/host/codex-cmds.js homeServers)
 *   compact              a click on the meter: Codex compacts the conversation, and the page hears whether it started
 *   where                Work locally: whether the conversation's folder is in a git repository, and its branch
 *   Recent models        the slash menu's Model: the combinations the conversation's turns ran with
 *                        (src/host/recent-models.js), kept as each turn starts
 *   the effort           the effort Codex runs the conversation with (its givenEffort()), which the model pill names for
 *                        a model Codex does not list: sent once the page has loaded (ready()), and again each time the
 *                        conversation's options, model or turn change it
 *   a hidden model       the model in use when model/list marks it hidden (the engine's catalogModel()), which the
 *                        window's list of models leaves out: Codex's composer adds the model in use to the list it names
 *                        models from, so the pill names it and the efforts' row has its own efforts; sent once the page
 *                        has loaded and again each time the conversation's model changes, null for any other model
 *   Reset to default     the effort box's: Codex's default slider, the model and effort pairs of it Codex lists
 *                        (media/codex-chrome.js defaultSet) with the names Codex gives their models, and the model
 *                        Codex marks as its default with its default effort (the engine's defaultChoice()), those of
 *                        the conversation's channel, sent once the page has loaded and again each time the
 *                        conversation says its list of models changed (a move to another channel)
 *
 * A pick on the slider of such an effort comes as 'cxChromeEffortPick' { value }: the page's own setOption sets only an
 * option the conversation lists, and this one is set only while the conversation lists no effort, to one of the
 * efforts Codex's composer offers then (media/codex-chrome.js GIVEN_EFFORTS) or one of the hidden model's own.
 *
 * The page asks with 'cxChromeCopyLink', 'cxChromeLogOut', 'cxChromeSignIn', 'cxChromeUpgrade', 'cxChromeShortcuts', 'cxChromePick',
 * 'cxChromeMcp' { seq }, 'cxChromeCompact' { seq } and 'cxChromeRecent' { seq }, and hears 'copied' { tag: 'deeplink',
 * ok, error? } once the link is written or could not be, as the chat page's host answers the page's other copies
 * (chat/src/ui/chat-panel.js copyAnswered),
 * 'cxChromeAuth' { read, kind, required, email, userId, plan, workspace }, 'cxChromeTurnExtras' { turns: [{ turnId,
 * autoReview?, memoryCitations? }] }, 'cxChromePicked' { paths, images: [{ name, dataUrl }] }, 'cxChromeMcp' { seq,
 * servers: [{ name, state, how }], error? }, 'cxChromeCompacted' { seq, outcome: 'started' | 'failed', reason },
 * 'cxChromeRecent' { seq, rows: [{ model, name, effort, tier, tierName }] }, 'cxChromeWhere' { git, branch, started? },
 * 'cxChromeEffort' { effort } ('' for none), 'cxChromeModel' { model: { id, name, efforts, defaultEffort } | null } and
 * 'cxChromeDefault' { set: ['model:effort'], model, effort, names: { model: name } } and 'cxChromePrompts' { texts }:
 * the messages typed in any Codex conversation, oldest first, from `prompts()` (src/host/prompt-recall.js
 * list('codex')), sent once the page has loaded and again after each message typed in its conversation; Up recalls them
 * while the conversation has none of its own.
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const { GIVEN_EFFORTS, defaultSet } = require('../../media/codex-chrome.js');
const { createGitInfo } = require('./git-info');
const { inRepository } = require('../../../src/engines/codex/review-init');
const { createRecentModels } = require('./recent-models');
const { typed } = require('./prompt-recall');

const MAX_PICKED = 50;
/* The Settings menu's Log out, the command Codex's own Log out is here (src/host/codex-commands.js), and its Sign in
   with ChatGPT, which shows the sidebar's Codex page, where the sign-in is. */
const LOG_OUT = `${brand.prefix}.logOutOfCodex`;
const SIGN_IN = `${brand.prefix}.sidebar.focus`;
/* The page the Settings menu's Upgrade for higher limits opens, as Codex's profile menu builds it on its VS Code page:
   ChatGPT's pricing section, with the source its page cannot name. */
const UPGRADE_URL = 'https://chatgpt.com/?source=unknown#pricing';
/* The images a pick sends as images, and the largest one read, which the page makes smaller where it is larger than a
   message carries (media/composer.js IMAGE_READ_MAX); a larger one goes as a file, which Codex reads itself. */
const IMAGE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' });
const MAX_IMAGE_BYTES = require('../../media/composer.js').IMAGE_READ_MAX;
const MAX_SERVERS = 100;
/* A thread id as Codex writes one: letters, digits and dashes. */
const THREAD_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/;

/* The link Codex's own pages copy for a conversation; '' for an id that is not a thread's. */
function deeplinkOf(id) {
  const s = String(id || '');
  return THREAD_ID.test(s) ? `codex://threads/${s}` : '';
}

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

/* A server of the engine's mcpServers() as the submenu lists it: its name, whether it is on, and how it signs in, in the
   words of Codex's own MCP status, which says a server whose sign-in it does not know supports none. */
function serverForPage(s) {
  if (!s || !str(s.name)) return null;
  const on = s.enabled !== false && s.disabled !== true;
  const auth = str(s.authStatus || s.auth, 40);
  const how = auth === 'oAuth' || auth === 'oauth' ? 'Authenticated (OAuth)' : auth === 'bearerToken' || auth === 'token' ? 'Authenticated (API key)'
    : auth === 'notLoggedIn' || auth === 'loggedOut' ? 'Not authenticated' : auth === 'unsupported' || auth === 'unknown' || !auth ? 'Auth unsupported' : '';
  return { name: str(s.name), state: on ? 'Enabled' : 'Disabled', how };
}

/* The longest effort name sent to the page; Codex's are a word. */
const MAX_EFFORT = 40;
/* The most efforts sent for a model; Codex knows nine. */
const MAX_EFFORTS = 20;

/* The engine's catalogModel() answer as the page's 'cxChromeModel' model: { id, name, efforts, defaultEffort } for a
   model model/list marks hidden, every field checked; null for any other, which the window's list has or Codex calls
   Custom. */
function hiddenForPage(m) {
  if (!m || typeof m !== 'object' || m.hidden !== true || !str(m.id) || !str(m.name)) return null;
  return { id: str(m.id), name: str(m.name), efforts: (Array.isArray(m.efforts) ? m.efforts : []).filter((e) => str(e, MAX_EFFORT)).slice(0, MAX_EFFORTS).map((e) => str(e, MAX_EFFORT)),
    defaultEffort: str(m.defaultEffort, MAX_EFFORT) };
}

/* How Codex is signed in, for the header's Settings menu, as the page's 'cxChromeAuth': from the engine's authState()
   ({ authMethod, openAIAuth, requiresAuth, email, planType, workspace, userId }), or null before it answers; every
   field checked. */
const AUTH_KINDS = Object.freeze({ apikey: 'apiKey', apiKey: 'apiKey', chatgpt: 'chatgpt', personalAccessToken: 'personalAccessToken', amazonBedrock: 'amazonBedrock', gcp: 'gcp' });
function authForPage(state) {
  const s = state && typeof state === 'object' ? state : null;
  const or = (v, n = 200) => (typeof v === 'string' && v ? v.slice(0, n) : null);
  const kind = s && Object.prototype.hasOwnProperty.call(AUTH_KINDS, s.authMethod) ? AUTH_KINDS[s.authMethod] : '';
  return { type: 'cxChromeAuth', read: !!s, kind, openAIAuth: !!(s && s.openAIAuth), required: !!s && s.requiresAuth !== false,
    email: s ? or(s.email) : null, userId: s ? or(s.userId) : null, plan: s ? or(s.planType, 40) : null, workspace: s ? or(s.workspace) : null };
}

/* The turns of `events` (a conversation's, replayed or live) that ended with an auto-review or with memory citations
   (turnEnd's `autoReviewStats` and `memoryCitations`), for a reply's … menu: [{ turnId, autoReview?, memoryCitations? }].
   The turn's skills, which turnEnd also gives, are left out: Codex's page draws no Skills row there. */
const MAX_TURN_EXTRAS = 2000;
function turnExtrasOf(events) {
  const out = [];
  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev || ev.type !== 'turnEnd' || typeof ev.turnId !== 'string' || !ev.turnId) continue;
    const review = ev.autoReviewStats && typeof ev.autoReviewStats === 'object' ? ev.autoReviewStats : null;
    const cites = Array.isArray(ev.memoryCitations) && ev.memoryCitations.length ? ev.memoryCitations : null;
    if (!review && !cites) continue;
    out.push({ turnId: ev.turnId, ...(review ? { autoReview: review } : {}), ...(cites ? { memoryCitations: cites } : {}) });
  }
  return out.slice(-MAX_TURN_EXTRAS);
}
/* The turns of each conversation those of its pages heard live, by conversation id, so that another page of it, opened
   later, has them too; the conversation's own record holds only what came before it opened. */
const heardExtras = new Map();
const MAX_HEARD = 50;
function noteHeard(id, turns) {
  if (!id || !turns.length) return;
  const had = heardExtras.get(id) || [];
  heardExtras.delete(id);
  heardExtras.set(id, [...had.filter((t) => !turns.some((x) => x.turnId === t.turnId)), ...turns].slice(-MAX_TURN_EXTRAS));
  while (heardExtras.size > MAX_HEARD) heardExtras.delete(heardExtras.keys().next().value);
}

/*
 * What the Work locally row of a conversation's page needs: { git }, whether the conversation's folder is in a git
 * repository, and { started }, whether Codex has a thread for it yet. The page cannot know either before its first state.
 * The page's HTML carries it (src/ui/chat-panel.js), so that the row is right from the page's first frame, and
 * 'cxChromeWhere' says it again with the branch once the page has loaded.
 */
function whereOf(conversation) {
  const cwd = (conversation && typeof conversation.cwd === 'string' && conversation.cwd) || '';
  let git = false;
  try { git = !!cwd && inRepository(cwd); } catch (_) { git = false; }
  let started = null;
  try { if (conversation && typeof conversation.hasThread === 'function') started = !!conversation.hasThread(); } catch (_) { started = null; }
  return { git, ...(started === null ? {} : { started }) };
}

/*
 * deps: { conversation, engine() (Codex's engine or null), post(msg), vscode, log, memo (the extension's global state,
 * which keeps Recent models), tiers() (the speeds the account has for the conversation's model, [{ id, name }], and
 * which is in use: { tiers, selected }), git (src/host/git-info.js, made here when not given) }. Returns
 * { onMessage(msg), ready(), dispose() }: onMessage is true for a message of this part's, ready() is called once the
 * page has loaded.
 */
/* The warning toasts given to pages of this window, keyed by conversation and the warning's words (which name the
   model). Codex's page shows a model's no-metadata warning once per model for the conversation in view. */
const warningsShown = new Set();

function createCodexChrome({ conversation, engine, post, vscode, log = () => {}, memo = null, prompts = null, tiers = () => null, git = null } = {}) {
  let disposed = false;
  const say = (msg) => { if (disposed) return; try { post(msg); } catch (_) { /* the page has gone */ } };
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const messageOf = (err) => String((err && err.message) || err || 'unknown error');

  /* Copy deeplink: the link is Codex's, so it is made and written here; Copy as Markdown, the user ID and Copy working
     directory are the page's 'copyConversation', 'copy' and 'copyCwd', which the chat page's host writes and answers in
     the same shape. */
  async function copyLink() {
    const link = deeplinkOf(conversation && conversation.id);
    if (!link) return;
    try {
      await vscode.env.clipboard.writeText(link);
      say({ type: 'copied', tag: 'deeplink', ok: true });
    } catch (err) { log(`copy deeplink: ${messageOf(err)}`); say({ type: 'copied', tag: 'deeplink', ok: false, error: messageOf(err).slice(0, 300) }); }
  }

  /* How Codex is signed in, sent once the page has loaded and again each time the engine says the account changed. */
  let authSent = '';
  let offAuth = null;
  let authSeq = 0;
  async function sendAuth() {
    const e = codex();
    if (disposed || !e || typeof e.authState !== 'function') return;
    const n = ++authSeq;
    let state = null;
    try { state = await e.authState({ sessionId: String((conversation && conversation.id) || '') }); } catch (err) { log(`Codex's sign-in: ${messageOf(err)}`); return; }
    if (n !== authSeq || disposed) return;
    const msg = authForPage(state);
    const json = JSON.stringify(msg);
    if (json === authSent) return;
    authSent = json;
    say(msg);
  }
  function followAuth() {
    const e = codex();
    if (offAuth || !e || typeof e.onDidChangeAccountInfo !== 'function') return;
    try { offAuth = e.onDidChangeAccountInfo(() => sendAuth()); } catch (_) { offAuth = null; }
  }
  /* The channel the conversation runs on, for Log out to sign out of. */
  const channelOf = () => {
    try { const o = (conversation && typeof conversation.options === 'function' ? conversation.options() || [] : []).find((x) => x && x.id === 'channel'); return o && typeof o.value === 'string' ? o.value : ''; } catch (_) { return ''; }
  };
  const run = (command, ...args) => Promise.resolve(vscode.commands.executeCommand(command, ...args)).catch((err) => log(`${command}: ${messageOf(err)}`));

  /* Each turn's auto-review and memory citations (turnExtrasOf): those the conversation's record holds and those its
     pages heard since, once the page has loaded, and each new one as its turn ends (heard by followEffort's listener). */
  function sendTurnExtras() {
    const id = String((conversation && conversation.id) || '');
    const saved = conversation && conversation.saved && Array.isArray(conversation.saved.events) ? conversation.saved.events : [];
    const known = turnExtrasOf(saved);
    for (const t of heardExtras.get(id) || []) if (!known.some((x) => x.turnId === t.turnId)) known.push(t);
    if (known.length) say({ type: 'cxChromeTurnExtras', turns: known.slice(-MAX_TURN_EXTRAS) });
  }
  function heardTurn(ev) {
    const turns = turnExtrasOf([ev]);
    if (!turns.length) return;
    noteHeard(String((conversation && conversation.id) || ''), turns);
    say({ type: 'cxChromeTurnExtras', turns });
  }

  async function pick() {
    const w = vscode.window;
    if (!w || typeof w.showOpenDialog !== 'function') return;
    const cwd = (conversation && typeof conversation.cwd === 'string' && conversation.cwd) || '';
    let uris = null;
    try {
      uris = await w.showOpenDialog({ canSelectFiles: true, canSelectFolders: true, canSelectMany: true, openLabel: 'Add',
        ...(cwd ? { defaultUri: vscode.Uri.file(cwd) } : {}) });
    } catch (err) { log(`files and folders: ${messageOf(err)}`); return; }
    const picked = (Array.isArray(uris) ? uris : []).map((u) => u && u.fsPath).filter((p) => typeof p === 'string' && p).slice(0, MAX_PICKED);
    /* An image goes with the message as an image, as one pasted or dropped does; the rest as the files the page names. */
    const images = [];
    const paths = [];
    for (const p of picked) {
      const type = IMAGE_TYPES[path.extname(p).toLowerCase()];
      let bytes = null;
      if (type) {
        try { if (fs.statSync(p).size <= MAX_IMAGE_BYTES) bytes = await fs.promises.readFile(p); } catch (_) { bytes = null; }
      }
      if (bytes) images.push({ name: path.basename(p), dataUrl: `data:${type};base64,${bytes.toString('base64')}` });
      else paths.push(p);
    }
    if (paths.length || images.length) say({ type: 'cxChromePicked', paths, images });
  }

  /* The servers as the home page's MCP list has them (homeServers, read when it is first needed: that file loads this
     one). */
  async function mcp(seq) {
    const e = codex();
    if (!e || typeof e.mcpServers !== 'function') { say({ type: 'cxChromeMcp', seq, servers: [], error: 'Codex has not started in this window' }); return; }
    try {
      const sessionId = String((conversation && conversation.id) || '');
      const r = await e.mcpServers({ sessionId, cwd: (conversation && conversation.cwd) || '' });
      const servers = require('./codex-cmds').homeServers(r && r.servers).slice(0, MAX_SERVERS);
      say({ type: 'cxChromeMcp', seq, servers });
    } catch (err) {
      say({ type: 'cxChromeMcp', seq, servers: [], error: messageOf(err).slice(0, 400) });
    }
  }

  /* A click on the meter: Codex is asked to compact, and the page hears whether it started or why it did not. The
     engine says a request Codex refused with a failed compaction, which it also draws in the log; one at a time. */
  let compacting = false;
  async function compact(seq) {
    if (compacting) return;
    if (!conversation || typeof conversation.compact !== 'function') { say({ type: 'cxChromeCompacted', seq, outcome: 'failed', reason: 'This conversation cannot be compacted' }); return; }
    compacting = true;
    let failed = null;
    let off = null;
    try {
      if (typeof conversation.on === 'function') {
        const o = conversation.on((ev) => { if (ev && ev.type === 'compaction' && ev.status === 'failed') failed = String(ev.error || ''); });
        off = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
      }
      await conversation.compact();
    } catch (err) { failed = messageOf(err); } finally {
      compacting = false;
      if (off) { try { off(); } catch (_) { /* gone */ } }
    }
    say({ type: 'cxChromeCompacted', seq, outcome: failed === null ? 'started' : 'failed', reason: String(failed || '').slice(0, 200) });
  }

  /* Work locally: where the folder is (whereOf) and the branch checked out there. */
  const gitInfo = git || createGitInfo();
  async function sendWhere() {
    const cwd = (conversation && typeof conversation.cwd === 'string' && conversation.cwd) || '';
    const at = whereOf(conversation);
    let branch = '';
    if (at.git) { try { branch = str(await gitInfo.branchOf(cwd)); } catch (_) { branch = ''; } }
    say({ type: 'cxChromeWhere', git: at.git, branch, ...('started' in at ? { started: at.started } : {}) });
  }

  /* Recent models: kept as each turn starts, the rows sent when the page opens them. */
  const speedsOf = () => { try { const t = tiers(); return t && typeof t === 'object' ? t : null; } catch (_) { return null; } };
  /* The messages for Up ('cxChromePrompts' above) come from the window's list, which also has the messages typed in
     this window that are not yet written to the global state. */
  async function sendPrompts() {
    let texts = [];
    try { const l = typeof prompts === 'function' ? await prompts() : []; texts = Array.isArray(l) ? l : []; } catch (err) { log(`the messages for Up: ${messageOf(err)}`); }
    say({ type: 'cxChromePrompts', texts });
  }
  const recent = createRecentModels({ memo, conversation, engine: codex, tier: () => { const t = speedsOf(); return t && t.selected ? t.selected : null; }, log });
  async function sendRecent(seq) {
    let rows = [];
    try { const t = speedsOf(); rows = await recent.rows(t && Array.isArray(t.tiers) ? t.tiers : null); } catch (err) { log(`recent models: ${messageOf(err)}`); }
    say({ type: 'cxChromeRecent', seq, rows });
  }

  /* The effort as last sent, null before the page has had one; reads that overlap keep the last one asked for. */
  let effortSent = null;
  let effortSeq = 0;
  let offConv = null;
  async function sendEffort() {
    if (disposed || !conversation || typeof conversation.givenEffort !== 'function') return;
    const n = ++effortSeq;
    let e = '';
    try { e = String((await conversation.givenEffort()) || '').slice(0, MAX_EFFORT); } catch (err) { log(`the effort of ${conversation.id}: ${messageOf(err)}`); return; }
    if (n !== effortSeq || e === effortSent) return;
    effortSent = e;
    say({ type: 'cxChromeEffort', effort: e });
  }
  /* The hidden model in use as last sent (hiddenForPage), the model it was read for, and the JSON sent; reads that
     overlap keep the last one asked for. */
  let hiddenNow = null;
  let hiddenOf = null;
  let hiddenSent = null;
  let hiddenSeq = 0;
  const modelOf = () => { try { return String((conversation && typeof conversation.getModel === 'function' && conversation.getModel()) || ''); } catch (_) { return ''; } };
  async function sendHidden(again = false) {
    const e = codex();
    if (disposed || !conversation || !e || typeof e.catalogModel !== 'function') return;
    const model = modelOf();
    if (!again && model === hiddenOf) return;
    hiddenOf = model;
    const n = ++hiddenSeq;
    let m = null;
    if (model) { try { m = await e.catalogModel({ sessionId: String(conversation.id || ''), model }); } catch (err) { log(`the model of ${conversation.id} in Codex's catalog: ${messageOf(err)}`); m = null; } }
    if (n !== hiddenSeq || disposed) return;
    hiddenNow = hiddenForPage(m);
    const json = JSON.stringify(hiddenNow);
    if (!again && json === hiddenSent) return;
    hiddenSent = json;
    say({ type: 'cxChromeModel', model: hiddenNow });
  }
  const hiddenEffort = (value) => !!hiddenNow && hiddenNow.id === modelOf() && hiddenNow.efforts.includes(value);
  async function pickEffort(value) {
    if (!conversation || typeof conversation.setOption !== 'function' || typeof conversation.givenEffort !== 'function' || !(GIVEN_EFFORTS.includes(value) || hiddenEffort(value))) return;
    let listed = false;
    try { listed = (conversation.options() || []).some((o) => o && o.id === 'effort' && Array.isArray(o.values) && o.values.length); } catch (_) { listed = false; }
    if (listed) return;
    try { await conversation.setOption('effort', value); } catch (err) { say({ type: 'note', text: `Codex did not change the effort: ${messageOf(err)}` }); }
  }
  /* The one listener on the conversation: the events that change its effort, and a turn's end for its extras. */
  function followEffort() {
    if (offConv || !conversation || typeof conversation.on !== 'function') return;
    try {
      const o = conversation.on((ev) => {
        if (ev && (ev.type === 'options' || ev.type === 'ui.model' || ev.type === 'turnStart')) { sendEffort(); sendHidden(); }
        else if (ev && ev.type === 'modelsChanged') { sendHidden(true); sendDefault(); }
        else if (ev && ev.type === 'turnEnd') heardTurn(ev);
        /* The engine's own toasts go in the page's notes, such as a move to another channel waiting for Codex to let
           go. */
        else if (ev && ev.type === 'toast' && typeof ev.text === 'string' && ev.text) {
          const key = ev.level === 'warning' ? `${String((conversation && conversation.id) || '')}\n${ev.text}` : '';
          if (!key || !warningsShown.has(key)) {
            if (key) warningsShown.add(key);
            say({ type: 'note', text: ev.text.slice(0, 500), ...(ev.level === 'warning' ? { level: 'warning' } : {}) });
          }
        }
        if (ev && ev.type === 'turnStart') recent.record();
        /* The window records the user's message (chat/index.js, as it makes the conversation); this page then gets the
           prompts again (sendPrompts). */
        if (typed(ev)) Promise.resolve().then(sendPrompts);
      });
      offConv = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
    } catch (_) { offConv = null; }
  }

  /* Codex's default slider and default model, for the effort box's Reset to default, with the names Codex gives the
     slider's models: those of the channel the conversation is on (its own listModels()), which can list models of its
     own; sent again each time the conversation says its list changed. Reads that overlap keep the last one asked for. */
  let defaultSeq = 0;
  async function sendDefault() {
    const e = codex();
    if (disposed || !e || typeof e.listModels !== 'function' || typeof e.defaultChoice !== 'function') return;
    const n = ++defaultSeq;
    const own = !!conversation && typeof conversation.listModels === 'function';
    try {
      const [models, def] = await Promise.all([own ? conversation.listModels() : e.listModels(),
        own ? e.defaultChoice({ sessionId: String(conversation.id || '') }) : e.defaultChoice()]);
      if (n !== defaultSeq || disposed) return;
      const listed = (Array.isArray(models) ? models : []).filter((m) => m && typeof m.id === 'string');
      const set = defaultSet(listed.map((m) => ({ id: m.id, efforts: Array.isArray(m.efforts) ? m.efforts : [] })));
      const names = {};
      for (const id of set) {
        const slug = id.slice(0, id.lastIndexOf(':'));
        const m = listed.find((x) => x.id.replace(/^codex\//, '') === slug);
        if (m && str(m.name)) names[slug] = str(m.name);
      }
      say({ type: 'cxChromeDefault', set, model: str(def && def.model), effort: str(def && def.effort, MAX_EFFORT), names });
    } catch (err) { log(`Codex's default model: ${messageOf(err)}`); }
  }

  return {
    /* The page has loaded, maybe again: it has no effort yet. */
    ready() {
      effortSent = null;
      followEffort();
      sendEffort();
      sendHidden(true);
      sendDefault();
      sendWhere();
      authSent = '';
      followAuth();
      sendAuth();
      sendTurnExtras();
      sendPrompts();
    },
    dispose() {
      disposed = true;
      if (offConv) { try { offConv(); } catch (_) { /* gone */ } offConv = null; }
      if (offAuth) { try { offAuth.dispose(); } catch (_) { /* gone */ } offAuth = null; }
    },
    onMessage(msg) {
      if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('cxChrome')) return false;
      if (msg.type === 'cxChromeCopyLink') copyLink();
      else if (msg.type === 'cxChromeShortcuts') {
        Promise.resolve(vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', brand.prefix.split('.')[0])).catch((err) => log(`keyboard shortcuts: ${messageOf(err)}`));
      } else if (msg.type === 'cxChromePick') pick();
      else if (msg.type === 'cxChromeMcp') mcp(Number(msg.seq) || 0);
      else if (msg.type === 'cxChromeEffortPick') pickEffort(String(msg.value || ''));
      else if (msg.type === 'cxChromeCompact') compact(Number(msg.seq) || 0);
      else if (msg.type === 'cxChromeRecent') sendRecent(Number(msg.seq) || 0);
      else if (msg.type === 'cxChromeLogOut') { const ch = channelOf(); run(LOG_OUT, ...(ch ? [{ channel: ch }] : [])); }
      else if (msg.type === 'cxChromeSignIn') run(SIGN_IN);
      else if (msg.type === 'cxChromeUpgrade') Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(UPGRADE_URL))).catch((err) => log(`opening ${UPGRADE_URL}: ${messageOf(err)}`));
      return true;
    },
  };
}

module.exports = { createCodexChrome, whereOf, deeplinkOf, serverForPage, authForPage, turnExtrasOf, hiddenForPage, UPGRADE_URL };
