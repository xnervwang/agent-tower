// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banner of an OpenCode page while OpenCode waits for a turn to end before it starts again with changed settings,
 * for test/vscode/chat/run.js (step opencode-restart-wait): a window of its own with agentTower.chat.runInBackground
 * on, OpenCode on the fake backend in the conversation host, whose restart() waits for the turns as the real module
 * does (chat/test/vscode/fake-backend.js), and whose held turn the step releases through a file
 * (AGENT_TOWER_CHAT_FAKE_RELEASE, in the window's OpenCode environment).
 *
 *   RW1  a turn runs, and agentTower.chat.opencode.environment changes: the page shows the banner with Restart now on
 *        top of its message box, and the turn goes on;
 *   RW2  after the window reloads, the page shows the banner again;
 *   RW3  the setting changed back: the banner goes and the turn goes on;
 *   RW4  the setting changed again and Restart now pressed: the turn ends and the banner goes.
 *
 * The window and its host are gone at the end. Words are made up.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const FIRST = 'Wait 90 seconds, then reply with only the word waitfirst.';
const BANNER = '[data-testid="engine-restart-banner"]';

/* In the page: its status, the banner's words and whether its button is there. */
function readPage(sel) {
  const b = document.querySelector(sel);
  return { status: document.body.dataset.status || '', banner: b ? b.innerText.replace(/\s+/g, ' ').trim() : '', button: !!(b && b.querySelector('button')) };
}

/* t: { check, shot, until, sleep, frameWith, second, root, home, out }. */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'opencode-restart-wait';
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  /* No host of an earlier step on this home. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  try { fs.rmSync(d.stopped, { force: true }); } catch (_) { /* none */ }

  const release = path.join(t.root, 'rw-release');
  const envWith = (mark) => ({ AGENT_TOWER_CHAT_FAKE_RELEASE: release, RESTART_WAIT_MARK: mark });
  const w = await t.second({ 'agentTower.chat.runInBackground': true, 'agentTower.chat.opencode.environment': envWith('one') }, 'rw');
  const reloaded = async () => { await w.reload(); return until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000); };
  const tabs = () => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
  const closeTabs = (ids) => w.call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1])); if (t.length) await vscode.window.tabGroups.close(t); return t.length;', ids).catch(() => 0);
  const openConv = (id) => w.call('await vscode.commands.executeCommand("agentTower.chat.openConversation", arg); return true;', id).catch(() => false);
  const page = (id, ms = 30000) => t.frameWith(w.page, '#input', ms, id);
  const look = async (id) => { const f = await page(id, 3000).catch(() => null); return f ? f.evaluate(readPage, BANNER).catch(() => null) : null; };
  /* agentTower.chat.opencode.environment in the window's user settings, as a user changes it. */
  const setEnv = (mark) => w.call('await vscode.workspace.getConfiguration().update("agentTower.chat.opencode.environment", arg, vscode.ConfigurationTarget.Global); return true;', envWith(mark)).catch(() => false);
  const bannerIs = (id, on, ms = 20000) => until(async () => { const s = await look(id); return s && (on ? !!s.banner && s.button : !s.banner) ? s : null; }, ms, 300);
  let id = '';
  try {
    if (!check(await w.ext('return api.test.usesHost();').catch(() => null) === true, `${label}: the window runs its conversations in the conversation host`)) return;

    // RW1.
    const known = (await tabs()) || [];
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    id = await until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
    const f0 = id ? await page(id) : null;
    if (f0) { await f0.fill('#input', FIRST); await f0.press('#input', 'Enter'); }
    const working = !!id && !!(await until(async () => { const s = await look(id); return s && s.status === 'working' ? s : null; }, 30000, 300));
    if (!check(working, `${label}: a conversation has a turn running`, { id })) return;
    await setEnv('two');
    const shown = await bannerIs(id, true);
    check(!!shown && shown.status === 'working', `${label}: with the setting changed while the turn runs, the page shows the banner with Restart now and the turn goes on`, shown || await look(id));
    await w.page.mouse.move(2, 450);
    await t.shot('rw1-restart-wait', { on: w.page, part: EDITOR, features: [label],
      expect: 'An OpenCode chat tab with a turn running: on top of the message box a warning banner that says Agent Tower restarts OpenCode once no OpenCode conversation is running a turn, a background command or a subagent, for the settings or environment that changed, and that Restart now stops that work in every OpenCode conversation; then Restart now as a link-styled button, the words wrapped cleanly; the message box under it.' });

    // RW2.
    await reloaded();
    await openConv(id);
    await page(id, 60000);
    const again = await bannerIs(id, true, 30000);
    check(!!again, `${label}: after the window reloads the page shows the banner again`, again || await look(id));

    // RW3.
    await setEnv('one');
    const gone = await bannerIs(id, false);
    check(!!gone && gone.status === 'working', `${label}: with the setting changed back the banner goes and the turn goes on`, gone || await look(id));

    // RW4.
    await setEnv('three');
    const back = await bannerIs(id, true);
    const f4 = back ? await page(id) : null;
    if (f4) await f4.click(`${BANNER} button`).catch(() => {});
    const after = await until(async () => { const s = await look(id); return s && !s.banner && s.status === 'idle' ? s : null; }, 30000, 300);
    check(!!back && !!after, `${label}: Restart now ends the running turn and the banner goes`, { back, after: after || await look(id) });
  } finally {
    try { fs.writeFileSync(release, 'done'); } catch (_) { /* none */ }
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${label}-last.png`) }).catch(() => {});
    try { fs.copyFileSync(path.join(d.run, 'host.log'), path.join(t.out, `${label}-host.log`)); } catch (_) { /* none */ }
    if (id) await closeTabs([id]);
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    await sleep(200);
  }
}

module.exports = { run, readPage };
