// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel with a new Claude Code conversation in front that has no message yet, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t7-bg-kit.js): its heading names it the way Claude Code
 * Plus's panel names a new conversation, "Managed by this new conversation: 0", not by the title the session list gives
 * it ("New conversation"), and the Supervisor box, where it shows, lists no "New conversation (Claude Code)".
 */
const kit = require('./t7-bg-kit');

/* In the Supervisor panel: its heading's title and count, and what its Supervisor box offers. */
function readPanel() {
  const head = document.querySelector('#body .head');
  const t = head ? head.querySelector('.who .t') : null;
  const sel = document.querySelector('#body select[data-subject]');
  return { head: head ? head.textContent.replace(/\s+/g, ' ').trim() : '', title: t ? (t.dataset.full || t.textContent) : null,
    options: sel ? [...sel.options].map((o) => o.textContent) : [] };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const c = await kit.conversation(t, 'supervisor-untitled');
  if (!c) return;
  try {
    await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
    const got = await until(async () => {
      for (const f of page.frames()) {
        try { const r = await f.evaluate(readPanel); if (r && r.title !== null) return r; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 20000, 300);
    check(!!got && got.title === 'this new conversation' && /^Managed by this new conversation\b/.test(got.head),
      'with a new Claude Code conversation in front that has no message yet, the Supervisor panel reads "Managed by this new conversation"', got);
    check(!!got && !/Managed by New conversation\b/.test(got.head) && !got.options.some((o) => /^New conversation \(/.test(o)),
      'not "Managed by New conversation", and its Supervisor box lists no "New conversation (Claude Code)"', got);
    await shot('claude-supervisor-untitled-01', { part: '#workbench\\.parts\\.panel', features: ['claude-supervisor-untitled-front'],
      expect: 'The bottom panel shows the Supervisor tab. Its heading reads "Managed by this new conversation: 0". Not: "Managed by New conversation", "New conversation (Claude Code)" in a drop-down box, an error.' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readPanel };
