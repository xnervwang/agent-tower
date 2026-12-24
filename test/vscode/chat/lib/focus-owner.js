// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * In the window of `page`: the element of the workbench that has the focus, written so that the log tells whose it is:
 * its tag and classes, its label or words, the ids of the elements it is in (a status bar item's id starts with its
 * extension's id; the parts of the workbench are workbench.parts.<name>) or else the first class of each, the source a
 * notification names, a dialog's words, and for a webview the extension it belongs to and what it is (a view, an editor).
 */
function focusOwner(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return a ? 'body' : 'nothing';
    const words = String(a.getAttribute('aria-label') || a.getAttribute('title') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const out = [`${a.tagName.toLowerCase()}.${String(a.className || '').trim().split(/\s+/).slice(0, 3).join('.')}${words ? ` "${words}"` : ''}`];
    if (a.tagName === 'IFRAME') {
      try {
        const q = new URL(a.src).searchParams;
        out.push(`webview of ${q.get('extensionId') || '?'} (${q.get('purpose') || 'editor'})`);
      } catch (_) { /* no address to read */ }
    }
    const ids = [];
    for (let e = a.parentElement; e && ids.length < 3; e = e.parentElement) if (e.id) ids.push(e.id);
    if (ids.length) out.push(`in #${ids.join(' < #')}`);
    else {
      /* No id above it: the first class of each of the elements it is in, up to the workbench. */
      const up = [];
      for (let e = a.parentElement; e && up.length < 5 && !e.classList.contains('monaco-workbench'); e = e.parentElement) up.push(`.${String(e.className || e.tagName).trim().split(/\s+/)[0]}`);
      if (up.length) out.push(`in ${up.join(' < ')}`);
    }
    const toast = a.closest('.notification-toast, .notifications-center');
    const source = toast && toast.querySelector('.notification-list-item-source');
    if (toast) out.push(`a notification${source ? ` from ${source.textContent.trim()}` : ''}`);
    const dialog = a.closest('.monaco-dialog-box');
    if (dialog) out.push(`a dialog: "${String(dialog.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 160)}"`);
    return out.join(', ');
  }).catch((e) => `(not read: ${e.message})`);
}

module.exports = { focusOwner };
