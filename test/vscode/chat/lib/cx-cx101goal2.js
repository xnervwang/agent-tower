// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's goal bar and its Goal achieved line, for test/vscode/chat/run.js, against the stand-in
 * app-server (test/fake-codex-app-server.js, with test/fake-codex/goals.js answering for goals) as the first Codex
 * channel, in an editor tab:
 *   the goal bar        with Work locally under it, the rail over the message box as on Codex's page: the bar and
 *                       Work locally as far in from the box's left side as from its right and sharing their sides,
 *                       the target icon ending before the goal's words and level with them, the words whole, Work
 *                       locally running on under the box's round top corners so that no notch shows there, the box
 *                       drawn over it
 *   Goal achieved       once the model marks the goal complete: its words in a colour that reads on the page; on a
 *                       262px and a 541px page alike on a line of its own under the reply's row, from the row's
 *                       start, whole and with no rule before it, since the reply's time line takes the row after its
 *                       buttons
 *   a new goal          set after it, the line is gone from the reply it was under
 * The channel setting goes back as it was, and the tab closes by the id it is named by (lib/own-tabs.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');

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
  const labelEl = g.querySelector('.goal-label');
  const icon = r(g.querySelector('.goal-icon')), label = r(labelEl);
  /* What a point inside the box's top left corner, where Work locally runs on under it, shows: the box. */
  const hit = W ? document.elementFromPoint(B.left + 6, B.top + 6) : null;
  return {
    page: innerWidth, box: [n(B.left), n(B.right), n(B.top)], bar: [n(G.left), n(G.right), n(G.height)], where: W && [n(W.left), n(W.right), n(W.bottom)],
    barIn: [n(G.left - B.left), n(B.right - G.right)], whereIn: W && [n(W.left - B.left), n(B.right - W.right)], under: W && n(W.bottom - B.top),
    target: n(icon.left), words: n(label.left), targetIn: n(icon.left - B.left), wordsIn: n(label.left - B.left),
    targetBefore: icon.right <= label.left + 0.5, targetOff: n(Math.abs(icon.top + icon.height / 2 - (label.top + label.height / 2))),
    wordsCut: labelEl.scrollWidth > labelEl.clientWidth + 1 && getComputedStyle(labelEl).textOverflow !== 'ellipsis',
    corner: Math.max(parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0, parseFloat(getComputedStyle(box).borderTopRightRadius) || 0),
    px: 1 / window.devicePixelRatio,
    barEdges: edges(g), whereEdges: w ? edges(w) : [], radius: getComputedStyle(g).borderTopLeftRadius,
    boxOnTop: !!hit && !!hit.closest && !!hit.closest('#composer'), hit: hit ? (hit.id || hit.className || hit.tagName) : '',
  };
}
const near = (a, b, d = 0.6) => typeof a === 'number' && Math.abs(a - b) <= d;
/* A computed colour's red, green, blue and alpha, whether it is written rgb() or color(srgb ...). */
function channels(c) {
  const s = String(c || '');
  let m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  m = /color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([-\d.e]+))?\)/.exec(s);
  return m ? [...[m[1], m[2], m[3]].map((x) => Number(x) * 255), m[4] === undefined ? 1 : Number(m[4])] : null;
}
/* Whether colour `a`, laid over colour `b` with `a`'s alpha, shows on `b`: some channel more than 1 apart on the 0-255
   scale. */
function standsOut(a, b) {
  const x = channels(a), y = channels(b);
  return !!x && !!y && [0, 1, 2].some((i) => Math.abs(x[3] * x[i] + (1 - x[3]) * y[i] - y[i]) > 1);
}

/* In the page: the Goal achieved line under the reply, the row of buttons it sits in, the line's colours, whether its
   rule is drawn, and the background its words and rule are drawn on (the first visible fill of the line or of an
   element it is in). */
function readAchieved() {
  const line = document.querySelector('#log .goal-achieved');
  if (!line) return { there: false };
  const row = line.parentElement, rule = line.querySelector('.goal-achieved-rule');
  const buttons = [...row.children].filter((e) => e !== line && e.getClientRects().length && e.getBoundingClientRect().width > 0);
  const last = buttons.length ? buttons[buttons.length - 1].getBoundingClientRect() : null;
  const L = line.getBoundingClientRect(), R = row.getBoundingClientRect();
  const probe = (prop, v) => { const p = document.createElement('span'); p.style[prop] = v; document.body.appendChild(p); const c = getComputedStyle(p)[prop]; p.remove(); return c; };
  const n = (v) => Math.round(v * 10) / 10;
  /* A colour in any of the ways the page writes one (rgb(), color(srgb ...), oklab()) as rgba(), as a canvas paints it;
     '' where the canvas does not take it. */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const ink = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    ink.clearRect(0, 0, 1, 1);
    ink.fillStyle = '#010203';
    ink.fillStyle = c;
    if (ink.fillStyle === '#010203' && !/^#010203$/i.test(String(c))) return '';
    ink.fillRect(0, 0, 1, 1);
    const d = ink.getImageData(0, 0, 1, 1).data;
    return `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${Math.round(d[3] / 255 * 1000) / 1000})`;
  };
  return {
    there: true, page: innerWidth, text: line.textContent.trim(), row: row.className,
    left: n(L.left), right: n(L.right), top: n(L.top), mid: n(L.top + L.height / 2), rowLeft: n(R.left), rowRight: n(R.right),
    lastRight: last ? n(last.right) : null, lastBottom: last ? n(last.bottom) : null, lastMid: last ? n(last.top + last.height / 2) : null,
    cut: line.scrollWidth > line.clientWidth + 1 || L.right > R.right + 0.5,
    colour: getComputedStyle(line).color, grey: probe('color', 'var(--vscode-descriptionForeground)'),
    rule: rule ? getComputedStyle(rule).borderLeftColor : '', ruleWidth: rule ? parseFloat(getComputedStyle(rule).borderLeftWidth) || 0 : 0,
    ruleShown: !!rule && rule.getClientRects().length > 0 && rule.getBoundingClientRect().height > 0,
    colourRgb: rgba(getComputedStyle(line).color), ruleRgb: rule ? rgba(getComputedStyle(rule).borderLeftColor) : '',
    ground: rgba((() => {
      for (let e = line; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        if (!/^rgba\(\d+, \d+, \d+, 0\)$|^transparent$/.test(c)) return c;
      }
      return probe('color', 'var(--vscode-editor-background)');
    })()),
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-cx101goal2-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const goals = path.join(dir, 'goals.json');
  /* The window's chat tabs as the step began: the one it opens is closed by its id, whatever a step before left open. */
  const had = await chatTabs(call);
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
    const d = Math.max(1, (rail && rail.px) || 1);
    check(!!rail && !!rail.whereIn && [...rail.barIn, ...rail.whereIn].every((x) => x >= 0) && near(rail.barIn[0], rail.barIn[1], d)
      && near(rail.whereIn[0], rail.barIn[0], d) && near(rail.whereIn[1], rail.barIn[1], d),
      'the goal bar and Work locally under it stand as far in from the message box\'s left side as from its right, and share their sides', rail);
    check(!!rail && rail.targetBefore && rail.targetOff <= d && !rail.wordsCut,
      'the goal\'s target ends before its words and is level with them, and the words are whole', rail);
    check(!!rail && rail.under >= rail.corner - 0.5 && rail.boxOnTop,
      'Work locally runs on under the message box\'s round top corners by at least their radius, so that no notch shows there, and the box is drawn over it', rail);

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
    check(a.there && a.text === 'Goal achieved in 23m 25s' && standsOut(a.colourRgb, a.ground) && !a.ruleShown,
      'Goal achieved stands out from the background it is drawn on, with no rule before it', a);
    for (const [w, x] of [[541, a], [262, at[262]]]) {
      check(x.there && x.top >= x.lastBottom - 0.5 && near(x.left, x.rowLeft) && !x.cut,
        `${w}px: Goal achieved is on a line of its own under the reply's row of buttons and time, from the row's start, whole`, x);
    }
    await chat.evaluate(widen, 262);
    await page.mouse.move(2, 450);
    await shot('cxg2-1-achieved-262', { features: ['codex goal rail'], part: EDITOR,
      expect: 'A Codex conversation tab whose page is 262px wide at its left. Under the last reply, "Step 0 of the goal.", is one line with its small grey buttons (copy, bookmark, …) at the left and the time and figures in small grey type after them, and under it, on a line of its own that starts where the buttons do, a check in a ring and "Goal achieved in 23m 25s" in grey, whole, not cut off at the right, with no rule before it.' });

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
      expect: 'A Codex conversation tab whose page is 541px wide at its left. Over the message box, a panel of two rows a little narrower than the box, as far in at the left as at the right, with no visible edge, only its fill, its top corners round: "Pursuing goal Tidy the categories" with a target icon before it and three small icons at its right, and under it "Work locally" with its icon; the panel meets the box with no notch at the box\'s top corners. The reply above no longer has "Goal achieved" under it.' });
    await chat.evaluate(widen, 0);
    /* Clear the new goal with its bar's Clear goal before the tab closes, so that a Codex conversation a later step
       starts does not come with it. */
    await chat.click('.goal-bar:not([hidden]) button[data-goal="clear"]', { timeout: 5000 }).catch(() => {});
    const left = await until(() => chat.evaluate(() => (document.querySelector('.goal-bar:not([hidden])') ? null : true)).catch(() => null), 10000);
    check(!!left, 'Clear goal on the goal bar leaves the conversation without a goal');
  } finally {
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), readRail, readAchieved };
