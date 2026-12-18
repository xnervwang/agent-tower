// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command's output folds back once it is shown, on a Claude Code, an OpenCode and a Codex page, for
 * test/vscode/chat/run.js, with a made-up turn posted to each page the way the extension posts one:
 *   400 lines   `seq 1 400` folds under a count of more lines: on the Codex page its first five lines over
 *               "395 more lines", on the others its first three and last five about "392 more lines". A press of the
 *               count shows more of it, with a Show less in view that the pointer can reach, and a press of Show less
 *               folds the box back to the lines and the count it had, as tall as it was. On the Codex page the box,
 *               scrolling then, has a scroll bar of its own, and Copy output, shown with the pointer over the box, is
 *               clear of that bar.
 *   a cut line  on the Claude Code and OpenCode pages, `cat notes.txt`, three lines one of which is wider than the box
 *               and cut short, has Show more under it; a press shows the whole line with Show less under it, and a
 *               press of that brings back the cut line and Show more.
 * The Claude Code page is on the stand-in claude program (lib/t3-replies-common.js), the Codex page on the stand-in
 * app-server (lib/cx-timeline-rows.js), the OpenCode page on the fake backend.
 */
const path = require('path');
const common = require('./t3-replies-common');
const cx = require('./cx-timeline-rows');
const { pointerAway } = require('./pointer-away');
const { frameWith } = require('./window');

const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));

const EDITOR = '#workbench\\.parts\\.editor';
const SEQ = 'seq 1 400';
const SEQ_OUT = Array.from({ length: 400 }, (_, i) => String(i + 1)).join('\n');
const CAT = 'cat notes.txt';
const WIDE = `wide:${'0123456789'.repeat(60)}`;
const CAT_OUT = ['alpha', WIDE, 'omega'].join('\n');
const SHOW_LESS = 'Show less';
const SHOW_MORE = 'Show more';

/* The view of a conversation of `engine` whose one turn runs the commands, as the extension posts it: on a Codex page
   only `seq 1 400`, since Codex draws a cat as a file read of its own. */
function viewOf(engine, now) {
  const at = (s) => now - 60000 + s * 1000;
  const codex = engine === 'codex';
  const name = engine === 'claude' ? 'Bash' : codex ? 'shell' : 'bash';
  const input = (command) => (codex ? { command: `/bin/bash -lc '${command}'`, commandActions: [{ type: 'unknown', command }] } : { command, description: `Run ${command}` });
  const calls = codex ? [[SEQ, SEQ_OUT]] : [[SEQ, SEQ_OUT], [CAT, CAT_OUT]];
  const events = [
    { type: 'userMessage', text: 'Print the numbers and the notes.', at: at(1) },
    { type: 'turnStart', turnId: 'fb1', at: at(1) },
    ...calls.flatMap(([command, out], i) => [
      { type: 'toolCall', id: `fb-call-${i + 1}`, name, input: input(command), at: at(2 + i * 2) },
      { type: 'toolResult', id: `fb-call-${i + 1}`, content: out, isError: false, at: at(3 + i * 2) },
    ]),
    { type: 'text', delta: 'Done.', at: at(7) },
    { type: 'turnEnd', turnId: 'fb1', reason: 'endTurn', at: at(8) },
  ];
  return vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), now));
}
const post = (f, v) => f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
/* In the page: whether a row of the command `cmd` is drawn. */
const drawn = (cmd) => [...document.querySelectorAll('#log .tool')].some((r) => r.textContent.includes(cmd)) || null;
/* Posts the turn of `engine` to page `f` and waits until its rows stay put: a new conversation's page may be sent its
   own view after the turn (an empty conversation, with the recent ones once the extension has listed them), which takes
   the turn's rows away; the turn is posted again then, three times at most. */
async function postKept(t, f, engine) {
  const { until, sleep } = t;
  for (let i = 0; i < 4; i++) {
    await post(f, viewOf(engine, Date.now()));
    const seen = await until(() => f.evaluate(drawn, SEQ).catch(() => null), 10000, 200);
    await sleep(2000);
    if (seen && await f.evaluate(drawn, SEQ).catch(() => null)) return true;
  }
  return false;
}

/* In the page: the row of the command `cmd` marked data-ofb=`key` and opened, or false while it is not drawn. */
function markRow([cmd, key]) {
  const row = [...document.querySelectorAll('#log .tool')].find((r) => [r.querySelector('.tool-in pre'), r.querySelector('.tool-summary')].some((x) => x && x.textContent.includes(cmd)));
  if (!row) return false;
  row.dataset.ofb = key;
  if (!row.classList.contains('open')) { const h = row.querySelector('.tool-head'); if (h) h.click(); }
  return row.classList.contains('open');
}

/* In the page: the output box of the row marked `key`: the lines it shows, its height, whether it scrolls and the width
   of its scroll bar, where that bar is, a line cut short in it, the buttons visible in it or under it with whether the
   pointer reaches each at its middle, and Copy output where it shows. */
function readBox(key) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), w: r2(b.width), h: r2(b.height) }; };
  const shown = (e) => {
    if (!e || e.hidden || !e.getClientRects().length) return false;
    const s = getComputedStyle(e);
    return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0;
  };
  const row = document.querySelector(`#log .tool[data-ofb="${key}"]`);
  const out = row && row.querySelector('.tool-out');
  const pre = out && out.querySelector('pre');
  if (!pre || !shown(pre)) return { open: !!row && row.classList.contains('open'), pre: false };
  const spans = [...pre.children].filter((s) => s.classList.contains('out-line'));
  const lines = spans.length ? spans.filter(shown).map((s) => s.textContent.replace(/\n$/, '')) : pre.textContent.replace(/\n$/, '').split('\n');
  const cs = getComputedStyle(pre);
  const edge = parseFloat(cs.borderRightWidth) || 0;
  const bar = pre.offsetWidth - pre.clientWidth - (parseFloat(cs.borderLeftWidth) || 0) - edge;
  const pb = pre.getBoundingClientRect();
  const buttons = [...out.querySelectorAll('button')].filter(shown).map((b) => {
    const x = rect(b);
    const at = document.elementFromPoint((x.left + x.right) / 2, (x.top + x.bottom) / 2);
    return { text: b.textContent.trim(), cls: b.className, ...x, hit: !!at && (at === b || b.contains(at)) };
  });
  const copy = out.querySelector('.cx-copy-out');
  return { open: row.classList.contains('open'), pre: true, lines, count: lines.length, h: r2(pb.height), scrolls: pre.scrollHeight > pre.clientHeight + 1, bar: r2(bar),
    strip: { left: r2(pb.right - edge - bar), right: r2(pb.right - edge), top: r2(pb.top), bottom: r2(pb.bottom) },
    cut: spans.some((s) => shown(s) && s.scrollWidth - s.clientWidth > 1),
    buttons, copy: copy && shown(copy) ? rect(copy) : null };
}
const has = (x, words) => !!x && Array.isArray(x.buttons) && x.buttons.some((b) => b.text === words);
const reaches = (x, words) => !!x && Array.isArray(x.buttons) && x.buttons.some((b) => b.text === words && b.hit);
const sameLines = (a, b) => !!a && !!b && JSON.stringify(a.lines) === JSON.stringify(b.lines);

/* Marks which Show less of box `key` to press, preferring the one under the box, and scrolls it into view; false when
   there is none. */
function pickLess(key) {
  const out = document.querySelector(`#log .tool[data-ofb="${key}"] .tool-out`);
  if (!out) return false;
  for (const b of out.querySelectorAll('[data-ofb-less]')) delete b.dataset.ofbLess;
  const all = [...out.querySelectorAll('button')].filter((b) => !b.hidden && b.getClientRects().length && getComputedStyle(b).display !== 'none' && b.textContent.trim() === 'Show less');
  const b = all.find((x) => x.closest('.out-foot')) || all[0];
  if (!b) return false;
  b.dataset.ofbLess = '';
  b.scrollIntoView({ block: 'center' });
  return true;
}

/* `seq 1 400` on page `f` (`tag` names it): folded, shown on a press of its count, folded back on Show less; on the
   Codex page (`codex`) Copy output clear of the box's scroll bar, and a picture of it. */
async function seqFolds(t, f, tag, codex) {
  const { check, shot, until } = t;
  const read = () => f.evaluate(readBox, 'seq').catch(() => null);
  const opened = await until(() => f.evaluate(markRow, [SEQ, 'seq']).catch(() => null), 20000, 200);
  if (!check(!!opened, `${tag}: the row of "${SEQ}" is drawn and open`, await read())) return;
  const count = codex ? '395 more lines' : '392 more lines';
  const head = codex ? 5 : 8;
  const before = await until(async () => { const x = await read(); return x && x.pre && x.count === head && has(x, count) ? x : null; }, 15000, 200) || await read();
  if (!check(!!before && before.count === head && has(before, count), `${tag}: "${SEQ}" shows ${head} lines and "${count}"`, before)) return;
  await f.evaluate(() => { const r = document.querySelector('#log .tool[data-ofb="seq"]'); r.scrollIntoView({ block: 'start' }); });
  await f.click('#log .tool[data-ofb="seq"] .tool-out button.out-more:not([hidden]) >> nth=0', { timeout: 8000 }).catch(() => {});
  const whole = await until(async () => { const x = await read(); return x && x.count > head && has(x, SHOW_LESS) ? x : null; }, 8000, 100) || await read();
  if (!check(!!whole && whole.count > head && has(whole, SHOW_LESS), `${tag}: a press of "${count}" shows more of the output with Show less`, whole)) return;
  await f.evaluate(pickLess, 'seq');
  const inSight = await until(async () => { const x = await read(); return reaches(x, SHOW_LESS) ? x : null; }, 5000, 100) || await read();
  check(reaches(inSight, SHOW_LESS), `${tag}: Show less is in view and the pointer can reach it`, inSight);
  if (codex) {
    await f.hover('#log .tool[data-ofb="seq"] .tool-out pre', { timeout: 5000 }).catch(() => {});
    const over = await until(async () => { const x = await read(); return x && x.copy ? x : null; }, 5000, 100) || await read();
    check(!!over && over.scrolls && over.bar > 0, `${tag}: the whole output scrolls in its box, which has a scroll bar of its own`, over && { scrolls: over.scrolls, bar: over.bar, h: over.h });
    const c = over && over.copy;
    const s = over && over.strip;
    check(!!c && !!s && (c.right <= s.left || c.bottom <= s.top || c.top >= s.bottom), `${tag}: Copy output, shown with the pointer over the box, is clear of the box's scroll bar`, { copy: c, bar: s });
    await shot('out-fold-back-01-codex-whole', { features: ['output-folds-back'], part: EDITOR,
      expect: 'A Codex conversation: the card "Shell seq 1 400" with its output box showing the numbers 1 on down and scrolling inside the box, a thin scroll bar at the box\'s right edge, and with the pointer over the box a copy icon at its top right just left of that bar, not drawn over it. Under the box "Show less" with an arrow pointing up at the left and "Open in editor" underlined at the right. Not: the copy icon over the scroll bar, no Show less under the box.' });
  }
  await f.evaluate(pickLess, 'seq');
  await f.click('#log .tool[data-ofb="seq"] [data-ofb-less]', { timeout: 8000 }).catch(() => {});
  const back = await until(async () => { const x = await read(); return x && sameLines(x, before) && has(x, count) && Math.abs(x.h - before.h) <= 1 ? x : null; }, 8000, 100) || await read();
  check(!!back && sameLines(back, before) && has(back, count) && Math.abs(back.h - before.h) <= 1 && !has(back, SHOW_LESS),
    `${tag}: Show less folds the box back to its ${head} lines and "${count}", as tall as it was`, { before: { lines: before.lines, h: before.h, buttons: before.buttons.map((b) => b.text) }, back });
}

/* `cat notes.txt` on page `f`: its wide line cut short with Show more, shown whole on a press, Show less bringing back
   the cut; a picture of it shown whole when `picture`. */
async function cutLine(t, f, tag, picture) {
  const { check, shot, until } = t;
  const read = () => f.evaluate(readBox, 'cat').catch(() => null);
  const opened = await until(() => f.evaluate(markRow, [CAT, 'cat']).catch(() => null), 20000, 200);
  if (!check(!!opened, `${tag}: the row of "${CAT}" is drawn and open`, await read())) return;
  await f.evaluate(() => { const r = document.querySelector('#log .tool[data-ofb="cat"]'); r.scrollIntoView({ block: 'start' }); });
  const before = await until(async () => { const x = await read(); return x && x.pre && x.count === 3 && x.cut && has(x, SHOW_MORE) ? x : null; }, 15000, 200) || await read();
  if (!check(!!before && before.count === 3 && before.cut && has(before, SHOW_MORE), `${tag}: "${CAT}" shows its three lines, the wide one cut short, and Show more`, before)) return;
  await f.click('#log .tool[data-ofb="cat"] .tool-out button.out-more:not([hidden]) >> nth=0', { timeout: 8000 }).catch(() => {});
  const whole = await until(async () => { const x = await read(); return x && !x.cut && x.h > before.h && has(x, SHOW_LESS) ? x : null; }, 8000, 100) || await read();
  if (!check(!!whole && !whole.cut && whole.h > before.h && has(whole, SHOW_LESS), `${tag}: a press of Show more shows the wide line whole, with Show less under the box`, whole)) return;
  await f.evaluate(pickLess, 'cat');
  const inSight = await until(async () => { const x = await read(); return reaches(x, SHOW_LESS) ? x : null; }, 5000, 100) || await read();
  check(reaches(inSight, SHOW_LESS), `${tag}: that Show less is in sight and the pointer reaches it`, inSight);
  if (picture) {
    await pointerAway(t.page, f, until);
    await shot('out-fold-back-02-opencode-cut', { features: ['output-folds-back'], part: EDITOR,
      expect: 'An OpenCode conversation: the box of "cat notes.txt" shows "alpha", then a long line "wide:0123456789…" wrapping onto several rows, then "omega"; under the box "Show less" with an arrow pointing up and "Open in editor" underlined at the right. Not: nothing under the box, or the long line still cut off with "…".' });
  }
  await f.click('#log .tool[data-ofb="cat"] [data-ofb-less]', { timeout: 8000 }).catch(() => {});
  const back = await until(async () => { const x = await read(); return x && x.cut && has(x, SHOW_MORE) && Math.abs(x.h - before.h) <= 1 ? x : null; }, 8000, 100) || await read();
  check(!!back && back.cut && has(back, SHOW_MORE) && Math.abs(back.h - before.h) <= 1 && !has(back, SHOW_LESS),
    `${tag}: Show less brings back the cut line and Show more, the box as tall as it was`, { before: before && before.h, back });
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, until } = t;
  // OFB1. A Claude Code page.
  const c = await common.open(t, 'out-fold-back');
  if (c) {
    try {
      if (check(await postKept(t, c.f, 'claude'), 'Claude Code: the page keeps the turn posted to it')) {
        await seqFolds(t, c.f, 'Claude Code', false);
        await cutLine(t, c.f, 'Claude Code');
      }
    } finally {
      await c.close();
    }
  }
  // OFB2. An OpenCode page.
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  const was = await activeId();
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => { const x = await activeId(); return x && x !== was ? x : null; }, 30000);
  const oc = id && await frameWith(page, '#input', 30000, id);
  if (check(!!oc, 'a new OpenCode conversation opens in a tab', { id })) {
    try {
      check(await oc.evaluate(() => document.body.dataset.agent) === 'OpenCode', 'the page is an OpenCode page');
      if (check(await postKept(t, oc, 'opencode'), 'OpenCode: the page keeps the turn posted to it')) {
        await seqFolds(t, oc, 'OpenCode', false);
        await cutLine(t, oc, 'OpenCode', true);
      }
    } finally {
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
    }
  }
  // OFB3. A Codex page.
  try {
    const opened = await cx.codexPage(t);
    if (check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab') && check(await postKept(t, opened.chat, 'codex'), 'Codex: the page keeps the turn posted to it')) {
      await seqFolds(t, opened.chat, 'Codex', true);
      await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    }
  } finally {
    await cx.dropStandIn(call);
  }
}

module.exports = { run, viewOf, readBox };
