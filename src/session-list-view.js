// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's webview view (agentTower.sessions). It posts the model of src/session-list.js to the page
 * (src/page/session-list-page.js) and passes the page's requests back to the list. The model goes to the page only
 * while the page is on screen, and only when it has changed since the last one sent.
 *
 * Each agent's logo is an SVG file its source gives, outside the page's folder, which the page may not load from. The
 * view reads it once and sends it as a data: URI, with any script taken out. So it does each of the icons a source gives
 * for its rows, one for each state (rowIcons), which the rows draw in place of the logo and its dot.
 *
 * The view's badge counts the conversations that need the user, as Claude Code's own list does, and the scheduled tasks
 * that wait for the user's approval; its hover names each. It is the count on Agent Tower's activity bar icon.
 *
 * BOOT names this extension host and goes on the page's root as data-boot. The page puts a saved search back only
 * under the BOOT it was saved with.
 */
const fs = require('fs');
const crypto = require('crypto');
const { pageUri } = require('./page-mark');
const systemNotices = require('./system-notices');
const editMenu = require('./edit-menu');

/* The page, its style, and the drawing of one row (src/page/session-row.js), which the chat pages' history list shares. */
const PAGE_FILES = ['session-list-page.js', 'session-list-page.css', 'session-row.js', 'session-row.css'];
/* Each agent's colours, which the chat pages' sheets take too, from the chat pages' folder: the page's style takes
   Claude's orange from it. */
const PALETTE = ['chat', 'media', 'palette.css'];
/* The page's side of the notifications of the operating system, which the chat pages load too (src/system-notices.js),
   from the same folder. */
const NOTICES = ['chat', 'media', 'system-notices.js'];
/* The editing keys and the right-click menu of the page's boxes, the search and the names edited in place, which every
   page's boxes share (chat/media/edit-keys.js), from the same folder. */
const EDIT_KEYS = ['chat', 'media', 'edit-keys.js'];
const MAX_LOGO_BYTES = 256 * 1024;
const BOOT = crypto.randomBytes(8).toString('hex');

const logos = new Map();
/* Reads the SVG at `file` into a data: URI; '' when it cannot be read or is too large. */
function logoUri(file) {
  if (!file) return '';
  if (logos.has(file)) return logos.get(file);
  let uri = '';
  try {
    const st = fs.statSync(file);
    if (st.isFile() && st.size <= MAX_LOGO_BYTES) {
      const svg = fs.readFileSync(file, 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, '');
      if (/<svg\b/i.test(svg)) uri = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
    }
  } catch (_) { uri = ''; }
  logos.set(file, uri);
  return uri;
}

class SessionListView {
  /* `list` is src/session-list.js's; `missed()` is called when the page answers New Session with no model to start it
     from. */
  /* `notices` is src/system-notices.js's registry, which the page joins while it is in view, or null. */
  /* `approvals()` is how many scheduled tasks wait for the user's approval (src/scheduled-tasks/window.js approvals),
     which the count adds. */
  constructor(vscode, { list, extensionUri, say = () => {}, missed = () => {}, counter = null, notices = null, approvals = () => 0 }) {
    this.vscode = vscode;
    this.notices = notices;
    this.approvals = typeof approvals === 'function' ? approvals : () => 0;
    /* A tree view of the list's container that is never shown (package.json agentTower.sessionsCount): VS Code makes a
       webview view only once it is shown, so until the list's view is made, as after a reload with the side bar closed,
       the activity bar's count of conversations that need you is on this one; a tree view's badge reaches the bar
       without its view being made. The bar adds up the counts of a container's views, so one of the two carries it. */
    this.counter = counter;
    this.list = list;
    this.extensionUri = extensionUri;
    this.say = say;
    this.missed = missed;
    this.view = null;
    this.posted = '';
    /* Whether the page loaded last has said it is ready. */
    this.ready = false;
    this.selection = [];
    /* The section the page is to open and scroll to, { key, token }, until the page says it did (showSection). */
    this.showing = null;
    /* The name being edited in place on the page (noteRenaming). */
    this.renaming = null;
    this.sub = list.onDidChange(() => this.post());
  }

  /* Opens section `key` of the list, such as 'archived', and scrolls to it: the model carries it as showSection until
     the page answers sectionShown with its token, so that a page drawn later, as once the view is first shown, does it
     too. */
  showSection(key) {
    this.showing = { key: String(key), token: crypto.randomBytes(6).toString('hex') };
    this.posted = '';
    return this.post();
  }

  get visible() { return !!(this.view && this.view.visible); }

  /* Whether the page on screen has said it is ready and has been sent a model since, so that it can start New Session
     itself. */
  drawn() { return this.visible && this.ready && this.posted !== ''; }

  resolveWebviewView(view) {
    const vscode = this.vscode;
    this.view = view;
    this.posted = '';
    this.ready = false;
    const dir = vscode.Uri.joinPath(this.extensionUri, 'src', 'page');
    const [js, css, rowJs, rowCss] = PAGE_FILES.map((f) => pageUri(view.webview, vscode.Uri.joinPath(dir, f)));
    const palette = vscode.Uri.joinPath(this.extensionUri, ...PALETTE);
    const notices = vscode.Uri.joinPath(this.extensionUri, ...NOTICES);
    const editKeys = vscode.Uri.joinPath(this.extensionUri, ...EDIT_KEYS);
    /* html before options: setting options reloads the current page, which before any html is an empty one without a
       content security policy, and VS Code reports that. */
    view.webview.html = pageHtml({ palette: String(pageUri(view.webview, palette)), js: String(js), css: String(css), rowJs: String(rowJs), rowCss: String(rowCss),
      noticesJs: String(pageUri(view.webview, notices)), editKeysJs: String(pageUri(view.webview, editKeys)), csp: view.webview.cspSource, nonce: crypto.randomBytes(16).toString('hex'), boot: BOOT });
    view.webview.options = { enableScripts: true, localResourceRoots: [dir, vscode.Uri.joinPath(this.extensionUri, ...PALETTE.slice(0, -1))] };
    const subs = [
      editMenu.watch(view.webview),
      view.webview.onDidReceiveMessage((msg) => { this.receive(msg || {}).catch((e) => this.say(`session list: ${(e && e.message) || e}`)); }),
      /* Hidden, the page shows no rows: the page says again which it shows once it is back. VS Code drops a hidden page
         of this view, a name being edited in it too, which is renamed then (keepRenaming). */
      view.onDidChangeVisibility(() => { if (view.visible) { this.posted = ''; this.post(); this.list.schedule(); } else { this.keepRenaming(); this.inView([]); } }),
    ];
    /* In view, the page can put up the notifications of the operating system; hidden, it is not there to (VS Code keeps
       no hidden page of this view), and it says its permission again once it is back. */
    if (this.notices) {
      const stop = systemNotices.link(this.notices, { post: (m) => Promise.resolve(view.webview.postMessage(m)).catch(() => {}), webview: view.webview,
        alive: () => !!view.visible, from: 'the Conversations list' });
      subs.push({ dispose: stop });
    }
    view.onDidDispose(() => {
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
      if (this.view === view) { this.keepRenaming(); this.view = null; this.ready = false; this.inView([]); this.post(); }
    });
    this.list.schedule();
  }

  /* The name being edited in place on the page, as the page tells it with each change ({ kind: 'renaming' }): a
     conversation's ({ key, title }) or a group's ({ groupId, title }), what Enter would rename it to; null while none
     is, or Enter would rename nothing. */
  noteRenaming(msg) {
    const str = (v) => (typeof v === 'string' ? v : '');
    const title = str(msg.title);
    this.renaming = !title ? null : str(msg.groupId) ? { groupId: str(msg.groupId), title } : str(msg.key) ? { key: str(msg.key), title } : null;
  }

  /* Renames what the page was renaming when the page goes out of view or away before it did (noteRenaming): VS Code drops
     a hidden page of this view, and the words typed with it, which the page sends as the name loses the focus too late
     to arrive, or not at all. As in VS Code's own Explorer, a name being edited is kept as the focus leaves it. */
  keepRenaming() {
    const r = this.renaming;
    this.renaming = null;
    if (!r) return undefined;
    const fail = (e) => { this.say(`session list: ${(e && e.message) || e}`); };
    try {
      if (r.groupId) return Promise.resolve(this.list.renameGroup(r.groupId, r.title)).catch(fail);
      return Promise.resolve(this.list.rename(r.key, r.title)).then((out) => { if (out !== 'done' && out !== 'nothing') { this.posted = ''; this.post(); } return out; }, fail);
    } catch (e) { fail(e); return undefined; }
  }

  pageModel() {
    const m = this.list.model();
    const out = Object.assign({}, m, { logos: {}, rowIcons: {} });
    for (const s of m.sources || []) out.logos[s.id] = s.logo ? { light: logoUri(s.logo.light), dark: logoUri(s.logo.dark) } : null;
    for (const s of m.sources || []) {
      out.rowIcons[s.id] = s.rowIcons ? Object.fromEntries(Object.entries(s.rowIcons).map(([state, f]) => [state, { light: logoUri(f.light), dark: logoUri(f.dark) }])) : null;
    }
    /* `temporaryWhy`: why the hourglass is off for an agent that cannot delete its conversations now, for its tooltip. */
    out.sources = (m.sources || []).map((s) => ({ id: s.id, label: s.label, create: s.create, temporary: s.temporary === true, temporaryAt: s.temporaryAt || [],
      ...(typeof s.temporaryWhy === 'string' && s.temporaryWhy ? { temporaryWhy: s.temporaryWhy } : {}) }));
    if (this.showing) out.showSection = this.showing;
    return out;
  }

  post() {
    const n = this.list.counts().needs || 0;
    let waits = 0;
    try { waits = Math.max(0, Number(this.approvals()) || 0); } catch (_) { waits = 0; }
    const said = [n ? `${n} conversation${n === 1 ? '' : 's'} need${n === 1 ? 's' : ''} you` : '',
      waits ? `${waits} scheduled task${waits === 1 ? '' : 's'} wait${waits === 1 ? 's' : ''} for your approval` : ''].filter(Boolean).join('; ');
    const badge = n + waits ? { value: n + waits, tooltip: said } : undefined;
    if (this.view) this.view.badge = badge;
    if (this.counter) this.counter.badge = this.view ? undefined : badge;
    if (!this.visible) return false;
    const model = this.pageModel();
    const json = JSON.stringify(model);
    if (json === this.posted) return false;
    this.posted = json;
    Promise.resolve(this.view.webview.postMessage({ type: 'model', model })).catch(() => { this.posted = ''; });
    return true;
  }

  /* The rows the page has inside its scrolled view, for the sources (src/session-list.js inView). */
  inView(keys) {
    if (typeof this.list.inView !== 'function') return undefined;
    try { return this.list.inView(keys); } catch (e) { this.say(`session list: ${(e && e.message) || e}`); return undefined; }
  }

  /* Messages other than the model, such as { type: 'search' } and { type: 'startRenameGroup', groupId }. */
  tell(msg) {
    if (!this.view) return false;
    Promise.resolve(this.view.webview.postMessage(msg)).catch(() => {});
    return true;
  }

  async receive(msg) {
    const list = this.list;
    const keys = Array.isArray(msg.keys) ? msg.keys.filter((k) => typeof k === 'string').slice(0, 2000) : [];
    const str = (v) => (typeof v === 'string' ? v : '');
    switch (msg.kind) {
      /* A page loaded again: a name its last one was editing is renamed (keepRenaming). */
      case 'ready': this.keepRenaming(); this.ready = true; this.posted = ''; this.post(); return undefined;
      case 'sectionShown':
        if (this.showing && msg.token === this.showing.token) { this.showing = null; this.post(); }
        return undefined;
      case 'newSessionMissed': return this.missed();
      case 'select': this.selection = keys; return undefined;
      case 'open': return list.open(str(msg.key));
      case 'act': {
        const r = await list.act(str(msg.name), keys, msg.pick === undefined ? undefined : str(msg.pick));
        if (r && typeof r === 'object' && r.renameGroup) this.tell({ type: 'startRenameGroup', groupId: r.renameGroup });
        return r;
      }
      case 'groupAct': {
        const r = await list.groupAct(str(msg.name), str(msg.groupId), msg.pick === undefined ? undefined : str(msg.pick));
        if (r && typeof r === 'object' && r.renameGroup) this.tell({ type: 'startRenameGroup', groupId: r.renameGroup });
        return r;
      }
      case 'renaming': this.noteRenaming(msg); return undefined;
      case 'rename': {
        /* The page draws the new title as it is typed; a rename refused or failed sends the model again at once, so that
           the row goes back to the title it has, rather than at the list's next change. */
        this.renaming = null;
        const out = await list.rename(str(msg.key), str(msg.title));
        if (out !== 'done' && out !== 'nothing') { this.posted = ''; this.post(); }
        return out;
      }
      case 'renameGroup': this.renaming = null; return list.renameGroup(str(msg.groupId), str(msg.name));
      case 'move': return list.moveTo(keys, str(msg.section));
      case 'create': {
        /* Tells the page once this conversation has started ('created'); until then the page's New bar starts no other. */
        try { return await list.create(str(msg.sourceId), str(msg.where), '', { temporary: msg.temporary === true }); } finally {
          if (Number.isInteger(msg.id)) this.tell({ type: 'created', id: msg.id });
        }
      }
      case 'newSource': return list.chooseNew(str(msg.sourceId), str(msg.where));
      /* A menu of the agents for a new conversation opened on the page: their programs are looked for again. */
      case 'agentsWanted': return typeof list.wantAgents === 'function' ? list.wantAgents() : undefined;
      /* The hourglass beside the New bar, turned on or off on the page; `seq` numbers the page's clicks. */
      case 'tempNext': return list.armTemp(msg.on === true, Number.isInteger(msg.seq) ? msg.seq : 0);
      case 'wantDetail': return list.wantDetail(keys);
      case 'inView': return this.inView(keys.slice(0, 200));
      case 'noDelete': return list.noteNoDelete(Array.isArray(msg.rows) ? msg.rows.slice(0, 50) : []);
      case 'accountLink': {
        /* A dialog the list draws in place (Account and usage of a Claude Code conversation): opened at once with what
           it shows while its figures are asked for, where the link gives that, then filled with them, or closed when
           they do not come. `seq` numbers the clicks, so that the page drops the answers of one it has closed. */
        const sourceId = str(msg.sourceId), i = Number.isInteger(msg.i) ? msg.i : -1;
        const seq = this.usageSeq = (this.usageSeq || 0) + 1;
        const w = typeof list.accountWaiting === 'function' ? await list.accountWaiting(sourceId, i) : undefined;
        if (w && typeof w === 'object' && w.usageDialog) this.tell({ type: 'usageDialog', view: w.usageDialog, seq, waiting: true });
        const r = await list.accountLink(sourceId, i);
        if (r && typeof r === 'object' && r.usageDialog) {
          /* The link this dialog was opened by, for its Open session to fix. */
          if (seq === this.usageSeq) this.usageOpened = { seq, link: r.link };
          this.tell({ type: 'usageDialog', view: r.usageDialog, seq });
        } else if (w && w.usageDialog) this.tell({ type: 'usageDialog', seq, close: true });
        return r;
      }
      /* Open session to fix in the dialog drawn in place, `seq` the View details it was opened by: the link kept for that
         dialog when it is the last one opened (session-list.js accountOpen); nothing for any other. */
      case 'accountOpen': {
        const o = this.usageOpened;
        if (!o || msg.seq !== o.seq || o.seq !== this.usageSeq || typeof list.accountOpen !== 'function') return undefined;
        return list.accountOpen(o.link);
      }
      case 'noticeAction': return list.noticeAction(str(msg.sourceId), Number.isInteger(msg.i) ? msg.i : -1);
      /* Keep, Delete Now or Open on the line of a temporary conversation counting down. */
      case 'tempAction': return ['keep', 'deleteNow', 'open'].includes(msg.act) ? list.tempAction(str(msg.key), msg.act) : undefined;
      case 'trust': return this.vscode.commands.executeCommand('workbench.trust.manage');
      default: return undefined;
    }
  }

  dispose() { try { this.sub.dispose(); } catch (_) { /* gone */ } }
}

function pageHtml({ palette = '', js, css, rowJs, rowCss, noticesJs = '', editKeysJs = '', csp, nonce, boot = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; script-src 'nonce-${nonce}'; img-src ${csp} data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${palette ? `<link rel="stylesheet" href="${palette}">\n` : ''}<link rel="stylesheet" href="${css}">
<link rel="stylesheet" href="${rowCss}">
</head>
<body>
<div id="root" class="sl-root" tabindex="0" data-boot="${boot}" data-vscode-context='{"preventDefaultContextMenuItems":true}'></div>
<script nonce="${nonce}" src="${rowJs}"></script>
${noticesJs ? `<script nonce="${nonce}" src="${noticesJs}"></script>\n` : ''}${editKeysJs ? `<script nonce="${nonce}" src="${editKeysJs}"></script>\n` : ''}<script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
}

module.exports = { SessionListView, pageHtml, logoUri, PAGE_FILES, PALETTE, NOTICES, EDIT_KEYS, MAX_LOGO_BYTES, BOOT };
