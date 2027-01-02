// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Simplified Chinese for the scheduled tasks' words that follow VS Code's language (src/scheduled-tasks/text.js has the
   English and what each entry is for). */
const DAYS = ['日', '一', '二', '三', '四', '五', '六'];
const pad = (n) => String(n).padStart(2, '0');

module.exports = {
  everyMinute: '每分钟',
  everyMinutes: (n) => `每 ${n} 分钟`,
  everyHour: '每小时',
  everyHours: (n) => `每 ${n} 小时`,
  hourlyAt: (minute) => `每小时第 ${minute} 分`,
  daily: (time) => `每天 ${time}`,
  weekdays: (time) => `工作日 ${time}`,
  weekends: (time) => `周末 ${time}`,
  weekly: (days, time) => `每周${days.map((d) => DAYS[d]).join('、')} ${time}`,
  monthly: (dates, time) => `每月 ${dates.join('、')} 日 ${time}`,
  once: ({ year, month, day, time }, withYear) => `一次 · ${withYear ? `${year}-` : ''}${pad(month)}-${pad(day)} ${time}`,
  cronTitle: (cron) => `cron：${cron}`,
  onceTitle: (at) => `一次，${at}`,
  zoneTitle: (what, zone) => `${what} · 时区：${zone}`,
  removesIn: { days: (n) => `${n} 天后自动移除`, hours: (n) => `${n} 小时后自动移除`, minutes: (n) => `${n} 分钟后自动移除`, soon: '1 分钟内自动移除' },
  removalTitle: (when, days, setting) => `${when ? `约 ${when} 移除。` : ''}一次性任务运行过或者错过了运行时间，${days} 天后自动移除（${setting}）。`,
  closedLabel: '关闭时也运行',
  closedStarts: {
    linux: 'VS Code 关着时也运行定时任务：系统在开机时启动后台进程，之后每分钟再拉起一次。',
    darwin: 'VS Code 关着时也运行定时任务：系统在你登录时启动后台进程，之后每分钟再拉起一次。',
    win32: 'VS Code 关着时也运行定时任务：Windows 在你登录时启动后台进程，之后每 5 分钟再拉起一次。',
  },
  closedOn: '现在开着。',
  closedOff: '现在关着：定时任务只在 VS Code 开着时运行。',
  closedBroken: '已允许，但现在没有生效：定时任务只在 VS Code 开着时运行，原因见这一行下面那条。',
  gap: '',
};
