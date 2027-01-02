// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How often a scheduled task runs, as the Scheduled tasks view's rows and the agent map's task cards write it
 * (src/scheduled-tasks/words.js frequencyOf): words in VS Code's display language first, English, Simplified or
 * Traditional Chinese,
 * then the cron line as the task has it; the common shapes only (every N minutes, every hour at a minute, every day,
 * some days of every week, some days of every month, and once), a cron line of another shape as it is written, with no
 * words. The hover text names the whole schedule and the task's zone. The view's row and the chat page's card both
 * carry it, and the card draws it on a line of its own.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
  const T = require(path.join(root, 'src', 'scheduled-tasks', 'text.js'));
  const LA = 'America/Los_Angeles';
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const cron = (c) => ({ type: 'cron', cron: c });
  const say = (schedule, lang) => W.frequencyOf(schedule, LA, { lang, now: NOW }).text;

  eq([T.langOf('zh-cn'), T.langOf('zh-CN'), T.langOf('zh-hans'), T.langOf('zh-tw'), T.langOf('en'), T.langOf('ja'), T.langOf('')],
    ['zh-cn', 'zh-cn', 'zh-cn', 'zh-tw', 'en', 'en', 'en'], 'Simplified or Traditional Chinese while VS Code runs in it, English for any other language');
  eq([say(cron('0 9 * * 6,0'), 'zh-tw'), say(cron('*/30 * * * *'), 'zh-tw')], ['週末 09:00 · 0 9 * * 6,0', '每 30 分鐘 · */30 * * * *'],
    'in Traditional Chinese the words are Traditional');

  /* ── English ── */
  const en = [
    [cron('0 9 * * *'), 'Every day at 09:00 · 0 9 * * *'],
    [cron('*/30 * * * *'), 'Every 30 minutes · */30 * * * *'],
    [cron('* * * * *'), 'Every minute · * * * * *'],
    [cron('5 * * * *'), 'Every hour at :05 · 5 * * * *'],
    [cron('3 9 * * 1-5'), 'Weekdays at 09:03 · 3 9 * * 1-5'],
    [cron('0 10 * * 0,6'), 'Weekends at 10:00 · 0 10 * * 0,6'],
    [cron('0 16 * * 5'), 'Every Friday at 16:00 · 0 16 * * 5'],
    [cron('0 16 * * 7'), 'Every Sunday at 16:00 · 0 16 * * 7'],
    [cron('30 8 * * 1,3,5'), 'Every Mon, Wed, Fri at 08:30 · 30 8 * * 1,3,5'],
    [cron('0 9 * * mon-wed'), 'Every Mon, Tue, Wed at 09:00 · 0 9 * * mon-wed'],
    [cron('0 9 * * 0-6'), 'Every day at 09:00 · 0 9 * * 0-6'],
    [cron('0 7 1 * *'), 'Every month on the 1st at 07:00 · 0 7 1 * *'],
    [cron('0 7 1,15 * *'), 'Every month on the 1st and 15th at 07:00 · 0 7 1,15 * *'],
    [cron('45 23 2,3,22 * *'), 'Every month on the 2nd, 3rd and 22nd at 23:45 · 45 23 2,3,22 * *'],
    [cron('@daily'), 'Every day at 00:00 · @daily'],
    [cron('@hourly'), 'Every hour at :00 · @hourly'],
    [{ type: 'every', minutes: 30, from: NOW }, 'Every 30 minutes'],
    [{ type: 'every', minutes: 1, from: NOW }, 'Every minute'],
    [{ type: 'every', minutes: 60, from: NOW }, 'Every hour'],
    [{ type: 'every', minutes: 180, from: NOW }, 'Every 3 hours'],
    [{ type: 'every', minutes: 90, from: NOW }, 'Every 90 minutes'],
    [{ type: 'at', at: '2026-12-22T14:17' }, 'Once · Dec 22, 14:17'],
    [{ type: 'at', at: '2027-01-05T09:00' }, 'Once · Jan 5, 2027, 09:00'],
  ];
  eq(en.map(([s]) => say(s, 'en')), en.map(([, w]) => w), 'in English: the common shapes in words, the cron line after them');

  /* ── Simplified Chinese ── */
  const zh = [
    [cron('0 9 * * *'), '每天 09:00 · 0 9 * * *'],
    [cron('*/30 * * * *'), '每 30 分钟 · */30 * * * *'],
    [cron('* * * * *'), '每分钟 · * * * * *'],
    [cron('5 * * * *'), '每小时第 5 分 · 5 * * * *'],
    [cron('3 9 * * 1-5'), '工作日 09:03 · 3 9 * * 1-5'],
    [cron('0 10 * * 0,6'), '周末 10:00 · 0 10 * * 0,6'],
    [cron('0 16 * * 5'), '每周五 16:00 · 0 16 * * 5'],
    [cron('0 16 * * 0'), '每周日 16:00 · 0 16 * * 0'],
    [cron('30 8 * * 1,3,5'), '每周一、三、五 08:30 · 30 8 * * 1,3,5'],
    [cron('0 7 1 * *'), '每月 1 日 07:00 · 0 7 1 * *'],
    [cron('0 7 1,15 * *'), '每月 1、15 日 07:00 · 0 7 1,15 * *'],
    [{ type: 'every', minutes: 30, from: NOW }, '每 30 分钟'],
    [{ type: 'every', minutes: 1, from: NOW }, '每分钟'],
    [{ type: 'every', minutes: 60, from: NOW }, '每小时'],
    [{ type: 'every', minutes: 120, from: NOW }, '每 2 小时'],
    [{ type: 'at', at: '2026-12-22T14:17' }, '一次 · 12-22 14:17'],
    [{ type: 'at', at: '2027-01-05T09:00' }, '一次 · 2027-01-05 09:00'],
  ];
  eq(zh.map(([s]) => say(s, 'zh-cn')), zh.map(([, w]) => w), 'in Simplified Chinese: the same shapes in its words');

  /* ── A cron line of another shape: as written, in either language ── */
  const odd = ['0 */2 * * *', '0 9 1 1 *', '0 9,17 * * *', '0 9 1 * 1', '0-10 9 * * *', '0 9 1-5 * *', '@yearly', '0 9 * jan *'];
  eq(odd.map((c) => [say(cron(c), 'en'), say(cron(c), 'zh-cn')]), odd.map((c) => [c, c]), 'a cron line of no common shape is shown as written, with no words of its own');

  /* ── The hover text: the whole schedule and the zone ── */
  eq([W.frequencyOf(cron('0 9 * * *'), LA, { lang: 'en', now: NOW }).title, W.frequencyOf(cron('0 9 * * *'), LA, { lang: 'zh-cn', now: NOW }).title],
    ['Cron: 0 9 * * * · Time zone: America/Los_Angeles', 'cron：0 9 * * * · 时区：America/Los_Angeles'], 'the hover text gives the whole cron line and the zone');
  eq([W.frequencyOf({ type: 'every', minutes: 30 }, LA, { lang: 'en' }).title, W.frequencyOf({ type: 'at', at: '2026-12-22T14:17' }, LA, { lang: 'en', now: NOW }).title,
    W.frequencyOf({ type: 'at', at: '2026-12-22T14:17' }, LA, { lang: 'zh-cn', now: NOW }).title],
  ['Every 30 minutes · Time zone: America/Los_Angeles', 'Once at 2026-12-22 14:17 · Time zone: America/Los_Angeles', '一次，2026-12-22 14:17 · 时区：America/Los_Angeles'],
  'and for the other kinds the schedule in full');
  eq(W.frequencyOf(cron('0 */2 * * *'), 'Asia/Tokyo', { lang: 'en' }).title, 'Cron: 0 */2 * * * · Time zone: Asia/Tokyo', 'a line with no words has its hover text too');
  eq(W.frequencyOf(null, LA, { lang: 'en' }), { text: '', title: '' }, 'no schedule, no words');

  /* ── The view's row ── */
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const task = (id, schedule) => ({ format: 1, id, revision: 1, name: `Task ${id.slice(-1)}`, machine: 'm-here', tz: LA, schedule,
    target: { kind: 'conversation', key: `claude:${id}`, engine: 'claude', sessionId: id, cwd: '/w/budget' }, prompt: 'p' });
  const list = { tasks: [{ task: task('aaaaaaaaaaa1', cron('0 9 * * *')), state: { status: 'active' }, lastRuns: [] },
    { task: task('aaaaaaaaaaa2', cron('0 */2 * * *')), state: { status: 'active' }, lastRuns: [] }] };
  const ctx = (lang) => ({ now: NOW, folders: ['/w/budget'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, lang,
    titleOf: () => ({ title: 'Budget desk', sourceId: 'claude-code', sessionId: 'x' }) });
  const rowsOf = (lang) => V.model(list, ctx(lang)).groups.flatMap((g) => g.rows).sort((a, b) => a.id.localeCompare(b.id));
  eq(rowsOf('en').map((r) => r.freq), [{ text: 'Every day at 09:00 · 0 9 * * *', title: 'Cron: 0 9 * * * · Time zone: America/Los_Angeles' },
    { text: '0 */2 * * *', title: 'Cron: 0 */2 * * * · Time zone: America/Los_Angeles' }], 'a row of the view says how often its task runs');
  eq(rowsOf('zh-cn')[0].freq.text, '每天 09:00 · 0 9 * * *', 'in the language of VS Code');
  const html = V.body(V.model(list, ctx('en')));
  eq(/<span class="freq" title="Cron: 0 9 \* \* \* · Time zone: America\/Los_Angeles">Every day at 09:00 · 0 9 \* \* \*<\/span>/.test(html), true,
    'the row draws it, its hover text the whole cron line and the zone');

  /* ── The chat page's card ── */
  const P = require(path.join(root, 'src', 'scheduled-tasks', 'page.js'));
  const KEY = 'claude:aaaaaaaaaaa1';
  const pageCtx = (lang) => ({ on: true, now: NOW, machine: 'm-here', trusted: true, background: true, host: { state: 'ok', reason: '' }, lang, readerZone: LA,
    titleOf: () => ({ title: 'Budget desk' }) });
  eq([P.pageOf(list, KEY, pageCtx('en')).tasks[0].freq, P.pageOf(list, KEY, pageCtx('zh-cn')).tasks[0].freq.text],
    [{ text: 'Every day at 09:00 · 0 9 * * *', title: 'Cron: 0 9 * * * · Time zone: America/Los_Angeles' }, '每天 09:00 · 0 9 * * *'],
    'a chat page\'s task says how often it runs, in the language of VS Code');
  const map = require(path.join(root, 'chat', 'src', 'host', 'agent-map.js'));
  const shown = map.mapOf({ title: 'Budget desk', activity: 'idle' }, [], { schedules: P.pageOf(list, KEY, pageCtx('en')).tasks.map((t) => ({ ...t, key: KEY })) }).schedules || [];
  eq(shown.length && shown[0].freq, { text: 'Every day at 09:00 · 0 9 * * *', title: 'Cron: 0 9 * * * · Time zone: America/Los_Angeles' }, 'and the agent map keeps it for the card');
};
