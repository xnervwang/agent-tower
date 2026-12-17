// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Clear session on a Claude Code page (its page command 'clear', which stands in for the program's /clear), as Claude
 * Code's panel starts a new session in its place: a new Claude Code conversation in the same folder and channel takes
 * the page's place, the view's in the sidebar, and in a tab a tab of the same group, the old tab then closed. The old
 * conversation stays in the session list. While its turn runs or waits for an answer it asks first, since closing its
 * page stops that turn unless the conversation runs in the background host.
 *
 *   vscode
 *   snapshot(id)   the conversation's state as the session manager gives it ({ activity, waitingFor }), or null
 *   asking(s)      whether that state waits for the user's answer
 *   goesOn()       whether a conversation goes on without its page (the background host)
 *   create(o)      starts and opens a conversation, as newConversationId({ engine, where, folder, channel, viewColumn,
 *                  waits }) does: resolves its id, or '' when none opened
 *   log(line)      optional
 *   rename(id, t)  optional: renames conversation `id` to `t`
 *   noteOn(id, t)  optional: shows the line `t` on conversation `id`'s page once it is open
 *
 * clear(conversation, panel, words) resolves whether the new one opened. With `words`, typed after /clear, they are not
 * sent: the old conversation is named after them and the new one's page says so (NOTE), as the panel does.
 */
const ANSWER = 'Start new session';
const NOTE = 'The text after /clear wasn\u2019t sent. It\u2019s now the name of the earlier session in Session history.';

function createClaudeClear({ vscode, snapshot, asking = () => false, goesOn = () => false, create, log = () => {}, rename = null, noteOn = null }) {
  /* Whether the user goes on: asked only while the turn runs or waits for an answer. */
  async function confirmed(id) {
    let s = null;
    try { s = snapshot(id); } catch (_) { s = null; }
    const working = !!s && s.activity === 'working';
    if (!s || (!working && !asking(s))) return true;
    const what = working ? 'Claude is still working in this session.' : 'This session is waiting for your answer.';
    const detail = goesOn() ? `${what} It goes on in the background, and Resume session opens it again.` : `${what} Starting a new session here stops it.`;
    return (await vscode.window.showWarningMessage('Start a new session?', { modal: true, detail }, ANSWER)) === ANSWER;
  }
  return {
    async clear(conv, panel, words) {
      if (!conv || !panel) return false;
      if (!(await confirmed(conv.id))) return false;
      const named = typeof words === 'string' ? words.trim() : '';
      if (named && rename) { try { await rename(conv.id, named); } catch (e) { log(`naming ${conv.id} after /clear: ${(e && e.message) || e}`); } }
      let channel = '';
      try { const o = (conv.options() || []).find((x) => x && x.id === 'channel'); channel = o ? String(o.value || '') : ''; } catch (_) { channel = ''; }
      const inSidebar = panel.inSidebar === true;
      const made = await create({ engine: 'claude', where: inSidebar ? 'sidebar' : 'tab', folder: typeof conv.cwd === 'string' ? conv.cwd : '', waits: true,
        ...(channel ? { channel } : {}), ...(!inSidebar && panel.viewColumn ? { viewColumn: panel.viewColumn } : {}) });
      if (!made) return false;
      if (named && noteOn) noteOn(made, NOTE);
      /* The sidebar's view now shows the new one; a tab closes once the new one's is open beside it. */
      if (!inSidebar) { try { panel.dispose(); } catch (e) { log(`closing the tab of ${conv.id} after Clear session: ${(e && e.message) || e}`); } }
      return true;
    },
  };
}

module.exports = { createClaudeClear, ANSWER, NOTE };
