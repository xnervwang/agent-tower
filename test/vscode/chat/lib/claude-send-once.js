// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * send() of lib/t1-menu.js, which most claude-* steps send their messages with, on the stand-in claude program
 * (helper/claude-stand-in.js) slow to start (CLAUDE_STAND_IN_START_MS), for test/vscode/chat/run.js.
 *
 * The page takes a message at Enter and draws it once its host has it. With the extension host held busy for HOLD_MS
 * from just before Enter, as a host busy on a loaded machine is, the page draws the message only after that: longer
 * than the three seconds after which send() used to type the words of an empty box again and send them a second time.
 * The program reads the message once and the page shows it once, the turn after it being read too. Words the box lost
 * just before Enter are typed again and go once. The same words sent twice while the host is held busy, as the user
 * pressing Enter twice does, go twice and show twice, one row for each the program reads. The tab is closed and the
 * channel setting put back at the end.
 */
const fs = require('fs');
const path = require('path');
const { kit, readMenu, sentIn, startsIn, STAND_IN, EDITOR } = require('./t1-menu');

/* How long the program reads nothing after it starts, and how long the extension host is held. */
const START_MS = 5000;
const HOLD_MS = 5000;
const ask = (word) => `Reply with the single word ${word}.`;

/* In the page: the words of the user rows it shows, a row it took back (hidden) left out. */
function userRows() {
  return [...document.querySelectorAll('#log .msg.user')].filter((n) => n.getClientRects().length > 0).map((n) => n.textContent.replace(/\s+/g, ' ').trim());
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-send-once.jsonl');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in send once', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_START_MS: String(START_MS) } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The turn of the message asking for `word` ended: the page idle, the word in its log twice, in the message and as
       the reply. */
    const idle = (word) => until(async () => { const x = await f.evaluate(readMenu); return x.status === 'idle' && x.log.split(word).length > 2 ? x : null; }, 30000, 200);
    /* How many times the program read the message asking for `word`, and how many user rows of the page hold it. */
    const times = async (word) => ({ read: sentIn(log).filter((w) => w === ask(word)).length, rows: (await f.evaluate(userRows)).filter((r) => r.includes(ask(word))).length });

    // SO1. The host holds the message longer than three seconds: it goes once.
    const mark = path.join(root, 'claude-send-once.held');
    const held = call(`require("fs").writeFileSync(arg.mark, String(Date.now()));
      const end = Date.now() + arg.ms; while (Date.now() < end) { /* the extension host is held */ } return true;`, { mark, ms: HOLD_MS }).catch((e) => String(e));
    const holding = await until(() => fs.existsSync(mark), 15000, 20);
    check(holding, 'the extension host is held busy', { mark });
    const at = Date.now();
    const went = await k.send(f, log, ask('HELD'), 30000);
    const took = Date.now() - at;
    const freed = await held;
    check(went && freed === true && took >= HOLD_MS - 1500,
      'send() gives true once the page draws the message, which it does only after the host is free again, more than three seconds after Enter', { went, freed, took });
    const read = await k.readIn(log, (w) => w === ask('HELD'), 30000);
    check(!!read, 'the program, slow to start, reads the message', { read: sentIn(log), starts: startsIn(log).length });
    check(!!await idle('HELD'), 'the program answers it and the turn ends', (await f.evaluate(readMenu)).log.slice(-300));
    /* A message sent after it is read after any copy of it would be. */
    const after = await k.send(f, log, ask('AFTER')) && await k.readIn(log, (w) => w === ask('AFTER'));
    check(!!after && !!await idle('AFTER'), 'a message sent after it is read and answered', { read: sentIn(log) });
    const once = await times('HELD');
    check(once.read === 1 && once.rows === 1, 'the program read the message once and the page shows it once', { ...once, read: sentIn(log) });

    // SO2. Words the box lost just before Enter are typed again and go once.
    let emptied = false;
    const lossy = new Proxy(f, {
      get: (o, key) => {
        if (key === 'press') {
          return async (...a) => {
            if (!emptied) { emptied = true; await o.evaluate(() => { document.getElementById('input').value = ''; }); }
            return o.press(...a);
          };
        }
        const v = o[key];
        return typeof v === 'function' ? v.bind(o) : v;
      },
    });
    const lostWent = await k.send(lossy, log, ask('LOST'));
    const lost = lostWent && await k.readIn(log, (w) => w === ask('LOST'));
    check(emptied && !!lost && !!await idle('LOST'), 'words the box lost just before Enter are typed again, read by the program and answered', { emptied, read: sentIn(log) });
    const lostOnce = await times('LOST');
    check(lostOnce.read === 1 && lostOnce.rows === 1, 'they went once', { ...lostOnce, read: sentIn(log) });
    await shot('send-once-01-held', { features: ['claude-send-once'], part: EDITOR,
      expect: 'A Claude Code chat tab whose conversation has three of your messages, each once and each followed by the stand-in\'s one-word reply: "Reply with the single word HELD." with "HELD", "Reply with the single word AFTER." with "AFTER", and "Reply with the single word LOST." with "LOST". The message box under them is empty. Not: any of the three messages twice, a message with no reply, an error line, a note that a message was not sent, words left in the box.' });

    // SO3. The same words sent twice while the host is held: both go, a row for each.
    const twiceMark = path.join(root, 'claude-send-once.twice');
    const heldTwice = call(`require("fs").writeFileSync(arg.mark, String(Date.now()));
      const end = Date.now() + arg.ms; while (Date.now() < end) { /* the extension host is held */ } return true;`, { mark: twiceMark, ms: HOLD_MS }).catch((e) => String(e));
    check(await until(() => fs.existsSync(twiceMark), 15000, 20), 'the extension host is held busy again', { mark: twiceMark });
    let pressed = 0;
    for (let i = 0; i < 2; i++) {
      await f.fill('#input', ask('TWICE'));
      await f.press('#input', 'Enter');
      if (await until(async () => (await f.evaluate(() => document.getElementById('input').value)) === '' || null, 3000, 20)) pressed++;
    }
    check(pressed === 2, 'the page takes the words at each Enter while the host is held', { pressed });
    check((await heldTwice) === true, 'the host is free again', {});
    const both = await until(async () => {
      const x = await times('TWICE');
      const st = await f.evaluate(readMenu);
      return x.read === 2 && st.status === 'idle' && st.log.split('TWICE').length > 4 ? x : null;
    }, 45000, 200);
    const twice = both || await times('TWICE');
    check(!!both && twice.rows === 2, 'the program reads the words twice and answers each, and the page shows two rows of them, not three', { ...twice, read: sentIn(log) });
    await shot('send-once-02-twice', { features: ['claude-send-once'], part: EDITOR,
      expect: 'The same Claude Code chat tab scrolled to its end: after the earlier messages, your message "Reply with the single word TWICE." twice, each followed by the stand-in\'s reply "TWICE". The message box is empty. Not: a third copy of the message, a copy marked Queued or sending, a message with no reply.' });
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, userRows };
