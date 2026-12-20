// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a chat page shows while it opens: the agent's official logo, the drawing beside its conversations
 * (src/host/logo.js logoFiles), a line with the agent's name and the conversation's title, and Opening… under it, on
 * the editor's background in a tab or the side bar's background in the sidebar, in the theme's own colours. The logo
 * breathes slowly, its opacity going up and down, and stays still where motion is reduced.
 *
 * It is plain HTML and CSS, the logo's SVG written into the HTML, so that it is there from the page's first frame,
 * before any of the page's files has loaded. A tab or the sidebar shows the block as a page by itself (page()) from the
 * moment its conversation starts to open until the chat page is made (src/host/chat-editor.js), and once opening
 * has taken a while, a line under that page says what it is waiting for (`why`). The chat page has it as
 * the first thing in its body (markup(), src/ui/chat-panel.js html), covering the page until media/chat.js has drawn
 * the conversation the host sent it first and takes it away. If that takes a while too, a line shows under it
 * (`pageLate`): first about the page's files, then, once the page's script runs, about drawing the conversation
 * (media/chat.js writes the words of the line's data-drawing into it).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const { logoFiles } = require('../host/logo');
const engineRegistry = require('../../../src/engines/registry');

const ID = 'atSplash';
/* The names of the agents with a chat page of their own (src/engines/registry.js page), the agents this block is drawn for. */
const AGENT_NAMES = Object.freeze(Object.fromEntries(engineRegistry.PAGE_ENGINES.map((id) => [id, engineRegistry.labelOf(id)])));
const OPENING = 'Opening…';
/* How long a chat page goes without its first rows before its line shows: as long as a tab waits for its conversation
   before its own line shows (src/host/chat-editor.js SLOW_OPEN_MS). */
const LATE_MS = 3000;
/* The line of a chat page that takes a while: as its files load, and once its script runs and draws the conversation
   (media/chat.js). */
const PAGE_FILES = "Loading the page's files";
const PAGE_DRAWING = 'Drawing the conversation';
/* The line under a tab that is slow to open: the stage it is waiting at (chat/index.js
   openingStages), or, when that is not known, that it is slow. */
const SLOW = 'Taking longer than usual';
const whyOf = (stage) => { const s = String(stage || '').trim(); return s ? `Waiting for ${s}` : SLOW; };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* An SVG file's drawing as a 40px SVG with the file's viewBox, without its title, which would show on hover; '' when
   the file is not one SVG element with a viewBox. */
function drawn(file, cls, rename = (s) => s) {
  let svg = '';
  try { svg = fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
  const open = /<svg\b[^>]*>/.exec(svg);
  const vb = open && /viewBox="([^"]+)"/.exec(open[0]);
  const close = svg.lastIndexOf('</svg>');
  if (!vb || close < open.index) return '';
  const body = rename(svg.slice(open.index + open[0].length, close)).replace(/<title\b[\s\S]*?<\/title>/g, '').replace(/\s*\n\s*/g, ' ').replace(/>\s+</g, '><').trim();
  return body ? `<svg class="at-splash-logo${cls ? ` ${cls}` : ''}" width="40" height="40" viewBox="${vb[1]}" fill="none" aria-hidden="true" focusable="false">${body}</svg>` : '';
}

const ROOT = path.join(__dirname, '..', '..');
const logos = new Map();
/* The logo of `engine`'s conversations as the block draws it: one drawing, or, where the agent's logo has a file for
   light themes and one for dark ones (OpenCode's; Codex's, black or white), both, each shown only in its theme. Agent
   Tower's own mark (images/icon.svg at the package's root) for a conversation whose agent is not known yet. */
function logoOf(engine) {
  const key = AGENT_NAMES[engine] ? engine : '';
  if (logos.has(key)) return logos.get(key);
  let out = '';
  if (key) {
    const files = logoFiles(ROOT, key);
    if (files) out = files.light === files.dark ? drawn(files.light, '') : drawn(files.light, 'at-splash-light') + drawn(files.dark, 'at-splash-dark');
  } else {
    /* Its ids renamed, so that they clash with no other drawing's ids on the page. */
    out = drawn(path.join(ROOT, '..', 'images', 'icon.svg'), '', (s) => s.replace(/\bid="(\w+)"/g, 'id="at-splash-$1"').replace(/url\(#(\w+)\)/g, 'url(#at-splash-$1)'));
  }
  logos.set(key, out);
  return out;
}

/* The line over Opening…: the agent's name, then the conversation's title if it has one. */
function nameLine(engine, title) {
  const agent = AGENT_NAMES[engine] || brand.displayName;
  const t = String(title || '').replace(/\s+/g, ' ').trim();
  return t && t !== agent ? `${agent} · ${t}` : agent;
}

/*
 * The block, for the start of a page's body. `engine` 'claude', 'codex', 'opencode', or '' when not known; `title` the
 * conversation's, '' for a new one; `why` the line under it, shown at once; `pageLate` true on the chat page, whose line
 * shows only after LATE_MS; `conversation`, optional, the conversation's id, on the block of a page that has nothing else
 * naming it.
 */
function markup({ engine = '', title = '', why = '', pageLate = false, conversation = '' } = {}) {
  const line = why ? `<div class="at-splash-why">${esc(why)}</div>` : pageLate ? `<div class="at-splash-why" data-late="" data-drawing="${esc(PAGE_DRAWING)}">${esc(PAGE_FILES)}</div>` : '';
  const named = conversation ? ` data-conversation="${esc(conversation)}"` : '';
  return `<div id="${ID}" role="status" aria-live="polite" data-engine="${esc(AGENT_NAMES[engine] ? engine : '')}"${named}>${logoOf(engine)}`
    + `<div class="at-splash-name">${esc(nameLine(engine, title))}</div><div class="at-splash-state">${esc(OPENING)}</div>${line}</div>`;
}

/* The block's style. Its own rules set everything it would otherwise take from the page, its font and size among them,
   so that it does not change once the chat page's style sheets apply over it; it shows while the chat page's body is
   still hidden (chat-panel.js html). */
function style() {
  return `#${ID} { position: fixed; inset: 0; z-index: 2147483600; box-sizing: border-box; margin: 0; padding: 24px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  visibility: visible; opacity: 1; pointer-events: none; user-select: none; text-align: center;
  background: var(--vscode-editor-background, var(--vscode-sideBar-background));
  color: var(--vscode-foreground); font-family: var(--vscode-font-family, system-ui, sans-serif);
  font-size: var(--vscode-font-size, 13px); font-weight: normal; line-height: 1.4; }
:root[data-place="sidebar"] #${ID} { background: var(--vscode-sideBar-background, var(--vscode-editor-background)); }
#${ID} .at-splash-logo { display: block; flex: none; width: 40px; height: 40px; margin: 0 0 8px; animation: at-splash-breathe 2.4s ease-in-out infinite alternate; }
body.vscode-dark #${ID} .at-splash-light, body.vscode-high-contrast:not(.vscode-high-contrast-light) #${ID} .at-splash-light,
body:not(.vscode-dark):not(.vscode-high-contrast) #${ID} .at-splash-dark, body.vscode-high-contrast-light #${ID} .at-splash-dark { display: none; }
#${ID} > div { margin: 0; max-width: min(40em, 100%); overflow-wrap: anywhere; }
#${ID} .at-splash-name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
#${ID} .at-splash-state, #${ID} .at-splash-why { color: var(--vscode-descriptionForeground, var(--vscode-foreground)); }
#${ID} .at-splash-why { margin-top: 4px; font-size: 0.92em; }
#${ID} .at-splash-why[data-late] { opacity: 0; animation: at-splash-late 0s linear ${LATE_MS}ms forwards; }
@keyframes at-splash-breathe { from { opacity: 1; } to { opacity: 0.45; } }
@keyframes at-splash-late { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { #${ID} .at-splash-logo { animation: none; } }
body.vscode-reduce-motion #${ID} .at-splash-logo { animation: none; }`;
}

/* A page of the block alone, for a tab or the sidebar (`place`) until its chat page is made. Its style goes by its
   nonce; it runs no script. */
function page({ engine = '', title = '', why = '', place = 'tab', conversation = '', nonce = crypto.randomBytes(16).toString('base64') } = {}) {
  return `<!DOCTYPE html><html lang="en" data-place="${place === 'sidebar' ? 'sidebar' : 'tab'}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}';">
<style nonce="${nonce}">${style()}</style></head><body>${markup({ engine, title, why, conversation })}</body></html>`;
}

module.exports = { ID, OPENING, PAGE_FILES, PAGE_DRAWING, SLOW, LATE_MS, AGENT_NAMES, whyOf, nameLine, markup, style, page, logoOf };
