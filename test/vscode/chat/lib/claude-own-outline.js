// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list of your messages beside the log (the rail's outline) on a Claude Code page, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t3-replies-common.js, the turn of helper/stand-in-turns/claude-not-typed.js), with
 * agentTower.chat.runInBackground off so that a reload draws the conversation again from its transcript. While the
 * conversation runs, a scheduled prompt the program fired without giving its words is a line in the log, a clock, the
 * time and "Scheduled task started", with no chevron, that a click does not open into an empty box, and the list holds
 * the message typed alone. Drawn again from the transcript, the log has a supervisor's message, another conversation's
 * message passed on by Agent Tower, one sent with SendMessage, what a `claude --bg` session handed back and a scheduled
 * prompt with its words, and the list still holds only the message typed. The setting goes back as it was.
 */
const common = require('./t3-replies-common');
const { LINES } = require('../helper/stand-in-turns/claude-not-typed');

/* In the page: the list ({ shown, button, rows }), the messages in the log and the lines of scheduled prompts that
   have no words ({ label, time, role, chev, boxShown, open, inColumn }). */
function readOwn() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const o = document.getElementById('outline');
  const b = document.getElementById('navBtn');
  const log = document.getElementById('log');
  const lr = log.getBoundingClientRect();
  const rows = [...o.querySelectorAll('.outline-row')].map((r) => ({ user: r.classList.contains('outline-user'), text: r.textContent.replace(/\s+/g, ' ').trim(),
    from: !!r.querySelector('.outline-from') }));
  const users = [...document.querySelectorAll('#log .msg.user')].filter(shown);
  const marks = [...document.querySelectorAll('#log .msg.user.line-msg.line-mark')].filter(shown).map((r) => {
    const h = r.querySelector('.line-head');
    const rect = r.getBoundingClientRect();
    return { label: (r.querySelector('.line-label') || {}).textContent || '', time: (r.querySelector('.line-time') || {}).textContent || '', role: h ? h.getAttribute('role') : '',
      chev: shown(r.querySelector('.line-chev')), boxShown: shown(r.querySelector('.user-box')), open: r.classList.contains('line-open'),
      inColumn: rect.left >= lr.left - 1 && rect.right <= lr.right + 1 };
  });
  const text = log.innerText;
  return { shown: !o.hidden && o.getBoundingClientRect().width > 50, button: !b.hidden, rows, users: users.length, marks,
    said: { after: text.includes('Checked the deploy.'), supervisor: text.includes('Run the upload tests again.'), other: text.includes('The build is green on main.'),
      peer: text.includes('The upload client passes again.'), job: text.includes('The docs build is green.'), cron: text.includes('Post the count of passing tests.') } };
}

/* In the page: clicks the line of the scheduled prompt that has no words. */
function pressMark() {
  const h = document.querySelector('#log .msg.user.line-msg.line-mark .line-head');
  if (!h) return false;
  h.click();
  h.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  return true;
}

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root } */
async function run(t) {
  const { call, ext, until, reload } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const hostWas = await ext('return api.test.usesHost();');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');
  let c = null;
  try {
    await setting('agentTower.chat.runInBackground', false);
    if (hostWas) await reloaded();
    c = await steps(t, reloaded);
  } finally {
    if (c) await c.close();
    await setting('agentTower.chat.runInBackground', backgroundWas === undefined ? null : backgroundWas).catch(() => {});
    if (hostWas) await reloaded().catch(() => {});
  }
}

async function steps(t, reloaded) {
  const { call, check, shot, until, sleep } = t;
  const c = await common.open(t, 'own-outline', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return null;
  const read = () => c.f.evaluate(readOwn).catch(() => null);
  const when = (ok, ms = 20000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const openList = async () => { const r = await read(); if (r && !r.shown && r.button) await c.f.click('#navBtn').catch(() => {}); };
  const mine = (r) => r.rows.filter((x) => x.user);
  try {
    // OO1. While the conversation runs, a schedule set before the program started fires: its prompt has no words.
    await c.send('[turn:claude-not-typed] Note it.');
    if (!check(!!(await c.ended(LINES.done, 30000)), `the stand-in answers "${LINES.done}"`, await c.state().catch(() => null))) return c;
    const live = await when((x) => x.said.after && x.marks.length >= 1, 20000);
    const m = live ? live.marks[0] : null;
    check(!!m && m.label === 'Scheduled task started' && /\d/.test(m.time) && !m.chev && m.role === null && !m.boxShown && m.inColumn,
      'a scheduled prompt the program fired without its words is a line in the column with a clock, its time and "Scheduled task started", no chevron and no box', live || (await read()));
    await c.f.evaluate(pressMark);
    await sleep(300);
    const pressed = await read();
    check(!!pressed && pressed.marks.length >= 1 && !pressed.marks[0].open && !pressed.marks[0].boxShown, 'a click or Enter on that line opens no empty message', pressed);
    // OO2. The list beside the log holds the message typed alone.
    await openList();
    const listed = await when((x) => x.shown && x.rows.length >= 1, 10000);
    check(!!listed && mine(listed).length === 1 && /Note it\./.test(mine(listed)[0].text) && !listed.rows.some((x) => /\(no text\)/.test(x.text)) && listed.users >= 2,
      'while it runs the list of your messages holds the message typed and no row for the scheduled prompt', listed);
    await shot('claude-own-outline-01-running', { features: ['claude-own-outline'], part: common.EDITOR,
      expect: 'A Claude Code page with its list of your messages open over the top right of the log: one row, the message typed ("[turn:claude-not-typed] Note it."). In the log, under the reply "Noted.", a small grey line in the middle of the column with a clock, a time and "Scheduled task started", with no chevron after it, then the reply "Checked the deploy.". Not: a row "(no text)", or an empty message box with only a time.' });
    // OO3. Drawn again from the transcript, with the messages nobody typed in the log.
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'after the window reloads the conversation\'s tab has its page again')) return c;
    const back = await when((x) => Object.keys(x.said).filter((k) => k !== 'after').every((k) => x.said[k]), 30000);
    check(!!back, 'drawn again from its transcript, the log has the supervisor\'s message, the other conversation\'s, the one sent with SendMessage, the background session\'s result and the scheduled prompt', back || (await read()));
    await openList();
    const again = await when((x) => x.shown && x.rows.length >= 1, 10000);
    check(!!again && mine(again).length === 1 && /Note it\./.test(mine(again)[0].text) && !again.rows.some((x) => x.from) && again.users >= 6,
      'drawn again, the list of your messages still holds only the message typed, though the log has six messages', again);
    await shot('claude-own-outline-02-reopened', { features: ['claude-own-outline'], part: common.EDITOR,
      expect: 'The same conversation after the window reloads: the log shows a supervisor\'s message ("Run the upload tests again." with its Sent by line), "The build is green on main." from Build helper, a grey line "Message from Peer chat: …", "The docs build is green." from Docs pass and a box with a thin grey edge headed by a clock, a time and "Scheduled task started" holding "Post the count of passing tests."; the list of your messages over the top right still has the one row "[turn:claude-not-typed] Note it.". Not: a row for any of the others, a row with a compass or a sender\'s name.' });
    await c.f.click('#navBtn').catch(() => {});
    await until(async () => { const x = await read(); return x && !x.shown ? x : null; }, 5000);
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readOwn };
