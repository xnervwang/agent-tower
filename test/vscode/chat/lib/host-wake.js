// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step host-wake of test/vscode/chat/run.js: a supervisor's resume of a conversation that is not running and in no tab
 * starts it in the conversation host with no tab, for Claude Code (the stand-in claude program), Codex (the stand-in
 * app-server, which keeps the threads it ran in a file, test/fake-codex/host-wake.js) and OpenCode (the fake backend), in a window of its own with agentTower.chat.runInBackground on. The step
 * calls Agent Tower's resumeConversation() with `open` 'none', as src/supervisors/window.js does for
 * steward-relay.py --resume without --tab or --show.
 *
 * For each agent: a conversation answers a message, its tab is closed, and Stop Background Conversations stops the
 * host, so that none of them runs. Resumed with a message, each starts in the host again with no tab in the window and
 * no page attached, its program started once (the stand-in's start lines, the app-server's thread/resume), and answers.
 * Its tab opened then has the turn on its page, and no program starts for it again.
 */
const fs = require('fs');
const path = require('path');
const sessionList = require('./session-list');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CORE_ID = 'xnervwang.agent-tower';

/* t: { check, shot, until, sleep, open, home, standInLog, codexLog } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(t.home, '.agent-tower'));
  const hosted = async () => (await askHost('conversations', { d }).catch(() => null));
  const held = async (id) => ((await hosted()) || []).filter((c) => c.id === id);
  const lines = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean); } catch (_) { return []; } };
  /* How many times a program was started for conversation `id`: the stand-in claude's start lines that name it, or the
     app-server's thread/resume for it. */
  const starts = (A, id) => (A.key === 'claude' ? lines(t.standInLog).filter((l) => Array.isArray(l.args) && l.args.includes(id)).length
    : A.key === 'codex' ? lines(t.codexLog).filter((l) => (l.method === 'thread/resume') && l.params && (l.params.threadId === id || l.params.id === id)).length : 0);
  let w = null;
  try {
    w = await t.open();
    const { page, call, ext } = w;
    await call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}); const f = (vscode.workspace.workspaceFolders || [])[0];
      require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(f.uri.fsPath); return true;`).catch(() => false);
    check((await ext('return api.test.usesHost();').catch(() => null)) === true, 'host-wake: the window runs its conversations in the conversation host');
    await page.bringToFront().catch(() => {});
    const h = sessionList.create({ page, call, until, sleep });
    if (!await h.show()) { check(false, 'host-wake: the session list is shown'); return; }
    const core = (body, arg, ms) => call(`const a = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}).exports.agentTower; ${body}`, arg, ms);
    const tabIds = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
    const snap = (id) => ext('const s = api.test.snapshot(arg); return s ? { activity: s.activity, lastReplyAt: s.lastReplyAt || 0 } : null;', id).catch(() => null);
    const agentNow = () => h.sl.evaluate(() => {
      const b = document.querySelector('.sl-new-agent');
      const m = /start in (.+?)\. Click/.exec((b && (b.getAttribute('aria-label') || b.title)) || '');
      return m ? m[1] : '';
    }).catch(() => '');
    const pickAgent = async (label) => {
      if ((await agentNow()) === label) return true;
      await h.sl.locator('.sl-new-agent').click();
      const agents = await h.menu();
      if (!agents || !agents.includes(label)) { await page.keyboard.press('Escape'); return false; }
      await h.item(label).click();
      return !!await until(async () => ((await agentNow()) === label ? true : null), 5000);
    };
    const newConv = async (label) => {
      await h.show();
      if (!await pickAgent(label)) return { error: `no ${label} in the New bar's menu` };
      const temp = h.sl.locator('.sl-new-temp');
      if ((await temp.getAttribute('aria-pressed').catch(() => null)) === 'true') await temp.click();
      const before = await tabIds();
      const was = await h.frontId();
      await h.sl.locator('.sl-new-half[data-where="tab"]').click();
      const id = await until(async () => { const f = await h.frontId(); return f && f !== was && !before.includes(f) ? f : null; }, 30000);
      if (!id) return { error: 'no new conversation in front' };
      await h.loaded(id).catch(() => null);
      return { id };
    };
    const AGENTS = [
      { key: 'claude', src: 'claude-code', label: 'Claude Code', quick: 'Reply with the single word ready', again: 'Reply with the single word awake' },
      { key: 'codex', src: 'codex', label: 'Codex', quick: 'hello', again: 'hello again' },
      { key: 'opencode', src: 'opencode', label: '', quick: 'Say: ready', again: 'Say: awake' },
    ];
    AGENTS[2].src = (await ext('return api.test.source.id;').catch(() => '')) || 'opencode';
    AGENTS[2].label = (await ext('return api.test.source.label;').catch(() => '')) || 'OpenCode';

    // Each answers once; then its tab closes.
    const made = [];
    for (const A of AGENTS) {
      const n = await newConv(A.label);
      if (!check(!!n.id, `host-wake: ${A.label}: a conversation opens`, n)) continue;
      await ext('return api.test.send(arg[0], arg[1]);', [n.id, A.quick]).catch(() => null);
      const s = await until(async () => { const x = await snap(n.id); return x && x.activity === 'stopped' && x.lastReplyAt > 0 ? x : null; }, 30000, 200);
      check(!!s, `host-wake: ${A.label}: it answers`, await snap(n.id));
      await sleep(800);
      await h.close(n.id);
      made.push(Object.assign({ id: n.id }, A));
    }

    // The host stopped: none of them runs.
    const dialog = () => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
    call('return vscode.commands.executeCommand("agentTower.chat.stopBackgroundConversations");', undefined, 60000).catch(() => {});
    if (await until(async () => (/background/i.test(await dialog()) ? true : null), 15000)) {
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Stop$/ }).first().click().catch(() => {});
    }
    const stopped = await until(async () => ((await hosted()) === null ? true : null), 30000);
    check(!!stopped && !(await tabIds()).some((x) => made.some((m) => m.id === x)), 'host-wake: Stop Background Conversations stops the host, and none of the three has a tab', { tabs: await tabIds() });

    for (const A of made) {
      const before = starts(A, A.id);
      const at = Date.now();
      const r = await core('return a.resumeConversation({ sourceId: arg.src, sessionId: arg.id, text: arg.text, open: "none", by: "Lead" });', { src: A.src, id: A.id, text: A.again }, 180000)
        .catch((e) => ({ outcome: 'threw', reason: String(e) }));
      /* Its turn ran in the host: the record went to stopped again (the page opened below shows the reply). */
      const answered = await until(async () => { const x = (await held(A.id))[0]; return x && x.state === 'stopped' && Date.now() - at > 3000 ? x : null; }, 40000, 300);
      const rec = (await held(A.id))[0] || null;
      const tabs = await tabIds();
      const started = starts(A, A.id) - before;
      console.log(`  note  host-wake: ${A.label}: ${JSON.stringify({ r, rec, started })}`);
      check(!!r && r.outcome === 'submitted' && r.opened === true && !!answered && !!rec && Number(rec.attached) === 0 && !tabs.includes(A.id),
        `host-wake: ${A.label}: resumed with no tab, it starts in the host again, answers there, and no tab or page of it opens`, { r, rec, tabs });
      if (A.key !== 'opencode') check(started === 1, `host-wake: ${A.label}: its program is started once for it`, { started });
      // Its tab opened then: the same conversation, no program started again.
      const was = starts(A, A.id);
      call('return vscode.commands.executeCommand("agentTower.openConversation", arg);', { sourceId: A.src, sessionId: A.id }).catch(() => {});
      const shown = await until(async () => ((await tabIds()).includes(A.id) ? true : null), 20000);
      const page2 = shown ? await h.loaded(A.id).catch(() => null) : null;
      const both = page2 ? await until(async () => {
        for (const f of page.frames()) {
          const n = await f.evaluate((x) => (document.body && document.body.dataset.conversation === x
            ? { users: document.querySelectorAll('#log .msg.user').length, replies: document.querySelectorAll('#log .msg.reply').length } : null), A.id).catch(() => null);
          if (n && n.users >= 2 && n.replies >= 2) return n;
        }
        return null;
      }, 20000) : null;
      await sleep(3000);
      const after = (await held(A.id))[0] || null;
      check(!!both && !!after && Number(after.attached) > 0 && starts(A, A.id) === was,
        `host-wake: ${A.label}: its tab opened afterwards takes up the same conversation in the host, with both turns on its page, and no program starts for it again`,
        { both, attached: after && after.attached, startsBefore: was, startsNow: starts(A, A.id) });
      if (A.key === 'claude') {
        await page.mouse.move(2, 450);
        await shot('hw1-woken-claude', { on: page, part: '#workbench\\.parts\\.editor', features: ['background start'],
          expect: 'A chat tab of a Claude Code conversation, opened after a supervisor started it in the background with no tab: two turns, "Reply with the single word ready" and its reply, then "Reply with the single word awake" and its reply. No error and no notice that it was not open.' });
      }
      await h.closeLoaded(A.id).catch(() => null);
    }
  } catch (e) {
    check(false, `host-wake: the step ran to its end: ${String((e && e.stack) || e).slice(0, 600)}`);
  } finally {
    if (w && typeof w.close === 'function') await w.close().catch(() => {});
  }
}

module.exports = { run };
