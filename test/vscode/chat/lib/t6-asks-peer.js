// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Another Claude Code session's message in a Claude Code conversation, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/t6-asks-peer.js), which gives two the way Claude Code gives a message sent
 * with SendMessage: one the program takes up while a turn runs, replayed in that turn after the call it came with, and
 * one that comes while the conversation is idle and begins a turn of its own. The engine reads them from the stream
 * and the page draws each as a message of its sender's, not the user's, as the Claude Code panel's new look draws another
 * session's message: one line, its time, "Message from" the name the envelope gives and the words inside the envelope,
 * each answered by the model. Neither the envelope nor the line before it shows.
 */
const { open } = require('./t6-asks-claude');
const P = require('../helper/stand-in-turns/t6-asks-peer');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:t6-asks-peer] go';

/* The log's rows in order: the user's messages, other members' messages, replies and calls. */
function readLog() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const log = document.getElementById('log');
  const rows = [...log.querySelectorAll(':scope > .msg, :scope > .tool')].filter((r) => !r.hidden && r.getClientRects().length).map((r) => {
    /* Folded to one line, as the Claude Code panel's new look draws another session's message (media/line-msg.js). */
    if (r.matches('.msg.user.line-msg')) {
      return { kind: 'member', line: true, label: text(r.querySelector('.line-label')), words: text(r.querySelector('.line-preview')),
        time: !!r.querySelector('.line-time') && r.querySelector('.line-time').getClientRects().length > 0, box: !!r.querySelector('.user-box') && r.querySelector('.user-box').getClientRects().length > 0 };
    }
    if (r.matches('.msg.user.peer')) {
      const box = r.querySelector('.user-box'), meta = r.querySelector(':scope > .meta'), mark = r.querySelector('.peer-mark');
      return { kind: 'member', name: text(r.querySelector('.peer-name')), mark: text(mark), words: text(r.querySelector('.bubble')),
        time: !!r.querySelector('.time') && r.querySelector('.time').getClientRects().length > 0, round: !!mark && getComputedStyle(mark).borderRadius === '50%',
        above: !!meta && !!box && meta.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + 1 };
    }
    if (r.matches('.msg.user')) return { kind: 'user', words: text(r.querySelector('.bubble')) };
    if (r.matches('.msg.reply')) return { kind: 'agent', words: text(r.querySelector('.md')) };
    if (r.matches('.tool')) return { kind: 'tool', words: text(r.querySelector('.tool-name')) };
    return { kind: r.className.split(' ')[0], words: text(r) };
  });
  return { rows, status: document.body.dataset.status || '', log: text(log) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const c = await open(t, 'claude-peer-message');
  if (!c) return;
  const f = c.page;
  try {
    await c.send(TURN);
    const r = await until(async () => { const x = await f.evaluate(readLog); return x.status === 'idle' && x.log.includes(P.IDLE_REPLY) ? x : null; }, 30000, 300);
    if (!check(!!r, `the turn ends with "${P.MID_REPLY}", and the message that comes later begins a turn that ends with "${P.IDLE_REPLY}"`, await f.evaluate(readLog))) return;
    const members = r.rows.filter((x) => x.kind === 'member');
    check(members.length === 2 && members.every((m) => m.line && m.label === `Message from ${P.SENDER.name}` && m.time && !m.box),
      `each message is drawn as ${P.SENDER.name}'s, not the user's: one line, its time, "Message from ${P.SENDER.name}" and its words, with no box`, members);
    check(members.length === 2 && members[0].words === P.MID && members[1].words === P.IDLE, 'only the words inside the envelope show, each message its own', members);
    const order = r.rows.map((x) => (x.kind === 'member' ? `member:${x.words}` : `${x.kind}:${x.words}`));
    const at = (k) => order.indexOf(k);
    check(at(`member:${P.MID}`) > order.findIndex((x) => x.startsWith('tool:')) && at(`member:${P.MID}`) < at(`agent:${P.MID_REPLY}`)
      && at(`agent:${P.MID_REPLY}`) < at(`member:${P.IDLE}`) && at(`member:${P.IDLE}`) < at(`agent:${P.IDLE_REPLY}`),
    'the first comes in the turn after the call it came with and before its reply; the second after that turn, before its own reply', order);
    check(!r.rows.some((x) => x.kind === 'user' && (x.words.includes(P.MID) || x.words.includes(P.IDLE))) && !/cross-session-message|Another Claude session/.test(r.log),
      "neither is drawn as the user's message, and neither the envelope nor the line before it shows", { rows: r.rows, log: r.log.slice(0, 2000) });
    await page.mouse.move(2, 450);
    await shot('claude-peer-01-messages', { features: ['claude peer message'], part: EDITOR,
      expect: `A Claude Code chat tab. The user's message "${TURN}" in the user's box, "${P.OPENING}", a Bash row; then another session's message as one small grey line in the middle of the log: a speech-bubble icon, a time, "Message from ${P.SENDER.name}: ${P.MID}" and a chevron, with no box; the reply "${P.MID_REPLY}"; then a second such line with "${P.IDLE}"; and the reply "${P.IDLE_REPLY}". No "<cross-session-message" or "Another Claude session sent a message" text anywhere, and neither message is in the user's blue box.` });
  } finally {
    await c.close();
  }
}

module.exports = { run, readLog };
