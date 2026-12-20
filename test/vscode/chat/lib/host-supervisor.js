// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's own message in a conversation that runs in the conversation host (agentTower.chat.runInBackground,
 * src/agent-host/), on the fake backend, which then runs in the host. The rest of the run has the setting off, so this
 * step turns it on and reloads. A stand-in for Claude Code Plus's source is registered, as in lib/messages.js: its
 * conversation "Fleet lead" supervises this extension's conversations. Fleet lead sends a conversation in the host a
 * message by writing a request into Agent Tower's request folder, the way the shared messaging.py does. The page draws
 * it as its supervisor's, not as another conversation's: its round mark in the supervisor's purple rather than a
 * palette colour, and beside the name a note saying it is the supervisor's and not the user's. The setting goes back
 * off.
 *
 * The stand-ins' conversations are another extension's, which the conversation host can neither confirm nor reach, so
 * with them listed the windows carry the requests out (src/supervisors/window.js judge()). A window that has already
 * asked the host to take them over, as one may while the chat's own sources give way to the stand-ins, asks it to hand
 * them back only once its next judgment, a few seconds later, agrees (CONFIRM_MS there). Fleet lead's message waits
 * for that: the host would take it and find no record that Fleet lead asked to send it.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { STAND_INS, DISPOSE } = require('./messages');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
/* How long the host is to have left the requests to the windows before Fleet lead's message goes: a window's ask is
   one round trip, so a take-over asked for just before the stand-ins were listed has landed by then. */
const BACK_MS = 2000;

const SCHEME = 'agenttowerchat-session:';
const EDITOR = '#workbench\\.parts\\.editor';
const CC = 'fa4efa4e-3333-4000-8000-000000000003';
const LEAD = 'fa4efa4e-4444-4000-8000-000000000004';
const CX = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a62';
const WORDS = 'Hold the merge until the nightly run is green.';
/* The supervisor's purple (chat.css .peer-sup) in a dark theme, which no other conversation's mark takes: theirs take a palette's colours in turn. */
const PURPLE = 'rgb(192, 132, 252)';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, front, folder, home, standIns } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, front, standIns } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const done = async () => { await setting('agentTower.chat.runInBackground', false); await reloaded(); };

  // HS1. The setting on, after a reload.
  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, after a reload the chat pages use the conversation host');

  await standIns(async () => {
    const home = await call('return process.env.AGENT_WORK_PLAN_HOME || require("path").join(require("os").homedir(), ".agent-work-plan");');
    const mail = path.join(home, 'messages');
    const OC = (await ext('return api.test.source.id;')) || 'opencode';
    const reg = await call(STAND_INS, { dir: path.join(home, 'stand-in-plans-host'), folder: t.folder, cc: CC, lead: LEAD, cx: CX });
    check(!!reg && reg.cc.accepted, "a stand-in for Claude Code Plus's source is registered, its Fleet lead supervising this extension's conversations", reg);

    // HS2. A conversation in the host, with a message of the user's own.
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    await sleep(1500);
    let f = await frameWith(page, '#input', 30000);
    const id = f ? await until(async () => (await inFront()) || null, 10000) : '';
    check(!!f && !!id, 'a new conversation opens in a chat tab', id);
    if (!f || !id) { await call(DISPOSE); return; }
    await f.fill('#input', 'Reply with only the word ready.');
    await f.press('#input', 'Enter');
    const ready = await until(() => f.evaluate(() => document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((r) => /ready/.test(r.textContent)) || null), 30000);
    check(!!ready, 'the conversation answers in the host', id);

    // HS3. Once the window lists Fleet lead and the host has left the requests to the windows, Fleet lead's message,
    // through Agent Tower's request folder.
    const owner = require(path.join(ROOT, 'src', 'agent-host', 'owner.js'));
    const modules = path.join(home, 'host-modules');
    const hostKeeps = () => {
      let names = [];
      try { names = fs.readdirSync(modules).filter((n) => n.endsWith('.json')); } catch (_) { names = []; }
      return names.some((n) => !!owner.holder(path.join(modules, n)));
    };
    const listed = await until(() => call(`${CORE} return ap.allConversations().some((c) => c.sourceId === "claude-code" && c.sessionId === arg) || null;`, LEAD).catch(() => null), 20000, 200);
    let since = 0;
    const back = listed ? await until(() => {
      if (hostKeeps()) { since = 0; return null; }
      if (!since) since = Date.now();
      return Date.now() - since >= BACK_MS ? true : null;
    }, 30000, 200) : null;
    check(!!listed && !!back, "with Fleet lead, another extension's conversation, listed, the conversation host leaves the requests to the windows",
      { listed: !!listed, hostKeeps: hostKeeps() });
    const at = Date.now();
    const key = at.toString(16) + crypto.randomBytes(6).toString('hex');
    fs.mkdirSync(mail, { recursive: true });
    fs.writeFileSync(path.join(mail, `${key}.json.tmp`), JSON.stringify({ format: 1, key, kind: 'send', from: { sourceId: 'claude-code', sessionId: LEAD }, to: `${OC}:${id}`, text: WORDS, at, via: 'command' }));
    fs.renameSync(path.join(mail, `${key}.json.tmp`), path.join(mail, `${key}.json`));
    const answer = path.join(mail, `${key}.result.json`);
    const got = await until(() => { try { return JSON.parse(fs.readFileSync(answer, 'utf8')); } catch (_) { return null; } }, 60000, 200);
    try { fs.unlinkSync(answer); } catch (_) { /* gone */ }
    check(!!got && got.outcome === 'submitted', "Fleet lead's message is delivered to the conversation in the host", got);

    // HS4. The page draws it as its supervisor's.
    await front(`${SCHEME}/${id}`);
    f = await frameWith(page, '#input', 10000) || f;
    const row = () => f.evaluate((words) => {
      const m = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].find((x) => ((x.querySelector('.bubble') || {}).textContent || '') === words);
      if (!m) return null;
      const mark = m.querySelector('.peer-mark'), tag = m.querySelector('.peer-tag'), name = m.querySelector('a.peer-name');
      return { classes: m.className, peer: m.classList.contains('peer'), sup: m.classList.contains('peer-sup'), name: name ? name.textContent : '',
        source: name ? name.dataset.source : '', session: name ? name.dataset.session : '', tag: tag && !tag.hidden ? tag.textContent : '',
        mark: mark ? getComputedStyle(mark).backgroundColor : '', status: document.body.dataset.status };
    }, WORDS);
    const drawn = await until(async () => { const r = await row(); return r && r.status === 'idle' ? r : null; }, 30000) || await row();
    check(!!drawn && drawn.peer && drawn.sup && drawn.name === 'Fleet lead' && drawn.source === 'claude-code' && drawn.session === LEAD,
      "in the host the conversation's page takes the message as its supervisor's, not another conversation's (the row's classes have peer-sup)", drawn);
    check(!!drawn && drawn.mark === PURPLE && drawn.tag === 'supervisor · not from you',
      "its round mark is the supervisor's purple, and beside its name it says it is the supervisor's and not from the user", drawn);
    await f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
    await page.mouse.move(2, 450);
    await shot('hs1-host-supervisor-message', { part: EDITOR, features: ['message from another conversation', 'background conversations'],
      expect: 'A chat tab of a conversation that runs in the conversation host: the user\'s own "Reply with only the word ready." in a box with a blue bar and its reply "ready", then Fleet lead\'s message "Hold the merge until the nightly run is green." drawn as the supervisor\'s: a small round purple mark with "F" at its left, over the words the name "Fleet lead" in the link colour, "supervisor · not from you" and the time beside it, and the words in a grey bubble; the mark is purple, not one of the blue, green or orange marks other conversations take.' });
    await call(DISPOSE);
  });
  await done();
}

module.exports = { run };
