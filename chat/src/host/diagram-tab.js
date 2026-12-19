// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's diagram in an editor tab of its own, as the Claude Code panel's Open diagram in editor opens one: the
 * chat page (media/mermaid-view.js) sends 'openDiagram' { svg, name, width, height }, and the tab, named after the
 * diagram, shows the SVG as an image on the editor's background, at ZOOM times its size, as the Claude Code panel's
 * tab shows a diagram larger than the chat does. A picture larger than the tab is fitted to it; a click shows it at
 * that size, scrolling, and another fits it again (no script: a checkbox in a label). The tab runs no script and loads
 * nothing but the image, which is a data: address.
 *
 * The image viewer's Open in editor (media/chat.js openShownPicture) sends 'openPicture' { dataUrl, name, width,
 * height }: a PNG, JPEG, GIF or WebP as base64, shown the same way at its own size in a tab named after it, as the
 * Claude Code panel opens the picture of its preview. One tab shows the latest such picture: opening another replaces
 * what it shows and brings it to the front.
 */

const VIEW_TYPE = 'agentTower.chat.diagram';
const DEFAULT_NAME = 'Diagram';
const NAME_MAX = 60;
/* The longest SVG the tab shows. */
const MAX_SVG = 8 * 1024 * 1024;
const MAX_SIDE = 100000;
/* The room around the picture, and how much larger than on the chat page it is drawn. */
const MARGIN = 16;
const ZOOM = 1.5;

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* What the page sent, checked: { svg, name, width, height }, or null when it is not a diagram the tab shows. */
function diagramOf(msg) {
  const svg = msg && typeof msg.svg === 'string' ? msg.svg : '';
  if (!svg || svg.length > MAX_SVG || !/^\s*<svg[\s>]/.test(svg)) return null;
  const side = (v) => (Number.isFinite(v) && v > 0 ? Math.min(Math.ceil(v), MAX_SIDE) : 0);
  const width = side(msg.width);
  const height = side(msg.height);
  if (!width || !height) return null;
  const words = typeof msg.name === 'string' ? msg.name.replace(/\s+/g, ' ').trim() : '';
  const name = [...words].slice(0, NAME_MAX).join('') || DEFAULT_NAME;
  return { svg, name, width, height };
}

/* The tab's page for diagram `d` (diagramOf). */
function pageOf(d) {
  const url = `data:image/svg+xml;base64,${Buffer.from(d.svg, 'utf8').toString('base64')}`;
  return imagePage(url, d.name, Math.round(d.width * ZOOM), Math.round(d.height * ZOOM));
}

const PICTURE_TYPE = 'agentTower.chat.picture';
const PICTURE_NAME = 'Image';
/* Limits of a picture's tab: the longest data: address it shows, and the longest name its title keeps, a longer one
   cut from its start, as the Claude Code panel names the tab. */
const MAX_PICTURE = 41943040;
const PICTURE_TITLE_MAX = 40;
const PICTURE_URL = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/]+=*$/i;

/* The picture the page sent, once checked: { dataUrl, name, title, width, height }, or null for one the tab does not
   show. */
function pictureOf(msg) {
  const dataUrl = msg && typeof msg.dataUrl === 'string' ? msg.dataUrl : '';
  if (!dataUrl || dataUrl.length > MAX_PICTURE || !PICTURE_URL.test(dataUrl)) return null;
  const side = (v) => (Number.isFinite(v) && v > 0 ? Math.min(Math.ceil(v), MAX_SIDE) : 0);
  const width = side(msg.width);
  const height = side(msg.height);
  if (!width || !height) return null;
  const words = typeof msg.name === 'string' ? msg.name.replace(/\s+/g, ' ').trim() : '';
  const name = [...words].slice(0, 200).join('') || PICTURE_NAME;
  const chars = [...name];
  const title = chars.length > PICTURE_TITLE_MAX ? `\u2026${chars.slice(chars.length - PICTURE_TITLE_MAX + 1).join('')}` : name;
  return { dataUrl, name, title, width, height };
}

/* The HTML of a tab that shows image `url`, named `name`, at `w` by `h` pixels where that fits. */
function imagePage(url, name, w, h) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';">
<title>${escape(name)}</title>
<style>
  body { margin: 0; background: var(--vscode-editor-background); }
  label { display: grid; place-items: center; box-sizing: border-box; min-width: 100%; min-height: 100vh; width: max-content; padding: ${MARGIN}px; cursor: zoom-in; }
  input { display: none; }
  img { display: block; width: ${w}px; height: auto; max-width: calc(100vw - ${2 * MARGIN}px); max-height: calc(100vh - ${2 * MARGIN}px); object-fit: contain; }
  input:checked + img { max-width: none; max-height: none; }
  label:has(input:checked) { cursor: zoom-out; }
  @media (min-width: ${w + 2 * MARGIN}px) and (min-height: ${h + 2 * MARGIN}px) { label, label:has(input:checked) { cursor: default; } }
</style>
</head>
<body><label><input type="checkbox" aria-label="Show at its own size"><img src="${url}" alt="${escape(name)}" width="${w}" height="${h}"></label></body>
</html>`;
}

/* The tab's page for picture `p` (pictureOf), at its own size. */
const picturePage = (p) => imagePage(p.dataUrl, p.name, p.width, p.height);

/* The picture tab, or null while none is open. */
let pictureTab = null;
/* Opens the picture of the page's message `msg` in a tab in `viewColumn` (beside the conversation, else the active
   one), or shows it in the tab already open for one. Returns the panel, or null when `msg` is not a picture the tab
   shows or the editor has no tabs to open. */
function openPicture(vscode, msg, viewColumn) {
  const p = pictureOf(msg);
  const win = vscode && vscode.window;
  if (!p || !win || typeof win.createWebviewPanel !== 'function') return null;
  const column = viewColumn || (vscode.ViewColumn && vscode.ViewColumn.Active);
  if (pictureTab) {
    pictureTab.title = p.title;
    pictureTab.webview.html = picturePage(p);
    if (typeof pictureTab.reveal === 'function') pictureTab.reveal(column, false);
    return pictureTab;
  }
  const panel = win.createWebviewPanel(PICTURE_TYPE, p.title, { viewColumn: column, preserveFocus: false },
    { enableScripts: false, localResourceRoots: [] });
  panel.webview.html = picturePage(p);
  pictureTab = panel;
  if (typeof panel.onDidDispose === 'function') panel.onDidDispose(() => { if (pictureTab === panel) pictureTab = null; });
  return panel;
}

/* Opens the tab for the page's message `msg` in `viewColumn` (the conversation's own, else the active one); the
   panel, or null when `msg` is not a diagram or the editor has no tabs to open. */
function open(vscode, msg, viewColumn) {
  const d = diagramOf(msg);
  const win = vscode && vscode.window;
  if (!d || !win || typeof win.createWebviewPanel !== 'function') return null;
  const column = viewColumn || (vscode.ViewColumn && vscode.ViewColumn.Active);
  const panel = win.createWebviewPanel(VIEW_TYPE, d.name, { viewColumn: column, preserveFocus: false },
    { enableScripts: false, localResourceRoots: [] });
  panel.webview.html = pageOf(d);
  return panel;
}

module.exports = { open, diagramOf, pageOf, VIEW_TYPE, MAX_SVG, ZOOM, openPicture, pictureOf, picturePage, PICTURE_TYPE, MAX_PICTURE, PICTURE_TITLE_MAX };
