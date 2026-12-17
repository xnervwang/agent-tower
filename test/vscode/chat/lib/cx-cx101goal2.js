// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's goal bar and its Goal achieved line, for test/vscode/chat/run.js, against the stand-in
 * app-server (test/fake-codex-app-server.js, with test/fake-codex/goals.js answering for goals) as the first Codex
 * channel, in an editor tab:
 *   the goal bar        with Work locally under it, the rail over the message box as on Codex's page: 5px in from
 *                       the box's sides (x 21 on a 541px page whose box starts at 16), its target icon 16px and its
 *                       words 38px in from the box's left (x 32 and 54 there), its top corners round at 16px, its
 *                       edges and Work locally's clear, Work locally running on under the box's corners with the box
 *                       drawn over it
 *   Goal achieved       once the model marks the goal complete: in the colour of descriptions, after a rule in the
 *                       foreground colour at 8% opacity; on a 262px page, where the reply's row has no room for it
 *                       after its buttons, on a line of its own under them from the row's start, whole; on a 541px page
 *                       on the buttons' line, 10px after them
 *   a new goal          set after it, the line is gone from the reply it was under
 * The channel setting goes back as it was, and the tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const GOALS = path.join(ROOT, 'test', 'fake-codex', 'goals.js');
const EDITOR = '#workbench\\.parts\\.editor';
const QUIET = 'agentTower.notifications.waiting';
/* The time Codex counted for the goal in the scan this was read against, less the second the stand-in counts for the
   turn that achieves it, so that the line is as long as there: "Goal achieved in 23m 25s". */
const USED = 23 * 60 + 24;

/* The page `w` pixels wide (0 for its own width), once laid out again. */
async function widen(w) {
  const html = document.documentElement;
  html.style.width = w ? `${w}px` : '';
  html.style.overflowX = w ? 'hidden' : '';
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return innerWidth;
}

/* In the page: the goal bar, Work locally under it and the message box, where each is and the colours of their edges. */
function readRail() {
  const g = document.querySelector('.goal-bar:not([hidden])'), box = document.getElementById('composer');
  if (!g || !box) return null;
  const w = g.nextElementSibling && g.nextElementSibling.classList.contains('cx-where') ? g.nextElementSibling : null;
  const r = (e) => e.getBoundingClientRect();
  const n = (v) => Math.round(v * 10) / 10;
  /* Each of the top, right and left edges as drawn: its colour, or 'none' where it has no width. */
  const edges = (e) => { const s = getComputedStyle(e); return [['Top', s.borderTopWidth, s.borderTopColor], ['Right', s.borderRightWidth, s.borderRightColor], ['Left', s.borderLeftWidth, s.borderLeftColor]].map(([, w, c]) => (parseFloat(w) > 0 ? c : 'none')); };
  const G = r(g), B = r(box), W = w ? r(w) : null;
  const icon = r(g.querySelector('.goal-icon')), label = r(g.querySelector('.goal-label'));
  /* The element at a point inside the box's top left corner, where Work locally runs on under it: the box should be
     on top there. */
  const hit = W ? document.elementFromPoint(B.left + 6, B.top + 6) : null;
  return {
    page: innerWidth, box: [n(B.left), n(B.right), n(B.top)], bar: [n(G.left), n(G.right), n(G.height)], where: W && [n(W.left), n(W.right), n(W.bottom)],
    barIn: [n(G.left - B.left), n(B.right - G.right)], whereIn: W && [n(W.left - B.left), n(B.right - W.right)], under: W && n(W.bottom - B.top),
    target: n(icon.left), words: n(label.left), targetIn: n(icon.left - B.left), wordsIn: n(label.left - B.left),
    barEdges: edges(g), whereEdges: w ? edges(w) : [], radius: getComputedStyle(g).borderTopLeftRadius,
    boxOnTop: !!hit && !!hit.closest && !!hit.closest('#composer'), hit: hit ? (hit.id || hit.className || hit.tagName) : '',
  };
}
const clear = (c) => c === 'none' || /^rgba\(\d+, \d+, \d+, 0\)$/.test(String(c)) || c === 'transparent';
const near = (a, b, d = 0.6) => typeof a === 'number' && Math.abs(a - b) <= d;

/* In the page: the Goal achieved line under the reply, the row it is in and that row's buttons, and the colours it should
   have as the page resolves them. */
function readAchieved() {
  const line = document.querySelector('#log .goal-achieved');
  if (!line) return { there: false };
  const row = line.parentElement, rule = line.querySelector('.goal-achieved-rule');
  const buttons = [...row.children].filter((e) => e !== line && e.getClientRects().length && e.getBoundingClientRect().width > 0);
  const last = buttons.length ? buttons[buttons.length - 1].getBoundingClientRect() : null;
  const L = line.getBoundingClientRect(), R = row.getBoundingClientRect();
  const probe = (prop, v) => { const p = document.createElement('span'); p.style[prop] = v; document.body.appendChild(p); const c = getComputedStyle(p)[prop]; p.remove(); return c; };
  const n = (v) => Math.round(v * 10) / 10;
  return {
    there: true, page: innerWidth, text: line.textContent.trim(), row: row.className,
    left: n(L.left), right: n(L.right), top: n(L.top), mid: n(L.top + L.height / 2), rowLeft: n(R.left), rowRight: n(R.right),
    lastRight: last ? n(last.right) : null, lastBottom: last ? n(last.bottom) : null, lastMid: last ? n(last.top + last.height / 2) : null,
    cut: line.scrollWidth > line.clientWidth + 1 || L.right > R.right + 0.5,
    colour: getComputedStyle(line).color, grey: probe('color', 'var(--vscode-descriptionForeground)'),
    rule: rule ? getComputedStyle(rule).borderLeftColor : '', ruleWant: probe('color', 'color-mix(in oklab, var(--vscode-foreground) 8%, transparent)'),
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-cx101goal2-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const goals = path.join(dir, 'goals.json');
  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Goal rail stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: GOALS, FAKE_CODEX_GOALS: goals } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    await sleep(1500);
    const frame = () => until(async () => {
      const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!f) return null;
      return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
    }, 30000);
    let chat = await frame();
    if (!check(!!chat, 'a Codex page opens through the stand-in channel for the goal rail')) return;
    if ((await chat.evaluate(() => innerWidth).catch(() => 0)) < 541) {
      await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
      chat = (await frame()) || chat;
    }
    if (!check(((await chat.evaluate(() => innerWidth).catch(() => 0)) >= 541), 'the Codex page is at least 541 pixels wide')) return;

    /* ── the goal bar over Work locally ── */
    await chat.fill('#input', '/goal Keep the monthly totals right');
    await chat.press('#input', 'Enter');
    await sleep(1500);
    const set = await until(async () => {
      const f = await frame();
      return f && (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('.goal-bar:not([hidden])')).catch(() => false)) ? f : null;
    }, 40000);
    if (!check(!!set, 'the goal set with /goal is drawn over the message box')) return;
    chat = set;
    await chat.evaluate(widen, 541);
    const rail = await chat.evaluate(readRail);
    console.log(`  note  541px: box ${JSON.stringify(rail && rail.box)}, bar ${JSON.stringify(rail && rail.bar)}, target x ${rail && rail.target}, words x ${rail && rail.words}`);
    check(!!rail && near(rail.barIn[0], 5) && near(rail.barIn[1], 5) && !!rail.whereIn && near(rail.whereIn[0], 5) && near(rail.whereIn[1], 5),
      'the goal bar and Work locally under it stand 5px in from the message box\'s sides, as Codex\'s rail over its box', rail);
    check(!!rail && near(rail.targetIn, 16) && near(rail.wordsIn, 38),
      'the target is 16px and the words 38px in from the box\'s left, as on Codex\'s page (x 32 and 54 there, its box at 16)', rail);
    check(!!rail && rail.barEdges.every(clear) && rail.whereEdges.length === 3 && rail.whereEdges.every(clear) && rail.radius === '16px',
      'the bar\'s and Work locally\'s edges are clear and the bar\'s top corners round at 16px, as Codex\'s rail', rail);
    check(!!rail && near(rail.under, 13) && rail.boxOnTop,
      'Work locally runs on 13px under the message box\'s top (the box\'s 12px corners and the 1px it joins the box\'s edge by), and the box is drawn over it', rail);

    /* ── Goal achieved ── */
    /* The goal's time as Codex would have counted it by the start of the turn that achieves it, written into the
       stand-in's goals file by this step rather than by the stand-in. */
    try {
      const all = JSON.parse(fs.readFileSync(goals, 'utf8'));
      for (const k of Object.keys(all)) all[k] = { ...all[k], timeUsedSeconds: USED };
      fs.writeFileSync(goals, JSON.stringify(all));
    } catch (e) { check(false, 'the stand-in\'s goal is given the time Codex counted', String(e && e.message)); }
    await chat.fill('#input', 'goal chain 0');
    await chat.press('#input', 'Enter');
    const got = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' && document.querySelector('#log .goal-achieved') ? true : null)).catch(() => null), 30000);
    if (!check(!!got, 'once the model marks the goal complete, Goal achieved shows under the reply')) return;
    const at = {};
    for (const w of [262, 541]) {
      await chat.evaluate(widen, w);
      at[w] = await chat.evaluate(readAchieved);
      console.log(`  note  ${w}px: ${JSON.stringify(at[w])}`);
    }
    const a = at[541];
    check(a.there && a.text === 'Goal achieved in 23m 25s' && a.colour === a.grey && a.rule === a.ruleWant,
      'Goal achieved is in the colour of descriptions, after a rule in the foreground colour at 8% opacity, as Codex\'s row draws it', a);
    check(a.there && near(a.mid, a.lastMid, 3) && near(a.left - a.lastRight, 10) && !a.cut,
      '541px: it is on the buttons\' line, 10px after them, whole', a);
    const n = at[262];
    check(n.there && n.top >= n.lastBottom - 0.5 && near(n.left, n.rowLeft) && !n.cut,
      '262px: where the row has no room for it after the buttons, it is on a line of its own under them, from the row\'s start, whole, as on Codex\'s page', n);
    await chat.evaluate(widen, 262);
    await page.mouse.move(2, 450);
    await shot('cxg2-1-achieved-262', { features: ['codex goal rail'], part: EDITOR,
      expect: 'A Codex conversation tab whose page is 262px wide at its left. Under the last reply, "Step 0 of the goal.", is its row of small grey buttons (copy, bookmark, …, branch), and under that row, on a line of its own starting where the row starts, a faint thin rule, a check in a ring and "Goal achieved in 23m 25s" in grey, whole, not cut off at the right.' });

    /* ── a new goal takes it away ── */
    /* The achieved goal is cleared first, as Codex's panel does, so the new goal does not replace one. */
    const cleared = await until(() => { try { return Object.keys(JSON.parse(fs.readFileSync(goals, 'utf8'))).length === 0 ? true : null; } catch (_) { return null; } }, 15000);
    check(!!cleared, 'the goal achieved is cleared in Codex', cleared);
    await chat.evaluate(widen, 541);
    await chat.fill('#input', '/goal Tidy the categories');
    await chat.press('#input', 'Enter');
    const gone = await until(() => chat.evaluate(() => (document.querySelector('.goal-bar:not([hidden])') && !document.querySelector('#log .goal-achieved')
      ? document.querySelector('.goal-bar .goal-label').textContent : null)).catch(() => null), 20000);
    check(gone === 'Pursuing goal', 'once a new goal is set, Goal achieved is gone from the reply it was under, as Codex\'s panel drops it',
      gone || await chat.evaluate(() => ({ bar: !!document.querySelector('.goal-bar:not([hidden])'), line: !!document.querySelector('#log .goal-achieved') })).catch(() => null));
    await page.mouse.move(2, 450);
    await shot('cxg2-2-goal-rail-541', { features: ['codex goal rail'], part: EDITOR,
      expect: 'A Codex conversation tab whose page is 541px wide at its left. Over the message box, a panel of two rows a little narrower than the box (5px in at each side) with no visible edge, only its fill, its top corners round: "Pursuing goal Tidy the categories" with a target icon before it and three small icons at its right, and under it "Work locally" with its icon; the panel meets the box with no notch at the box\'s top corners. The reply above no longer has "Goal achieved" under it.' });
    await chat.evaluate(widen, 0);
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

module.exports = { run, readRail, readAchieved };
