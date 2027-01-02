// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What's contributing to your limits usage? in a Claude Code page's Account and usage, for test/vscode/chat/run.js on the
 * stand-in claude program with a claude.ai account whose get_usage answer says what made up the usage
 * (helper/stand-in-profiles/claude-usage-insights.js). Under Usage the dialog has the part as the Claude Code panel's new
 * look draws it: its heading, Approximate · sessions on this machine only, Day picked beside Week with Last 24h · shares
 * overlap; the day's advice, Compact before you step away at 34%, and not the kind of use under a tenth; then the
 * skills, subagents, plugins and MCP servers by their share, each with its kind after its name, a skill named /<name>,
 * the first five and Show 2 more with the panel's small caret after its words pointing down, which shows the other two
 * and says Show less, its caret pointing up; under the advice the day's fix, Fix this.
 * Week shows the week's advice with its few words and its one skill, and no fix. Each row's share comes before its
 * words, clear of them, and its heading is in sight. Esc closes the dialog. Opened again at Day, Fix this closes it and
 * the conversation gets the fix's two messages in their order, /effort high first, which the program then applies, as
 * the model button says. View details in the session list's Account & usage opens the same dialog over the list with the
 * same part, its Show 2 more with the same caret turned the same ways, its fix there Open session to fix, which closes
 * that dialog and opens the conversation's own, with its Fix this. The channel is put back and the session list's
 * section folded again.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { FIX } = require('../helper/stand-in-profiles/claude-usage-insights');
const { pointerAway } = require('./pointer-away');
const SL = require('./session-list');

const EDITOR = '#workbench\\.parts\\.editor';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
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
/* In the session list's page: What's contributing to your limits usage? in the Account and usage dialog over the list. */
function readListInsights() {
  const box = document.querySelector('.sl-usage-box');
  const part = box && box.querySelector('.sl-insights');
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  if (!part) return { open: !!box, title: '' };
  const fix = part.querySelector('.sl-insight-fix');
  const r = (n) => n.getBoundingClientRect();
  const b = r(box);
  return { open: true, title: text(part.querySelector('.sl-insights-title')), advice: [...part.querySelectorAll('.sl-insight-advice')].map(text),
    uses: [...part.querySelectorAll('.sl-insight-use')].map(text), more: text(part.querySelector('.sl-insight-more')),
    picked: [...part.querySelectorAll('.sl-insights-choice')].map((c) => `${text(c)}:${c.getAttribute('aria-pressed')}`).join(' '),
    fix: fix ? text(fix) : '', fixInside: !!fix && r(fix).left >= b.left - 0.5 && r(fix).right <= b.right + 0.5 && r(fix).width < r(part).width - 20 };
}
/* In a page: the button `sel` (Show N more), its words and marks, and for its one mark which way it points, worked out
   from its turn (the rotate property and any transform) applied to the caret's tip, which points right as drawn; with
   whether the mark is in sight, after the button's words and inside the button. */
function readCaret(sel) {
  const b = document.querySelector(sel);
  if (!b) return null;
  const words = (b.textContent || '').replace(/\s+/g, ' ').trim();
  const marks = [...b.querySelectorAll('svg')];
  if (marks.length !== 1) return { words, marks: marks.length };
  const s = getComputedStyle(marks[0]);
  const deg = s.rotate === 'none' ? 0 : Number((/^(-?[\d.]+)deg$/.exec(s.rotate) || [])[1]);
  const t = s.transform && s.transform !== 'none' ? new DOMMatrix(s.transform) : new DOMMatrix();
  const o = t.transformPoint(new DOMPoint(0, 0));
  const tip = t.transformPoint(new DOMPoint(Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)));
  const dx = tip.x - o.x;
  const dy = tip.y - o.y;
  const points = !Number.isFinite(dx + dy) ? `unread ${s.rotate}` : Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 'down' : 'up') : (dx > 0 ? 'right' : 'left');
  const r = marks[0].getBoundingClientRect();
  const box = b.getBoundingClientRect();
  const text = [...b.childNodes].find((n) => n.nodeType === 3 && n.data.trim());
  let end = null;
  if (text) { const range = document.createRange(); range.selectNodeContents(text); end = range.getBoundingClientRect().right; }
  return { words, marks: 1, points, seen: r.width >= 4 && r.height >= 4, after: end !== null && r.left >= end - 0.5,
    inside: r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 };
}
/* In the page: the level the model button names, '' for none. */
const effortShown = () => ((document.querySelector('#model .model-effort') || {}).textContent || '').trim();

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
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
    const shut = await f.evaluate(readCaret, '.cl-cover .cl-insight-more');
    check(!!shut && shut.words === 'Show 2 more' && shut.marks === 1 && shut.points === 'down' && shut.seen && shut.after && shut.inside,
      'Show 2 more has the panel\'s small caret after its words, inside the button, pointing down', shut);
    check(!!day.fix && day.fix.text === 'Fix this' && day.fix.under && day.fix.over && day.fix.inside && day.fix.narrow,
      'the day\'s fix of its one piece of advice is Fix this, a button as wide as its words under the advice and over the list', day.fix);
    await pointerAway(page, f, until);
    await shot('claude-usage-insights', { on: page, part: EDITOR, features: ['claude-usage-insights'],
      expect: 'A Claude Code page with Account and usage open in its middle: Account with the claude.ai email and the Max plan, Usage with the 5-hour and weekly bars, then the heading "What\u2019s contributing to your limits usage?", "Approximate \u00b7 sessions on this machine only" in grey, a pair of buttons Day (raised on a fill of its own) and Week with "Last 24h \u00b7 shares overlap" beside them, the row "34%  Compact before you step away", under it a small button "Fix this" as wide as its words, then "% of usage" in grey over five rows, each its share in a column at the left, then a name with its kind in smaller grey after it: 23% /release-notes Skill, 12% Explore Subagent, 8% github MCP, 6% /deploy-check Skill, 5% agent-work-plan Plugin, and "Show 2 more" in grey with a small caret after it pointing down. Not: the heading missing, Show 2 more without its caret, text cut off or overlapping, a share over its words, the button stretched across the dialog or over the rows, the list running outside the dialog.' });
    await f.click('.cl-insight-more');
    const all = await until(async () => { const y = await f.evaluate(readInsights); return y.uses.length === 7 ? y : null; }, 5000, 100) || await f.evaluate(readInsights);
    check(same(all.uses, [...DAY_USES, ...MORE_USES]) && all.more === 'Show less', 'Show 2 more shows the other two, and then says Show less', { uses: all.uses, more: all.more });
    const less = await f.evaluate(readCaret, '.cl-cover .cl-insight-more');
    check(!!less && less.words === 'Show less' && less.marks === 1 && less.points === 'up' && less.seen && less.after && less.inside,
      'Show less has the same caret after its words, pointing up', less);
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

    /* The same part over the session list, whose fix opens the conversation's own dialog. */
    const h = SL.create({ page, call, until, sleep });
    if (check(!!await h.show(), 'the session list shows')) {
      await h.expand('Account & usage').catch(() => {});
      await h.sl.locator('.sl-acct').filter({ has: h.sl.locator('.sl-acct-name', { hasText: /Claude/ }) }).locator('.sl-acct-head .sl-link', { hasText: 'View details' }).first().click({ timeout: 10000 }).catch(() => {});
      const listed = await until(async () => { const x = await h.sl.evaluate(readListInsights).catch(() => null); return x && x.title && x.fix ? x : null; }, 20000, 200) || await h.sl.evaluate(readListInsights).catch(() => null);
      check(!!listed && listed.title === TITLE && listed.picked === 'Day:true Week:false' && listed.advice.join() === '34%Compact before you step away'
        && listed.uses.length === 5 && listed.more === 'Show 2 more' && listed.fix === 'Open session to fix' && listed.fixInside,
      'View details in the session list opens Account and usage over the list with the same part, the day\'s fix there "Open session to fix", a button as wide as its words', listed);
      const MORE = '.sl-usage-box .sl-insight-more';
      const listShut = await h.sl.evaluate(readCaret, MORE).catch(() => null);
      check(!!listShut && listShut.words === 'Show 2 more' && listShut.marks === 1 && listShut.points === 'down' && listShut.seen && listShut.after && listShut.inside,
        'Show 2 more over the list has the same small caret after its words, inside the button, pointing down', listShut);
      await h.away().catch(() => {});
      await shot('claude-usage-list-fix', { on: page, part: SIDEBAR, features: ['claude-usage-insights'],
        expect: 'The Conversations side bar with the Account and usage dialog over the list: the account lines and the usage bars, then "What\u2019s contributing to your limits usage?", Day picked beside Week, the row "34%  Compact before you step away", under it a small button "Open session to fix", then five rows of skills, subagents, plugins and MCP servers by their share with "Show 2 more" and a small caret after it pointing down. Not: the button across the whole dialog, text cut off or running past the dialog, rows overlapping, Show 2 more without its caret.' });
      const listCaret = async (words) => await until(async () => { const x = await h.sl.evaluate(readCaret, MORE).catch(() => null); return x && x.words === words ? x : null; }, 5000, 100)
        || await h.sl.evaluate(readCaret, MORE).catch(() => null);
      await h.sl.click(MORE, { timeout: 10000 }).catch(() => {});
      const listLess = await listCaret('Show less');
      check(!!listLess && listLess.words === 'Show less' && listLess.marks === 1 && listLess.points === 'up' && listLess.seen && listLess.after && listLess.inside
        && (await h.sl.evaluate(() => document.querySelectorAll('.sl-usage-box .sl-insight-use').length).catch(() => 0)) === 7,
      'Show 2 more there shows the other two and says Show less, its caret pointing up', listLess);
      await h.sl.click(MORE, { timeout: 10000 }).catch(() => {});
      const listAgain = await listCaret('Show 2 more');
      check(!!listAgain && listAgain.words === 'Show 2 more' && listAgain.points === 'down', 'Show less folds the list again, its caret pointing down once more', listAgain);
      await h.sl.click('.sl-usage-box .sl-insight-fix', { timeout: 10000 }).catch(() => {});
      const gone = await until(async () => (await h.sl.evaluate(() => !document.querySelector('.sl-usage-box')).catch(() => false)) || null, 5000, 100);
      const own = await until(async () => { const y = await f.evaluate(readInsights).catch(() => ({ open: false })); return y.open && y.drawn && y.fix ? y : null; }, 15000, 200);
      check(!!gone && !!own && own.fix.text === 'Fix this', 'Open session to fix closes the dialog over the list and opens the conversation\'s own Account and usage, with its Fix this', { gone, own });
      await page.keyboard.press('Escape');
      await until(async () => !(await f.evaluate(readInsights).catch(() => ({ open: false }))).open || null, 5000, 100);
      await h.collapse('Account & usage').catch(() => {});
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readInsights };
