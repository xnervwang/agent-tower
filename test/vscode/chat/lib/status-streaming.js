// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step status-streaming, for test/vscode/chat/run.js: the item at the right of the status bar for
 * agentTower.chat.replyStreaming (chat/src/host/reply-streaming-item.js), in the window's English interface.
 *   SS1  it says By paragraphs, the default, where the item that opened the chat stood, which is gone
 *   SS2  a click on it opens a list titled Reply streaming of By paragraphs, By lines and As it arrives, each with the
 *        first part of its description from the Settings editor, none of it cut off, By paragraphs marked current and
 *        under the cursor
 *   SS3  a click on By lines writes lines to the user settings, and the item then says By lines
 *   SS4  on an OpenCode page (the fake backend, lib/opencode-turns.js), a reply by paragraphs whose second paragraph's
 *        first line waits six seconds for its end: while it waits no frame shows any of that paragraph; As it arrives,
 *        clicked in the item's list then, shows what the paragraph has before its end comes and before the turn ends,
 *        and the item says As it arrives
 * The text the reply's row shows is read on every animation frame (lib/reply-streaming.js startReading). The setting
 * goes back as it was, and the tab the step opened closes.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');
const { startReading, stopReading } = require('./reply-streaming');

const KEY = 'agentTower.chat.replyStreaming';
/* VS Code gives a status bar item the id `<extension id>.<item id>`. */
const ITEM = '[id="xnervwang.agent-tower.agentTower.chat.replyStreaming"]';
const OLD_ITEM = '[id="xnervwang.agent-tower.agentTower.chat.open"]';
const STATUS_BAR = '#workbench\\.parts\\.statusbar';
const LIST = '.quick-input-widget';
/* How long the second paragraph's first line waits for its end: room for two clicks while it waits. */
const HOLD_MS = 6000;
const SCRIPT = Object.freeze([
  { text: 'The plan has two ' }, { wait: 400 },
  { text: 'steps.\n\nFirst, read ' }, { wait: HOLD_MS },
  { text: 'the parser.\nThen fix ' }, { wait: 300 },
  { text: 'the totals.' }, { wait: 200 },
]);
const flat = (s) => String(s || '').replace(/\s+/g, '');
const WHOLE = flat(SCRIPT.map((s) => s.text || '').join(''));

/* The item's words as the status bar shows them, '' while it shows none. */
function itemWords(sel) {
  const e = document.querySelector(sel);
  return e && e.getClientRects().length ? e.textContent.replace(/\s+/g, ' ').trim() : '';
}
/* The open quick pick's title and rows, null while none shows; a row's `cut` holds the words of it ended by an ellipsis. */
function listShown(sel) {
  const w = document.querySelector(sel);
  if (!w || w.style.display === 'none' || !w.getClientRects().length) return null;
  const text = (r, q) => ((r.querySelector(q) || {}).textContent || '').replace(/\s+/g, ' ').trim();
  const rows = [...w.querySelectorAll('.quick-input-list .monaco-list-row')].filter((r) => r.getClientRects().length)
    .map((r) => ({ label: text(r, '.label-name'), description: text(r, '.label-description'), focused: r.classList.contains('focused'),
      cut: [...r.querySelectorAll('*')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.textContent.replace(/\s+/g, ' ').trim()) }));
  return { title: text(w, '.quick-input-title'), rows };
}

/* What the frames of the reply say: `seen` from stopReading(). */
function judge(seen) {
  const has = (t, a, b) => flat(t).includes(flat(a)) && (!b || !flat(t).includes(flat(b)));
  const first = seen.find((s) => has(s.text, 'steps.'));
  const early = seen.find((s) => has(s.text, 'First, read', 'the parser') && s.status !== 'idle');
  return { first: !!first, early: !!early, whole: seen.some((s) => flat(s.text) === WHOLE) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const userValue = () => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', KEY).catch(() => undefined);
  const words = () => page.evaluate(itemWords, ITEM).catch(() => '');
  const list = () => page.evaluate(listShown, LIST).catch(() => null);
  /* A click on `selector`, named after the command it runs; the command through the API when nothing is there to click. */
  const viaUi = async (command, selector) => {
    const el = page.locator(selector).first();
    if (await el.count().catch(() => 0)) {
      try { await el.click({ timeout: 8000 }); return 'click'; } catch (_) { /* below */ }
    }
    await call('void vscode.commands.executeCommand(arg); return true;', command);
    return 'command';
  };
  /* Opens the item's list with a click on the item: the list, or null when none opened. */
  const openList = async () => {
    const how = await viaUi('agentTower.chat.chooseReplyStreaming', ITEM);
    check(how === 'click', 'the item is in the status bar and takes a click', how);
    return until(async () => { const l = await list(); return l && l.rows.length ? l : null; }, 10000, 100);
  };
  /* Clicks the row `label` of the open list. */
  const pick = (label) => page.locator(`${LIST} .quick-input-list .monaco-list-row`, { hasText: label }).first().click({ timeout: 8000 }).then(() => true, () => false);

  const was = await userValue();
  const had = await chatTabs(call);
  try {
    /* The chat tab behind the item and its list in the whole window, when the group chat step ran before. */
    const BEHIND = ' Where the chat tab of the group chat step is behind them, the purple patch under "Then post the count of passing tests. (the supervisor\'s arrangement)" marks a sentence the supervisor added itself, as that step shows, and is not a selection.';
    // SS1. The item, by paragraphs.
    await setting('agentTower.chat.replyStreaming', undefined);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const first = await until(async () => ((await words()).includes('By paragraphs') ? words() : null), 10000, 200);
    check(first === 'Replies: By paragraphs', 'the status bar says how replies are drawn: By paragraphs, the default', { words: await words() });
    check(!(await page.locator(OLD_ITEM).count().catch(() => 0)), 'and no item opens the chat any more');
    await shot('status-streaming-01-item', { part: STATUS_BAR, features: ['status-streaming'],
      expect: 'The status bar, with "Replies: By paragraphs" after a quotation mark icon at its right end, in the status bar\'s own colours like the items beside it; no "Agent Tower" item there.' + BEHIND });

    // SS2. Its list.
    const shown = await openList();
    if (check(!!shown, 'a click on the item opens a list of the three ways', shown)) {
      check(shown.title === 'Reply streaming', 'titled Reply streaming', shown.title);
      check(shown.rows.map((r) => r.label).join('|') === 'By paragraphs|By lines|As it arrives', 'By paragraphs, By lines and As it arrives, in that order', shown.rows);
      const marked = shown.rows.filter((r) => /current/.test(r.description)).map((r) => r.label);
      check(marked.join() === 'By paragraphs', 'By paragraphs, the way in effect, is marked current', shown.rows);
      check(shown.rows.filter((r) => r.focused).map((r) => r.label).join() === 'By paragraphs', 'and is under the cursor', shown.rows);
      check(shown.rows.every((r) => !r.cut.length), 'no row\'s words are cut off by an ellipsis', shown.rows);
      await shot('status-streaming-02-list', { part: LIST, features: ['status-streaming'],
        expect: 'The list at the top of the window titled "Reply streaming": "By paragraphs" with "current" and a tick after it, highlighted, then "By lines" and "As it arrives", each with a line under it saying how replies show. Nothing is cut off.' + BEHIND });

      // SS3. By lines.
      check(await pick('By lines'), 'By lines takes a click');
      const set = await until(async () => ((await userValue()) === 'lines' ? 'lines' : null), 10000, 200);
      check(set === 'lines', 'which writes lines to the user settings', await userValue());
      const said = await until(async () => ((await words()) === 'Replies: By lines' ? 'Replies: By lines' : null), 10000, 200);
      check(said === 'Replies: By lines', 'and the item then says By lines', await words());
    }

    // SS4. While a reply streams.
    await setting(KEY, undefined);
    await sleep(300);
    const c = await oc.open(t);
    if (!check(!!c, 'an OpenCode conversation opens for a reply that streams while the item changes')) return;
    try {
      await c.f.evaluate(startReading);
      await c.play(SCRIPT.map((s) => (s.text ? { type: 'text', delta: s.text, replyId: 'msg_ss' } : { wait: s.wait })), null, 'Write the plan.');
      const seenNow = () => c.f.evaluate(() => ((window.__replyStreaming || {}).seen || []).map((s) => ({ ...s }))).catch(() => []);
      const firstShown = await until(async () => (judge(await seenNow()).first ? true : null), 15000, 100);
      check(!!firstShown, 'by paragraphs the first paragraph shows as it comes', await seenNow());
      await sleep(800);
      check(!judge(await seenNow()).early, 'and nothing of the second shows while its first line waits for its end', await seenNow());
      const again = await openList();
      const asIt = !!again && await pick('As it arrives');
      check(asIt, 'As it arrives, clicked in the item\'s list while that line waits', again);
      const early = await until(async () => (judge(await seenNow()).early ? true : null), 4000, 50);
      check(!!early, 'then shows what the second paragraph has before its end comes and before the turn ends', await seenNow());
      const ended = await c.ended('Then fix the totals.');
      await sleep(500);
      const seen = await c.f.evaluate(stopReading).catch(() => []);
      fs.writeFileSync(path.join(t.root, 'status-streaming-opencode.json'), JSON.stringify(seen, null, 1));
      check(!!ended && judge(seen).whole, 'the turn ends with all of the reply shown', seen.slice(-2));
      check((await userValue()) === 'asItArrives' && (await words()) === 'Replies: As it arrives', 'the user settings hold asItArrives and the item says As it arrives',
        { value: await userValue(), words: await words() });
      await shot('status-streaming-03-reply', { part: c.EDITOR, features: ['status-streaming'],
        expect: 'An OpenCode conversation whose reply has ended: under your message "Write the plan." the paragraph "The plan has two steps.", then "First, read the parser." and "Then fix the totals." on their lines. Nothing overlaps and no line is cut.' });
    } finally {
      await c.close().catch(() => {});
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await setting(KEY, was).catch(() => {});
    await closeNew(call, had).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), judge, SCRIPT };
