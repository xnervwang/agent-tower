// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What's contributing to your limits usage? in a Claude Code page's Account and usage, for test/vscode/chat/run.js on the
 * stand-in claude program with a claude.ai account whose get_usage answer says what made up the usage
 * (helper/stand-in-profiles/claude-usage-insights.js). Under Usage the dialog has the part as the Claude Code panel's new
 * look draws it: its heading, Approximate · sessions on this machine only, Day picked beside Week with Last 24h · shares
 * overlap; the day's advice, Compact before you step away at 34%, and not the kind of use under a tenth; then the
 * skills, subagents, plugins and MCP servers by their share, each with its kind after its name, a skill named /<name>,
 * the first five and Show 2 more, which shows the other two and says Show less; under the advice the day's fix, Fix this.
 * Week shows the week's advice with its few words and its one skill, and no fix. Each row's share comes before its
 * words, clear of them, and its heading is in sight. Esc closes the dialog. Opened again at Day, Fix this closes it and
 * the conversation gets the fix's two messages in their order, /effort high first, which the program then applies, as
 * the model button says. The channel is put back.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { FIX } = require('../helper/stand-in-profiles/claude-usage-insights');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Reply with the single word ready.';
const TITLE = 'What\u2019s contributing to your limits usage?';
const DAY_USES = [['/release-notes', 'Skill', '23%'], ['Explore', 'Subagent', '12%'], ['github', 'MCP', '8%'], ['/deploy-check', 'Skill', '6%'], ['agent-work-plan', 'Plugin', '5%']];
const MORE_USES = [['general-purpose', 'Subagent', '3%'], ['tracker', 'MCP', '1%']];

/* In the page: the open Account and usage dialog's What's contributing to your limits usage?, as drawn. */
function readInsights() {
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-usage-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const part = box.querySelector('.cl-insights');
  if (!part) return { open: true, drawn: false, text: box.innerText.slice(0, 400) };
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const rect = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  const rowOf = (r) => {
    const words = r.querySelector('.cl-insight-title, .cl-insight-name');
    const pct = r.querySelector('.cl-insight-pct');
    const term = r.querySelector('.cl-insight-term');
    return { words: text(r.querySelector('.cl-insight-term') || words.firstChild), kind: text(r.querySelector('.cl-insight-kind')),
      detail: text(r.querySelector('.cl-insight-detail')), pct: text(pct), clear: rect(pct).right <= rect(words).left + 0.5,
      tip: term ? term.title : '', cut: term ? term.scrollWidth > term.clientWidth + 1 : false };
  };
  const b = box.getBoundingClientRect();
  const heading = part.querySelector('.cl-insight-uses > .cl-section-title');
  const title = part.querySelector(':scope > .cl-section-title');
  /* The fix's button, under the last piece of advice and over the list, inside the dialog. */
  const fix = part.querySelector('.cl-insight-fix');
  const fixAt = (() => {
    if (!shown(fix)) return null;
    const r = rect(fix);
    const rows = [...part.querySelectorAll('.cl-insight-advice')].filter(shown);
    const list = part.querySelector('.cl-insight-uses');
    return { text: text(fix), under: !rows.length || r.top >= rect(rows[rows.length - 1]).bottom - 0.5, over: !shown(list) || r.bottom <= rect(list).top + 0.5,
      inside: r.left >= b.left - 0.5 && r.right <= b.right + 0.5, narrow: r.right - r.left < (b.right - b.left) / 2 };
  })();
  return { open: true, drawn: true, inPage: b.left >= -0.5 && b.right <= window.innerWidth + 0.5,
    title: text(title), titleSeen: !!title && title.getBoundingClientRect().width > 20 && title.getBoundingClientRect().height > 6,
    picked: (() => { const on = part.querySelector('.cl-insights-choice[aria-pressed="true"]'); const off = part.querySelector('.cl-insights-choice[aria-pressed="false"]');
      return !!on && !!off && getComputedStyle(on).backgroundColor !== getComputedStyle(off).backgroundColor; })(), note: text(part.querySelector('.cl-insights-note')),
    choices: [...part.querySelectorAll('.cl-insights-choice')].map((c) => ({ text: text(c), pressed: c.getAttribute('aria-pressed') })),
    span: text(part.querySelector('.cl-insights-span')), empty: text(part.querySelector('.cl-insights-empty')),
    advice: [...part.querySelectorAll('.cl-insight-advice')].filter(shown).map(rowOf),
    uses: [...part.querySelectorAll('.cl-insight-use')].filter(shown).map(rowOf),
    heading: heading ? { text: text(heading), seen: heading.getBoundingClientRect().width > 2 } : null,
    share: text(part.querySelector('.cl-insight-share')), more: text(part.querySelector('.cl-insight-more')), fix: fixAt };
}
/* In the page: the level the model button names, '' for none. */
const effortShown = () => ((document.querySelector('#model .model-effort') || {}).textContent || '').trim();

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-usage-insights.jsonl');
  let id = '';
  const same = (rows, want) => rows.length === want.length && rows.every((r, i) => r.words === want[i][0] && r.kind === want[i][1] && r.pct === want[i][2] && r.clear);
  try {
    await k.standIn('Stand-in usage insights', 'claude-usage-insights', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w === MESSAGE)), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle')) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message and the turn ends', await f.evaluate(() => document.body.innerText.slice(-300)))) return;
    await f.fill('#input', '/usage');
    await f.press('#input', 'Enter');
    const day = await until(async () => { const y = await f.evaluate(readInsights); return y.drawn && y.uses.length ? y : null; }, 15000, 200) || await f.evaluate(readInsights);
    if (!check(!!day.drawn, 'Account and usage has What\u2019s contributing to your limits usage? under Usage once the answer has come', day)) return;
    check(day.title === TITLE && day.titleSeen && day.note === 'Approximate \u00b7 sessions on this machine only' && day.inPage,
      'the part has its heading in sight and says it is approximate, from this machine\'s sessions alone, inside the page', day);
    check(day.choices.map((x) => `${x.text}:${x.pressed}`).join(' ') === 'Day:true Week:false' && day.picked && day.span === 'Last 24h \u00b7 shares overlap',
      'Day is picked beside Week, on a fill of its own, with the span of the day after them', { choices: day.choices, picked: day.picked, span: day.span });
    check(day.advice.length === 1 && day.advice[0].words === 'Compact before you step away' && day.advice[0].pct === '34%' && day.advice[0].clear,
      'the day\'s advice is the kind of use over a tenth of it, in the panel\'s words, after its share; the one under a tenth has none', day.advice);
    check(!!day.heading && day.heading.text === 'Skills, subagents, plugins, and MCP servers' && !day.heading.seen && day.share === '% of usage',
      'the list has its heading for a screen reader alone, and % of usage over it', { heading: day.heading, share: day.share });
    check(same(day.uses, DAY_USES) && day.uses.every((u) => !u.cut && u.tip === u.words) && day.more === 'Show 2 more',
      'the skills, subagents, plugins and MCP servers by their share, each after its share with its kind after its name, a skill as /<name>: the first five, then Show 2 more', { uses: day.uses, more: day.more });
    check(!!day.fix && day.fix.text === 'Fix this' && day.fix.under && day.fix.over && day.fix.inside && day.fix.narrow,
      'the day\'s fix of its one piece of advice is Fix this, a button as wide as its words under the advice and over the list', day.fix);
    await pointerAway(page, f, until);
    await shot('claude-usage-insights', { on: page, part: EDITOR, features: ['claude-usage-insights'],
      expect: 'A Claude Code page with Account and usage open in its middle: Account with the claude.ai email and the Max plan, Usage with the 5-hour and weekly bars, then the heading "What\u2019s contributing to your limits usage?", "Approximate \u00b7 sessions on this machine only" in grey, a pair of buttons Day (raised on a fill of its own) and Week with "Last 24h \u00b7 shares overlap" beside them, the row "34%  Compact before you step away", under it a small button "Fix this" as wide as its words, then "% of usage" in grey over five rows, each its share in a column at the left, then a name with its kind in smaller grey after it: 23% /release-notes Skill, 12% Explore Subagent, 8% github MCP, 6% /deploy-check Skill, 5% agent-work-plan Plugin, and "Show 2 more" in grey. Not: the heading missing, text cut off or overlapping, a share over its words, the button stretched across the dialog or over the rows, the list running outside the dialog.' });
    await f.click('.cl-insight-more');
    const all = await until(async () => { const y = await f.evaluate(readInsights); return y.uses.length === 7 ? y : null; }, 5000, 100) || await f.evaluate(readInsights);
    check(same(all.uses, [...DAY_USES, ...MORE_USES]) && all.more === 'Show less', 'Show 2 more shows the other two, and then says Show less', { uses: all.uses, more: all.more });
    await f.click('.cl-insights-choice[data-period="week"]');
    const week = await until(async () => { const y = await f.evaluate(readInsights); return y.span.startsWith('Last 7d') ? y : null; }, 5000, 100) || await f.evaluate(readInsights);
    check(week.choices.map((x) => `${x.text}:${x.pressed}`).join(' ') === 'Day:false Week:true' && week.span === 'Last 7d \u00b7 shares overlap'
      && week.advice.length === 1 && week.advice[0].words === 'Review sessions active over many hours' && week.advice[0].detail === 'whole sessions with requests in 8 or more separate hours'
      && week.advice[0].pct === '12%' && same(week.uses, [['/release-notes', 'Skill', '15%']]) && !week.more && !week.fix,
    'Week shows the week: the program\'s own advice with its few words under it, and its one skill, with no Show more and no fix', week);
    await pointerAway(page, f, until);
    await shot('claude-usage-insights-week', { on: page, part: EDITOR, features: ['claude-usage-insights'],
      expect: 'The same Account and usage with Week raised and "Last 7d \u00b7 shares overlap" beside it: the row "12%  Review sessions active over many hours" with "whole sessions with requests in 8 or more separate hours" in grey under its words, then "% of usage" over one row, 15% /release-notes with Skill after it, and no Fix button. Not: the day\'s rows, text cut off or overlapping.' });
    await page.keyboard.press('Escape');
    check(!!await until(async () => !(await f.evaluate(readInsights)).open || null, 5000, 100), 'Esc closes Account and usage', null);
    const before = await f.evaluate(effortShown);
    check(!/high/i.test(before), 'before the fix the model button names no High effort', before);
    await f.fill('#input', '/usage');
    await f.press('#input', 'Enter');
    await until(async () => (await f.evaluate(readInsights)).drawn || null, 15000, 200);
    await f.click('.cl-insights-choice[data-period="day"]');
    const again = await until(async () => { const y = await f.evaluate(readInsights); return y.fix ? y : null; }, 5000, 100) || await f.evaluate(readInsights);
    if (!check(!!again.fix && again.fix.text === 'Fix this', 'opened again at Day, the day\'s fix is there', again)) return;
    const sentBefore = sentIn(log).length;
    await f.click('.cl-insight-fix');
    check(!!await until(async () => !(await f.evaluate(readInsights)).open || null, 5000, 100), 'Fix this closes Account and usage, as the panel\'s Fix does', null);
    const got = await until(() => { const s = sentIn(log).slice(sentBefore); return s.length >= FIX.length ? s : null; }, 30000, 200) || sentIn(log).slice(sentBefore);
    check(got.length === FIX.length && got.every((w, i) => w === FIX[i]), 'the conversation gets the fix\'s messages, each once, in their order: /effort high, then the compact one', got);
    const done = await until(async () => (await f.evaluate((w) => document.body.dataset.status === 'idle' && document.body.innerText.includes(w), FIX[1])) || null, 60000, 300);
    check(!!done, 'both are messages of the conversation, and its turns end', await f.evaluate(() => document.body.innerText.slice(-400)));
    const high = await until(async () => { const e = await f.evaluate(effortShown); return /^High$/i.test(e) ? e : null; }, 15000, 200);
    check(!!high, '/effort high goes as the message box\'s /effort goes, and the program applies it: the model button names High', await f.evaluate(effortShown));
    await pointerAway(page, f, until);
    await shot('claude-usage-fix-sent', { on: page, part: EDITOR, features: ['claude-usage-insights'],
      expect: 'The Claude Code page with Account and usage closed: the end of the conversation shows the message "Compact this conversation, then reply with the single word compacted." and the reply "compacted" under it, and the model button in the message box names the model with "High" after it. Not: the dialog still open, a message shown twice, an error or warning in the page.' });
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readInsights };
