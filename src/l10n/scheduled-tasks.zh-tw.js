// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Traditional Chinese for the scheduled tasks' words that follow VS Code's language (src/scheduled-tasks/text.js has the
   English and what each entry is for). */
const DAYS = ['日', '一', '二', '三', '四', '五', '六'];
const pad = (n) => String(n).padStart(2, '0');

module.exports = {
  everyMinute: '每分鐘',
  everyMinutes: (n) => `每 ${n} 分鐘`,
  everyHour: '每小時',
  everyHours: (n) => `每 ${n} 小時`,
  hourlyAt: (minute) => `每小時第 ${minute} 分`,
  daily: (time) => `每天 ${time}`,
  weekdays: (time) => `工作日 ${time}`,
  weekends: (time) => `週末 ${time}`,
  weekly: (days, time) => `每週${days.map((d) => DAYS[d]).join('、')} ${time}`,
  monthly: (dates, time) => `每月 ${dates.join('、')} 日 ${time}`,
  once: ({ year, month, day, time }, withYear) => `一次 · ${withYear ? `${year}-` : ''}${pad(month)}-${pad(day)} ${time}`,
  cronTitle: (cron) => `cron：${cron}`,
  onceTitle: (at) => `一次，${at}`,
  zoneTitle: (what, zone) => `${what} · 時區：${zone}`,
  removesIn: { days: (n) => `${n} 天後自動移除`, hours: (n) => `${n} 小時後自動移除`, minutes: (n) => `${n} 分鐘後自動移除`, soon: '1 分鐘內自動移除' },
  removalTitle: (when, days, setting) => `${when ? `約 ${when} 移除。` : ''}一次性任務執行過或錯過了執行時間，${days} 天後自動移除（${setting}）。`,
  closedLabel: '關閉時也執行',
  closedStarts: {
    linux: 'VS Code 關著時也執行排程任務：系統在開機時啟動背景處理程序，之後每分鐘再啟動一次。',
    darwin: 'VS Code 關著時也執行排程任務：系統在你登入時啟動背景處理程序，之後每分鐘再啟動一次。',
    win32: 'VS Code 關著時也執行排程任務：Windows 在你登入時啟動背景處理程序，之後每 5 分鐘再啟動一次。',
  },
  closedOn: '現在開著。',
  closedOff: '現在關著：排程任務只在 VS Code 開著時執行。',
  closedBroken: '已允許，但現在沒有生效：排程任務只在 VS Code 開著時執行，原因見這一列下面那條。',
  gap: '',
};
