// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Stop Background Conversations. With agentTower.chat.runInBackground on, conversations run in the
 * conversation host (src/agent-host/host.js), which goes on after the windows close. The command lists what the host
 * has open, asks before stopping it, naming the conversations that are working, waiting for an answer or running
 * something in the background, and then stops the host, which stops each conversation's program. It works whether or
 * not this window uses the host, and starts none; afterwards no window of the machine starts one by itself until the
 * user does something that needs it (src/agent-host/stopped.js).
 *
 * Agent Tower: Restart Background Process. The host leaves at once (src/agent-host/handoff.js), leaving the programs of
 * the engines that can be taken on running, and the next one starts, with the newest build installed, as soon as a
 * window needs it: a window showing a conversation connects again within seconds, and the conversations go on. When a
 * conversation whose engine cannot be taken on is working, waiting or running something in the background, it asks
 * first, since that stops; a host from before restarting was possible is stopped instead, after asking the same way.
 * One whose engine is taken on but drops the messages held behind its turn (the host's `resends`, OpenCode's) goes on
 * there, and the next host sends those messages again: it asks first too, and says so. With no host running, as after
 * Stop Background Conversations, it starts one as opening a conversation does, where the window can (its `start`).
 *
 * unreachedNotice(e): what the user is told of a request no background process took (src/agent-host/client.js
 * unreached()), as these commands say it and the other notices of a request that failed so (chat/index.js fail(), a
 * page's showError(), the tab of a conversation that did not open): the reason in plain words, and none of the paths
 * the connection's own error names. '' for any other error.
 */

const { unreached } = require('../../../src/agent-host/client');
const longDialog = require('../../../src/long-dialog');

const STATES = Object.freeze({ working: 'working', waiting: 'waiting for you', background: 'running in the background' });
const STOP = 'Stop';
const RESTART = 'Restart';

function unreachedNotice(e) {
  const why = unreached(e);
  return why ? `The background process could not be reached: ${why}.` : '';
}

/* The confirmation for `list` (the host's conversations): { message, detail }. */
function confirmation(list) {
  const n = list.length;
  const busy = list.filter((c) => STATES[c.state]);
  const message = n
    ? `Stop the ${n} conversation${n === 1 ? '' : 's'} running in the background?`
    : 'Stop the background conversation host? It has no conversation open.';
  const lines = busy.slice(0, 10).map((c) => `• ${c.title || c.id}: ${STATES[c.state]}`);
  if (busy.length > 10) lines.push(`• and ${busy.length - 10} more`);
  const detail = busy.length
    ? `${lines.join('\n')}\n\nWhat they are doing stops. Each opens again from its record when you open it.`
    : 'None of them is doing anything. Each opens again from its record when you open it.';
  return { message, detail: n ? detail : '' };
}

/*
 * Once the user confirmed, the scheduled tasks' commands under way are asked to stop first (the host's module request
 * schedules.stopCommands, the reason user-stop: src/agent-host/schedules.js), which waits for them a while: with no
 * host left they would run on to their time limit. A host that does not answer it is stopped all the same.
 *
 * deps: confirm(message, detail), a modal dialog with a STOP button, resolving whether it was chosen; tell(text);
 * askHost(method, params) (remote.js askHost for this machine's folder); markStopped() and unmark() (optional: remote.js
 * markStopped and unmarkStopped, so that no window starts a host by itself until the user needs one, also when none
 * ran; unmark() when the host could not be stopped); log.
 */
async function stopBackground({ confirm, tell, askHost, markStopped = () => {}, unmark = () => {}, log = () => {} }) {
  const mark = () => { try { markStopped(); } catch (e) { log(`marking that the user stopped the host: ${(e && e.message) || e}`); } };
  let list;
  try { list = await askHost('conversations'); } catch (e) { log(`listing the background conversations: ${(e && e.message) || e}`); tell(unreachedNotice(e) || `The background conversations could not be listed: ${(e && e.message) || e}`); return false; }
  if (!Array.isArray(list)) { mark(); tell('No conversations run in the background.'); return false; }
  const c = confirmation(list);
  if (!(await confirm(c.message, c.detail))) return false;
  /* Before the host goes, so that no window starts another by itself the moment it is gone. */
  mark();
  try { await askHost('module', { name: 'schedules.stopCommands', args: { reason: 'user-stop' } }); } catch (e) { log(`stopping the scheduled commands under way: ${(e && e.message) || e}`); }
  let r;
  try { r = await askHost('stop', { by: 'user' }); } catch (e) {
    try { unmark(); } catch (_) { /* left */ }
    log(`stopping the background conversations: ${(e && e.message) || e}`);
    tell(unreachedNotice(e) || `The background conversations could not be stopped: ${(e && e.message) || e}`);
    return false;
  }
  const n = r && Number(r.stopped) >= 0 ? Number(r.stopped) : list.length;
  log(`stopped the conversation host and ${n} conversation(s)`);
  tell(n ? `Stopped ${n} background conversation${n === 1 ? '' : 's'}.` : 'Stopped the background conversation host.');
  return true;
}

/* The confirmation before restarting with `stops`, the host's busy conversations whose work the restart stops, and
   `resent`, those that go on whose held messages the next host sends again: { message, detail }. */
function restartConfirmation(stops, resent = []) {
  const n = stops.length + resent.length;
  const lines = (list) => {
    const out = list.slice(0, 10).map((c) => `• ${c.title || c.id}: ${STATES[c.state]}`);
    if (list.length > 10) out.push(`• and ${list.length - 10} more`);
    return out.join('\n');
  };
  const both = stops.length > 0 && resent.length > 0;
  const parts = [];
  if (stops.length) parts.push(`${lines(stops)}\n\nWhat ${both ? 'these are' : 'they are'} doing stops. Each opens again from its record when you open it.`);
  if (resent.length) parts.push(`${lines(resent)}\n\n${both ? 'These keep' : 'They keep'} running. The messages you queued behind their turns are sent again from the new background process.`);
  return { message: `Restart the background process while ${n} conversation${n === 1 ? ' is' : 's are'} busy?`, detail: parts.join('\n\n') };
}

/* deps as stopBackground's, with askHost(method, params) and confirm's button RESTART; start() (optional) starts a host
   as opening a conversation does, the user's stop let go, resolving whether one answered: chat/index.js gives it while
   conversations run in the background. */
async function restartBackground({ confirm, tell, askHost, start = null, log = () => {} }) {
  let list;
  try { list = await askHost('conversations'); } catch (e) { log(`listing the background conversations: ${(e && e.message) || e}`); tell(unreachedNotice(e) || `The background process could not be reached: ${(e && e.message) || e}`); return false; }
  if (!Array.isArray(list) && typeof start === 'function') {
    const up = await Promise.resolve().then(() => start()).then((v) => v === true, (e) => { log(`starting the background process: ${(e && e.message) || e}`); return false; });
    tell(up ? 'Started the background process.' : 'The background process did not start. Open a conversation to start it.');
    if (up) log('started the conversation host, none running');
    return up;
  }
  if (!Array.isArray(list)) { tell('No background process runs. One starts when a conversation needs it.'); return false; }
  const busy = list.filter((c) => STATES[c.state]);
  /* A host from before `keeps` stops everything it runs. */
  const stops = busy.filter((c) => c.keeps !== true && c.resends !== true);
  const resent = busy.filter((c) => c.keeps !== true && c.resends === true);
  if (stops.length || resent.length) {
    const c = restartConfirmation(stops, resent);
    if (!(await confirm(c.message, c.detail))) return false;
  }
  try {
    await askHost('yield', { now: true });
  } catch (e) {
    if (!e || e.code !== 'unsupported') { log(`restarting the background process: ${(e && e.message) || e}`); tell(unreachedNotice(e) || `The background process could not be restarted: ${(e && e.message) || e}`); return false; }
    const all = busy.filter((c) => !stops.includes(c));
    if (all.length) { const c = restartConfirmation(all); if (!(await confirm(c.message, c.detail))) return false; }
    try { await askHost('stop', { by: 'user' }); } catch (err) { log(`stopping the background process to restart it: ${(err && err.message) || err}`); tell(unreachedNotice(err) || `The background process could not be restarted: ${(err && err.message) || err}`); return false; }
  }
  log(`restarted the conversation host (${list.length} conversation(s) open, ${busy.length} busy)`);
  tell('The background process is restarting. Conversations go on, and open chat tabs connect to the new one by themselves.');
  return true;
}

/* The confirm() of the two commands: a modal dialog with button `button`, resolving whether it was chosen, its words
   kept to what fits on the screen however many conversations it names (src/long-dialog.js). `said(message)` hears
   each message it shows. */
function confirmer(vscode, button, said = () => {}) {
  return (message, detail) => {
    try { said(message); } catch (_) { /* not kept */ }
    return Promise.resolve(longDialog.ask(vscode, { message, detail, buttons: [button] })).then((pick) => pick === button, () => false);
  };
}

module.exports = { stopBackground, confirmation, confirmer, restartBackground, restartConfirmation, unreachedNotice, STOP, RESTART };
