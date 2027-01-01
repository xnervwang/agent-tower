// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation whose holder ends without removing its lock file, as a Codex process that crashed or was killed,
 * for test/vscode/chat/run.js on the stand-in app-server (test/fake-codex-app-server.js with
 * test/fake-codex/elsewhere-idle.js, which lists the conversation in the window's folder). Windows only: there no lock
 * list names a conversation's holder, and Agent Tower follows the lock file of one nothing names
 * (src/engines/codex/elsewhere.js). A process of the test's keeps the conversation's lock file open, as Codex keeps it
 * while it holds the conversation, and the stand-in refuses the conversation's first resume as Codex refuses one
 * another process holds (FAKE_CODEX_RELEASING).
 *
 *   L1   the tab opened on it shows the banner in place of the message box, the stand-in asked to resume it once
 *   L2   while that process runs, the tab stays so over three of Agent Tower's two-second looks, and asks no more
 *   L3   the process is killed, the lock file left where it was: the tab opens the conversation by itself, the
 *        stand-in asked a second time
 *
 * The channel setting goes back as it was, and the tab closes (lib/own-tabs.js).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { readHeld } = require('./cx-hiddenmodel');
const { ownTabsClosed } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'elsewhere-idle.js');
const ID = '01a2e1d1-0000-7000-8000-0000000000e7';
const CHANNEL = 'Codex left lock';
/* How long the tab is watched while the lock file's holder runs: three of Agent Tower's looks at a held conversation,
   one every two seconds for its first two minutes (elsewhere.js WATCH_FAST_MS), and a second over. */
const HELD_FOR_MS = 7000;
/* How long the tab may take to open the conversation once the holder has gone: a few of those looks. */
const OPEN_MS = 20000;
const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder, root } = t;
  if (process.platform !== 'win32') {
    console.log('  note  cx-held-left: a lock file no process has open is told apart only on Windows; not run');
    return;
  }
  const { setting } = require('./window').helpers(call);
  const home = fs.mkdtempSync(path.join(root, 'cx-held-left-'));
  const lockFile = path.join(home, 'thread-writer-locks', `${ID}.lock`);
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, '');
  const log = path.join(root, 'cx-held-left.jsonl');
  const resumes = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } })
    .filter((m) => m && m.method === 'thread/resume' && m.params && m.params.threadId === ID).length; } catch (_) { return 0; } };
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let holder = null;
  const end = () => new Promise((done) => {
    if (!holder || holder.exitCode !== null || holder.signalCode !== null) { done(); return; }
    holder.once('exit', () => done());
    try { holder.kill('SIGKILL'); } catch (_) { done(); }
    setTimeout(done, 10000);
  });
  try {
    /* The holder opens the lock file as Codex does, shared with other processes, and keeps it open until it is killed. */
    holder = cp.spawn(process.execPath, ['-e', 'require("fs").openSync(process.argv[1], "r+"); console.log("open"); setInterval(() => {}, 1e6);', lockFile],
      { stdio: ['ignore', 'pipe', 'ignore'] });
    const opened = await new Promise((done) => { holder.stdout.once('data', () => done(true)); holder.once('exit', () => done(false)); setTimeout(() => done(false), 15000); });
    if (!check(opened, 'cx-held-left: a process of the test\'s has the conversation\'s lock file open')) return;
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { CODEX_HOME: home, FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: EXTRA, FAKE_CODEX_IDLE_ID: ID, FAKE_CODEX_IDLE_CWD: folder, FAKE_CODEX_RELEASING: ID } }]);

    // L1. The tab shows the banner in place of the message box.
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', ID).catch(() => {});
    const f = await frameWith(page, '#input', 30000, ID);
    if (!check(!!f, 'cx-held-left: the conversation opens a Codex tab')) return;
    const held = await until(async () => { const b = await f.evaluate(readHeld).catch(() => null); return b && b.shown && b.inert ? b : null; }, 60000);
    check(!!held && resumes() === 1, 'cx-held-left: Codex refuses it as held, and the tab shows the banner in place of the message box, out of use',
      { bar: held || await f.evaluate(readHeld).catch(() => null), resumes: resumes() });
    if (!held) return;
    await page.mouse.move(2, 450);
    await shot('cx-held-left-1-held', { features: ['codex held left'], part: EDITOR,
      expect: 'A Codex conversation tab: its log shows "Earlier question" and "Earlier answer", and at the bottom, in place of the message box, a box with round corners holding a lock and "This is open in another app" over "Close it there to continue here.", with Retry at its right.' });

    // L2. While the process runs, the tab stays so and asks no more.
    await sleep(HELD_FOR_MS);
    const still = await f.evaluate(readHeld).catch(() => null);
    check(!!still && still.shown && still.inert && resumes() === 1,
      `cx-held-left: while the process keeps the lock file open, the tab stays under the banner over ${HELD_FOR_MS / 1000} s and does not ask Codex again`, { bar: still, resumes: resumes() });

    // L3. The process is killed and leaves the lock file: the tab opens the conversation by itself.
    await end();
    check(fs.existsSync(lockFile), 'cx-held-left: killed, the process leaves the lock file where it was', lockFile);
    const open = await until(async () => { const b = await f.evaluate(readHeld).catch(() => null); return b && !b.shown && !b.inert ? b : null; }, OPEN_MS);
    check(!!open && resumes() === 2, `cx-held-left: once no process has the lock file open, the tab opens the conversation by itself within ${OPEN_MS / 1000} s, Codex asked again`,
      { bar: open || await f.evaluate(readHeld).catch(() => null), resumes: resumes(), file: fs.existsSync(lockFile) });
    if (open) {
      await page.mouse.move(2, 450);
      await shot('cx-held-left-2-opened', { features: ['codex held left'], part: EDITOR,
        expect: 'The same Codex conversation tab, "Earlier question" and "Earlier answer" in its log, with its message box back at the bottom where the box saying it is open in another app was; that box is gone.' });
    }
  } finally {
    await end();
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
    try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) { /* left */ }
  }
}

module.exports = { run: ownTabsClosed(run), ID };
