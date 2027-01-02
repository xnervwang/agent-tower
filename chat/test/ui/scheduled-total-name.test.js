// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One word for what is set to send a conversation prompts at its times: "scheduled". The pill under the message box
 * counts a Claude Code conversation's scheduled prompts, a wake-up and Agent Tower's scheduled tasks as
 * "N scheduled", on every page; the Agent map view's table of them is headed Scheduled, and the line from such a card
 * back to the conversation is "scheduled" in the legend. The two sections of the /tasks dialog keep their names,
 * Scheduled prompts (Claude Code's own) and Scheduled tasks (Agent Tower's), and the handbook calls the table by its
 * name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const D = require('../../media/agent-map-detail');
const G = require('../../media/agent-map-graph.js');
const T = require('../../media/agent-map-tables.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..', '..');
const PAGE = chatText.script();
const map = (o) => ({ shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
const NOW = 1_800_000_000_000;

test('the pill counts what is scheduled as "N scheduled" on every page', () => {
  assert.equal(C.mapSummary(map({ scheduled: [{}], schedules: [{}] }), 'Claude Code'), '2 scheduled', 'a Claude Code conversation: its scheduled prompts with the scheduled tasks');
  assert.equal(C.mapSummary(map({ detached: [{}], scheduled: [{}] }), 'Claude Code'), '1 detached · 1 scheduled');
  for (const agent of ['Codex', 'OpenCode', 'Antigravity']) {
    assert.equal(C.mapSummary(map({ wakeups: [{ paused: false }] }), agent), '1 scheduled', `${agent}: a wake-up`);
    assert.equal(C.mapSummary(map({ wakeups: [{}], schedules: [{}] }), agent), '2 scheduled', `${agent}: a wake-up and a scheduled task`);
  }
  assert.equal(D.pillWords(map({ scheduled: [{}, {}] })), '2 scheduled', 'the Claude Code page\'s own words for the pill');
  for (const words of [C.mapSummary(map({ scheduled: [{}] }), 'Claude Code'), C.mapSummary(map({ wakeups: [{}] }), 'Codex'), D.pillWords(map({ scheduled: [{}] }))]) {
    assert.doesNotMatch(words, /timer/, 'no "timer" on the pill');
  }
});

test('the table is headed Scheduled, the legend\'s line "scheduled"; the dialog\'s two sections keep their names', () => {
  const m = { wakeups: [{ key: 'wakeup:0:w1', kind: 'wakeup', prompt: 'Look at the build.', everyMinutes: 1, nextMs: NOW + 60000, expiresMs: NOW + 3600000, paused: false }] };
  const title = (lang) => T.tables(G.build({ map: m, links: { rows: [] }, me: {}, now: NOW, lang }), { lang }).find((t) => t.key === 'timers').title;
  assert.deepStrictEqual([title('en'), title('zh')], ['Scheduled', '定时']);
  assert.deepStrictEqual([G.wordsOf('en').legend.timer, G.wordsOf('zh').legend.timer], ['scheduled', '定时']);
  assert.match(PAGE, /mapSection\('map-scheduled', 'Scheduled prompts', /);
  assert.match(PAGE, /mapSection\('map-sched', 'Scheduled tasks', /);
});

test('the handbook names the table Scheduled and the pill "N scheduled"', () => {
  const docs = ['chat.md', 'scheduled-tasks-manage.md', 'codex.md'].map((f) => fs.readFileSync(path.join(ROOT, 'docs', f), 'utf8')).join('\n');
  assert.doesNotMatch(docs, /\*\*Timers\*\*/, 'no table called Timers');
  assert.doesNotMatch(docs, /\b1 timer pill\b/, 'no pill saying timer');
  assert.match(docs, /\*\*Scheduled\*\*/);
});
