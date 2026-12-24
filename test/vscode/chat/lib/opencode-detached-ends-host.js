// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a command an OpenCode conversation left running detached is no longer running, told by the
 * conversation host while no window shows the conversation (src/agent-host/opencode-ends.js), for
 * test/vscode/chat/run.js on the run's fake backend, on Linux. With agentTower.chat.runInBackground on, a turn's shell
 * call names a script, the script starts in a session of its own carrying the conversation's OPENCODE_SESSION_ID, and a
 * second turn with a shell call has the host read the machine's processes anew as it ends. The conversation's tab
 * closes, and the host still has it with no window attached. The script is killed: within the host's next reading, the
 * notice's batch and the settling after a turn, the conversation answers a notice with no tab open, its reply time in
 * the host's state file moving on. Opened again, its page shows that one notice, drawn folded as Agent Tower's and
 * naming the script, and no second one comes, from the window or the host. The setting goes back off.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const oc = require('./opencode-turns');
const { read } = require('./opencode-detached-ends');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CARD_NAME = 'Agent Tower notice';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/* t: { page, call, ext, check, shot, until, sleep, reload, home } */
async function run(t) {
  const { call, ext, check, shot, until, sleep, reload, home } = t;
  if (process.platform !== 'linux') { console.log('  note  opencode-detached-ends-host runs on Linux: detached commands are read from /proc'); return; }
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readStates } = require(path.join(ROOT, 'src', 'agent-host', 'state.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const held = async (id) => ((await askHost('conversations', { d }).catch(() => null)) || []).filter((x) => x.id === id);
  /* When the conversation last replied, as the host's state file says. */
  const replyAt = (id) => {
    for (const s of readStates(d.instances) || []) {
      const e = Object.values((s && s.conversations) || {}).find((x) => x && x.id === id);
      if (e) return Number(e.lastReplyAt) || 0;
    }
    return 0;
  };
  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  const kids = [];
  let c = null;
  try {
    if (!check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, after a reload the chat pages use the conversation host')) return;
    c = await oc.open(t);
    if (!c) return;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-detached-host-'));
    const tag = Math.random().toString(36).slice(2, 8);
    const own = path.join(dir, `nightly-sync-${tag}.sh`);
    fs.writeFileSync(own, '#!/bin/sh\nsleep 600\n', { mode: 0o755 });

    // E1. A turn whose shell call names the script it leaves running; the script then starts detached.
    const call1 = { type: 'toolCall', id: `dh-${tag}`, name: 'bash', input: { command: `setsid nohup ${own} > /dev/null 2>&1 &`, description: 'Sync overnight' } };
    await c.play([call1, { type: 'toolResult', id: `dh-${tag}`, content: '', isError: false }], 'Syncing overnight.', 'Sync overnight in the background.');
    check(!!await c.ended('Syncing overnight.'), 'the turn that starts the sync ends', await c.state().catch(() => null));
    const k = cp.spawn('/bin/sh', [own], { detached: true, stdio: 'ignore', env: { ...process.env, OPENCODE_SESSION_ID: c.id } });
    k.unref();
    kids.push(k.pid);

    // E2. A second turn with a shell call: the host reads the processes anew as it ends, and lists the script.
    const call2 = { type: 'toolCall', id: `dh2-${tag}`, name: 'bash', input: { command: 'echo checking', description: 'Check' } };
    await c.play([call2, { type: 'toolResult', id: `dh2-${tag}`, content: 'checking', isError: false }], 'It is running.', 'Check on it.');
    check(!!await c.ended('It is running.'), 'the second turn ends', await c.state().catch(() => null));
    await sleep(3000);

    // E3. The tab closes; the host keeps the conversation with no window attached.
    await c.mark();
    await c.close();
    const kept = await until(async () => { const h = await held(c.id); return h.length === 1 && h[0].attached === 0 ? h : null; }, 20000, 300);
    check(!!kept, 'its tab closed, the host still has the conversation, with no window attached', await held(c.id));
    const before = replyAt(c.id);

    // E4. The script is killed: the conversation answers the host's notice with no tab open.
    for (const pid of kids) { try { process.kill(-pid, 'SIGTERM'); } catch (_) { try { process.kill(pid, 'SIGTERM'); } catch (e) { /* gone */ } } }
    await until(() => (kids.every((p) => !alive(p)) ? true : null), 10000, 200);
    const woke = await until(async () => { const h = await held(c.id); return replyAt(c.id) > before && h.length === 1 && h[0].attached === 0 && h[0].state !== 'working' ? h : null; }, 180000, 1000);
    check(!!woke, 'with no tab open, the conversation runs a turn on the notice that its detached command ended, and replies', { before, now: replyAt(c.id), held: await held(c.id) });

    // E5. Opened again: one notice of Agent Tower's naming the script, and no second one.
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', c.id).catch(() => {});
    const f = await c.again(30000, { fresh: true });
    const shown = f ? await until(async () => { const r = await f.evaluate(read).catch(() => null); return r && r.notices.length >= 1 && r.log.includes('Noted.') ? r : null; }, 30000, 300) : null;
    const n = shown && shown.notices[0];
    check(!!n && shown.notices.length === 1 && n.tower && n.name === CARD_NAME && n.raw.includes(path.basename(own)),
      'opened again, its page shows the one notice, as Agent Tower\'s, naming the script, and the reply to it', shown);
    await shot('opencode-detached-ends-host-00-told', { features: ['opencode-detached-ends'], part: oc.EDITOR,
      expect: 'An OpenCode chat tab opened again: after the reply "It is running.", a folded line from Agent Tower saying a command this conversation left running detached is no longer running, then the reply "Noted.". No error is shown.' });
    await sleep(20000);
    const after = f ? await f.evaluate(read).catch(() => null) : null;
    check(!!after && after.notices.length === 1, 'and no second notice comes, from the window or the host', after);
  } finally {
    for (const pid of kids) { try { process.kill(-pid, 'SIGKILL'); } catch (_) { /* gone */ } }
    if (c) await c.close();
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
  }
}

module.exports = { run };
