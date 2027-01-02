// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which queued messages go, and in what order, when a button of the queue is pressed, on each agent's page, for
 * test/vscode/chat/run.js on the stand-ins. What went is read where the stand-in kept it, not from the page's words.
 *
 *   OpenCode     on the fake backend, a turn that waits and three messages sent behind it. Each row has Send now and
 *                the last one Send all now too. Send now on the middle one stops the turn and sends that one alone:
 *                the fake backend's record has a turn with it and nothing else, then one with the first and one with
 *                the third, in that order. Then, behind another such turn, Send all now on the last of three sends all
 *                three in one turn, in the order sent, and nothing is left queued.
 *   Codex        on the stand-in app-server with Codex's queue (test/fake-codex/conv.js), a turn that holds and three
 *                messages in the queue. Steer on the middle one puts that one alone into the running turn, Move up on
 *                the last one's … puts it before the first, and Send all now on the last line steers the two left
 *                into the turn in that order; the log shows the user messages the stand-in gave back, as it took
 *                them. Stop ends the turn.
 *   Claude Code  on the stand-in claude program, a turn that holds and three messages its program keeps queued: only
 *                the last has a send button, Send all now, since the program sends every queued message once asked
 *                to send one now; each, typed, has Edit, as in the panel. The turn is let go and the three are
 *                answered.
 *   Antigravity  on the stand-in agy, a message sent while a turn runs goes into that turn: no row of the queue and
 *                no queue button.
 * A picture of each page with its queue (QO, QX, QC, QA) goes to the shots. The settings and tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit: menuKit } = require('./t1-menu');
const HOLD = require('../helper/stand-in-turns/t1-menu-hold');
const agy = require('./agy');
const cx = require('./cx-timeline-rows');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const CONV = path.join(ROOT, 'test', 'fake-codex', 'conv.js');
const word = (w) => `Reply with only the word ${w}.`;

/* In the page: the rows of the queue, top to bottom, each its words and its buttons' action, name and hover text. */
function readRows() {
  return [...document.querySelectorAll('#queued .queued-msg')].map((r) => ({
    text: ((r.querySelector('.cx-queued-text') || r.querySelector('.bubble') || {}).textContent || '').trim(),
    busy: r.dataset.busy || '',
    acts: [...r.querySelectorAll('.queued-act')].map((b) => [b.dataset.action, b.getAttribute('aria-label'), b.title]),
    mark: !!r.querySelector('.queued-act[data-action="sendAll"] .send-all-mark, .queued-act[data-action="steerAll"] .send-all-mark'),
  }));
}
/* In the page: the words of the user's messages in the log, top to bottom, the queue's rows left out. */
function readSaid() {
  return [...document.querySelectorAll('#log .msg.user:not(.queued-msg) .bubble')].map((b) => b.textContent.trim());
}

/* t: { page, call, check, shot, until, sleep, frameWith, root, chatHome } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, root, chatHome } = t;
  const inFront = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  const closeTab = (id) => (id ? call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false) : false);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const rows = (f) => f.evaluate(readRows).catch(() => []);
  /* Presses `action` on the row whose words are `text`, with the pointer on that row as a user's is. */
  const press = async (f, text, action) => {
    const at = (await rows(f)).findIndex((r) => r.text === text);
    if (at < 0) return false;
    const row = f.locator('#queued .queued-msg').nth(at);
    await row.hover().catch(() => {});
    await row.locator(`.queued-act[data-action="${action}"]`).click({ timeout: 5000 }).then(() => true, () => false);
    return true;
  };
  const picture = async (name, expect, f, text) => {
    const at = (await rows(f)).findIndex((r) => r.text === text);
    if (at >= 0) await f.locator('#queued .queued-msg').nth(at).hover().catch(() => {});
    await shot(name, { part: EDITOR, features: ['queue', 'queued message buttons'], expect });
    await page.mouse.move(2, 450).catch(() => {});
  };
  /* The turns the fake backend recorded for conversation `id` (chat/test/vscode/fake-backend.js), each the words of
     the user's messages it took up, held rows left out. */
  const turnsOf = (id) => {
    let events = [];
    try { events = ((JSON.parse(fs.readFileSync(path.join(chatHome || '', 'fake-backend.json'), 'utf8')).sessions || {})[id] || {}).events || []; } catch (_) { events = []; }
    const out = [];
    for (const e of events) {
      if (e && e.type === 'turnStart') out.push([]);
      else if (e && e.type === 'userMessage' && !e.held && out.length) out[out.length - 1].push(String(e.text || ''));
    }
    return out.filter((x) => x.length);
  };

  // QO. OpenCode, on the fake backend.
  await single();
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1000);
  await single();
  const oc = await frameWith(page, 'body[data-agent="OpenCode"] #input', 30000);
  const ocId = oc ? await until(async () => (await inFront()) || null, 10000) : '';
  if (check(!!oc && !!ocId, 'queued send order: a new OpenCode conversation opens in a tab', { ocId })) {
    const say = async (text) => { await oc.fill('#input', text); await oc.press('#input', 'Enter'); };
    const idle = (ms) => until(() => oc.evaluate(() => (document.body.dataset.status === 'idle' && !document.querySelector('#queued .queued-msg')) || null).catch(() => null), ms);
    const queueThree = async (wait, words) => {
      await say(`Wait 30 seconds, then reply with only the word ${wait}.`);
      await until(() => oc.evaluate(() => document.body.dataset.status === 'working' || null).catch(() => null), 15000);
      for (const w of words) {
        const n = (await rows(oc)).length;
        await say(word(w));
        await until(async () => ((await rows(oc)).length === n + 1 ? true : null), 10000);
      }
      return until(async () => { const r = await rows(oc); return r.length === 3 && r.every((x) => x.acts.length) ? r : null; }, 10000);
    };
    const held = await queueThree('zero', ['one', 'two', 'three']);
    const actions = (r) => r.acts.map((a) => a[0]);
    check(!!held && JSON.stringify(held.map((r) => r.text)) === JSON.stringify([word('one'), word('two'), word('three')])
      && JSON.stringify(held.map(actions)) === JSON.stringify([['remove', 'edit', 'send'], ['remove', 'edit', 'send'], ['remove', 'edit', 'send', 'sendAll']])
      && held[2].mark,
    'OpenCode: three messages wait in the order sent, each with Send now, and the last with Send all now beside it, its mark the two triangles', held);
    const send = held && held[1].acts.find((a) => a[0] === 'send');
    const all = held && held[2].acts.find((a) => a[0] === 'sendAll');
    check(!!send && !!all && send[1] === 'Send now' && send[2] === 'Send now, only this message. OpenCode may stop what it’s doing.'
      && all[1] === 'Send all now' && all[2] === 'Send all now, in the order queued. OpenCode may stop what it’s doing.',
    'OpenCode: Send now and Send all now say which messages they send', { send, all });
    await picture('qo-opencode-queue', 'An OpenCode conversation with a turn running. At the end of the conversation three queued messages, "Reply with only the word one.", "… two." and "… three.", each in the user\'s box with a dashed edge; the pointer is over the last one, whose top right shows, in a row, a bin, a pencil, an up arrow (Send now) and two small triangles pointing up, one over the other (Send all now). The two other rows say "Queued" once, on the last of them, or show nothing there.', oc, word('three'));
    await press(oc, word('two'), 'send');
    await idle(60000);
    const afterOne = turnsOf(ocId);
    const said1 = await oc.evaluate(readSaid).catch(() => []);
    check(JSON.stringify(afterOne.slice(-3)) === JSON.stringify([[word('two')], [word('one')], [word('three')]])
      && JSON.stringify(said1.slice(-3)) === JSON.stringify([word('two'), word('one'), word('three')]),
    'OpenCode: Send now on the middle message stops the turn and sends that one alone; the other two go after it, each in its turn, in the order sent', { turns: afterOne, said: said1 });

    const held2 = await queueThree('four', ['five', 'six', 'seven']);
    if (check(!!held2, 'OpenCode: three more wait behind another turn', held2 || await rows(oc))) {
      await press(oc, word('seven'), 'sendAll');
      await idle(60000);
      const afterAll = turnsOf(ocId);
      const said2 = await oc.evaluate(readSaid).catch(() => []);
      check(JSON.stringify(afterAll.slice(-1)) === JSON.stringify([[word('five'), word('six'), word('seven')]])
        && !afterAll.slice(-1)[0].includes(`Wait 30 seconds, then reply with only the word four.`)
        && JSON.stringify(said2.slice(-3)) === JSON.stringify([word('five'), word('six'), word('seven')]),
      'OpenCode: Send all now on the last stops the turn and sends all three in one turn, in the order sent, with none left queued', { turns: afterAll.slice(-3), said: said2.slice(-4) });
    }
  }
  await closeTab(ocId);

  // QX. Codex, on the stand-in app-server with Codex's queue.
  await single();
  const state = path.join(root, 'queued-send-order-codex.json');
  fs.writeFileSync(state, '{}');
  const cxPage = await cx.codexPage(t, { FAKE_CODEX_EXTRA: CONV, FAKE_CONV_STATE: state }, 'Queue order stand-in');
  const chat = cxPage && cxPage.chat;
  try {
    if (check(!!chat, 'queued send order: a new Codex conversation opens on the stand-in', cxPage)) {
      const say = async (text) => { await chat.fill('#input', text); await chat.press('#input', 'Enter'); };
      await say('hold');
      await until(() => chat.evaluate(() => document.body.dataset.status !== 'idle' || null).catch(() => null), 20000);
      for (const w of ['one', 'two', 'three']) {
        const n = (await rows(chat)).length;
        await say(`queued ${w}`);
        await until(async () => ((await rows(chat)).length === n + 1 ? true : null), 10000);
      }
      const lines = await until(async () => { const r = await rows(chat); return r.length === 3 ? r : null; }, 10000);
      check(!!lines && JSON.stringify(lines.map((r) => r.acts.map((a) => a[0]))) === JSON.stringify([['remove', 'edit', 'steer', 'more'], ['remove', 'edit', 'steer', 'more'], ['remove', 'edit', 'steer', 'steerAll', 'more']])
        && lines[2].mark,
      'Codex: each queued line has Steer, as on Codex\'s own page, and the last Send all now beside it', lines);
      await picture('qx-codex-queue', 'A Codex conversation with a turn running. Over the message box, the queue\'s three lines "queued one", "queued two" and "queued three", each with its buttons at its right: a bin, a pencil, an up arrow (Steer) and …; the last line also has two small triangles pointing up, one over the other (Send all now), between its up arrow and its ….', chat, 'queued three');
      await press(chat, 'queued two', 'steer');
      const steered = await until(async () => { const s = await chat.evaluate(readSaid).catch(() => []); const r = await rows(chat); return s.includes('queued two') && r.length === 2 ? { s, r } : null; }, 15000);
      check(!!steered && JSON.stringify(steered.r.map((x) => x.text)) === JSON.stringify(['queued one', 'queued three']) && !steered.s.includes('queued one') && !steered.s.includes('queued three'),
        'Codex: Steer on the middle line puts that message alone into the running turn; the other two stay queued in their order', steered);
      const at = (await rows(chat)).findIndex((r) => r.text === 'queued three');
      const line = chat.locator('#queued .queued-msg').nth(at);
      await line.hover().catch(() => {});
      await line.locator('.queued-act[data-action="more"]').click({ timeout: 5000 }).catch(() => {});
      await chat.click('.queue-menu .queue-menu-up', { timeout: 5000 }).catch(() => {});
      const moved = await until(async () => { const r = await rows(chat); return r.length === 2 && r[0].text === 'queued three' ? r : null; }, 10000);
      check(!!moved, 'Codex: Move up on the last line\'s … puts it before the other', moved || await rows(chat));
      await press(chat, 'queued one', 'steerAll');
      const allIn = await until(async () => { const s = await chat.evaluate(readSaid).catch(() => []); return (await rows(chat)).length === 0 && s.includes('queued one') && s.includes('queued three') ? s : null; }, 15000);
      const tail = allIn ? allIn.slice(allIn.indexOf('queued two')) : null;
      check(!!tail && JSON.stringify(tail) === JSON.stringify(['queued two', 'queued three', 'queued one']),
        'Codex: Send all now steers the two left into the running turn in the queue\'s order, none left queued', allIn);
      await chat.press('#input', 'Escape').catch(() => {});
      await chat.evaluate(() => { const b = document.getElementById('stop'); if (b && !b.hidden) b.click(); }).catch(() => {});
      await until(() => chat.evaluate(() => document.body.dataset.status === 'idle' || null).catch(() => null), 20000);
    }
  } finally {
    if (cxPage && cxPage.uri) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg)); return true;', cxPage.uri).catch(() => {});
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => {});
  }

  // QC. Claude Code, on the stand-in claude program.
  await single();
  const k = menuKit(t);
  const was = await k.channels();
  const log = path.join(root, 'queued-send-order-claude.jsonl');
  const release = path.join(root, 'queued-send-order-release');
  try { fs.rmSync(release, { force: true }); } catch (_) { /* none */ }
  let ccId = '';
  try {
    await k.standIn('Queue order stand-in', 'claude-composer-row', log);
    const opened = await k.open();
    ccId = opened.id;
    const f = opened.f;
    if (check(!!f, 'queued send order: a new Claude Code conversation opens on the stand-in', opened)) {
      await k.send(f, log, `[turn:t1-menu-hold] ${release}`);
      await until(() => f.evaluate((w) => (document.body.dataset.status !== 'idle' && document.getElementById('log').textContent.includes(w)) || null, HOLD.HOLDING).catch(() => null), 30000);
      for (const w of ['one', 'two', 'three']) {
        const n = (await rows(f)).length;
        await f.fill('#input', `[turn:echo] queued ${w}`);
        await f.press('#input', 'Enter');
        await until(async () => ((await rows(f)).length === n + 1 ? true : null), 10000);
      }
      const held = await until(async () => { const r = await rows(f); return r.length === 3 && r[2].acts.length ? r : null; }, 10000);
      check(!!held && JSON.stringify(held.map((r) => r.acts.map((a) => a[0]))) === JSON.stringify([['remove', 'edit'], ['remove', 'edit'], ['remove', 'edit', 'sendAll']]) && held[2].mark
        && held[2].acts[2][2] === 'Send all now, in the order queued. Claude may stop what it’s doing.',
      'Claude Code: the program sends every queued message once asked to send one now, so only the last row has a send button, Send all now; each message typed has Edit, as in the panel', held);
      await picture('qc-claude-queue', 'A Claude Code conversation with a turn running ("Holding until the test lets go."). At the end of the conversation three queued messages "[turn:echo] queued one", "… two" and "… three"; the pointer is over the last, whose top right shows a bin, a pencil (Edit) and two small triangles pointing up, one over the other (Send all now); no single up arrow.', f, '[turn:echo] queued three');
      fs.writeFileSync(release, '');
      const done = await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && !document.querySelector('#queued .queued-msg')) || null).catch(() => null), 60000);
      check(!!done, 'Claude Code: let go, the turn ends and the three queued messages go', await rows(f));
    }
  } finally {
    if (ccId) await closeTab(ccId);
    await k.putBack(was).catch(() => {});
  }

  // QA. Antigravity, on the stand-in agy.
  await single();
  const a = agy.kit(t);
  const agyWas = await a.was();
  let agId = '';
  try {
    await a.channel({});
    const opened = await a.open();
    agId = opened.id;
    const f = opened.f;
    if (check(!!f, 'queued send order: a new Antigravity conversation opens on the stand-in', opened)) {
      await a.send(f, 'steer');
      await until(() => f.evaluate(() => document.body.dataset.status !== 'idle' || null).catch(() => null), 20000);
      await a.send(f, 'text joins the running turn');
      const joined = await until(async () => ((await f.evaluate(readSaid).catch(() => [])).includes('text joins the running turn') ? true : null), 15000);
      const r = await rows(f);
      check(!!joined && r.length === 0, 'Antigravity: a message sent while a turn runs goes into that turn, with no row of the queue and no queue button', { joined, rows: r });
      await shot('qa-antigravity-no-queue', { part: EDITOR, features: ['queue'], expect: 'An Antigravity conversation: the message "text joins the running turn" in the log as one of the user\'s messages, in the turn that runs; nothing at the end of the conversation marked Queued, and no queue buttons.' });
      await f.press('#input', 'Escape').catch(() => {});
      await until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null).catch(() => null), 20000);
    }
  } finally {
    if (agId) await a.close(agId);
    await a.putBack(agyWas).catch(() => {});
  }
}

module.exports = { run };
