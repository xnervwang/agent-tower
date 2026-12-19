// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The address a webview page loads one of Agent Tower's own files from: the webview's address for it (asWebviewUri)
 * with this install's mark as its query, ?b=<mark>. A package of the same version installed over another goes into the
 * same folder, so without the mark a page made after a reload asks for exactly the addresses a page of the earlier
 * package asked for, and whatever keeps files by their address between the two (the webview service worker's cache,
 * which every window of the editor shares) can answer with the earlier file. The mark is the stamp VS Code writes into
 * the manifest of each copy it installs (build-order.js), which every install changes; an extension VS Code did not
 * install (one run from its folder) has none, and its addresses go without a query.
 */
const path = require('path');

let mark = null;
/* This install's mark, read once from the manifest beside src/; '' when VS Code did not install it. */
function markOf(root = path.join(__dirname, '..')) {
  if (mark !== null && root === path.join(__dirname, '..')) return mark;
  let m = '';
  try { const o = require('./build-order').buildOrder(root); m = o.installed ? String(o.installed) : ''; } catch (_) { m = ''; }
  if (root === path.join(__dirname, '..')) mark = m;
  return m;
}

/* `webview.asWebviewUri(uri)` with the mark added to its query; as it is when there is no mark. A string answer (as the
   tests' webviews give) gets the mark after a ? or &. */
function pageUri(webview, uri, m = markOf()) {
  const u = webview.asWebviewUri(uri);
  if (!m || !u) return u;
  if (typeof u === 'string') return `${u}${u.includes('?') ? '&' : '?'}b=${m}`;
  if (typeof u.with !== 'function') return u;
  const q = typeof u.query === 'string' && u.query ? `${u.query}&b=${m}` : `b=${m}`;
  return u.with({ query: q });
}

module.exports = { pageUri, markOf };
