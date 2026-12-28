// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Restricted Mode. Until the workspace is trusted the extension starts no OpenCode and no conversation, writes no file
 * and registers no Agent Tower source. It registers stand-ins that tell the user to trust the workspace: its commands, its
 * chat editor and its sidebar view. Once trust is granted they give way to the real ones without a reload, and a chat
 * tab or sidebar view already open is handed to the real one. Agent Tower's session list shows its own note that some
 * agents start only once the workspace is trusted.
 *
 * The chat editor and the sidebar view are registered here in every case, since VS Code takes one provider per view
 * type and view id; start() hands them the real providers through useEditor() and useView().
 */
const crypto = require('crypto');
const brand = require('../brand');
const noticeTime = require('../../../src/notice-time');

const TRUST_COMMAND = 'workbench.trust.manage';
const MANAGE = 'Manage Workspace Trust';
/* The views of the extension's core still list conversations in Restricted Mode; only the chat pages wait. */
const TEXT = `${brand.displayName}'s chat pages and their commands do nothing in Restricted Mode. They start when you trust this workspace.`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* The button asks the extension to open Manage Workspace Trust: a command: link would make VS Code itself ask first,
   since in Restricted Mode it lets a webview's link run a command only in a trusted workspace. */
function page(nonce = crypto.randomBytes(16).toString('base64')) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); padding: 20px; }
button { font: inherit; padding: 4px 12px; border: none; border-radius: 2px; cursor: pointer;
  background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
button:hover { background: var(--vscode-button-hoverBackground); }
button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
</style></head>
<body><p id="restricted">${esc(TEXT)}</p>
<p><button id="manage" type="button">${esc(MANAGE)}</button></p>
<script nonce="${nonce}">const vscode = acquireVsCodeApi();
document.getElementById('manage').addEventListener('click', () => vscode.postMessage({ type: 'manageTrust' }));</script></body></html>`;
}

/*
 * deps:
 *   vscode
 *   viewType      agentTower.chat.chat (the chat editor)
 *   views         optional: the ids of the sidebar's webview views (src/host/chat-sidebar.js)
 *   commands      the ids of the commands package.json contributes
 *   log(line)     optional
 */
function createTrustGate({ vscode, viewType, views = [], commands, log = () => {} }) {
  const subs = [];
  let real = null;
  /* Chat tabs showing the Restricted Mode page: panel -> { document, off: [disposables] }. */
  const waiting = new Map();
  const provider = {
    openCustomDocument(uri, ctx, token) {
      return real ? real.openCustomDocument(uri, ctx, token) : { uri, dispose() {} };
    },
    resolveCustomEditor(document, panel, token) {
      /* VS Code shows the tab's page only once this resolves: the real editor's resolveShown() resolves as soon as the
         tab has its first page, while its conversation goes on opening (chat-editor.js). */
      if (real) return typeof real.resolveShown === 'function' ? real.resolveShown(document, panel, token) : real.resolveCustomEditor(document, panel, token);
      panel.webview.options = { enableScripts: true };
      panel.webview.html = page();
      const off = [
        panel.webview.onDidReceiveMessage((m) => { if (m && m.type === 'manageTrust') Promise.resolve(vscode.commands.executeCommand(TRUST_COMMAND)).catch(() => {}); }),
        panel.onDidDispose(() => { waiting.delete(panel); for (const d of off) d.dispose(); }),
      ];
      waiting.set(panel, { document, off });
      return undefined;
    },
    /* Resolves once the conversation of `document`'s tab has opened or failed to open, after resolveCustomEditor. */
    whenOpened(document) {
      return real && typeof real.settledFor === 'function' ? Promise.resolve(real.settledFor(document)) : Promise.resolve();
    },
  };
  /* enableFindWidget: VS Code's find box, which VS Code takes for the view type and so for every agent's tab. Every
     agent's page takes Ctrl+F (Cmd+F) for its own Find in session bar before VS Code hears of it (media/claude-find.js),
     so the box is there only for a page without one: the Restricted Mode page, a page that cannot light words, and a
     Claude Code page while its sign-in page covers the conversation (media/claude-find.js, src/host/find-bar-tab.js),
     as the Claude Code panel then has no bar of its own. */
  subs.push(vscode.window.registerCustomEditorProvider(viewType, provider, { supportsMultipleEditorsPerDocument: false, webviewOptions: { retainContextWhenHidden: true, enableFindWidget: true } }));

  /* The same for the sidebar's views: view -> [disposables] while one shows the Restricted Mode page. */
  let realView = null;
  const waitingViews = new Map();
  const viewProvider = {
    resolveWebviewView(view, ctx, token) {
      if (realView) return realView.resolveWebviewView(view, ctx, token);
      view.webview.options = { enableScripts: true };
      view.webview.html = page();
      const off = [
        view.webview.onDidReceiveMessage((m) => { if (m && m.type === 'manageTrust') Promise.resolve(vscode.commands.executeCommand(TRUST_COMMAND)).catch(() => {}); }),
        view.onDidDispose(() => { waitingViews.delete(view); for (const d of off) d.dispose(); }),
      ];
      waitingViews.set(view, off);
      return undefined;
    },
  };
  for (const id of views) subs.push(vscode.window.registerWebviewViewProvider(id, viewProvider, { webviewOptions: { retainContextWhenHidden: true } }));

  const trusted = () => vscode.workspace.isTrusted !== false;
  const tell = () => {
    Promise.resolve(noticeTime.info(vscode, TEXT, MANAGE))
      .then((pick) => (pick === MANAGE ? vscode.commands.executeCommand(TRUST_COMMAND) : undefined))
      .catch(() => {});
    return false;
  };

  let started = false;
  return {
    provider,
    get started() { return started; },
    /* Runs `start` now in a trusted workspace, or once trust is granted. */
    whenTrusted(start) {
      if (trusted()) { started = true; start(); return; }
      log('Restricted Mode: nothing starts until this workspace is trusted');
      const stubs = commands.map((id) => vscode.commands.registerCommand(id, tell));
      subs.push(...stubs);
      if (typeof vscode.workspace.onDidGrantWorkspaceTrust !== 'function') return;
      const grant = vscode.workspace.onDidGrantWorkspaceTrust(() => {
        if (started) return;
        started = true;
        grant.dispose();
        for (const d of stubs) { try { d.dispose(); } catch (_) { /* gone */ } }
        log('the workspace is trusted; starting');
        start();
      });
      subs.push(grant);
    },
    useEditor(editor) {
      real = editor;
      const tabs = [...waiting];
      waiting.clear();
      for (const [panel, { document, off }] of tabs) {
        for (const d of off) d.dispose();
        Promise.resolve().then(() => real.resolveCustomEditor(document, panel)).catch((e) => log(`opening a chat tab once trusted: ${(e && e.message) || e}`));
      }
    },
    useView(real) {
      realView = real;
      const shown = [...waitingViews];
      waitingViews.clear();
      for (const [view, off] of shown) {
        for (const d of off) d.dispose();
        Promise.resolve().then(() => realView.resolveWebviewView(view)).catch((e) => log(`opening the sidebar once trusted: ${(e && e.message) || e}`));
      }
    },
    waiting: () => waiting.size,
    waitingViews: () => waitingViews.size,
    dispose() { for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } },
  };
}

module.exports = { createTrustGate, TEXT, MANAGE, TRUST_COMMAND, page };
