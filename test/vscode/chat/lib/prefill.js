// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's prefill, through the source's prefill(): it opens a conversation whose tab is closed, brings it to the
 * front and puts the text in its message box after whatever the box already holds, and sends nothing. An id with no
 * conversation behind it gets notReceived.
 *
 * An answer Agent Tower's Answer view left in the box, as its record of answers has it ('drafted', in the shared
 * answer-log folder), that the box then sends: the page writes a file of its own there naming that answer, the latest
 * of two with the same words, and leaves the answers' own files as they were; one whose answer was changed under its
 * first line is marked as changed.
 */
const fs = require('fs');
const path = require('path');
const SCHEME = 'agenttowerchat-session:';
const FIRST = 'About row 1 (list the files): ';
const SECOND = 'About row 2 (check the box): ';
const MISSING = 'ses_prefillwindowtestmissing00';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, chatUris, front, real } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, chatUris, front, real } = t;
  const idOf = (uri) => decodeURIComponent(uri.slice(SCHEME.length).replace(/^\/+/, ''));
  const tabOf = 'vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && "agenttowerchat-session:/" + x.input.uri.path.split("/")[1] === arg)';
  const close = (uri) => call(`const t = ${tabOf}; if (t) await vscode.window.tabGroups.close(t); return true;`, uri);
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? "agenttowerchat-session:/" + t.input.uri.path.split("/")[1] : "";');
  const boxes = async () => {
    const out = [];
    for (const f of page.frames()) {
      try {
        const b = await f.evaluate(() => {
          const i = document.getElementById('input');
          if (!i) return null;
          const a = document.activeElement;
          return { value: i.value, start: i.selectionStart, end: i.selectionEnd, focused: a === i && document.hasFocus(),
            active: a ? `${a.tagName}${a.id ? '#' + a.id : ''}` : null, frameFocus: document.hasFocus(),
            users: document.querySelectorAll('#log .msg.user').length };
        });
        if (b) out.push({ f, ...b });
      } catch (_) { /* detached */ }
    }
    return out;
  };
  const holding = async (text) => (await boxes()).find((b) => b.value === text) || null;
  /* A reopened conversation's box starts with the draft it was closed with, so this matches the end of its text. */
  const ending = async (text) => (await boxes()).find((b) => b.value.endsWith(text)) || null;
  const setBox = (f, text) => f.evaluate((v) => {
    const i = document.getElementById('input');
    i.value = v;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
  const prefill = (id, text) => ext('return api.test.source.prefill(arg.id, arg.text);', { id, text }, 20000);

  const listed = async () => (await ext('return api.test.source.listAllConversations();')) || [];
  const lastUser = async (id) => ((await listed()).find((c) => c.sessionId === id) || {}).lastUserAt || 0;
  const written = async () => (await listed()).filter((c) => c.lastUserAt > 0 && c.activity === 'stopped').sort((a, b) => b.lastUserAt - a.lastUserAt)[0];
  let pick = await written();
  /* The conversations listed are the ones open in a window, and a step before this one may have closed every tab: with
     none, the step opens one of its own and has it answer a message, as a conversation the steps below close and
     open again. */
  if (!pick && !(await listed()).some((c) => c.activity === 'stopped')) {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const chat = await frameWith(page, '#input', 20000);
    if (chat) {
      await chat.fill('#input', 'Reply with only the word four.');
      await chat.press('#input', 'Enter');
      pick = await until(async () => (await written()) || null, real ? 120000 : 30000);
    }
  }
  if (!pick) {
    const blank = (await listed()).find((c) => c.activity === 'stopped');
    if (blank) await ext('return api.test.source.deliverAnswer(arg, "Reply with only the word four.", { deliveryId: "window-test-prefill" });', blank.sessionId);
    pick = blank ? await until(async () => { const c = (await listed()).find((x) => x.sessionId === blank.sessionId); return c && c.lastUserAt > 0 && c.activity === 'stopped' ? c : null; }, real ? 120000 : 30000) : null;
  }
  if (!pick) { check(false, 'the window has a conversation with messages in it', await listed()); return; }
  const id = pick.sessionId, target = `${SCHEME}/${id}`, lastBefore = pick.lastUserAt;
  if ((await chatUris()).includes(target)) {
    await front(target);
    const f = await until(async () => ((await inFront()) === target ? frameWith(page, '#input', 5000) : null), 15000);
    if (f) await setBox(f, '');
  }
  await close(target);
  await until(async () => (!(await chatUris()).includes(target) ? true : null), 10000);
  /* The page's count of the user's messages, once the history it replays has stopped adding to it. */
  const settled = async (text) => {
    let last = -1;
    return until(async () => {
      const b = await ending(text);
      if (!b || !b.users) return null;
      const same = b.users === last;
      last = b.users;
      return same ? b.users : null;
    }, 15000, 700);
  };

  const had = await ext('return api.test.source.features;');
  check(Array.isArray(had) && had.includes('prefill'), "the source tells Agent Tower it has the 'prefill' feature", had);
  const r1 = await prefill(id, FIRST);
  /* The page focuses its box as it puts the text in and answers, but its frame has the window's focus only once VS Code
     passes it on to the tab it brought to the front, which can come after that answer: the box is read once it holds the
     text and has the focus, or as it last was when the wait runs out. */
  const answered = Date.now();
  let seen = null, first = null, focusMs = -1;
  const box1 = await until(async () => {
    seen = await ending(FIRST);
    if (seen && !first) first = seen;
    if (!seen || !seen.focused) return null;
    focusMs = Date.now() - answered;
    return seen;
  }, 15000, 100) || seen;
  if (focusMs >= 0) {
    console.log(`  note  prefill: its box had the focus ${focusMs} ms after the page answered; at the first look the page's focused element was ${first.active}, its frame ${first.frameFocus ? 'had' : 'did not have'} the window's focus`);
  }
  check(!!r1 && r1.outcome === 'drafted' && !!box1 && (await inFront()) === target && box1.start === box1.value.length && box1.end === box1.value.length && box1.focused,
    "prefill opens a conversation whose tab is closed, brings it to the front and puts the text in its message box, which has the focus, with the caret at the end",
    { r1, box1: box1 && { ...box1, f: undefined }, front: await inFront(),
      where: await page.evaluate(() => { const a = document.activeElement; return { window: document.hasFocus(), active: a ? `${a.tagName}.${String(a.className).slice(0, 80)}` : null }; }).catch(() => null) });

  const usersBefore = box1 ? await settled(FIRST) : null;
  /* After reopening, the conversation's last-message time comes from OpenCode's export, which can differ from the
     time this window sent it by a second or so. */
  const lastOpened = await lastUser(id);
  if (box1) await setBox(box1.f, 'first words');
  const r2 = await prefill(id, SECOND);
  const want = `first words ${SECOND}`;
  const box2 = await until(() => holding(want), 15000);
  check(!!r2 && r2.outcome === 'drafted' && !!box2 && box2.start === want.length,
    'with text already in the box, prefill puts its text after it, a space between them', { r2, boxes: (await boxes()).map((b) => b.value) });

  await sleep(1500);
  const after = await holding(want);
  const lastAfter = await lastUser(id);
  check(!!after && !!usersBefore && after.users === usersBefore && lastOpened > 0 && lastAfter === lastOpened,
    'prefill sends nothing: the text stays in the box and the conversation has no new message from the user',
    { usersBefore, lastBefore, lastOpened, lastAfter, after: after && { value: after.value, users: after.users } });
  await shot('15-prefill', { features: ['prefill'],
    expect: `The chat tab in front is the conversation prefill reopened, its message box holding "${want}" with the caret after it (the caret may be hidden while it blinks); the conversation above still ends with its last reply.`,
    part: '#workbench\\.parts\\.editor' });
  if (after) await setBox(after.f, '');

  const started = Date.now();
  const r3 = await prefill(MISSING, FIRST);
  check(!!r3 && r3.outcome === 'notReceived' && !(await ending(FIRST)),
    'prefill on an id that names no conversation answers notReceived, and no message box gets the text', { r3, ms: Date.now() - started });
  console.log(`  note  prefill on an id with no conversation answered after ${Date.now() - started} ms`);
  await close(`${SCHEME}/${MISSING}`);

  /* Answers the Answer view of another window left in this conversation's box, as that window records them. */
  const shared = await call('return process.env.AGENT_WORK_PLAN_HOME || require("path").join(require("os").homedir(), ".agent-work-plan");');
  const sourceId = await ext('return api.test.source.id;');
  const dir = path.join(shared, 'answer-log');
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.now();
  const left = (n, row, question, text, at) => ({ format: 1, id: `${at.toString(36)}-${(0xa0b0c000 + n).toString(16)}`, window: 'answer-window', sourceId, sessionId: id,
    row, question, since: at - 5000, text, at, kind: 'drafted', reason: '', done: at + 500 });
  const QA = 'Ship it on Friday?', QB = 'Which branch?';
  const older = left(1, '1', QA, 'Yes, after the tests.', now - 120e3);
  const newer = left(2, '1', QA, 'Yes, after the tests.', now - 60e3);
  const other = left(3, '2', QB, 'Main.', now - 30e3);
  const ours = [older, newer, other];
  for (const e of ours) {
    fs.writeFileSync(path.join(dir, `${e.id}.part`), JSON.stringify(e));
    fs.renameSync(path.join(dir, `${e.id}.part`), path.join(dir, `${e.id}.json`));
  }
  const bytes = () => ours.map((e) => fs.readFileSync(path.join(dir, `${e.id}.json`), 'utf8'));
  const kept = bytes();
  const marks = () => fs.readdirSync(dir).filter((n) => n.endsWith('.sent.json')).map((n) => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { return null; } })
    .filter((m) => m && ours.some((e) => e.id === m.entry));
  const sendBox = async (put, typed) => {
    const r = await prefill(id, put);
    const b = await until(() => holding(put), 15000);
    if (!r || r.outcome !== 'drafted' || !b) return false;
    if (typed !== put) await setBox(b.f, typed);
    await b.f.press('#input', 'Enter');
    return true;
  };
  const sayA = `My answer to row 1 ("${QA}"):\nYes, after the tests.`;
  const wentA = await sendBox(sayA, sayA);
  const markA = wentA && await until(async () => { const m = marks(); return m.length ? m : null; }, 15000);
  check(!!markA && markA.length === 1 && markA[0].entry === newer.id && markA[0].edited === false && markA[0].sessionId === id && markA[0].sourceId === sourceId
    && /^[0-9a-f-]{36}$/.test(markA[0].window),
  'an answer the Answer view left in the box, sent from it, is marked as sent from there in a file of its own, the latest of two with those words, by this window',
  { wentA, marks: marks(), newer: newer.id, older: older.id });
  const sayB = `My answer to row 2 ("${QB}"):\nMain.`;
  const wentB = await sendBox(sayB, `My answer to row 2 ("${QB}"):\nMain, then the hotfix.`);
  const markB = wentB && await until(async () => { const m = marks().find((x) => x.entry === other.id); return m || null; }, 15000);
  check(!!markB && markB.edited === true, 'one whose answer was changed in the box under its first line is marked as changed there', { wentB, marks: marks() });
  check(JSON.stringify(bytes()) === JSON.stringify(kept) && !marks().some((m) => m.entry === older.id),
    'the answers\' own files are as their window wrote them, and the older answer with the same words is not marked', marks());
  for (const n of fs.readdirSync(dir)) {
    if (ours.some((e) => n === `${e.id}.json`) || marks().some((m) => n === `${m.id}.sent.json`)) { try { fs.unlinkSync(path.join(dir, n)); } catch (_) { /* gone */ } }
  }
}

module.exports = { run };
