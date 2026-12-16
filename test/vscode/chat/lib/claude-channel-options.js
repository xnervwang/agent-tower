// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The channel button under the message box of a Claude Code conversation that stays open while
 * agentTower.chat.claude.channels changes, for test/vscode/chat/run.js on the stand-in claude program. The channels
 * start the stand-in with Node, each with a log of its own; Work and Other keep their conversations in one Claude Code
 * folder, Bare and Far each in another. A conversation opened while Work is the only channel answers a message, with no
 * channel button; then, without the conversation's tab being closed or the window reloaded:
 *   Work, Other     the button comes up, reading Work, with Work and Other in its list; the program on Work goes on
 *   Bare, Other     the button lists Bare and Other and reads Other, the channel of the same Claude Code folder
 *   Bare, Far       the button lists Bare and Far and reads Bare, the first, as no channel of its folder is left;
 *                   a conversation opened now has the button from the start, reading Bare
 *   Other           the button goes from both pages, the one opened last and, back on its tab, the first; the next
 *                   message there starts the program on Other, which answers it
 * The channel setting and the tabs are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, startsIn, STAND_IN, EDITOR } = require('./t1-menu');

/* The words the stand-in answers alone (helper/claude-stand-in.js shortReply). */
const FIRST = 'CHANOPTFIRST', LAST = 'CHANOPTLAST';
const ask = (word) => `Answer with the single word ${word}`;
/* How many times the page's log has `word`: once for the message, once more for the answer. */
const countIn = (text, word) => String(text || '').split(word).length - 1;

/* What the page shows of its channel button: whether it is drawn, the channel it reads, the channels of its list, and
   the page's status and log. */
function readChannel() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const sel = document.getElementById('channel');
  const pick = sel ? sel.closest('.channel-pick') : null;
  const box = pick ? pick.getBoundingClientRect() : null;
  const shown = !!pick && !!sel && !sel.hidden && pick.getClientRects().length > 0 && getComputedStyle(pick).display !== 'none' && box.width > 0;
  const chosen = sel && sel.selectedOptions[0];
  return { shown, value: sel ? sel.value : '', reads: chosen ? text(chosen) : '', names: sel ? [...sel.options].map((o) => o.value) : [],
    width: box ? box.width : 0, status: document.body.dataset.status || '', log: text(document.getElementById('log')) };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const dirs = { same: path.join(root, 'claude-channel-options-same'), bare: path.join(root, 'claude-channel-options-bare'), far: path.join(root, 'claude-channel-options-far') };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  const logs = Object.fromEntries(['Work', 'Other', 'Bare', 'Far'].map((n) => [n, path.join(root, `claude-channel-options-${n.toLowerCase()}.jsonl`)]));
  const channel = (name, dir) => ({ name, program: process.execPath, args: [STAND_IN], env: { CLAUDE_CONFIG_DIR: dir, CLAUDE_STAND_IN_LOG: logs[name], CLAUDE_STAND_IN_TRANSCRIPT: '1' } });
  const work = channel('Work', dirs.same), other = channel('Other', dirs.same), bare = channel('Bare', dirs.bare), far = channel('Far', dirs.far);
  /* The workspace folder marked trusted as Claude Code records it, in the Claude Code folder `dir`. */
  const trustIn = (dir) => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg.folder, { env: { ...process.env, CLAUDE_CONFIG_DIR: arg.dir } });
    return { trusted: t.trusted };`, { folder, dir });
  /* Waits for page `f` to have the stand-in's answer `word` with its turn ended; what the page then shows, or null. */
  const answered = (f, word) => until(async () => { const r = await f.evaluate(readChannel); return r.status === 'idle' && countIn(r.log, word) >= 2 ? r : null; }, 30000, 300);
  /* Sets the channels to `list` and waits for page `f`'s channel button to be as `ok` wants it; the last read. */
  const changeTo = async (f, list, ok) => {
    await k.setting('agentTower.chat.claude.channels', list);
    let last = null;
    const got = await until(async () => { last = await f.evaluate(readChannel); return ok(last) ? last : null; }, 15000, 200);
    return got || last;
  };
  const listing = (value, names) => (r) => r.shown && r.value === value && r.reads === value && JSON.stringify(r.names) === JSON.stringify(names);
  const ids = [];
  try {
    await k.setting('agentTower.chat.claude.channels', [work]);
    for (const [name, dir] of Object.entries(dirs)) {
      const r = await trustIn(dir);
      check(!!r && r.trusted, `the workspace folder is trusted for Claude Code in the ${name} Claude Code folder`, r);
    }

    // CO1. A conversation opened while Work is the only channel answers on it, with no channel button.
    const o = await k.open();
    if (o.id) ids.push(o.id);
    const f = o.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', o.id)) return;
    const went = await k.send(f, logs.Work, ask(FIRST));
    const first = await answered(f, FIRST);
    check(went && !!(await k.readIn(logs.Work, (w) => w === ask(FIRST))) && !!first && !first.shown && first.width === 0,
      'the message goes to the program of the Work channel, which answers it, and with one channel the page has no channel button',
      { work: sentIn(logs.Work), page: first || await f.evaluate(readChannel) });
    const startsBefore = startsIn(logs.Work).length;

    // CO2. A second channel added: the button comes up on Work, and the program on Work goes on.
    const two = await changeTo(f, [work, other], listing('Work', ['Work', 'Other']));
    check(listing('Work', ['Work', 'Other'])(two) && two.width > 0 && startsIn(logs.Work).length === startsBefore && !startsIn(logs.Other).length,
      'with Other added after Work, the open conversation\'s channel button comes up reading Work, with Work and Other in its list, and its program on Work is not started again',
      { page: two, starts: { work: startsIn(logs.Work).length, before: startsBefore, other: startsIn(logs.Other).length } });
    await shot('claude-channel-options-01-added', { features: ['claude-channel-options'], part: EDITOR,
      expect: `A Claude Code chat tab with the message "${ask(FIRST)}" in its bubble and the reply "${FIRST}" under it. In the row under the message box, a channel button: a plug icon followed by "Work". No sign-in page and no red error card anywhere on the page.` });

    // CO3. The list changed to two other channels: the button lists them, on the channel of its Claude Code folder, else on the first.
    const replaced = await changeTo(f, [bare, other], listing('Other', ['Bare', 'Other']));
    check(listing('Other', ['Bare', 'Other'])(replaced),
      'with the channels set to Bare and Other, the button lists those two, no longer Work, and reads Other, which keeps its conversations in the same Claude Code folder as Work',
      replaced);
    await shot('claude-channel-options-02-replaced', { features: ['claude-channel-options'], part: EDITOR,
      expect: 'The same conversation, its message and reply unchanged. The channel button in the row under the message box reads "Other", after its plug icon; it does not read "Work". No sign-in page and no red error card.' });
    const apart = await changeTo(f, [bare, far], listing('Bare', ['Bare', 'Far']));
    check(listing('Bare', ['Bare', 'Far'])(apart),
      'with the channels set to Bare and Far, neither of its Claude Code folder, the button lists those two and reads Bare, the first',
      apart);
    await shot('claude-channel-options-03-first', { features: ['claude-channel-options'], part: EDITOR,
      expect: 'The same conversation, its message and reply unchanged. The channel button in the row under the message box reads "Bare", after its plug icon; it reads neither "Work" nor "Other". No sign-in page and no red error card.' });

    // CO4. A conversation opened now has the button from the start, as the list stands.
    const n = await k.open();
    if (n.id) ids.push(n.id);
    const g = n.f;
    const opened = g ? await until(async () => { const r = await g.evaluate(readChannel); return listing('Bare', ['Bare', 'Far'])(r) ? r : null; }, 30000, 200) : null;
    check(!!opened, 'a conversation opened while Bare and Far are set has the channel button from the start, reading Bare, with Bare and Far in its list',
      opened || (g ? await g.evaluate(readChannel) : n.id));

    // CO5. One channel left: the button goes from both pages, and the next message starts the program on that channel.
    const gone = g ? await changeTo(g, [other], (r) => !r.shown) : null;
    check(!!gone && !gone.shown && gone.width === 0, 'with Other the only channel, the conversation opened last has no channel button any more', gone);
    await shot('claude-channel-options-04-opened-one-left', { features: ['claude-channel-options'], part: EDITOR,
      expect: 'A second Claude Code chat tab, active, its page empty but for the agent\'s wordmark and hint. The row under the message box has no channel button: no plug icon and no "Bare", "Far" or "Other" there. No sign-in page and no red error card.' });
    await call('const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg); await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return true;', ids[0]);
    const one = await until(async () => { const r = await f.evaluate(readChannel); return !r.shown && (await k.tabs() || []).some((x) => x.id === ids[0] && x.active) ? r : null; }, 15000, 200);
    check(!!one && !one.shown && one.width === 0, 'back on the first conversation\'s tab, its page has no channel button any more either', one || await f.evaluate(readChannel));
    const sentBefore = { Bare: sentIn(logs.Bare).length, Far: sentIn(logs.Far).length, Work: sentIn(logs.Work).length };
    const went2 = await k.send(f, logs.Other, ask(LAST));
    const last = await answered(f, LAST);
    check(went2 && !!(await k.readIn(logs.Other, (w) => w === ask(LAST))) && startsIn(logs.Other).length >= 1 && !!last && !last.shown
      && sentIn(logs.Bare).length === sentBefore.Bare && sentIn(logs.Far).length === sentBefore.Far && sentIn(logs.Work).length === sentBefore.Work,
    'the next message starts the program on Other, which answers it, none going to Work, Bare or Far, and still no channel button',
    { other: sentIn(logs.Other), starts: startsIn(logs.Other).length, before: sentBefore, page: last || await f.evaluate(readChannel) });
    await shot('claude-channel-options-05-answered', { features: ['claude-channel-options'], part: EDITOR,
      expect: `The first conversation's tab: after the first exchange, the message "${ask(LAST)}" in its bubble and the reply "${LAST}" under it. The row under the message box has no channel button: no plug icon and no "Work", "Other", "Bare" or "Far" there. No sign-in page and no red error card.` });
  } finally {
    for (const x of ids) await k.close(x);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
