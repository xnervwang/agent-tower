// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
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
 *
 * unreachedNotice(e): what the user is told of a request no background process took (src/agent-host/client.js
 * unreached()), as these commands say it and the other notices of a request that failed so (chat/index.js fail(), a
 * page's showError(), the tab of a conversation that did not open): the reason in plain words, and none of the paths
 * the connection's own error names. '' for any other error.
 */

const { unreached } = require('../../../src/agent-host/client');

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

/* The confirmation before restarting with `busy` (the host's busy conversations): { message, detail }. */
function restartConfirmation(busy) {
  const lines = busy.slice(0, 10).map((c) => `• ${c.title || c.id}: ${STATES[c.state]}`);
  if (busy.length > 10) lines.push(`• and ${busy.length - 10} more`);
  return { message: `Restart the background process while ${busy.length} conversation${busy.length === 1 ? ' is' : 's are'} busy?`,
    detail: `${lines.join('\n')}\n\nWhat they are doing stops. Each opens again from its record when you open it.` };
}

/* deps as stopBackground's, with askHost(method, params) and confirm's button RESTART. */
async function restartBackground({ confirm, tell, askHost, log = () => {} }) {
  let list;
  try { list = await askHost('conversations'); } catch (e) { log(`listing the background conversations: ${(e && e.message) || e}`); tell(unreachedNotice(e) || `The background process could not be reached: ${(e && e.message) || e}`); return false; }
  if (!Array.isArray(list)) { tell('No background process runs. One starts when a conversation needs it.'); return false; }
  const busy = list.filter((c) => STATES[c.state]);
  /* A host from before `keeps` stops everything it runs. */
  const stops = busy.filter((c) => c.keeps !== true);
  if (stops.length) {
    const c = restartConfirmation(stops);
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

module.exports = { stopBackground, confirmation, restartBackground, restartConfirmation, unreachedNotice, STOP, RESTART };
