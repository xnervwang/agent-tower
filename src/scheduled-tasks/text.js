// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of the scheduled tasks that follow VS Code's display language: how often a task runs (words.js
 * frequencyOf), how long a one-time task that has run stays before the scheduler removes it (words.js removalText), and
 * the Scheduled tasks view's button that runs the tasks while VS Code is closed (view.js closedToggle). English, and
 * Simplified Chinese (src/l10n/scheduled-tasks.zh-cn.js) and Traditional Chinese (src/l10n/scheduled-tasks.zh-tw.js) while
 * VS Code runs in one of them; any other language gets English. The
 * view's and the cards' other words are English in every language.
 *
 *   langOf(editorLanguage)   'zh-tw', 'zh-cn' or 'en', as src/conversations-text.js language() tells them
 *   textFor(lang)            the entries for `lang`, English for one this file has none for
 *
 * No editor API here.
 */
const { language } = require('../conversations-text');

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const ordinal = (n) => {
  const tens = n % 100;
  const end = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
  return `${n}${end}`;
};
/* "a", "a and b", "a, b and c". */
const series = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

const EN = Object.freeze({
  /* How often, before the cron line: `time` is HH:MM, `days` the week's days as numbers (0 Sunday), `dates` days of the
     month. */
  everyMinute: 'Every minute',
  everyMinutes: (n) => `Every ${n} minutes`,
  everyHour: 'Every hour',
  everyHours: (n) => `Every ${n} hours`,
  hourlyAt: (minute) => `Every hour at :${String(minute).padStart(2, '0')}`,
  daily: (time) => `Every day at ${time}`,
  weekdays: (time) => `Weekdays at ${time}`,
  weekends: (time) => `Weekends at ${time}`,
  weekly: (days, time) => (days.length === 1 ? `Every ${DAYS[days[0]]} at ${time}` : `Every ${days.map((d) => SHORT[d]).join(', ')} at ${time}`),
  monthly: (dates, time) => `Every month on the ${series(dates.map(ordinal))} at ${time}`,
  /* A one-time task's wall time in its zone, the year written when it is not this year's. */
  once: ({ year, month, day, time }, withYear) => `Once · ${MONTHS[month - 1]} ${day}, ${withYear ? `${year}, ` : ''}${time}`,
  /* The hover text: the whole schedule, then its zone. */
  cronTitle: (cron) => `Cron: ${cron}`,
  onceTitle: (at) => `Once at ${at}`,
  zoneTitle: (what, zone) => `${what} · Time zone: ${zone}`,
  /* How long a one-time task that has run stays, and why. */
  removesIn: { days: (n) => `Removed automatically in ${plural(n, 'day', 'days')}`, hours: (n) => `Removed automatically in ${plural(n, 'hour', 'hours')}`,
    minutes: (n) => `Removed automatically in ${plural(n, 'minute', 'minutes')}`, soon: 'Removed automatically within a minute' },
  removalTitle: (when, days, setting) => `${when ? `Removed around ${when}. ` : ''}One-time tasks stay ${plural(days, 'day', 'days')} after they ran or were missed (${setting}).`,
  /* The button that runs the tasks while VS Code is closed. */
  closedLabel: 'Run While Closed',
  closedStarts: {
    linux: 'Runs scheduled tasks even while VS Code is closed: the system starts the background process at boot and every minute after that.',
    darwin: 'Runs scheduled tasks even while VS Code is closed: the system starts the background process when you log in and every minute after that.',
    win32: 'Runs scheduled tasks even while VS Code is closed: Windows starts the background process when you sign in and every 5 minutes after that.',
  },
  closedOn: 'On now.',
  closedOff: 'Off now: tasks run only while VS Code is open.',
  /* Allowed, while the entry could not be made or is turned off in the system (view.js entryLine). */
  closedBroken: 'Allowed, but not working now: tasks run only while VS Code is open, for the reason on the line under this row.',
  /* What goes between two sentences of a hover text. */
  gap: ' ',
});

const TEXT = Object.freeze({ en: EN, 'zh-cn': Object.freeze({ ...EN, ...require('../l10n/scheduled-tasks.zh-cn') }),
  'zh-tw': Object.freeze({ ...EN, ...require('../l10n/scheduled-tasks.zh-tw') }) });

const langOf = (editor) => language(editor);
const textFor = (lang) => TEXT[lang] || TEXT.en;

module.exports = { langOf, textFor, TEXT };
