// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A supervisor closes the tab of a Codex conversation it leads that VS Code brought back with the window and nobody
   has looked at since: the tab has no page, and the conversation host, restarted after the reload, has not opened
   the conversation. The tab closes and the supervisor is told so, whether the window that shows the supervisor
   carries the request out or the host asks that window (src/agent-host/host-supervisors.js close), as the Claude Code
   and Codex sources close such a tab (chat/src/host/engine-source.js close). The supervisor is a Claude Code
   conversation of the stand-in claude program; a Claude Code supervisor closes a tab with the shared
   steward-relay.py --close from its Bash tool, which the stand-in runs as Claude Code would
   (test/vscode/chat/helper/stand-in-turns/claude-steward-close.js), and the request is confirmed from that call. The
   supervisors' table names it the Codex conversation's lead, as the Supervisor panel writes it. Then, the host
   carrying the requests out, the supervisor closes a second Codex conversation the host still has after its tab was
   closed: the host asks the windows, none has a tab of it, and the supervisor is told so rather than that a tab
   was closed (host-supervisors.js closeTab). */
module.exports = {
  order: 1110,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const host = await chatTest('return t.usesHost();').catch(() => null);
    if (!check(host === true, 'the chat pages run their conversations in the conversation host, as agentTower.chat.runInBackground has them by default', host)) return;
    const cp = require('child_process');
    const python = ['python3', 'python'].find((p) => { try { return cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)'], { env }).status === 0; } catch (_) { return false; } });
    if (!python) { note('cx-close-restored: no Python 3.7 or later here, which steward-relay.py needs; not run'); return; }
    const STAND_IN = path.join(REPO, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
    const SCRIPT = path.join(REPO, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'steward-relay.py');
    const sup = path.join(profile.shared, 'supervisors');
    const said = path.join(cxRoot, 'cx-close-said.txt');
    const channelsWas = await userValue('agentTower.chat.claude.channels');
    try {
      /* The stand-in has no account: no sign-in page over its conversation, as Claude Code's own setting has it. */
      await setting('agentTower.chat.claude.disableLoginPrompt', true);
      await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: path.join(cxRoot, 'cx-claude-stand-in.jsonl') } }]);
      const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
          return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, CXW).catch(() => false);
      check(trust === true, 'set up: the project folder is trusted for Claude Code, as Claude Code records it', trust);
      await cxClear();
      /* The Codex conversation first, then the supervisor's in a tab of its own in front of it. */
      const cx = await cxStart('Restored and closed');
      if (!check(!!cx, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
      /* Codex lists the conversations it has had, which the stand-in app-server lists from its file: so after the
         reload the window still knows the tab is a Codex conversation's. */
      writeThreads([COLOURED_THREAD, { thread: cxThread(cx, 'Restored and closed', Date.now()), turn: cxTurn(cx, REPLIED, Date.now()) }]);
      await exec('agentTower.chat.newClaudeConversation');
      const opened = await until(async () => { const x = (await cxTabs()).find((y) => y.active && y.id !== cx); return x ? x.id : null; }, 20000, 300);
      const lf = opened ? await cxPage('editor', opened) : null;
      const agent = lf ? await lf.evaluate(() => document.body.dataset.agent || '').catch(() => '') : '';
      if (!check(!!lf && agent === 'Claude Code', 'New Claude Code Conversation opens a Claude Code conversation in a tab', { opened, agent })) return;
      await cxType(lf, 'Reply with the single word ready.');
      const ready = await until(() => lf.evaluate(() => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((r) => /ready/.test(r.textContent))) || null).catch(() => null), 30000, 300);
      if (!check(!!ready, 'the Claude Code conversation answers', null)) return;
      const leadId = await until(async () => { const x = (await cxTabs()).find((y) => y.active && y.id !== cx); return x ? x.id : null; }, 5000, 300);
      await chatTest('return t.rename(arg[0], arg[1]);', [leadId, 'Close lead']).catch(() => false);
      /* The supervisors' table in Agent Tower's shared folder, in the form the Supervisor panel writes it: a Claude Code
         conversation is named by its session id alone. */
      const cxKey = `codex:${cx}`;
      fs.mkdirSync(sup, { recursive: true });
      fs.writeFileSync(path.join(sup, 'stewards.json.tmp'), JSON.stringify({ version: 5,
        stewards: { [leadId]: { manages: [cxKey], at: Date.now(), title: 'Close lead', names: { [cxKey]: 'Restored and closed' }, paths: {} } },
        leads: { [cxKey]: { lead: leadId, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
      fs.renameSync(path.join(sup, 'stewards.json.tmp'), path.join(sup, 'stewards.json'));
      if (!check(await cxBehind(cx), 'set up: notes.txt opens in front of the Codex tab, in its group', await cxTabs())) return;
      await sleep(1000);
      await cxReload();
      /* The host may still hold the Codex conversation from before the reload. Restarted, it leaves with what it held
         and the next one opens only what a window asks it for, the supervisor once its tab is clicked, as after VS Code
         was quit and opened again: the Codex conversation is not running there. It asks first only while a
         conversation is busy. */
      await clearToasts();
      await start('agentTower.chat.restartBackgroundHost');
      const restarting = await until(async () => {
        if (await dialog()) { await dialogPress('Restart').catch(() => {}); return null; }
        return (await toasts()).find((x) => x.text.includes('The background process is restarting')) || null;
      }, 30000, 250);
      if (!check(!!restarting, 'set up: Restart Background Process restarts the conversation host', { toasts: await toasts() })) return;
      await sleep(3000);
      const restored = await cxTab(cx);
      const pages = await chatTest('return t.chatPages();').catch(() => []);
      if (!check(!!restored && !restored.active && !pages.includes(cx), 'after the reload the Codex conversation\'s tab is back behind notes.txt, its page not made', { restored, pages })) return;
      await page.locator('.tabs-container .tab', { hasText: 'Close lead' }).first().click();
      const lead = await cxPage('editor', leadId, 30000);
      if (!check(!!lead, 'clicked, the supervisor\'s tab shows its page', await cxTabs())) return;
      fs.rmSync(said, { force: true });
      await cxType(lead, `[turn:claude-steward-close] ${JSON.stringify({ python, script: SCRIPT, key: cxKey, out: said,
          env: { AGENT_TOWER_SUPERVISORS: sup, CLAUDE_CONFIG_DIR: path.join(profile.home, '.claude') } })}`);
      const words = await until(() => { try { return fs.readFileSync(said, 'utf8'); } catch (_) { return null; } }, 120000, 300);
      note(`cx-close-restored: steward-relay.py --close said: ${JSON.stringify(words)}`);
      check(!!words && /^Closed: the conversation's tab was closed/m.test(words), `the supervisor's steward-relay.py --close ${cxKey} says the tab was closed`, words);
      const gone = await until(async () => ((await cxTab(cx)) ? null : true), 20000, 300);
      check(!!gone, 'and the Codex conversation\'s tab, restored and never clicked, is closed', await cxTabs());
      /* The log follows its end, so the start of this turn is under the pinned message, as in the Claude Code panel.
         Once the reply is in, the Bash row is scrolled to the top of the log, which stops it below the pin (the page
         keeps the pin's room as the log's scroll-padding-top), and again once the pin has settled. In a window this
         low the reply is then below what the log shows, so it is checked here rather than in the picture. */
      const replied = await until(() => lead.evaluate((t) => [...document.querySelectorAll('#log .msg.reply')].some((r) => r.textContent.includes(t)) || null,
        'Asked Agent Tower to close that tab.').catch(() => null), 15000, 200);
      check(!!replied, 'and the supervisor replies Asked Agent Tower to close that tab.', null);
      const bashToTop = () => lead.evaluate(() => {
        const b = [...document.querySelectorAll('#log .tool')].reverse().find((e) => /steward-relay\.py/.test(e.textContent));
        if (b) b.scrollIntoView({ block: 'start' });
      }).catch(() => {});
      await bashToTop();
      await sleep(400);
      await bashToTop();
      await sleep(300);
      await look('cx-close-restored', { expect: 'The supervisor\'s Claude Code conversation in front, its tab\'s icon an orange square with a bright gold crown on it in place of the letter, no crown after its title: its message "[turn:claude-steward-close] {…}" and under it a Bash row whose command runs steward-relay.py with --close codex:…, its output starting Closed: the conversation\'s tab was closed; the Bash row\'s title and its first line of command are below the pinned message, none of them under it. The reply Asked Agent Tower to close that tab. comes after the output and may be below the part of the log the window shows. Among the tabs no Restored and closed tab, only the supervisor\'s and notes.txt.' });

      /* The host carries the requests out once it has started again (src/agent-host/owner.js). */
      const hostCarries = () => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
          const o = require(require("path").join(e.extensionPath, "src", "agent-host", "owner.js")); return !!o.holder(o.fileOf());`).catch(() => false);
      if (!check(!!await until(async () => (await hostCarries()) || null, 60000, 500), 'set up: after its restart the conversation host carries the supervisors\' requests out', null)) return;
      /* A second Codex conversation, sent its first message from its own page: the supervisor's page is open too, so
         the page is found by its tab, which the conversation that message starts then takes over. */
      const tabsWere = new Set((await cxTabs()).map((x) => x.id));
      const newTab = async () => { const x = (await cxTabs()).find((y) => !tabsWere.has(y.id)); return x ? x.id : null; };
      await exec('agentTower.chat.newCodexConversation');
      const waited = await until(newTab, 20000, 300);
      const second = waited ? await cxPage('editor', waited) : null;
      if (second) await cxType(second, 'Closed by hand');
      const shut = second ? await until(async () => { const x = await newTab(); return x && x !== waited ? x : null; }, 30000, 300) : null;
      if (shut) await cxIdle(shut);
      if (!check(!!shut, 'set up: a second Codex conversation is started in a tab of its own and its turn ends', { waited, shut, tabs: await cxTabs() })) return;
      /* The conversations the host has open, from its state file, as the core reads them (src/host.js, alive.js), and
         the end of the host's own log, for a set-up that does not come about. */
      const heldAll = () => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const p = require("path");
          const a = require(p.join(e.extensionPath, "src", "agent-host", "alive.js")).createAlive({ instancesDir: require(p.join(e.extensionPath, "src", "agent-host", "dirs.js")).dirs().instances });
          return a.list().map((c) => ({ sessionId: c.sessionId, engine: c.engine, state: c.state, attached: c.attached }));`).catch((e) => ({ error: String((e && e.message) || e) }));
      const held = async () => { const l = await heldAll(); return (Array.isArray(l) && l.find((c) => c.sessionId === shut)) || null; };
      const hostLog = () => call(`const fs = require("fs"), p = require("path");
          const d = require(p.join(vscode.extensions.getExtension("xnervwang.agent-tower").extensionPath, "src", "agent-host", "dirs.js")).dirs();
          const NL = String.fromCharCode(10);
          return fs.readdirSync(d.instances).map((id) => { try { return id + ":" + NL + fs.readFileSync(p.join(d.instances, id, "host.log"), "utf8").split(NL).slice(-60).join(NL); } catch (_) { return id + ": no log"; } }).join(NL);`)
        .catch((e) => String((e && e.message) || e));
      const setUp = async (cond, what, detail) => { if (cond) return check(true, what); note(`cx-close-restored: the host's log ends:\n${await hostLog()}`); return check(false, what, detail); };
      const open2 = await until(held, 20000, 500);
      if (!await setUp(!!open2, 'set up: the conversation host has the second Codex conversation open', { shut, held: await heldAll(), convs: (await cxConvs()).map((c) => c.sessionId), tabs: await cxTabs() })) return;
      const tabShut = await call(`const of = ${TAB_OF}; const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat" && of(x.input.uri) === arg);
          return t ? await vscode.window.tabGroups.close(t) : false;`, shut).catch(() => false);
      const kept = await until(async () => { const c = await held(); return c && c.attached === 0 && !(await cxTab(shut)) ? c : null; }, 20000, 500);
      if (!await setUp(tabShut === true && !!kept, 'set up: its tab closed, the conversation host still has it, with no window showing it', { shut, tabShut, held: await heldAll(), tabs: await cxTabs() })) return;
      const shutKey = `codex:${shut}`;
      fs.writeFileSync(path.join(sup, 'stewards.json.tmp'), JSON.stringify({ version: 5,
        stewards: { [leadId]: { manages: [cxKey, shutKey], at: Date.now(), title: 'Close lead', names: { [cxKey]: 'Restored and closed', [shutKey]: 'Closed by hand' }, paths: {} } },
        leads: { [cxKey]: { lead: leadId, term: 1, at: Date.now(), why: 'first' }, [shutKey]: { lead: leadId, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
      fs.renameSync(path.join(sup, 'stewards.json.tmp'), path.join(sup, 'stewards.json'));
      await sleep(1000);
      /* Its first turn has given the supervisor's tab the title of its message. */
      const leadTab = await cxTab(leadId);
      if (leadTab && !leadTab.active) await page.locator('.tabs-container .tab', { hasText: leadTab.label.slice(0, 12) }).first().click();
      const back = await cxPage('editor', leadId, 30000);
      if (!check(!!back, 'set up: the supervisor\'s tab is in front again', await cxTabs())) return;
      fs.rmSync(said, { force: true });
      await cxType(back, `[turn:claude-steward-close] ${JSON.stringify({ python, script: SCRIPT, key: shutKey, out: said,
          env: { AGENT_TOWER_SUPERVISORS: sup, CLAUDE_CONFIG_DIR: path.join(profile.home, '.claude') } })}`);
      const told = await until(() => { try { return fs.readFileSync(said, 'utf8'); } catch (_) { return null; } }, 120000, 300);
      note(`cx-close-restored: steward-relay.py --close of the conversation the host has with no tab said: ${JSON.stringify(told)}`);
      check(!!told && /^Not done: no VS Code window on this machine has a tab of it open/m.test(told) && !/^Closed:/m.test(told),
        `the supervisor's steward-relay.py --close ${shutKey}, carried out by the host while no window has a tab of it, says no window has one open, not that its tab was closed`, told);
    } finally {
      writeThreads([COLOURED_THREAD]);
      fs.rmSync(path.join(sup, 'stewards.json'), { force: true });
      await setting('agentTower.chat.claude.channels', channelsWas === null ? undefined : channelsWas);
      await setting('agentTower.chat.claude.disableLoginPrompt', undefined);
    }
  })(); },
};
