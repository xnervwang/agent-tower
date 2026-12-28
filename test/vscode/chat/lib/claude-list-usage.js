// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The usage meter in the Claude Code block of the session list's Account & usage section, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the turns of
 * helper/stand-in-turns/claude-list-usage.js and a claude.ai account on a Pro plan whose get_usage answer gives those
 * turns' windows and usage credits of $12.34 spent of $50.00 (helper/stand-in-profiles/claude-list-usage.js). The
 * program holds that answer until the test has seen the dialog waiting for it (CLAUDE_STAND_IN_HOLD):
 *   calm     the plan's windows below the program's warning threshold: the block has a bar for the 5-hour and the
 *            weekly limit in the ordinary colour, each with its reset time, and the folded section shows none of it
 *   near     the 5-hour window past the warning threshold: the folded section shows only that bar, in a Claude Code
 *            page's warning colour with its percentage in bold, under the Claude Code head and its View details
 *   full     the window at its limit: the bar in the error colour; with the section folded, View details opens the
 *            Account and usage dialog over the list at once. While the program's answer is pending, the dialog shows
 *            the meter's 5-hour and weekly windows and, at its foot, Loading usage data… after a spinning ring like
 *            the panel's dialogs have, open at the top, in Claude's orange (the deeper clay in a light theme). Once
 *            the answer comes, the dialog's bars are named as in the panel's new look, the one at its limit in the
 *            error colour, each with its reset time and the time left. They stand 16px apart as in the panel, with
 *            the usage credits row under them showing its percentage and "$12.34 / $50.00 spent". The section's head
 *            opens the whole section
 *   calm     back below the warning threshold, the folded section shows nothing
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SL = require('./session-list');
const palette = require('../../../../chat/test/ui/palette');

const TAG = '[turn:claude-list-usage]';
const SIDEBAR = '#workbench\\.parts\\.sidebar';

/* In the session list's page: what Account & usage shows in its Claude Code block and in its other blocks. */
function accountState() {
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  /* A colour as the page paints it, [r, g, b]: a computed oklch() stays oklch() in getComputedStyle. */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const sec = document.querySelector('.sl-section[data-key="account"]');
  if (!sec) return null;
  const blocks = [...sec.querySelectorAll('.sl-acct')];
  const name = (b) => flat((b.querySelector('.sl-acct-name') || {}).textContent);
  const claude = blocks.find((b) => /Claude/.test(name(b)));
  const bar = (u) => {
    const fill = u.querySelector('.sl-fill'), pct = u.querySelector('.sl-kv-v');
    return { label: flat((u.querySelector('.sl-kv-k') || {}).textContent), pct: flat(pct && pct.textContent), level: u.dataset.level || '', shown: shown(u),
      fill: fill ? rgb(getComputedStyle(fill).backgroundColor) : [], ink: pct ? rgb(getComputedStyle(pct).color) : [], weight: pct ? Number(getComputedStyle(pct).fontWeight) : 0,
      width: fill ? fill.style.width : '', reset: flat((u.querySelector('.sl-reset') || {}).textContent), orange: !!fill && fill.classList.contains('sl-high') };
  };
  return {
    dark: document.body.classList.contains('vscode-dark'), hidden: sec.classList.contains('sl-hidden'), open: sec.classList.contains('sl-open'),
    near: sec.classList.contains('sl-near'), listShown: shown(sec.querySelector('.sl-accounts')),
    claude: claude ? { name: name(claude), shown: shown(claude), head: shown(claude.querySelector('.sl-acct-head')),
      links: [...claude.querySelectorAll('.sl-acct-head .sl-link')].filter(shown).map((l) => flat(l.textContent)),
      rows: [...claude.querySelectorAll(':scope > .sl-kv, :scope > .sl-acct-sub, :scope > .sl-acct-conv')].filter(shown).length,
      bars: [...claude.querySelectorAll(':scope > .sl-bar')].map(bar) } : null,
    others: blocks.filter((b) => b !== claude).map((b) => ({ name: name(b), shown: shown(b) })),
    dialog: (() => { const d = document.querySelector('.sl-usage-box'); return shown(d) ? flat(d.innerText) : ''; })(),
    dialogBars: [...document.querySelectorAll('.sl-usage-box .sl-usage-bar')].filter(shown).map((b) => {
      const fill = b.querySelector('.sl-usage-fill'), pct = b.querySelector('.sl-usage-value');
      return { text: flat(b.innerText), level: b.dataset.level || '', fill: fill ? rgb(getComputedStyle(fill).backgroundColor) : [], weight: pct ? Number(getComputedStyle(pct).fontWeight) : 0,
        credits: b.classList.contains('sl-usage-credits') };
    }),
    /* The gaps between the dialog's bars, in pixels. */
    dialogGaps: (() => {
      const r = [...document.querySelectorAll('.sl-usage-box .sl-usage-bar')].filter(shown).map((b) => b.getBoundingClientRect());
      return r.slice(1).map((x, i) => Math.round(x.top - r[i].bottom));
    })(),
    /* The "Loading usage data…" line at the dialog's foot. */
    dialogFoot: (() => {
      const f = document.querySelector('.sl-usage-box .sl-usage-foot');
      const r = f ? getComputedStyle(f, '::before') : null;
      return shown(f) ? { text: flat(f.textContent), opacity: Number(getComputedStyle(f).opacity), last: !f.nextElementSibling,
        ring: { content: r.content, width: parseFloat(r.width), height: parseFloat(r.height), ink: rgb(r.borderRightColor).join(), top: r.borderTopColor, animation: r.animationName },
        light: document.body.classList.contains('vscode-light') } : null;
    })(),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const h = SL.create({ page, call, until, sleep });
  /* The stand-in withholds its get_usage answers until this file exists, so the dialog's loading state can be read. */
  const letGo = path.join(t.root, 'claude-list-usage-get-usage');
  const c = await common.open(t, 'list-usage', { CLAUDE_STAND_IN_PROFILE: 'claude-list-usage', CLAUDE_LIMIT_WORDS_PLAN: 'pro', CLAUDE_STAND_IN_HOLD: `get_usage=${letGo}` });
  if (!c) return;
  const idle = (ms = 20000) => until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' ? s : null; }, ms, 150);
  /* Sends `what` and waits for the stand-in to have read it and the page to be idle again. */
  const turn = async (what) => {
    const words = `${TAG} ${what}`;
    await c.send(words);
    await until(() => c.received().some((r) => r.received === words) || null, 20000, 150);
    return idle();
  };
  const state = () => h.sl.evaluate(accountState).catch(() => null);
  const seen = (pred, ms = 15000) => until(async () => { const s = await state(); return s && pred(s) ? s : null; }, ms, 200);
  try {
    check(!!await turn('calm'), 'the calm turn ends', await c.state().catch(() => null));
    if (!check(!!await h.show(), 'the session list shows')) return;
    await h.collapse('Account & usage').catch(() => {});
    await h.away();

    /* ── calm ── */
    let s = await seen((x) => !!x.claude && x.claude.bars.length === 2 && !x.open);
    check(!!s && !s.near && !s.listShown, 'with the windows below the warning threshold, the folded section shows none of its blocks', s);
    await h.expand('Account & usage');
    s = await seen((x) => x.open && !!x.claude && x.claude.shown && x.claude.bars.every((b) => b.shown));
    check(!!s && s.claude.bars.map((b) => `${b.label} ${b.pct}`).join(' / ') === '5-hour limit 30% / Weekly limit 12%' && s.claude.bars.every((b) => !b.level && !b.orange && b.reset),
      'opened, the Claude Code block has a bar for the 5-hour and the weekly limit, in the ordinary colour, each with its reset time', s && s.claude);
    await h.away();
    await shot('claude-list-usage-01-calm', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The Conversations side bar with ACCOUNT & USAGE open at its top: a Claude Code block headed by an orange C in a rounded orange frame, as on the New bar, its name and View details, then a "5-hour limit 30%" and a "Weekly limit 12%" bar, each a thin blue fill on a grey track with when it resets at the right under it. Not: an orange or red bar, the percents in bold.' });

    /* ── near ── */
    await h.collapse('Account & usage');
    await turn('near');
    s = await seen((x) => !x.open && x.near && x.listShown && !!x.claude && (x.claude.bars[0] || {}).level === 'high');
    const high = s && s.claude.bars[0];
    check(!!s && high.shown && high.pct === '86%' && s.claude.bars.slice(1).every((b) => !b.shown) && s.claude.head && s.claude.links.includes('View details')
      && s.claude.rows === 0 && s.others.every((o) => !o.shown),
    'past the warning threshold, the folded section shows only the 5-hour bar, under the Claude Code head with View details', s);
    check(!!high && high.weight >= 600 && !high.orange && (!s.dark || high.fill.join() === '229,165,75'),
      'the bar is in a Claude Code page\'s warning colour, its percentage in bold', high);
    await h.away();
    await shot('claude-list-usage-02-near', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The Conversations side bar with the ACCOUNT & USAGE band folded (its chevron pointing right), and under it only the Claude Code head (an orange C in a rounded orange frame, its name, View details) and one bar: "5-hour limit" with "86%" in bold amber, a long amber fill, and when it resets under it. No other row or block of that section, and the sections below come right after it.' });

    /* ── full ── */
    await turn('full');
    s = await seen((x) => !x.open && !!x.claude && (x.claude.bars[0] || {}).level === 'full');
    const full = s && s.claude.bars[0];
    const red = full ? full.fill : [];
    check(!!full && full.shown && full.pct === '100%' && full.width === '100%' && red[0] > red[1] + 60 && red[0] > red[2] + 60 && red.join() !== ((high || {}).fill || []).join(),
      'at its limit the bar is full, in a Claude Code page\'s error colour', full);
    await h.away();
    await shot('claude-list-usage-03-full', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The same folded ACCOUNT & USAGE band with only the Claude Code head and one bar under it: "5-hour limit 100%", the percent in bold red and the bar filled across in red.' });
    await h.sl.locator('.sl-acct').filter({ has: h.sl.locator('.sl-acct-name', { hasText: /Claude/ }) }).locator('.sl-acct-head .sl-link', { hasText: 'View details' }).first().click();
    s = await seen((x) => !!x.dialog, 15000);
    check(!!s && /Account and usage/.test(s.dialog) && /100%/.test(s.dialog), 'View details, with the section folded, opens the Account and usage dialog over the list, with the window at its limit', s && s.dialog);
    /* Before the program answers: the meter's own windows, and the "Loading usage data…" line. */
    s = await seen((x) => !!x.dialogFoot && x.dialogFoot.opacity === 1, 8000);
    const [w5, wWeek] = s ? s.dialogBars : [];
    check(!!s && s.dialogFoot.text === 'Loading usage data\u2026' && s.dialogFoot.last && !!w5 && !!wWeek && s.dialogBars.length === 2
      && /^5-hour limit 100% Resets at \d{1,2}:\d{2} [AP]M in 2h \d{1,2}m$/.test(w5.text) && w5.level === 'full' && /^Weekly limit 12% Resets /.test(wWeek.text) && !/Usage credits/.test(s.dialog),
    'while the program\'s answer is awaited, the dialog shows the meter\'s 5-hour and weekly windows, and Loading usage data… at its foot', s && { bars: s.dialogBars, foot: s.dialogFoot, dialog: s.dialog });
    const ring = s && s.dialogFoot.ring;
    check(!!ring && ring.content === '""' && ring.width >= 8 && ring.width === ring.height && /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(ring.top) && ring.animation === 'sl-usage-turn'
      && ((s.dark && ring.ink === palette.rgb(palette.colour('claude-code', 'orange')).join()) || (s.dialogFoot.light && ring.ink === palette.rgb(palette.colour('claude-code', 'clay')).join()) || (!s.dark && !s.dialogFoot.light)),
    'the loading line follows a spinning ring like the panel dialogs\' ring, open at the top, in Claude\'s orange (the deeper clay in a light theme), not VS Code\'s progress blue', ring);
    await shot('claude-list-usage-04-waiting', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The Conversations side bar with the Account and usage dialog open over the list: the account lines, a "5-hour limit" bar at 100% in red with when it resets under it, a "Weekly limit" bar at 12% with its day, "Manage usage on claude.ai", and last a small orange turning ring, open at its top, with "Loading usage data…". Not: "Usage credits", a blue ring.' });
    fs.writeFileSync(letGo, '');
    s = await seen((x) => /Usage credits/.test(x.dialog) && !x.dialogFoot, 15000);
    check(!!s, 'once the program answers, its figures replace the meter\'s in the same dialog', s && s.dialog);
    const [d5, dWeek] = s ? s.dialogBars : [];
    check(!!d5 && !!dWeek && /^5-hour limit 100% Resets at \d{1,2}:\d{2} [AP]M in 2h \d{1,2}m$/.test(d5.text) && /^Weekly limit 12% Resets [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}(, \d{4})? at \d{1,2}:\d{2} [AP]M in (3d|2d 23h)$/.test(dWeek.text)
      && !/Session \(5hr\)|Weekly \(7 day\)/.test(s.dialog),
    'the dialog\'s bars carry the names of the panel\'s new look, and each shows its reset time (with the day for the weekly one) and the time left', s && s.dialogBars);
    const dRed = d5 ? d5.fill : [];
    check(!!d5 && d5.level === 'full' && d5.weight >= 600 && dRed[0] > dRed[1] + 60 && dRed[0] > dRed[2] + 60 && !!dWeek && !dWeek.level && dWeek.weight < 600,
      'the bar at its limit is in the error colour with its percentage in bold, the weekly one in the ordinary colour', s && s.dialogBars);
    const credits = s ? s.dialogBars.find((b) => b.credits) : null;
    check(!!credits && credits === s.dialogBars[s.dialogBars.length - 1] && credits.text === 'Usage credits 24% $12.34 / $50.00 spent' && !credits.level && credits.weight < 600,
      'under the bars, the usage credits row: its percentage of the monthly limit over a bar in the ordinary colour, and how much of it is spent', s && s.dialogBars);
    check(!!s && s.dialogGaps.length === 2 && s.dialogGaps.every((g) => g >= 14 && g <= 18), 'the dialog\'s bars and the credits row stand 16px apart, as the panel\'s dialog spaces them', s && s.dialogGaps);
    await shot('claude-list-usage-04-details', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The Conversations side bar with the Account and usage dialog open over the list: its title and close button, the account lines, a "5-hour limit" bar at 100% with the percent in bold red and a red fill, a "Weekly limit" bar at 12% in the ordinary colour, and a "Usage credits" bar at 24% with "$12.34 / $50.00 spent" under it; under each window\'s bar "Resets at <time>" (the weekly one with its day), a dot and "in 2h 10m", "in 2d 23h" or so; the three a clear line apart, none crowding the next. Not: "Session (5hr)", "Weekly (7 day)", "Loading usage data…".' });
    await page.keyboard.press('Escape');
    s = await seen((x) => !x.dialog, 5000);
    check(!!s, 'Escape closes the dialog', await state());
    await h.head('Account & usage').click();
    s = await seen((x) => x.open && !!x.claude && x.claude.bars.every((b) => b.shown) && x.others.every((o) => o.shown));
    check(!!s && s.claude.bars.map((b) => `${b.label} ${b.pct} ${b.level || 'normal'}`).join(' / ') === '5-hour limit 100% full / Weekly limit 12% normal' && s.others.every((o) => o.shown),
      'the section\'s head opens the whole section: all the block\'s bars, the weekly bar still in the ordinary colour, and the other blocks', s);

    /* ── calm again ── */
    await h.collapse('Account & usage');
    await turn('calm');
    s = await seen((x) => !x.open && !x.near && !!x.claude && x.claude.bars.every((b) => !b.level));
    check(!!s && !s.listShown, 'back below the warning threshold, the folded section shows nothing', s);
    common.drewCleanly(check, await c.state(), 'the conversation whose usage the session list shows');
  } finally {
    await h.collapse('Account & usage').catch(() => {});
    await c.close();
  }
}

module.exports = { run, accountState, TAG };
