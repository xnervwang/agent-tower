// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode conversation on the run's fake backend with turns a step makes itself, for the steps of
 * test/vscode/chat/run.js that check an OpenCode page as their Claude Code counterparts check a Claude Code page on the
 * stand-in claude program (lib/t3-replies-common.js). open() runs New Conversation, which starts OpenCode in this run,
 * and finds the chat page of the tab it opens; the page then records what it logs as an error. The conversation it
 * gives plays a turn of the engine's events with play(), as a message ending "Play: <steps>" has the fake backend play them
 * (chat/test/vscode/fake-backend.js playedSteps), waits for a turn to end, finds its page again, and close() closes its
 * tab. Across a reload of its webview, or the tab closed and opened again, the page from before stays among the frames
 * for a while: mark() marks that page, and again({ fresh: true }) then finds only a page drawn after it.
 */
const { watchErrors, pageState, drewCleanly, EDITOR } = require('./t3-replies-common');

/* t: { page, call, check, until }. A conversation, or null when its tab or page did not open (a failed check says
   which). */
async function open(t) {
  const { page, call, check, until } = t;
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  let id = '';
  const close = async () => {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const known = ((await tabs()) || []).map((x) => x.id);
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");');
  id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  if (!check(!!id, 'New Conversation opens a tab of its own', await tabs())) return null;

  /* The chat page of the conversation, whichever frame it is in; with `fresh`, only one that mark() has not marked. */
  const pageOf = async (fresh = false) => {
    for (const fr of page.frames()) {
      try {
        if (await fr.evaluate(([x, f]) => !!document.getElementById('input') && document.body.dataset.conversation === x && !(f && window.__ocPageBefore), [id, fresh])) return fr;
      } catch (_) { /* not ready, or gone */ }
    }
    return null;
  };
  const c = {
    id, close, EDITOR,
    f: await until(pageOf, 30000),
    /* Marks the page shown now as the one before a reload or a reopening, which again({ fresh: true }) passes over. */
    async mark() {
      if (c.f) await c.f.evaluate(() => { window.__ocPageBefore = true; }).catch(() => {});
    },
    /* Finds the page again, as after a theme change or a reload, and has it record its errors. With `fresh`, only a
       page drawn after mark(): the marked one can stay among the frames until its webview drops it, and a read of it
       then finds nothing. */
    async again(ms = 30000, { fresh = false } = {}) {
      c.f = await until(() => pageOf(fresh), ms);
      if (c.f) await c.f.evaluate(watchErrors).catch(() => {});
      return c.f;
    },
    /* Types `words` in the box and sends them with Enter. */
    async send(words) {
      await c.f.fill('#input', words);
      await c.f.press('#input', 'Enter');
    },
    /* Sends the message `words` whose last line plays `steps`, and then the reply `done` where it is given, the turn's
       last words. The words name the conversation, its tab and its row. */
    play: (steps, done, words) => c.send(`${words ? `${words}\n` : ''}Play: ${JSON.stringify(done ? [...steps, { type: 'text', delta: done }] : steps)}`),
    /* Waits for the page to be idle with `last` in its log: its state, or null after `ms`. */
    ended: (last, ms = 60000) => until(async () => { const s = await c.f.evaluate(pageState).catch(() => null); return s && s.status === 'idle' && s.log.includes(last) ? s : null; }, ms, 300),
    state: () => c.f.evaluate(pageState),
  };
  const agent = c.f ? await c.f.evaluate(() => document.body.dataset.agent || '') : '';
  if (!check(!!c.f && agent === 'OpenCode', "its chat page is an OpenCode conversation's", { page: !!c.f, agent })) { await close(); return null; }
  await c.f.evaluate(watchErrors);
  return c;
}

module.exports = { open, drewCleanly, EDITOR };
