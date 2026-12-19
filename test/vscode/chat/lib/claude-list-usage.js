// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The usage meter of Claude Code's session list in the Claude Code block of Account & usage, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the turns of
 * helper/stand-in-turns/claude-list-usage.js and a claude.ai account (helper/stand-in-profiles/claude-limit-words.js):
 *   calm     the plan's windows under the program's warning share: the block has a bar for the 5-hour and the weekly
 *            limit in the ordinary colour, with when they reset, and the section, folded, shows none of it
 *   near     the 5-hour window past the warning share: the folded section shows that bar alone, in a Claude Code page's
 *            warning colour with its share in bold, under the Claude Code head and its View details, and no other
 *            block
 *   full     the window at its limit: the bar in the error colour; View details, folded, opens the Account and usage
 *            dialog over the list, and the section's head opens the whole section
 *   calm     under the warning share again, the folded section shows nothing
 * The section is left folded and the windows calm, as they were found.
 */
const common = require('./t3-replies-common');
const SL = require('./session-list');

const TAG = '[turn:claude-list-usage]';
const SIDEBAR = '#workbench\\.parts\\.sidebar';

/* In the session list's page: Account & usage, its Claude Code block and the other blocks, as they show. */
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
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const h = SL.create({ page, call, until, sleep });
  const c = await common.open(t, 'list-usage', { CLAUDE_STAND_IN_PROFILE: 'claude-limit-words', CLAUDE_LIMIT_WORDS_PLAN: 'pro' });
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
    check(!!s && !s.near && !s.listShown, 'with the windows under the warning share, the folded section shows none of its blocks', s);
    await h.expand('Account & usage');
    s = await seen((x) => x.open && !!x.claude && x.claude.shown && x.claude.bars.every((b) => b.shown));
    check(!!s && s.claude.bars.map((b) => `${b.label} ${b.pct}`).join(' / ') === '5-hour limit 30% / Weekly limit 12%' && s.claude.bars.every((b) => !b.level && !b.orange && b.reset),
      'opened, the Claude Code block has a bar for the 5-hour and the weekly limit, in the ordinary colour, each with when it resets', s && s.claude);
    await h.away();
    await shot('claude-list-usage-01-calm', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The Conversations side bar with ACCOUNT & USAGE open at its top: a Claude Code block headed by its orange logo, its name and View details, then a "5-hour limit 30%" and a "Weekly limit 12%" bar, each a thin blue fill on a grey track with when it resets at the right under it. Not: an orange or red bar, the percents in bold.' });

    /* ── near ── */
    await h.collapse('Account & usage');
    await turn('near');
    s = await seen((x) => !x.open && x.near && x.listShown && !!x.claude && (x.claude.bars[0] || {}).level === 'high');
    const high = s && s.claude.bars[0];
    check(!!s && high.shown && high.pct === '86%' && s.claude.bars.slice(1).every((b) => !b.shown) && s.claude.head && s.claude.links.includes('View details')
      && s.claude.rows === 0 && s.others.every((o) => !o.shown),
    'past the warning share, the folded section shows the 5-hour bar alone, under the Claude Code head with View details, and no other block', s);
    check(!!high && high.weight >= 600 && !high.orange && (!s.dark || high.fill.join() === '229,165,75'),
      'the bar is in a Claude Code page\'s warning colour, its share in bold', high);
    await h.away();
    await shot('claude-list-usage-02-near', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The Conversations side bar with the ACCOUNT & USAGE band folded (its chevron pointing right), and under it only the Claude Code head (orange logo, name, View details) and one bar: "5-hour limit" with "86%" in bold amber, a long amber fill, and when it resets under it. No other row or block of that section, and the sections below come right after it.' });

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
    await shot('claude-list-usage-04-details', { features: ['claude-list-usage'], part: SIDEBAR,
      expect: 'The Conversations side bar with the Account and usage dialog open over the list: its title and close button, the account lines, and a bar of the 5-hour window at 100%.' });
    await page.keyboard.press('Escape');
    s = await seen((x) => !x.dialog, 5000);
    check(!!s, 'Escape closes the dialog', await state());
    await h.head('Account & usage').click();
    s = await seen((x) => x.open && !!x.claude && x.claude.bars.every((b) => b.shown) && x.others.every((o) => o.shown));
    check(!!s && s.claude.bars.map((b) => `${b.label} ${b.pct} ${b.level || 'normal'}`).join(' / ') === '5-hour limit 100% full / Weekly limit 12% normal' && s.others.every((o) => o.shown),
      'the section\'s head opens the whole section: every bar of the block, the weekly one in the ordinary colour, and the other blocks', s);

    /* ── calm again ── */
    await h.collapse('Account & usage');
    await turn('calm');
    s = await seen((x) => !x.open && !x.near && !!x.claude && x.claude.bars.every((b) => !b.level));
    check(!!s && !s.listShown, 'under the warning share again, the folded section shows nothing', s);
    common.drewCleanly(check, await c.state(), 'the conversation whose usage the session list shows');
  } finally {
    await h.collapse('Account & usage').catch(() => {});
    await c.close();
  }
}

module.exports = { run, accountState, TAG };
