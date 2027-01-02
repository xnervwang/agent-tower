// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step history-row-layout of test/vscode/chat/run.js: the history list over the chat side bar's page
 * (chat/media/history-list.js), which draws its rows with the Conversations view's painter (src/page/session-row.js),
 * with rows that have several marks at once: one Agent Tower's background process holds with an alarm clock and a
 * question of its plan waiting on the user; one open in another window, with a reply not read, waiting for an approval;
 * one running in a terminal, in a worktree with two processes; one pinned, unread, held there, with an alarm clock, a
 * worktree and a question, whose title is long; one with a reply not read; one waiting for an approval; and a plain
 * one. The window's own conversations give none of those at once, so the step hands the page the rows as the host
 * gives them ('historyRows', in the shape of src/session-list.js rowView), again before each look. At the side bar's
 * narrowest, a middle and a wide width, in a dark and a light theme, judged as the Conversations view's rows are
 * (test/vscode/lib/row-layout.js): no two parts of a row overlap and none reaches past the row; a row that waits for
 * you shows Needs input, or at the narrowest its short form, and every other row its time whole; a badge, count, label
 * or icon is left out or cut only when there is no room for it, at every width, as these rows carry a label besides
 * Needs input that a middle width has no room for; a title is not cut short beside blank; each kind of icon at the rows' end stands in one column down the
 * rows whose end shows the same thing; and at the narrowest the long title is cut short. The side bar's width, the
 * theme and the list are as they were at the end, and the side bar shown or closed as the step found it
 * (lib/editor-room.js sideLeftAsFound).
 */
const RL = require('../../lib/row-layout');
const { sideLeftAsFound } = require('./editor-room');

const PART = '#workbench\\.parts\\.auxiliarybar';
const T = { alarm: 'Held, alarm and a question', window: 'Another window, unread, waiting', term: 'In a terminal, two processes',
  all: 'Pinned, unread, held, alarm, worktree and a question, with a long title the narrow list cuts short', bell: 'A reply not read', wait: 'Waits for an approval', plain: 'Nothing going on' };
const WIDTHS = [['narrow', 170], ['medium', 320], ['wide', 560]];
const THEMES = { dark: 'Default Dark Modern', light: 'Default Light Modern' };
const WORKBENCH = { dark: 'vs-dark', light: 'vs' };

/* The rows as the host would give them, each with what the row painter and the list read. */
function rowsOf() {
  const base = (id, title, o) => Object.assign({ key: JSON.stringify(['opencode', id]), s: 'opencode', id, title, time: '1m', detail: true, dot: '', stripe: '', badges: [],
    depth: 0, hover: title, here: false, elsewhere: false, away: '', runs: false, needs: false, alive: false, unread: false, pinned: false, archived: false,
    pinnable: true, archivable: true, ctx: { row: true } }, o);
  return [
    base('ses_layHeldAlarm01', T.alarm, { away: 'background', stripe: 'live', alive: true, alarm: true, deps: { user: 1, others: 0, waitedBy: 0 }, time: '1m' }),
    base('ses_layOtherWin002', T.window, { away: 'window', elsewhere: true, stripe: 'elsewhere', alive: true, unread: true, needs: true, wait: 'Needs approval', dot: 'red', time: '2m' }),
    base('ses_layTerminal003', T.term, { away: 'terminal', elsewhere: true, stripe: 'elsewhere', alive: true, runs: true, dot: 'green', worktree: 'feature-x', processes: 2, time: '3m' }),
    base('ses_layAllMarks004', T.all, { away: 'background', stripe: 'live', alive: true, pinned: true, pinnable: false, unread: true, alarm: true, worktree: 'feature-x',
      deps: { user: 1, others: 0, waitedBy: 0 }, time: '4m' }),
    base('ses_layBellOnly005', T.bell, { unread: true, time: '5m' }),
    base('ses_layWaitsOnly06', T.wait, { needs: true, wait: 'Needs approval', dot: 'red', time: '6m' }),
    base('ses_layPlainRow007', T.plain, { time: '7m' }),
  ];
}

async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const where = await ext('return api.test.sidebar();');
  if (!check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'the chat view, which the history list opens over, is in the secondary side bar', where)) return;
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: PART, ...opts }); };
  /* The frame of the side bar's page that has `selector`. */
  const inView = (selector, ms) => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  const widthNow = () => page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
  /* The side bar's width, dragged by its left edge until it is `want` pixels wide. */
  const widthTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate(() => {
        const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
      });
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 1) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    }
    return widthNow();
  };
  await call('return vscode.commands.executeCommand("agentTower.chat.showHistory");').catch(() => {});
  const hf = await inView('.hl-root:not([hidden])', 15000);
  if (!check(!!hf, 'Session History opens the history list over the side bar')) return;
  /* Read once the side bar is shown: one the step found closed has no width before. */
  const width0 = await widthNow();
  const titles = Object.values(T);
  /* The rows handed to the page as the host hands them, until it draws them all. */
  const hand = async () => {
    const list = { rows: rowsOf(), archived: [], archivedTotal: 0, sources: [{ id: 'opencode', label: 'OpenCode' }], logos: {}, stewards: {}, self: '', running: 1, waiting: 2, restricted: false };
    return until(async () => {
      await hf.evaluate((l) => window.postMessage({ type: 'historyRows', list: l }, '*'), list).catch(() => {});
      await sleep(200);
      const got = await hf.evaluate(() => [...document.querySelectorAll('.hl-list .sl-row .sl-title')].map((x) => x.textContent)).catch(() => []);
      return titles.every((x) => got.includes(x)) ? true : null;
    }, 10000, 300);
  };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;').catch(() => undefined);
  const setTheme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await until(() => hf.evaluate((light) => document.body.classList.contains('vscode-light') === light, which === 'light').catch(() => false), 10000);
    await sleep(600);
  };
  /* Each picture by its width and theme, its name written out for the feature list (test/parts/77-ui-features.js). */
  const SHOTS = {
    'narrow-dark': (spec) => picture('history-row-layout-narrow-dark', spec),
    'medium-dark': (spec) => picture('history-row-layout-medium-dark', spec),
    'wide-dark': (spec) => picture('history-row-layout-wide-dark', spec),
    'narrow-light': (spec) => picture('history-row-layout-narrow-light', spec),
    'medium-light': (spec) => picture('history-row-layout-medium-light', spec),
    'wide-light': (spec) => picture('history-row-layout-wide-light', spec),
  };
  try {
    for (const theme of ['dark', 'light']) {
      await setTheme(theme);
      for (const [name, want] of WIDTHS) {
        await widthTo(want);
        check(!!await hand(), `${theme}, ${name} side bar: the history list draws the rows handed to it`);
        await page.mouse.move(2, 450);
        await sleep(300);
        const narrow = name === 'narrow';
        const rows = await hf.evaluate(RL.rowsIn, '.hl-list .sl-row');
        const bad = RL.faultsOf(rows, { narrow, strict: false, longTitle: T.all });
        console.log(`  history layout ${theme} ${name} ${await widthNow()}px: ${RL.summary(rows, 22)}`);
        check(!bad.length, `${theme}, ${name} side bar: in the history list no part of a row overlaps another or reaches past the row; each row shows its time whole, or Needs input${narrow ? ' or its short form' : ''}; a badge, a count, a label or an icon is left out only when there is no room for it, and a title is cut short only with no blank beside it; each kind of icon at the rows' end stands in one column down the rows whose end shows the same thing${narrow ? '; and the long title is cut short' : ''}`, bad);
        /* A row that waits for you says so once: in the pill where its time goes, in the words of what it waits for,
           with no label of the same wait beside it. */
        const waits = await hf.evaluate(() => [...document.querySelectorAll('.hl-list .sl-row.sl-needs-input:not(.sl-current)')].map((r) => {
          const seen = (e) => !!e && !e.hidden && getComputedStyle(e).display !== 'none';
          return { title: r.querySelector('.sl-title').textContent, label: seen(r.querySelector('.hl-tag.hl-wait')) ? r.querySelector('.hl-tag').textContent : '',
            pill: (r.querySelector('.sl-needs') || {}).textContent || '' };
        })).catch(() => []);
        const wanted = Object.fromEntries(rowsOf().filter((r) => r.needs).map((r) => [r.title, r.wait]));
        check(waits.length === Object.keys(wanted).length && waits.every((w) => !w.label && w.pill === wanted[w.title]),
          `${theme}, ${name} side bar: each row that waits for you says what for once, in its pill (${Object.values(wanted).join(', ')}), with no label of the same wait beside it`, waits);
        await SHOTS[`${name}-${theme}`]({ features: ['history list row layout'], expect: `The secondary side bar, ${narrow ? 'at its narrowest' : name === 'medium' ? 'of a middle width' : 'wide'}, in a ${theme} theme, with the history list open over its top and seven rows: ${T.alarm} (an alarm clock, a yellow 1, a solid icon of a window with two gears), ${T.window} (a hollow stripe, a window icon, a bell, Needs approval in a pill where the time goes, and no red label), ${T.term} (a Running label, a feature-x badge, "· 2 processes", a terminal icon), the pinned row with the long title (the gears icon too), ${T.bell} (a bell), ${T.wait} (a red dot, Needs approval in a pill where the time goes) and ${T.plain}. The icons for where else a row is open stand in one column, the pins, the bells and the times each in one, those of a row that shows Needs approval farther left by its width; nothing overlaps and no icon or badge is cut in half${narrow ? '; the waiting rows show a short pill with a question mark where the time goes' : '; a row that has no room for its label or badge shows the rest whole, with its title taking the room'}; a title keeps at least its first few words while a badge or an icon at its end shows.` });
      }
    }
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.hideHistory");').catch(() => {});
    if (width0) await widthTo(width0).catch(() => {});
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), rowsOf, T };
