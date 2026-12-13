// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Plus: Stop Background Conversations. With agentPlus.chat.runInBackground on, conversations run in the
 * conversation host (src/agent-host/host.js), which goes on after the windows close. The command lists what the host
 * has open, asks before stopping it, naming the conversations that are working, waiting for an answer or running
 * something in the background, and then stops the host, which stops each conversation's program. It works whether or
 * not this window uses the host, and starts none.
 */

const STATES = Object.freeze({ working: 'working', waiting: 'waiting for you', background: 'running in the background' });
const STOP = 'Stop';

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
 * deps: confirm(message, detail), a modal dialog with a STOP button, resolving whether it was chosen; tell(text);
 * askHost(method) (remote.js askHost for this machine's folder); log.
 */
async function stopBackground({ confirm, tell, askHost, log = () => {} }) {
  let list;
  try { list = await askHost('conversations'); } catch (e) { log(`listing the background conversations: ${(e && e.message) || e}`); tell(`The background conversations could not be listed: ${(e && e.message) || e}`); return false; }
  if (!Array.isArray(list)) { tell('No conversations run in the background.'); return false; }
  const c = confirmation(list);
  if (!(await confirm(c.message, c.detail))) return false;
  let r;
  try { r = await askHost('stop'); } catch (e) { tell(`The background conversations could not be stopped: ${(e && e.message) || e}`); return false; }
  const n = r && Number(r.stopped) >= 0 ? Number(r.stopped) : list.length;
  log(`stopped the conversation host and ${n} conversation(s)`);
  tell(n ? `Stopped ${n} background conversation${n === 1 ? '' : 's'}.` : 'Stopped the background conversation host.');
  return true;
}

module.exports = { stopBackground, confirmation, STOP };
