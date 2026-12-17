// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation in the conversation host (agentTower.chat.runInBackground), on the stand-in claude program
 * (lib/t3-replies-common.js), across a window reload. Its turn answers seconds after the message: a short line said in
 * the same answer as a Read call, a short line alone, then a command in a later answer of the same turn, and a last
 * reply. Each row has a time of its own, later than the message's, and the line said with the Read call is drawn as a
 * remark on it (a grey dot on the line of the calls) while the line alone is not, though a call of its turn follows
 * it. After a reload the window draws the turn again from the events the host kept, with each row's time and delay and
 * the remark as they were. Then the tab is closed, the setting goes back off and the host is stopped.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { REMARK, ALONE, BASH, CLOSING, FIRST_WAIT_MS } = require('../helper/stand-in-turns/t3-replies-reload');

const ROOT = path.join(__dirname, '..', '..', '..', '..');

/* The page's message, reply and call rows in order: what each says, its time and delay, and whether it is a remark. */
function readTimes() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return [...document.querySelectorAll('#log > .msg.user, #log > .msg.reply, #log > .tool')].filter((n) => !n.hidden).map((n) => {
    const time = n.querySelector('.time');
    const next = time && time.nextElementSibling && time.nextElementSibling.classList.contains('elapsed') ? time.nextElementSibling : null;
    const kind = n.classList.contains('user') ? 'user' : n.classList.contains('tool') ? 'tool' : 'reply';
    return { kind, words: kind === 'tool' ? text(n.querySelector('.tool-name')) : text(n.querySelector(kind === 'user' ? '.bubble' : '.md')).slice(0, 80),
      time: text(time), elapsed: text(next), remark: n.classList.contains('remark') };
  });
}

/* t: { page, call, ext, check, shot, until, sleep, reload, home, folder, root } */
async function run(t) {
  const { call, ext, check, shot, until, sleep, reload, home } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };

  // L1. The setting on, after a reload.
  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  if (!check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, after a reload the chat pages use the conversation host')) {
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    return;
  }
  const c = await common.open(t, 'reload');
  try {
    if (!c) return;
    // L2. The turn, its rows' times and its remark.
    await c.send('[turn:t3-replies-reload]');
    const ended = await c.ended(CLOSING, 60000);
    if (!check(!!ended, "the message plays the stand-in's turn in the host, and the turn ends", await c.state().catch(() => null))) return;
    const before = await c.f.evaluate(readTimes);
    const user = before.find((r) => r.kind === 'user');
    const remark = before.find((r) => r.kind === 'reply' && r.words === REMARK);
    const alone = before.find((r) => r.kind === 'reply' && r.words === ALONE);
    const last = before.find((r) => r.kind === 'reply' && r.words === CLOSING);
    const shape = before.map((r) => r.kind === 'tool' ? r.words : r.kind).join(' ');
    check(shape === 'user reply Read reply Bash reply', 'the turn is the message, a line, the Read call, a line, the Bash call and the last reply', before);
    const secs = (r) => (r && /^\d+s$/.test(r.elapsed) ? Number(r.elapsed.slice(0, -1)) : -1);
    check(!!user && !!remark && !!last && remark.time !== user.time && secs(remark) >= Math.floor(FIRST_WAIT_MS / 1000) - 1 && secs(last) > secs(remark),
      "each reply row has its own time, seconds after the message's, and its delay after it", before);
    check(!!remark && remark.remark, 'the short line said in the same answer as the Read call is drawn as a remark on it', remark);
    check(!!alone && !alone.remark, 'the short line of an answer of its own is not a remark, though a call of its turn follows it', alone);
    common.drewCleanly(check, await c.state(), 'the turn in the host before the reload');
    await c.f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = 0; });
    const timesOf = (rows) => rows.filter((r) => r.kind !== 'user').map((r) => `"${r.words}" ${r.time} ${r.elapsed}`).join('; ');
    await shot('t3-reload-before', { features: ['claude-reply-times'], part: common.EDITOR,
      expect: `A Claude Code chat tab: the message "[turn:t3-replies-reload]" at ${user ? user.time : '?'}, then "${REMARK}" with a grey dot on the line down the left side like a call's, the call rows "Read" (README.md) and "Bash" (${BASH.description}) each with a green dot, the line "${ALONE}" with no dot, and the reply "${CLOSING}". Over each row its time and delay: ${timesOf(before)}. No red error card.` });

    // L3. A reload: the page drawn again from the events the host kept.
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'after the reload the conversation\'s tab has its page again')) return;
    const back = await c.ended(CLOSING, 30000);
    check(!!back, 'the page shows the whole turn again', await c.state().catch(() => null));
    const after = await c.f.evaluate(readTimes);
    /* The message's time after the reload is the one the program recorded for it, which a program slow to start (the
       stand-in on Windows) records a second or two after the page sent it; each reply keeps its time, and its delay is
       then counted from the message's recorded time. */
    const clock = (v) => { const m = /^(\d+):(\d+):(\d+)$/.exec(v || ''); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN; };
    const userOf = (rows) => rows.find((r) => r.kind === 'user');
    const shift = userOf(after) && userOf(before) ? clock(userOf(after).time) - clock(userOf(before).time) : NaN;
    const same = (a, b) => a.length === b.length && shift >= 0 && shift <= 5 && a.every((r, i) => r.kind === b[i].kind && r.words === b[i].words
      && (r.kind === 'user' || (r.time === b[i].time && (r.elapsed === b[i].elapsed || (secs(b[i]) >= 0 && secs(r) === secs(b[i]) - shift)))));
    check(same(after, before), "after the reload each row has the time it had, and its delay from the message as the program recorded it: a reply's is not the message's", { before, after, shift });
    check(after.map((r) => r.remark).join() === before.map((r) => r.remark).join(), 'and the line said with the Read call is still the only remark', { before, after });
    common.drewCleanly(check, await c.state(), 'the turn in the host after the reload');
    await c.f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = 0; });
    await shot('t3-reload-after', { features: ['claude-reply-times'], part: common.EDITOR,
      unchanged: 'The rows of the conversation, and the time and delay over each, which must read the same as before the reload.',
      expect: `The same chat tab after a window reload, the same rows in the same order: "${REMARK}" still with its grey dot on the line, "${ALONE}" still without one. Over each row the same time and delay as before: ${timesOf(after)}; none of the replies has the message's time with a delay of 0s. No red error card.` });
  } finally {
    if (c) await c.close();
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    check(await ext('return api.test.usesHost();') === false, 'with the setting back off, the chat pages run their engines in the window again');
    /* The host goes, stopped the way a window hands a host over, and leaves no mark that would keep a later window from
       starting one. */
    await askHost('stop', { d }).catch(() => null);
    await until(async () => ((await askHost('conversations', { d }).catch(() => null)) === null ? true : null), 20000);
    try { fs.rmSync(d.stopped, { force: true }); } catch (_) { /* gone */ }
    await sleep(300);
  }
}

module.exports = { run, readTimes };
