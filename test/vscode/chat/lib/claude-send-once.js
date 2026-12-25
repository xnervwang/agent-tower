// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * send() of lib/t1-menu.js, which most claude-* steps send their messages with, on the stand-in claude program
 * (helper/claude-stand-in.js) slow to start (CLAUDE_STAND_IN_START_MS), for test/vscode/chat/run.js.
 *
 * The page takes a message at Enter, keeps its words in the box until its panel says it took it (media/chat.js
 * sendTaken), and draws it once its host has it. With the extension host held busy for HOLD_MS from just before Enter,
 * as a host busy on a loaded machine is, the page draws the message only after that: longer than the page waits for
 * its panel's answer before Enter sends again, and longer than the three seconds after which send() used to type the
 * words of an empty box again and send them a second time. The program reads the message once and the page shows it
 * once, the turn after it being read too. Words the box lost just before Enter are typed again and go once.
 *
 * Enter pressed again and again on the words the box keeps while the host is held, as the user does when the box
 * still shows them, sends them again under the id they went with once the page's wait is over (media/chat.js
 * sendWaits): the host is let go only after such a press, the panel answers each send, and the program reads them
 * once, the page showing one row. The same words sent again once the box is empty go again, a row for each the
 * program reads. The tab is closed and the channel setting put back at the end.
 */
const fs = require('fs');
const path = require('path');
const { kit, readMenu, sentIn, startsIn, watchEnters, entersSince, ENTERS, STAND_IN, EDITOR } = require('./t1-menu');

/* How long the program reads nothing after it starts, how long the extension host is held, and how long at most it is
   held until the step lets it go. */
const START_MS = 5000;
const HOLD_MS = 5000;
const HOLD_MAX_MS = 30000;
const ask = (word) => `Reply with the single word ${word}.`;

/* In the page: the words of the user rows it shows, a row it took back (hidden) left out. */
function userRows() {
  return [...document.querySelectorAll('#log .msg.user')].filter((n) => n.getClientRects().length > 0).map((n) => n.textContent.replace(/\s+/g, ' ').trim());
}

/* The page's note of its panel's answers, under this name on its window. */
const ANSWERS = '__agentTowerTestAnswers';
/* In the page: from now on, notes each answer of its panel that it took a message the page sent ('sendTaken'), by the
   id the message went with. Gives the ids noted so far, in order; a page loaded again starts a note of its own. */
function watchAnswers(key) {
  if (!Array.isArray(window[key])) {
    const seen = [];
    window[key] = seen;
    window.addEventListener('message', (e) => {
      const m = e.data || {};
      if (m.type === 'sendTaken' && typeof m.id === 'string') seen.push(m.id);
    });
  }
  return window[key].slice();
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-send-once.jsonl');
  /* The file whose being there lets the host go in SO3. */
  const letGo = path.join(root, 'claude-send-once.let-go');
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

    // SO3. Enter pressed again and again on the words the box keeps while the host is held: they go once.
    const wait = await f.evaluate(() => (window.ChatPage || {}).SEND_TAKEN_MS);
    const waits = check(Number.isInteger(wait) && wait > 0, "the page has a time it waits for its panel's answer to a message it sent", { wait }) ? wait : 0;
    const answersFrom = (await f.evaluate(watchAnswers, ANSWERS)).length;
    const twiceMark = path.join(root, 'claude-send-once.twice');
    let free = false;
    const heldTwice = call(`const fs = require("fs"); fs.writeFileSync(arg.mark, String(Date.now()));
      const end = Date.now() + arg.ms; while (Date.now() < end && !fs.existsSync(arg.letGo)) { /* the extension host is held */ } return true;`,
    { mark: twiceMark, letGo, ms: HOLD_MAX_MS }).catch((e) => String(e)).then((v) => { free = true; return v; });
    check(await until(() => fs.existsSync(twiceMark), 15000, 20), 'the extension host is held busy again', { mark: twiceMark });
    const entersFrom = await f.evaluate(watchEnters, ENTERS);
    await f.fill('#input', ask('TWICE'));
    await f.press('#input', 'Enter');
    /* By the page's clock: once the first Enter is done, and the presses after the page's wait is over since then. */
    const first = await f.evaluate(() => Date.now());
    let presses = 1;
    let late = 0;
    const pressedLate = await until(async () => {
      if (free) return 'host free';
      const x = await f.evaluate(() => ({ now: Date.now(), box: document.getElementById('input').value }));
      if (x.box !== ask('TWICE')) return 'box changed';
      await f.press('#input', 'Enter');
      presses++;
      if (x.now - first > waits) late++;
      return late >= 2 ? true : null;
    }, waits + 15000, 200);
    const kept = await f.evaluate(entersSince, { key: ENTERS, from: entersFrom, words: ask('TWICE') });
    check(pressedLate === true && kept.found === presses,
      "the box keeps the words while the host is held, and Enter is pressed on them again past the page's wait for its panel", { pressedLate, presses, late, found: kept.found, waits });
    fs.writeFileSync(letGo, String(Date.now()));
    check((await heldTwice) === true, 'the host is free again once the step lets it go', {});
    const one = await until(async () => {
      const x = await times('TWICE');
      const st = await f.evaluate(readMenu);
      return x.read >= 1 && st.status === 'idle' && st.log.split('TWICE').length > 2 ? { ...x, input: st.input } : null;
    }, 45000, 200);
    const answers = (await f.evaluate(watchAnswers, ANSWERS)).slice(answersFrom);
    check(answers.length >= 2 && new Set(answers).size === 1,
      'the page sent them again under the id they went with, and the panel answered each send', { answers });
    const single = one || { ...await times('TWICE'), input: (await f.evaluate(readMenu)).input };
    check(!!one && single.read === 1 && single.rows === 1 && single.input === '',
      'the program reads them once and answers, the page shows them once, and the box lets go of them', { ...single, read: sentIn(log) });

    /* The same words sent again, the box empty: they go again, a row for each the program reads. */
    const again = await k.send(f, log, ask('TWICE'));
    const both = await until(async () => {
      const x = await times('TWICE');
      const st = await f.evaluate(readMenu);
      return x.read >= 2 && st.status === 'idle' && st.log.split('TWICE').length > 4 ? x : null;
    }, 45000, 200);
    const twice = both || await times('TWICE');
    check(again && !!both && twice.read === 2 && twice.rows === 2,
      'the same words sent again once the box is empty are read and answered again, and the page shows two rows of them, not three', { ...twice, read: sentIn(log) });
    await shot('send-once-02-twice', { features: ['claude-send-once'], part: EDITOR,
      expect: 'The same Claude Code chat tab scrolled to its end: after the earlier messages, your message "Reply with the single word TWICE." twice, each followed by the stand-in\'s reply "TWICE". The message box is empty. Not: a third copy of the message, a copy marked Queued or sending, a message with no reply.' });
  } finally {
    try { fs.writeFileSync(letGo, String(Date.now())); } catch (_) { /* the run's folder is gone */ }
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, userRows, watchAnswers, ANSWERS };
