// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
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
 * narrowest, a middle and a wide width, in the dark theme: no two parts of a row overlap and none reaches past the row;
 * each kind of icon at the rows' end, the window or terminal icon, the pin, the bell, and the time or Needs input,
 * stands in one column down the rows that have it; each row shows its time whole, or Needs input; an icon at the end is
 * left out, whole, only when the title is at its shortest and there is no room for it, a place kept for a column
 * counting as taken; and at the narrowest the long title is cut short. The side bar's width and the list are as they
 * were at the end.
 */
const PART = '#workbench\\.parts\\.auxiliarybar';
const T = { alarm: 'Held, alarm and a question', window: 'Another window, unread, waiting', term: 'In a terminal, two processes',
  all: 'Pinned, unread, held, alarm, worktree and a question, with a long title the narrow list cuts short', bell: 'A reply not read', wait: 'Waits for an approval', plain: 'Nothing going on' };
const WIDTHS = [['narrow', 170], ['medium', 320], ['wide', 560]];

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
  const { page, call, check, shot, until, sleep } = t;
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
  const width0 = await widthNow();
  await call('return vscode.commands.executeCommand("agentTower.chat.showHistory");').catch(() => {});
  const hf = await inView('.hl-root:not([hidden])', 15000);
  if (!check(!!hf, 'Session History opens the history list over the side bar')) return;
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
  /* Each row of the list: its box, the box of each part on its line, of each kind of icon at its end, whether its time is
     whole and its title cut short, and the icons its end left out with the room it left free. */
  const measure = () => hf.evaluate(() => {
    const shown = (e) => { if (!e || !e.isConnected) return false; const g = getComputedStyle(e); const b = e.getBoundingClientRect();
      return g.display !== 'none' && g.visibility !== 'hidden' && b.width > 0 && b.height > 0 && !e.closest('.sl-hidden, [hidden]'); };
    const box = (e, name) => { const b = e.getBoundingClientRect(); return { name, l: b.left, r: b.right, t: b.top, b: b.bottom }; };
    return [...document.querySelectorAll('.hl-list .sl-row')].filter(shown).map((r) => {
      const line = r.querySelector('.sl-name').getBoundingClientRect();
      const on = (e) => { const b = e.getBoundingClientRect(); return b.top < line.bottom - 0.5 && b.bottom > line.top + 0.5; };
      const one = (sel, name) => { const e = r.querySelector(sel); return shown(e) && on(e) ? box(e, name) : null; };
      const marks = [...r.querySelectorAll('.sl-marks > *')].filter((m) => shown(m) && on(m)).map((m) => box(m, `mark "${m.textContent}"`));
      const ends = { away: one('.sl-away svg', 'window or terminal icon'), pin: one('.sl-pinned svg', 'pin'), mail: one('.sl-mail svg', 'bell'),
        time: one('.sl-time', 'time'), needs: one('.sl-needs', 'Needs input') };
      const parts = [one('.sl-logo', 'icon'), one('.sl-alarm', 'alarm clock'), one('.sl-title', 'title'), ...marks, one('.sl-procs', 'processes'),
        one('.hl-tag', 'label'), ends.away, ends.pin, ends.mail, ends.time, ends.needs].filter(Boolean);
      const title = r.querySelector('.sl-title'), text = r.querySelector('.sl-title-main') || title, time = r.querySelector('.sl-time');
      const meta = r.querySelector('.sl-meta');
      const takes = (c) => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 0 && on(c);
      const kept = [...meta.querySelectorAll(':scope > *, :scope > .sl-end > *')].filter(takes).map((c) => c.getBoundingClientRect());
      const procs = r.querySelector('.sl-procs');
      const before = Math.max(r.querySelector('.sl-name').getBoundingClientRect().right, shown(procs) ? procs.getBoundingClientRect().right : 0);
      const free = kept.length ? Math.min(...kept.map((b) => b.left)) - before - 6 : 0;
      const left = [...meta.children].filter((c) => shown(c) && !on(c)).map((c) => ({ name: c.className.split(' ')[0], width: c.getBoundingClientRect().width }));
      return { title: title.textContent, row: box(r, 'row'), parts, ends, timeWhole: shown(time) && on(time) ? time.scrollWidth <= time.clientWidth + 1 : null,
        titleCut: text.scrollWidth > text.clientWidth + 1, left, free, titleRoom: title.getBoundingClientRect().width - parseFloat(getComputedStyle(title).minWidth) };
    });
  });
  const faults = (rows, narrow) => {
    const out = [];
    for (const x of rows) {
      const ps = x.parts.slice().sort((a, b) => a.l - b.l);
      for (let i = 1; i < ps.length; i++) if (ps[i].l < ps[i - 1].r - 0.5) out.push(`${x.title}: ${ps[i - 1].name} and ${ps[i].name} overlap`);
      for (const p of ps) if (p.l < x.row.l - 0.5 || p.r > x.row.r + 0.5) out.push(`${x.title}: ${p.name} reaches past the row`);
      if (!(x.timeWhole === true || x.ends.needs)) out.push(`${x.title}: neither its whole time nor Needs input shows`);
      for (const l of x.left) {
        if (l.width + 4 <= x.free + 0.5) out.push(`${x.title}: its ${l.name} is left out though there is room for it`);
        else if (x.titleRoom > 1) out.push(`${x.title}: its ${l.name} is left out while its title could still give way`);
      }
    }
    for (const k of ['away', 'pin', 'mail', 'time', 'needs']) {
      const rs = rows.filter((x) => x.ends[k]).map((x) => Math.round(x.ends[k].r));
      if (rs.length > 1 && Math.max(...rs) - Math.min(...rs) > 1) out.push(`the ${rows.find((x) => x.ends[k]).ends[k].name} is not in one column: right edges ${[...new Set(rs)].join(', ')}`);
    }
    if (narrow) { const long = rows.find((x) => x.title === T.all); if (!long || !long.titleCut) out.push('at the narrowest the long title is not cut short'); }
    return out;
  };
  /* Each picture by its width, its name written out for the feature list (test/parts/77-ui-features.js). */
  const SHOTS = {
    narrow: (spec) => picture('history-row-layout-narrow-dark', spec),
    medium: (spec) => picture('history-row-layout-medium-dark', spec),
    wide: (spec) => picture('history-row-layout-wide-dark', spec),
  };
  try {
    for (const [name, want] of WIDTHS) {
      await widthTo(want);
      check(!!await hand(), `${name} side bar: the history list draws the rows handed to it`);
      await page.mouse.move(2, 450);
      await sleep(300);
      const rows = await measure();
      const bad = faults(rows, name === 'narrow');
      console.log(`  history layout ${name} ${await widthNow()}px: ${JSON.stringify(rows.map((x) => [x.title.slice(0, 22), ...['away', 'pin', 'mail', 'time', 'needs'].map((k) => (x.ends[k] ? Math.round(x.ends[k].r) : '-')), x.left.map((l) => l.name).join('+')]))}`);
      check(!bad.length, `${name} side bar: in the history list no part of a row overlaps another or reaches past the row, each kind of icon at the rows' end stands in one column, each row shows its time whole or Needs input, an icon is left out only with no room for it${name === 'narrow' ? ', and the long title is cut short' : ''}`, bad);
      await SHOTS[name]({ features: ['history list row layout'], expect: `The secondary side bar, ${name === 'narrow' ? 'at its narrowest' : name === 'medium' ? 'of a middle width' : 'wide'}, in a dark theme, with the history list open over its top and seven rows: ${T.alarm} (an alarm clock, a yellow 1, a terminal icon), ${T.window} (a hollow stripe, a window icon, a bell, Needs input), ${T.term} (a Running label, a feature-x badge, "· 2 processes", a terminal icon), the pinned row with the long title, ${T.bell} (a bell), ${T.wait} (a red dot, Needs input) and ${T.plain}. The window and terminal icons stand in one column, the pins, the bells and the times each in one; nothing overlaps and no icon is cut in half.` });
    }
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.hideHistory");').catch(() => {});
    if (width0) await widthTo(width0).catch(() => {});
  }
}

module.exports = { run, rowsOf, T };
