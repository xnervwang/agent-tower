// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The timing of the keys typed into the message box (chat/media/key-times.js), for test/vscode/chat/run.js on the fake
 * backend. With no chat page open, Show Typing Delay says so. Then on a Codex page (the stand-in app-server) and a
 * Claude Code page (the stand-in claude program), each opened as lib/typing-lag.js opens them, keys are
 * typed into the box (eleven letters and a space, Shift+Enter, two Backspaces) and Show Typing Delay shows how many
 * keys and their median, 95th percentile and slowest in a notification. Then one key slowed on the page (an input
 * listener that keeps the page busy SLOW ms once) writes one line to the extension's log, with the conversation, the
 * key's kind, its time and the log's rows, never the letter typed. On the Claude Code page also:
 * agentTower.chat.typingDelayLogAbove over that time keeps the slow key out of the log, and agentTower.chat.typingDelay
 * off times no key at all (the command says it is off, and a slow key writes nothing), until it is on again. The
 * settings are put back as they were.
 *
 * An OpenCode page times its keys as a Claude Code page does: media/chat.js makes the same timer on every page and
 * gives it each keydown of the box, and the host takes every page's figures and slow keys the same way
 * (src/ui/chat-panel.js, src/host/typing-delay.js); the box's keydown on an OpenCode page differs only for Esc (its
 * rewind list), which this step does not press.
 */
const fs = require('fs');
const path = require('path');
const TL = require('./typing-lag');

/* How long the slow key keeps the page busy, in milliseconds. */
const SLOW = 180;
const TYPED = 'hello world';
const KINDS = /^(?:composition|(?:Ctrl\+)?(?:Cmd\+)?(?:Alt\+)?(?:letter|Space|(?:Shift\+)?(?:Enter|Backspace|Delete|Tab|Escape|Arrow(?:Up|Down|Left|Right)|Home|End|PageUp|PageDown|Insert|other)))$/;

/* The notifications on screen, by their message, without the time Agent Tower puts before it ("[14:05] "). */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim().replace(/^\[[^\]]+\] /, ''))).catch(() => []);

/* In a page: makes the next input event keep the page busy for `ms`, as a slow page would. */
function slowOnce(ms) {
  const slow = () => {
    removeEventListener('input', slow, true);
    const t0 = performance.now();
    while (performance.now() - t0 < ms) { /* busy */ }
  };
  addEventListener('input', slow, true);
  return true;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, logs, id } */
async function run(t) {
  const { page, call, check, shot, until, sleep, logs, id: ext } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const show = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return await vscode.commands.executeCommand("agentTower.chat.showTypingDelay");').catch((e) => ({ error: String(e) }));
  /* The Agent Tower Chat log, as Show Logs opens it, from every session folder's windows: a step before this one that
     opened a window of its own left a newer folder than this window's, so the last folder by name is not always this
     window's. VS Code writes it with the system's line ends. */
  const chatLog = () => {
    const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
    if (!logs || !fs.existsSync(logs)) return [];
    const windows = (dir) => { try { return fs.readdirSync(dir).filter((d) => d.startsWith('window')); } catch (_) { return []; } };
    return fs.readdirSync(logs).sort().flatMap((s) => windows(path.join(logs, s)).map((d) => read(path.join(logs, s, d, 'exthost', ext, 'Agent Tower Chat.log'))))
      .join('\n').split(/\r?\n/);
  };
  const slowLines = (conv) => chatLog().filter((l) => l.includes(`the chat page of ${conv}: a key (`));
  const was = {};
  for (const k of ['agentTower.chat.typingDelay', 'agentTower.chat.typingDelayLogAbove']) was[k] = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', k).catch(() => undefined);

  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  await sleep(800);
  const none = await show();
  /* A page an earlier step left in the chat sidebar still answers. */
  if (none && none.figures === null) check(/^No chat page is open\./.test(none.text), 'key-times: with no chat page open, Show Typing Delay says "No chat page is open."', none);
  else console.log(`  note  key-times: a chat page an earlier step left open answered, so the case with none is not read here: ${JSON.stringify(none).slice(0, 200)}`);

  try {
    for (const agent of ['Codex', 'Claude Code']) {
      const o = await TL.openPage(t, agent);
      if (!o) continue;
      try {
        const f = o.f;
        await f.click('#input', { timeout: 10000 }).catch(() => {});
        await f.evaluate(() => { const b = document.getElementById('input'); b.value = ''; b.dispatchEvent(new Event('input')); }).catch(() => {});
        await sleep(300);
        await page.keyboard.type(TYPED, { delay: 60 });
        await page.keyboard.press('Shift+Enter');
        await sleep(200);
        await page.keyboard.press('Backspace');
        await sleep(200);
        await page.keyboard.press('Backspace');
        await sleep(600);
        const r = await show();
        const fig = r && r.figures;
        const kinds = fig ? fig.slowest.map((x) => x.kind) : [];
        check(!!fig && fig.on === true && fig.count >= TYPED.length + 3 && fig.median > 0 && fig.p95 >= fig.median && fig.slowest.length === Math.min(5, fig.count) && kinds.every((k) => KINDS.test(k)),
          `key-times, ${agent}: Show Typing Delay gives the keys typed, ${TYPED.length + 3} or more, their median, 95th percentile and slowest five, each named by its kind`, r);
        check(!!r && /, key down to drawn, (?:the latest )?\d+ keys(?: of \d+)?: median [\d.]+ ms, 95th percentile [\d.]+ ms; slowest [\d.]+ ms \([A-Za-z+]+\)/.test(r.text || '') && !/hello|world/.test(r.text || ''),
          `key-times, ${agent}: its text has those figures and none of the words typed`, r && r.text);
        const shown = await until(async () => { const n = await notices(page); return n.find((x) => x.startsWith('Typing delay in the message box')) || null; }, 8000, 200);
        check(!!shown && shown.includes(String(fig && fig.count)), `key-times, ${agent}: the notification shows the figures`, shown);
        if (agent === 'Claude Code') await shot('key-times-01-shown', { features: ['key-times'],
          expect: 'A Claude Code chat tab whose message box holds "hello worl"; at the bottom right a notification on one line, "[<time>] Typing delay in the message box of "New conversation…", cut short at the window\'s edge.' });

        /* One slowed key on the page goes into the log, once. */
        const before = slowLines(o.id).length;
        const rows = await f.evaluate(() => document.getElementById('log').childElementCount).catch(() => null);
        await f.evaluate(slowOnce, SLOW);
        await page.keyboard.type('q');
        const logged = await until(() => { const l = slowLines(o.id); return l.length > before ? l.slice(before) : null; }, 10000, 250);
        const m = logged && /a key \(letter\) took (\d+) ms from key down to the end of the frame that showed it, with (\d+) rows? in its log$/.exec(logged[0]);
        check(!!m && logged.length === 1 && Number(m[1]) >= SLOW && Number(m[2]) === rows, `key-times, ${agent}: a key that kept the page busy ${SLOW} ms writes one line to the log, with the conversation, the kind of key, its time and the log's ${rows} rows`,
          { logged, rows });

        if (agent === 'Claude Code') {
          /* Over the threshold set, a slow key stays out of the log. */
          await setting('agentTower.chat.typingDelayLogAbove', SLOW * 20);
          await sleep(800);
          const at = slowLines(o.id).length;
          await f.evaluate(slowOnce, SLOW);
          await page.keyboard.type('q');
          await sleep(2500);
          const r2 = await show();
          check(slowLines(o.id).length === at && !!r2.figures && r2.figures.slowMs === SLOW * 20 && r2.figures.slowest[0].ms >= SLOW,
            `key-times, Claude Code: with agentTower.chat.typingDelayLogAbove at ${SLOW * 20} ms the ${SLOW} ms key is timed but not logged`, { lines: slowLines(o.id).length - at, figures: r2.figures });
          await setting('agentTower.chat.typingDelayLogAbove', null);
          /* Off, no key is timed. */
          await setting('agentTower.chat.typingDelay', false);
          await sleep(800);
          const off0 = slowLines(o.id).length;
          await page.keyboard.type('abc', { delay: 60 });
          await f.evaluate(slowOnce, SLOW);
          await page.keyboard.type('q');
          await sleep(2500);
          const r3 = await show();
          check(!!r3.figures && r3.figures.on === false && r3.figures.count === 0 && /^Typing delay is not measured/.test(r3.text) && slowLines(o.id).length === off0,
            'key-times, Claude Code: with agentTower.chat.typingDelay off no key is timed, the command says so, and a slow key writes nothing', { r3, lines: slowLines(o.id).length - off0 });
          await setting('agentTower.chat.typingDelay', null);
          await sleep(800);
          await page.keyboard.type('ab', { delay: 60 });
          await sleep(600);
          const r4 = await show();
          check(!!r4.figures && r4.figures.on === true && r4.figures.count === 2, 'key-times, Claude Code: once it is on again, only the keys typed after that are counted', r4.figures);
        }
      } finally {
        await o.close();
        await sleep(500);
      }
    }
  } finally {
    for (const [k, v] of Object.entries(was)) await setting(k, v === undefined ? null : v).catch(() => {});
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  }
}

module.exports = { run };
