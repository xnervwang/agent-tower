// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's Conversations view in the bottom panel (agentTower.conversations, src/conversations-view.js), for the
 * steps of test/vscode/chat/run.js that read it, as test/vscode/ui.js treeRows reads it in the core window test.
 *
 *   show()    the view in front, through its focus command, which only ever shows it
 *   rows()    its rows: { title, description, badge, classes, aria }, `badge` what VS Code draws after the label for the
 *             row's file decoration (the label's ::after content, the bell or the alarm clock, '' for none); null while
 *             the panel is not there
 *   row(title)   the row titled `title`, or null
 */
function create({ page, call, sleep }) {
  const show = async () => {
    await call('await vscode.commands.executeCommand("agentTower.conversations.focus"); return true;').catch(() => {});
    await sleep(400);
  };
  const rows = () => page.evaluate(() => {
    const panel = document.getElementById('workbench.parts.panel');
    if (!panel) return null;
    /* The view's pane, by its header's title; a container that shows one view alone draws no header. */
    const pane = [...panel.querySelectorAll('.pane')].find((p) => /^conversations$/i.test(((p.querySelector('.pane-header .title') || {}).textContent || '').trim())) || panel;
    return [...pane.querySelectorAll('.monaco-list-row')].map((el) => {
      const label = el.querySelector('.monaco-icon-label');
      const after = label ? getComputedStyle(label, '::after').content : '';
      return { title: ((el.querySelector('.label-name') || {}).textContent || '').trim(), description: ((el.querySelector('.label-description') || {}).textContent || '').trim(),
        badge: after && !/^(none|normal)$/.test(after) ? after.replace(/^"|"$/g, '') : '',
        /* For a step's report when a badge is not what it expects: the label's classes, where VS Code puts a
           decoration's, and the row's name for a screen reader. */
        classes: label ? label.className : '', aria: el.getAttribute('aria-label') || '' };
    }).filter((r) => r.title);
  }).catch(() => null);
  const row = async (title) => ((await rows()) || []).find((r) => r.title === title) || null;
  return { show, rows, row };
}

module.exports = { create };
