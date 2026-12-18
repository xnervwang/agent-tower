// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel with a new Claude Code conversation in front that has no message yet, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t7-bg-kit.js): its heading names it as a new
 * conversation, "Managed by this new conversation: 0", not by the title the session list gives
 * it ("New conversation"), and the Supervisor box, when shown, names it "New conversation (Claude Code)" as the session
 * list does, never by its id alone.
 */
const kit = require('./t7-bg-kit');

/* In the Supervisor panel: its heading's title and count, and what its Supervisor box offers. */
function readPanel() {
  const head = document.querySelector('#body .head');
  const t = head ? head.querySelector('.who .t') : null;
  const sel = document.querySelector('#body select[data-subject]');
  return { head: head ? head.textContent.replace(/\s+/g, ' ').trim() : '', title: t ? (t.dataset.full || t.textContent) : null,
    options: sel ? [...sel.options].map((o) => o.textContent) : [], values: sel ? [...sel.options].map((o) => o.value) : [] };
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
    const own = got ? got.options[got.values.findIndex((v) => v.includes(c.id))] : undefined;
    check(!!got && !/Managed by New conversation\b/.test(got.head) && (own === undefined || own === 'New conversation (Claude Code)')
      && !got.options.some((o) => /^\s*(?:[a-z-]+[:/])?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*(?:\([^)]*\))?\s*$/i.test(o)),
      'not "Managed by New conversation", and its Supervisor box, when shown, names it "New conversation (Claude Code)" and lists nothing by its id alone', { got, own });
    await shot('claude-supervisor-untitled-01', { part: '#workbench\\.parts\\.panel', features: ['claude-supervisor-untitled-front'],
      expect: 'The bottom panel shows the Supervisor tab. Its heading reads "Managed by this new conversation: 0". Not: "Managed by New conversation", a drop-down box entry that is only an id such as 0f1e2d3c-… (Claude Code), an error.' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readPanel };
