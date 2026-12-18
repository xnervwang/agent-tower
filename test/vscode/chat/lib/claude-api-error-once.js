// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code turn that ends in an API error shows the error's words once, as in Claude Code's panel, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js):
 *   live       a turn of helper/stand-in-turns/claude-api-error-once.js for each failure the program reports (a call
 *              that timed out, a rate limit, a prompt too long, a refused key, an overloaded provider), each given as
 *              the program gives it (marked) and as an ordinary reply of the model followed by the same error (plain):
 *              its words show only in the turn's failed row (the row of the error it ended with) once the turn has
 *              ended, and still with all ten turns in the log; after a refused key the page shows the sign-in page over
 *              the conversation, as Claude Code's panel does; Esc puts the sign-in page away before the next message
 *   replayed   a conversation opened from a transcript of Claude Code's records, one failed call of each kind kept as
 *              the program keeps it and one reply the program wrote itself without marking it as an error: each
 *              failure's words show in its failed row alone, and the unmarked reply once, as a reply
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FAILURES, SHAPES } = require('../helper/stand-in-turns/claude-api-error-once');

const TAG = '[turn:claude-api-error-once]';
/* The replayed conversation: its id and the version of the program that wrote its transcript, both made up. */
const REPLAYED = 'c0ffee00-4a1b-4c2d-8e3f-a1b2c3d4e5f6';
const VERSION = '2.1.352';
const projectName = (cwd) => String(cwd).replace(/[^a-zA-Z0-9]/g, '-');

/* In the page: for each of `words`, the log's rows that show it, as 'failed' (the row of the error a turn ended with),
   'reply' or the row's class names. */
function rowsWith(words) {
  const log = document.getElementById('log');
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const shown = (n) => n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const kids = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && shown(n)) : [];
  return words.map((w) => kids.filter((n) => flat(n.innerText || n.textContent).includes(flat(w)))
    .map((n) => (n.classList.contains('turn-error') ? 'failed' : n.matches('.msg.reply') ? 'reply' : n.className)));
}

/* In the page: whether the sign-in page covers the conversation, and whether the message box can be typed in. */
function signInState() {
  const box = document.getElementById('clSignIn');
  const input = document.getElementById('input');
  return { up: !!box && !box.hidden, typing: !!input && !input.closest('[inert]') };
}
/* In the page: an Esc press on the body, where the sign-in page listens for it. */
function pressEscape() {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

/* The records of the replayed conversation in folder `cwd`: for each kind of FAILURES a message and its failed call as
   the program keeps it, then a message and the program's unmarked reply. */
function transcriptOf(cwd, at) {
  let parent = null, n = 0;
  const rec = (o) => {
    const uuid = `00000000-8888-4888-8888-${String(++n).padStart(12, '0')}`;
    const line = { parentUuid: parent, isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd, sessionId: REPLAYED, version: VERSION, gitBranch: 'HEAD',
      ...o, uuid, timestamp: new Date(at + n * 4000).toISOString() };
    parent = uuid;
    return JSON.stringify(line);
  };
  const typed = (text) => rec({ type: 'user', message: { role: 'user', content: text }, permissionMode: 'default', promptSource: 'sdk' });
  const made = (text, more) => rec({ type: 'assistant', message: { id: `fa-replayed-${n}`, container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence',
    stop_sequence: '', type: 'message', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text }] }, ...more });
  const lines = [];
  for (const [kind, f] of Object.entries(FAILURES)) {
    lines.push(typed(`Replayed ${kind}.`));
    lines.push(made(f.marked, { isApiErrorMessage: true, error: f.error, ...(f.status ? { apiErrorStatus: f.status } : {}) }));
  }
  lines.push(typed('Replayed without a mark.'));
  lines.push(made(FAILURES.overloaded.plain, {}));
  return `${lines.join('\n')}\n`;
}

/* t: { page, call, check, shot, until, folder, root, home } */
async function run(t) {
  const { page, call, check, shot, until, folder, home } = t;
  const c = await common.open(t, 'api-error-once');
  if (!c) return;
  const read = (f, words) => f.evaluate(rowsWith, words).catch(() => null);
  try {
    const all = [];
    for (const kind of Object.keys(FAILURES)) {
      for (const shape of SHAPES) {
        const words = FAILURES[kind][shape];
        await c.send(`${TAG} ${kind} ${shape}`);
        const s = await c.ended(words, 30000);
        if (!check(!!s, `the turn of ${kind} (${shape}) ends with its error's words in the log`, s && { status: s.status, log: s.log.slice(-600) })) return;
        let got = null;
        const once = await until(async () => { const r = await read(c.f, [words]); got = r && r[0]; return got && got.length === 1 && got[0] === 'failed' ? got : null; }, 10000, 200);
        check(!!once, `live, ${kind} (${shape}): the error's words show once, in the turn's failed row`, got);
        all.push(words);
        if (kind === 'auth') {
          const up = await until(async () => { const v = await c.f.evaluate(signInState).catch(() => null); return v && v.up ? v : null; }, 10000, 200);
          check(!!up, `live, ${kind} (${shape}): the sign-in page shows over the conversation, as Claude Code's panel shows it after a refused key`);
          await c.f.evaluate(pressEscape).catch(() => {});
        }
        const free = await until(async () => { const v = await c.f.evaluate(signInState).catch(() => null); return v && !v.up && v.typing ? v : null; }, 10000, 200);
        if (!check(!!free, `after ${kind} (${shape}) the message box takes the next message`, await c.f.evaluate(signInState).catch(() => null))) return;
      }
    }
    const rows = await read(c.f, all);
    check(!!rows && rows.every((r) => r.length === 1 && r[0] === 'failed'), 'with all ten failed turns in the log, each error\'s words show once, in its failed row',
      rows && all.map((w, i) => [w.slice(0, 40), rows[i]]));
    common.drewCleanly(check, await c.state(), 'the failed turns');
    await shot('claude-api-error-once-01-live', { features: ['claude-api-error-once'], part: common.EDITOR,
      expect: `A Claude Code chat tab whose last turns each failed: the message "${TAG} overloaded marked" with one row under it, a red dot, its time and "${FAILURES.overloaded.marked}", "API Error: 529" in red, with a copy icon, a bookmark icon right next to it and Try again under it; then "${TAG} overloaded plain" with one such row, "${FAILURES.overloaded.plain}". Not: the same words a second time as a reply in the text's colour above the red row, nor a time line between the two.` });

    const dir = path.join(home, '.claude', 'projects', projectName(folder));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${REPLAYED}.jsonl`);
    fs.writeFileSync(file, transcriptOf(folder, Date.now() - 3600000));
    await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', REPLAYED).catch(() => false);
    const pageOf = async () => {
      for (const fr of page.frames()) {
        try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, REPLAYED)) return fr; } catch (_) { /* not ready */ }
      }
      return null;
    };
    const f = await until(pageOf, 30000, 300);
    if (!check(!!f, 'the conversation written as a transcript opens in a page of its own')) return;
    const failures = Object.values(FAILURES).map((x) => x.marked);
    const want = [...failures.map(() => ['failed']), ['reply']];
    let replayed = null;
    const drawn = await until(async () => {
      replayed = await read(f, [...failures, FAILURES.overloaded.plain]);
      return replayed && JSON.stringify(replayed) === JSON.stringify(want) ? replayed : null;
    }, 20000, 300);
    check(!!drawn, 'replayed, each failed call\'s words show once, in its failed row, and the unmarked reply shows once, as a reply',
      replayed && [...failures, FAILURES.overloaded.plain].map((w, i) => [w.slice(0, 40), replayed[i]]));
    await shot('claude-api-error-once-02-replayed', { features: ['claude-api-error-once'], part: common.EDITOR,
      expect: `A Claude Code chat tab opened from its transcript: the messages "Replayed timeout." to "Replayed overloaded.", each with one red failed row under it (a red dot, its time and the error's words: "${FAILURES.overloaded.marked}" under the last), then "Replayed without a mark." with "${FAILURES.overloaded.plain}" once, as a reply in the text's colour. Not: any error's words twice.` });
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', REPLAYED).catch(() => false);
  } finally {
    await c.close();
  }
}

module.exports = { run, rowsWith, transcriptOf, REPLAYED };
