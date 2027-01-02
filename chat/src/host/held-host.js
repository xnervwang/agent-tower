// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation the Agent Tower background process (the conversation host) could not open because an earlier one of
 * those processes still has it: that process stopped answering long enough for the next one to take its lock, and it
 * keeps the conversations it has open until it answers again, when it hands them over (src/agent-host/host.js
 * leaseHeld, reviewLock()). The tab says so, opens the conversation on its own once that process hands it over or has
 * gone (chat-editor.js, onReleased), and has a button that ends that process, once the user confirms it in a modal
 * dialog that names the process and the conversations it has open: the host ends it only when it is that earlier host
 * still (endHeld), and then takes those conversations on as after a crash.
 *
 *   heldOf(r)                   { instanceId, pid, conversations: [{ engine, id }] } of a failed opening `r`
 *                               (session-manager.js open(), its `held`), or null
 *   actionFor(deps, id, r)      the tab's { label, text, run(), secondary, waiting } (chat-editor.js deps.failAction:
 *                               its button a secondary one, under a line that says the tab waits), or null for an
 *                               opening that failed otherwise. deps: { vscode, endHeld({ instanceId, pid }) (the
 *                               backend's endHeldHost), titleOf(id), reopen(id), log }
 *
 * No editor API but deps.vscode.
 */
const notices = require('../../../src/notice-time');
const longDialog = require('../../../src/long-dialog');
const { unreachedNotice } = require('./background');

const LABEL = 'End the Earlier Background Process';
const END = 'End Process';
/* How many of its conversations the dialog names before it counts the rest. */
const NAMED = 5;

function heldOf(r) {
  const h = r && r.code === 'leaseHeld' && r.held && typeof r.held === 'object' ? r.held : null;
  const pid = h ? Number(h.pid) : 0;
  if (!h || !(pid > 0) || typeof h.instanceId !== 'string' || !h.instanceId) return null;
  const conversations = (Array.isArray(h.conversations) ? h.conversations : []).filter((c) => c && typeof c.id === 'string' && c.id)
    .map((c) => ({ engine: String(c.engine || ''), id: c.id }));
  return { instanceId: h.instanceId, pid, conversations };
}

/* What the tab says under "This conversation could not be opened:". */
const textOf = (pid) => `it is still open in an earlier Agent Tower background process (process ${pid}), which has stopped answering. `
  + 'When that process answers again it hands the conversation over, and this tab opens it then. Or end that process.';

/* The dialog's detail: which conversations that process has open, and what becomes of them. */
function detailOf(held, id, titleOf) {
  const list = held.conversations.length ? held.conversations : [{ engine: '', id }];
  const name = (c) => { let t = ''; try { t = String((titleOf && titleOf(c.id)) || ''); } catch (_) { t = ''; } return `"${t || c.id}"`; };
  const named = list.slice(0, NAMED).map(name);
  const more = list.length - named.length;
  const which = `${named.join(', ')}${more > 0 ? `, and ${more} more` : ''}`;
  const one = list.length === 1;
  return `It has stopped answering, and it still has ${one ? 'this conversation' : `${list.length} conversations`} open: ${which}. `
    + `Once it has ended, the background process this window uses takes ${one ? 'it' : 'them'} over as after a crash: each goes on from what its agent last saved, `
    + 'and what that process had not saved yet is lost.';
}

/* What the user is told when the process was not ended, by the host's `reason`. */
function notEnded(r, pid) {
  const yourself = 'If it is the earlier background process, end it yourself (in Task Manager on Windows, or with kill); this tab opens the conversation once it has gone.';
  switch (r && r.reason) {
    case 'unknown': return `Agent Tower did not end process ${pid}: it cannot tell that this process is its earlier background process. ${yourself}`;
    case 'stillRuns': return `Process ${pid} did not end. ${yourself}`;
    case 'refused': return `Agent Tower could not end process ${pid}${r.said ? ` (${r.said})` : ''}. ${yourself}`;
    default: return '';
  }
}

function actionFor(deps, id, r) {
  const held = heldOf(r);
  if (!held || !deps || !deps.vscode || typeof deps.endHeld !== 'function') return null;
  const { vscode } = deps;
  const log = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* not logged */ } };
  const reopen = () => { try { if (deps.reopen) deps.reopen(id); } catch (_) { /* the tab is gone */ } };
  return {
    label: LABEL,
    text: textOf(held.pid),
    /* The tab opens the conversation on its own once that process answers; ending it loses what it had not saved, so it
       is not the button to go for first. */
    secondary: true,
    waiting: `Waiting for process ${held.pid} to answer…`,
    async run() {
      const ask = `End the earlier Agent Tower background process (process ${held.pid})?`;
      const pick = await longDialog.ask(vscode, { message: ask, detail: detailOf(held, id, deps.titleOf), buttons: [END] });
      if (pick !== END) return;
      log(`ending the earlier background process ${held.pid}, which has ${id} open, as the user confirmed`);
      let out = null;
      try { out = await deps.endHeld({ instanceId: held.instanceId, pid: held.pid }); } catch (e) {
        log(`ending process ${held.pid}: ${(e && e.message) || e}`);
        notices.warning(vscode, unreachedNotice(e) || `Agent Tower could not end process ${held.pid}: ${(e && e.message) || e}`);
        return;
      }
      const said = out && !out.ended ? notEnded(out, held.pid) : '';
      if (said) { log(`process ${held.pid} was not ended: ${out.reason}`); notices.warning(vscode, said); return; }
      reopen();
    },
  };
}

module.exports = { heldOf, actionFor, LABEL, END };
