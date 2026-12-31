// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity's part of the session list's Account & usage section (chat/src/antigravity/usage.js), for
 * test/vscode/chat/run.js on the stand-in agy (lib/agy.js), whose `usage --json` reports the limits written to a file
 * of this run (FAKE_AGY_USAGE=@<file>, test/fake-agy.js). The limits and their names are made up.
 *
 *   AU1  two groups with three limits: an Antigravity block with a bar for each, named after its group, filled to the
 *        share left with its percentage and when it resets; the one with 15% left amber, the others in the ordinary
 *        colour; no label cut off or over another; in a dark theme, then a light one
 *   AU2  a turn whose end leaves less of the weekly limit: the bar comes to the share agy reports after it
 *   AU3  the channel on agy 1.5.21, which has no usage command: the Antigravity block goes, and no notification says
 *        anything of it
 * The channel, the theme, the section and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const agy = require('./agy');
const SL = require('./session-list');

const SIDEBAR = '#workbench\\.parts\\.sidebar';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const WORKBENCH = { light: 'vs', dark: 'vs-dark' };
const TOAST = '.notifications-toasts .notification-toast';
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

/* The limits the stand-in reports, `weekly` the share left of the Gemini weekly one. */
function limits(weekly, at) {
  return [
    { name: 'Gemini Models', description: 'Models within this group: Gemini Pro, Gemini Flash', buckets: [
      { id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: weekly, reset_time: iso(at + 5 * 86400e3) },
      { id: 'gemini-five-hour', name: 'Five-Hour Limit Remaining', window: 'five_hour', remaining_fraction: 0.15, reset_time: iso(at + 130 * 60e3) }] },
    { name: 'Claude and GPT Models', description: 'Models within this group: Claude Sonnet, GPT Large', buckets: [
      { id: 'partner-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 1, reset_time: iso(at + 5 * 86400e3) }] },
  ];
}

/* In the session list's page: the blocks of Account & usage and what the Antigravity one shows. */
function accountState() {
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const sec = document.querySelector('.sl-section[data-key="account"]');
  if (!sec) return null;
  const blocks = [...sec.querySelectorAll('.sl-acct')];
  const name = (b) => flat((b.querySelector('.sl-acct-name') || {}).textContent);
  const ag = blocks.find((b) => name(b) === 'Antigravity');
  const box = ag ? ag.getBoundingClientRect() : null;
  const bars = ag ? [...ag.querySelectorAll(':scope > .sl-bar')] : [];
  const rects = bars.map((u) => u.getBoundingClientRect());
  return {
    open: sec.classList.contains('sl-open'), dark: document.body.classList.contains('vscode-dark'), names: blocks.map(name),
    ag: ag ? {
      shown: shown(ag), rows: ag.querySelectorAll(':scope > .sl-kv').length, links: ag.querySelectorAll('.sl-acct-head .sl-link').length,
      bars: bars.map((u) => {
        const k = u.querySelector('.sl-kv-k'), v = u.querySelector('.sl-kv-v'), fill = u.querySelector('.sl-fill');
        const kr = k ? k.getBoundingClientRect() : null, vr = v ? v.getBoundingClientRect() : null;
        return { label: flat(k && k.textContent), pct: flat(v && v.textContent), level: u.dataset.level || '', width: fill ? fill.style.width : '',
          reset: flat((u.querySelector('.sl-reset') || {}).textContent), tooltip: u.title || '', orange: !!fill && fill.classList.contains('sl-high'),
          fill: fill ? rgb(getComputedStyle(fill).backgroundColor) : [], bold: v ? Number(getComputedStyle(v).fontWeight) >= 600 : false,
          /* Each label and value inside the block, and not over each other. */
          inside: !!kr && !!vr && kr.left >= box.left - 1 && kr.right <= box.right + 1 && vr.right <= box.right + 1,
          apart: !!kr && !!vr && (kr.right <= vr.left + 1 || kr.bottom <= vr.top + 1) };
      }),
      /* The bars one under another, none over the next. */
      stacked: rects.slice(1).every((r, i) => r.top >= rects[i].bottom - 1),
    } : null,
  };
}

/* t: { page, call, check, shot, until, sleep, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const h = SL.create({ page, call, until, sleep });
  const was = await k.was();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const file = path.join(root, 'antigravity-usage-limits.json');
  const log = path.join(root, 'antigravity-usage.jsonl');
  fs.writeFileSync(file, JSON.stringify(limits(0.62, Date.now())));
  const channel = (args) => k.setting(agy.SETTING, [{ name: 'Stand-in agy', program: process.execPath, args: [agy.FAKE_AGY, ...args],
    env: { FAKE_AGY_FIRST: String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1), FAKE_AGY_LOG: log, FAKE_AGY_USAGE: `@${file}` } }]);
  const setTheme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    if (h.sl) await h.themed(which === 'light');
    await sleep(600);
  };
  const state = () => h.sl.evaluate(accountState).catch(() => null);
  const seen = (pred, ms = 20000) => until(async () => { const s = await state(); return s && pred(s) ? s : null; }, ms, 250);
  const toasts = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), TOAST).catch(() => []);
  const snap = (id) => t.ext('return api.test.snapshot(arg);', id).catch(() => null);
  /* Sends `words` in conversation `o` and waits for the turn they start to end with a reply. */
  const turnEnds = async (o, words) => {
    const before = ((await snap(o.id)) || {}).lastReplyAt || 0;
    await k.send(o.f, words);
    return until(async () => { const x = await snap(o.id); return x && x.activity === 'stopped' && x.lastReplyAt > before ? x : null; }, 30000, 300);
  };
  /* The page marks only a bar near or at its limit with its level (data-level); an ordinary one has none. */
  const WANT = ['Gemini Models · Weekly Limit Remaining 62% none', 'Gemini Models · Five-Hour Limit Remaining 15% high', 'Claude and GPT Models · Weekly Limit Remaining 100% none'];
  const said = (s) => (s && s.ag ? s.ag.bars.map((b) => `${b.label} ${b.pct} ${b.level || 'none'}`) : []);
  let opened = null;
  try {
    await setTheme('dark');
    await channel([]);
    opened = await k.open();
    if (!check(!!opened.f, 'a new Antigravity conversation opens on the stand-in agy', opened)) return;
    check(!!await turnEnds(opened, 'text before the usage'), 'its first turn ends');
    if (!check(!!await h.show(), 'the session list shows')) return;
    await h.expand('Account & usage');
    await h.away();

    // AU1. A bar for each limit, named after its group, filled to the share left; the low one amber.
    let s = await seen((x) => x.open && !!x.ag && x.ag.bars.length === 3);
    check(!!s && JSON.stringify(said(s)) === JSON.stringify(WANT),
      'Account & usage has an Antigravity block with a bar for each of the three limits, named after its group, with the share left and graded by it', s);
    const bars = s && s.ag ? s.ag.bars : [];
    check(bars.length === 3 && bars.map((b) => b.width).join() === '62%,15%,100%' && !bars.some((b) => b.orange),
      'each bar is filled to the share left, and none is turned orange for being full', bars);
    check(bars.length === 3 && /^resets \d{1,2}\/\d{1,2} \d{2}:\d{2}$/.test(bars[0].reset) && /^resets 2h \d{1,2}m$/.test(bars[1].reset) && /^resets \d{1,2}\/\d{1,2} \d{2}:\d{2}$/.test(bars[2].reset),
      'each bar says when it resets: the weekly ones on a day, the five-hour one in about 2h 10m', bars.map((b) => b.reset));
    check(bars.length === 3 && bars[1].bold && (!s.dark || bars[1].fill.join() === '229,165,75') && !bars[0].bold && !bars[2].bold,
      'the limit with 15% left is drawn in the warning colour, its share in bold; the others in the ordinary colour', bars);
    check(bars.length === 3 && bars[0].tooltip === 'Gemini Models\nModels within this group: Gemini Pro, Gemini Flash\nWindow: weekly',
      "a bar's hover names its group, the group's models and the limit's window", bars[0] && bars[0].tooltip);
    check(!!s && s.ag.rows === 0 && s.ag.links === 0 && s.ag.stacked && bars.every((b) => b.inside && b.apart),
      'no rows or links, and every label and share inside the block, apart, with the bars one under another', s && s.ag);
    const at = s ? s.names.indexOf('Antigravity') : -1;
    check(at >= 0 && !s.names.slice(0, at).includes('OpenCode') && !s.names.slice(at + 1).some((n) => n === 'Claude Code' || n === 'Codex'),
      'the Antigravity block comes in the agents\' order, after Claude Code and Codex and before OpenCode', s && s.names);
    await shot('antigravity-usage-01-dark', { part: SIDEBAR, features: ['antigravity-usage'],
      expect: 'The Conversations side bar in a dark theme with ACCOUNT & USAGE open: among its blocks an Antigravity block, headed by the Antigravity icon and its name, with three bars: "Gemini Models · Weekly Limit Remaining" at 62%, "Gemini Models · Five-Hour Limit Remaining" at 15% with the 15% in bold amber and a short amber fill, and "Claude and GPT Models · Weekly Limit Remaining" at 100% with a full blue fill; under each bar when it resets, at the right. A name too long for the line wraps onto a second line within the block, with its share under it at the right. Not: a name cut off at the edge of the side bar, a share over its name, an orange full bar.' });
    await setTheme('light');
    s = await seen((x) => x.open && !!x.ag && x.ag.bars.length === 3 && !x.dark);
    check(!!s && JSON.stringify(said(s)) === JSON.stringify(WANT), 'in a light theme the same three bars', s);
    await h.away();
    await shot('antigravity-usage-02-light', { part: SIDEBAR, features: ['antigravity-usage'],
      expect: 'The same Antigravity block of ACCOUNT & USAGE in a light theme: the three bars with their names, 62%, 15% in bold dark amber with a short amber fill, and 100%, each with when it resets under it, the words dark on light, a long name wrapped within the block. Not: a name cut off at the edge of the side bar, a share over its name.' });

    // AU2. A turn that uses quota: the bar follows what agy reports after it.
    fs.writeFileSync(file, JSON.stringify(limits(0.4, Date.now())));
    check(!!await turnEnds(opened, 'text that uses quota'), 'a second turn ends');
    s = await seen((x) => !!x.ag && x.ag.bars.length === 3 && x.ag.bars[0].pct === '40%', 30000);
    check(!!s && s.ag.bars[0].width === '40%' && s.ag.bars[0].level === '', 'after the turn, the weekly bar comes to the 40% agy now reports, without a reload', s && s.ag);

    // AU3. agy 1.5.21 has no usage command: the block goes, and nothing is said of it.
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await channel(['--fake-version=1.5.21']);
    s = await seen((x) => x.open && !x.names.includes('Antigravity'), 30000);
    check(!!s, 'with the channel on agy 1.5.21, which has no usage command, Account & usage has no Antigravity block', s || await state());
    check(!(await toasts()).some((x) => /usage|quota/i.test(x)), 'and no notification says anything about it', await toasts());
  } finally {
    if (opened && opened.id) await k.close(opened.id);
    await h.collapse('Account & usage').catch(() => {});
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, accountState, limits };
