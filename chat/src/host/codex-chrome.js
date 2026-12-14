// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what a Codex conversation's chat page has around its log and message box, as Codex's own page has
 * them (chat/media/codex-chrome.js draws them):
 *
 *   Copy deeplink        the header's Copy menu: the conversation's link in the form Codex's own pages open,
 *                        codex://threads/<thread id>
 *   Keyboard shortcuts   the header's settings menu: VS Code's Keyboard Shortcuts editor, showing this extension's own
 *   Files and folders    the "+" and "@" menu: VS Code's open dialog, files and folders at once; an image picked goes
 *                        back to the page as an image, read here, and the rest as the paths the page adds as it adds
 *                        the files dropped on it
 *   MCP                  the slash menu's MCP submenu: Codex's MCP servers and whether each is on and signed in
 *
 * The page asks with 'cxChromeCopyLink', 'cxChromeShortcuts', 'cxChromePick' and 'cxChromeMcp' { seq }, and hears
 * 'cxChromeCopied', 'cxChromePicked' { paths, images: [{ name, dataUrl }] } and 'cxChromeMcp' { seq, servers: [{ name, state, how }], error? }.
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');

const MAX_PICKED = 50;
/* The images a pick sends as images, and the largest one read, the largest the page attaches (media/chat.js); a
   larger one goes as a file. */
const IMAGE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' });
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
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
   words of Codex's own MCP status. */
function serverForPage(s) {
  if (!s || !str(s.name)) return null;
  const on = s.enabled !== false && s.disabled !== true;
  const auth = str(s.authStatus || s.auth, 40);
  const how = auth === 'oAuth' || auth === 'oauth' ? 'Authenticated (OAuth)' : auth === 'bearerToken' || auth === 'token' ? 'Authenticated (API key)'
    : auth === 'notLoggedIn' || auth === 'loggedOut' ? 'Not authenticated' : auth === 'unsupported' ? 'Auth unsupported' : '';
  return { name: str(s.name), state: on ? 'Enabled' : 'Disabled', how };
}

/*
 * deps: { conversation, engine() (Codex's engine or null), post(msg), vscode, log }. Returns { onMessage(msg) }, true
 * for a message of this part's.
 */
function createCodexChrome({ conversation, engine, post, vscode, log = () => {} } = {}) {
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const messageOf = (err) => String((err && err.message) || err || 'unknown error');

  async function copyLink() {
    const link = deeplinkOf(conversation && conversation.id);
    if (!link) return;
    try {
      await vscode.env.clipboard.writeText(link);
      say({ type: 'cxChromeCopied', what: 'deeplink' });
    } catch (err) { log(`copy deeplink: ${messageOf(err)}`); }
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

  async function mcp(seq) {
    const e = codex();
    if (!e || typeof e.mcpServers !== 'function') { say({ type: 'cxChromeMcp', seq, servers: [], error: 'Codex has not started in this window' }); return; }
    try {
      const sessionId = String((conversation && conversation.id) || '');
      const r = await e.mcpServers({ sessionId, cwd: (conversation && conversation.cwd) || '' });
      const servers = (r && Array.isArray(r.servers) ? r.servers : []).map(serverForPage).filter(Boolean).slice(0, MAX_SERVERS);
      say({ type: 'cxChromeMcp', seq, servers });
    } catch (err) {
      say({ type: 'cxChromeMcp', seq, servers: [], error: messageOf(err).slice(0, 400) });
    }
  }

  return {
    onMessage(msg) {
      if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('cxChrome')) return false;
      if (msg.type === 'cxChromeCopyLink') copyLink();
      else if (msg.type === 'cxChromeShortcuts') {
        Promise.resolve(vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', brand.prefix.split('.')[0])).catch((err) => log(`keyboard shortcuts: ${messageOf(err)}`));
      } else if (msg.type === 'cxChromePick') pick();
      else if (msg.type === 'cxChromeMcp') mcp(Number(msg.seq) || 0);
      return true;
    },
  };
}

module.exports = { createCodexChrome, deeplinkOf, serverForPage };
