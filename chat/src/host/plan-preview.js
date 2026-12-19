// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan of an open plan request in a tab of its own, as the Claude Code panel opens one ("Ready for review"):
 * beside the conversation, without the focus, titled with the plan's first line when that is a heading of one #, else
 * "Claude’s Plan" (or the name a Codex page gives, view()), cut to 30 characters. Its text takes comments as the plan card's does (media/plan-notes.js); the
 * comments are the conversation's, which ChatPanel (src/ui/chat-panel.js) keeps and gives to the chat page and to this
 * tab after each change. Answered with an allow, the tab closes; answered otherwise, it stays with its comments off and
 * its banner gone, the room it took kept; the conversation's next plan request takes the tab over. The plan's row on
 * the chat page opens the tab again, or brings it to the front, with the focus: with comments while the request is
 * open, else with the plan's words only (view()).
 *
 * The page is media/plan-preview.js, with Find in plan. Messages in: plan { text, enabled, inPlace, notes }, notes
 * { notes }. Messages out: ready, planNote { selectedText, comment, start, end }, openFile { path, line, col }, which
 * the chat page's handler opens as it opens the page's links to files, and openLink { href }.
 *
 * The tab of a Claude Code or OpenCode page (`look` 'new') is drawn as the Claude Code panel's new look draws its
 * plan preview (media/plan-preview.css body[data-look]), in VS Code's chat fonts as that page has them
 * (src/ui/chat-fonts.js): the page's body carries data-look, and its fonts follow a change of the chat's (fonts()).
 * A Codex page's tab keeps its own look.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const chatFonts = require('../ui/chat-fonts');
const { pageUri } = require('../../../src/page-mark');

const VIEW_TYPE = 'agentTower.chat.planPreview';
const DEFAULT_TITLE = 'Claude’s Plan';
const TITLE_MAX = 30;
/* What the page sends that its conversation's page answers. */
const FROM_PAGE = Object.freeze(['planNote', 'openFile', 'openLink']);

/* The plan's title as the Claude Code panel names the tab: the plan's first line that has words, when it is a heading
   of one # of at most 200 characters, else `untitled`, DEFAULT_TITLE unless another agent's page names it. */
function titleOf(plan, untitled = DEFAULT_TITLE) {
  for (const raw of String(plan || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^#(?!#)\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
    const t = m ? m[1].trim() : '';
    return !t || /^#+$/.test(t) || t.length > 200 ? untitled : t;
  }
  return untitled;
}

/* `text` cut to `max` characters, at a word when that keeps more than half of them, with an ellipsis. */
function cut(text, max = TITLE_MAX) {
  const chars = [...String(text)];
  if (chars.length <= max) return chars.join('');
  const head = chars.slice(0, max - 1).join('');
  const space = head.search(/\s\S*$/);
  const words = space === -1 ? '' : head.slice(0, space).trimEnd();
  return `${words.length > max / 2 ? words : head.trimEnd()}…`;
}

class PlanPreview {
  /*
   * `vscode`; `extensionUri`, the chat page's folder; `mdDir`, `hlDir` and `iconDir`, markdown-it's, highlight.js's
   * and the icon font's (ChatPanel's); `onMessage` (msg) => void, for the page's planNote, openFile and openLink;
   * `look`, 'new' for a Claude Code or OpenCode page's tab, '' for a Codex page's.
   */
  constructor({ vscode, extensionUri, mdDir, hlDir, iconDir, onMessage, look = '' }) {
    this.vscode = vscode;
    this.extensionUri = extensionUri;
    this.dirs = { mdDir, hlDir, iconDir };
    this.onMessage = typeof onMessage === 'function' ? onMessage : () => {};
    this.look = look === 'new' ? 'new' : '';
    this.panel = null;
    this.ready = false;
    this.requestId = '';
    this.state = null;
  }

  /* Shows request `requestId`'s plan with comments taken: in the tab it has, or in a new one beside the conversation.
     `focus`, as the plan's row on the chat page asks, brings the tab to the front with the focus; else the conversation
     keeps it. */
  show(requestId, plan, notes = [], { focus = false } = {}) {
    this.open(String(requestId || ''), { type: 'plan', text: String(plan || ''), enabled: true, inPlace: false, notes }, focus);
  }

  /* Shows a plan whose request is no longer open, as the plan's row opens it: its words only, no banner and no
     comments, with the focus unless `focus` is false. `untitled` names the tab of a plan with no title of one #, as a
     page whose plans are another agent's names it (titleOf). */
  view(plan, { focus = true, untitled = '' } = {}) {
    this.open('', { type: 'plan', text: String(plan || ''), enabled: false, inPlace: false, notes: [] }, focus !== false, untitled);
  }

  open(requestId, state, focus, untitled = '') {
    this.requestId = requestId;
    this.state = state;
    const title = cut(titleOf(state.text, untitled || DEFAULT_TITLE));
    if (this.panel) {
      this.panel.title = title;
      this.panel.iconPath = this.iconFor(untitled);
      if (focus) this.panel.reveal(this.panel.viewColumn, false);
      else if (!this.panel.visible) this.panel.reveal(undefined, true);
      this.post(this.state);
      return;
    }
    const { vscode } = this;
    const roots = [vscode.Uri.joinPath(this.extensionUri, 'media'), ...Object.values(this.dirs).filter(Boolean)];
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, title, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: !focus },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: roots });
    this.panel = panel;
    this.ready = false;
    panel.iconPath = this.iconFor(untitled);
    panel.webview.html = this.html(panel.webview);
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'ready') { this.ready = true; if (this.state) this.post(this.state); return; }
      if (FROM_PAGE.includes(msg.type)) this.onMessage({ ...msg, requestId: this.requestId });
    });
    panel.onDidDispose(() => { if (this.panel === panel) { this.panel = null; this.ready = false; } });
  }

  /* The tab's icon: Claude Code's orange plan icon (images/tabs/claude-plan.svg, the panel's own) when the tab names
     its plan as Claude Code's does. A plan named by another agent's page (`untitled`) gets none and keeps VS Code's
     icon. */
  iconFor(untitled) {
    const { Uri } = this.vscode || {};
    if (untitled || !Uri || typeof Uri.joinPath !== 'function' || !this.extensionUri) return undefined;
    return Uri.joinPath(this.extensionUri, 'images', 'tabs', 'claude-plan.svg');
  }

  /* The comments on request `requestId` after a change, for the tab that shows its plan. */
  notes(requestId, notes) {
    if (!this.state || String(requestId) !== this.requestId) return;
    this.state = { ...this.state, notes };
    this.post({ type: 'notes', notes });
  }

  /* Request `requestId` was answered: an allow closes the tab; another answer leaves it, its comments off in place. */
  settle(requestId, allowed) {
    if (!this.state || String(requestId) !== this.requestId) return;
    if (allowed) { this.dispose(); return; }
    this.state = { ...this.state, enabled: false, inPlace: true };
    this.post(this.state);
  }

  /* The plan `plan`, shown without a request (view()), is to be carried out, as Codex's Yes, implement this plan
     answers it: the tab closes, as it does for an allowed plan request (settle). A tab with another plan, or with a
     request's, stays. Whether it closed. */
  implemented(plan) {
    if (!this.state || this.requestId || typeof plan !== 'string' || !plan.trim() || this.state.text !== plan) return false;
    this.dispose();
    return true;
  }

  post(msg) {
    if (this.panel && this.ready) Promise.resolve(this.panel.webview.postMessage(msg)).catch(() => {});
  }

  /* VS Code's chat fonts once one of them changed, as the chat page takes them (ChatPanel postFonts): a tab in the new
     look puts them in place of the ones it has. */
  fonts() {
    if (this.look) this.post(chatFonts.message(chatFonts.read(this.vscode)));
  }

  dispose() {
    const p = this.panel;
    this.panel = null;
    this.ready = false;
    this.state = null;
    this.requestId = '';
    if (p) { try { p.dispose(); } catch (_) { /* gone */ } }
  }

  html(webview) {
    const { vscode } = this;
    const media = (name) => pageUri(webview, vscode.Uri.joinPath(this.extensionUri, 'media', name));
    const fileIn = (dir, name) => (dir && dir.fsPath && fs.existsSync(path.join(dir.fsPath, name)) ? pageUri(webview, vscode.Uri.joinPath(dir, name)) : null);
    const md = fileIn(this.dirs.mdDir, 'markdown-it.umd.min.js');
    const hl = fileIn(this.dirs.hlDir, 'highlight.min.js');
    const icons = fileIn(this.dirs.iconDir, 'codicon.css');
    const src = webview.cspSource;
    const nonce = crypto.randomBytes(16).toString('base64');
    /* A tab in the new look keeps its fonts in a style element of their own, which its inline script updates. */
    const look = this.look
      ? { fonts: `<script nonce="${nonce}">${chatFonts.inline()}</script>\n${chatFonts.style(chatFonts.read(vscode))}\n`, body: ` data-look="${this.look}"` }
      : { fonts: '', body: '' };
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${src} data:; style-src ${src} 'unsafe-inline'; font-src ${src}; script-src ${src} 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${icons ? `<link rel="stylesheet" href="${icons}">\n` : ''}<link rel="stylesheet" href="${media('chat.css')}">
<link rel="stylesheet" href="${media('plan-preview.css')}">
${look.fonts}</head>
<body class="plan-preview"${look.body}>
<div id="find" role="search" hidden>
<i class="codicon codicon-search" aria-hidden="true"></i>
<input type="text" placeholder="Find in plan" aria-label="Find in plan" spellcheck="false">
<span class="find-count" role="status"></span>
<button type="button" title="Previous match" aria-label="Previous match" aria-disabled="true"><i class="codicon codicon-arrow-up" aria-hidden="true"></i></button>
<button type="button" title="Next match" aria-label="Next match" aria-disabled="true"><i class="codicon codicon-arrow-down" aria-hidden="true"></i></button>
<button type="button" title="Close" aria-label="Close"><i class="codicon codicon-close" aria-hidden="true"></i></button>
</div>
<div id="banner"><strong>Ready for review</strong> <div class="banner-hint">Select text to add comments on the plan</div></div>
<div id="holder"><div id="content" class="md plan-md"></div></div>
${md ? `<script src="${md}"></script>\n` : ''}${hl ? `<script src="${hl}"></script>\n` : ''}<script src="${media('composer.js')}"></script>
<script src="${media('chat.js')}"></script>
<script src="${media('enter-keys.js')}"></script>
<script src="${media('plan-notes.js')}"></script>
<script src="${media('plan-preview.js')}"></script>
</body>
</html>`;
  }
}

module.exports = { PlanPreview, titleOf, cut, VIEW_TYPE, DEFAULT_TITLE, TITLE_MAX, FROM_PAGE };
