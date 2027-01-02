// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What's contributing to your limits usage? in a Claude Code page's Account and usage: the engine keeps what the
 * program's get_usage answer says made up the usage (src/engines/claude/account.js behaviorsOf) and gives it to the
 * dialog for every sign-in but a cloud provider's, as Claude Code's dialog shows it (detailsOf); the page words it as
 * the panel's new look does, the advice and the skills, subagents, plugins and MCP servers by their share
 * (media/claude-extras.js insightsView), and draws it under Usage once the answer has come (drawUsage, drawInsights).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const account = require('../../../src/engines/claude/account.js');
const X = require('../../media/claude-extras.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const ENGINE = fs.readFileSync(path.join(ROOT, 'src', 'engines', 'claude', 'account.js'), 'utf8');
const EXTRAS = fs.readFileSync(path.join(ROOT, 'chat', 'media', 'claude-extras.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'chat', 'media', 'claude-extras.css'), 'utf8');

const BEHAVIORS = {
  day: { behaviors: [{ key: 'cache_miss', pct: 34.4 }, { key: 'long_context', pct: 4 }, { key: 'no_words_for_it', pct: 50 }, { pct: 20 }],
    skills: [{ name: 'release-notes', pct: 22.6 }, { name: '', pct: 9 }, { name: 'deploy-check', pct: 6.2 }], agents: [{ name: 'Explore', pct: 12.1 }],
    plugins: [{ name: 'agent-work-plan', pct: 4.8 }], mcp_servers: [{ name: 'github', pct: 8.4 }, { name: 'tracker', pct: 'much' }], fix: { keys: ['cache_miss'], messages: ['/compact'] } },
  week: { recommendations: [{ key: 'cron', pct: 12, title: 'Review sessions active over many hours', detail: 'whole sessions with requests in 8 or more separate hours' }],
    skills: [{ name: 'release-notes', pct: 150 }] },
};

test('the engine keeps what made up the usage of the last day and week, and nothing it cannot read', () => {
  const b = account.behaviorsOf(BEHAVIORS);
  assert.deepEqual(b.day.behaviors, [{ key: 'cache_miss', pct: 34.4 }, { key: 'long_context', pct: 4 }, { key: 'no_words_for_it', pct: 50 }]);
  assert.equal(b.day.recommendations, null, 'no advice of the program\'s own that day');
  assert.deepEqual(b.day.skills, [{ name: 'release-notes', pct: 22.6 }, { name: 'deploy-check', pct: 6.2 }], 'an entry with no name is left out');
  assert.deepEqual(b.day.mcp_servers, [{ name: 'github', pct: 8.4 }], 'and one with no share');
  assert.deepEqual(b.week.recommendations, [{ key: 'cron', pct: 12, title: 'Review sessions active over many hours', detail: 'whole sessions with requests in 8 or more separate hours' }]);
  assert.deepEqual(b.week.skills, [{ name: 'release-notes', pct: 100 }], 'a share is at most the whole');
  assert.equal(account.behaviorsOf(null), null);
  assert.equal(account.behaviorsOf({}), null, 'an answer with neither window');
});

test('the dialog gets them for every sign-in but a cloud provider\'s, as Claude Code\'s dialog shows them', () => {
  const report = { session: {}, behaviors: BEHAVIORS };
  for (const method of ['claudeAi', 'apiKey', 'authToken']) assert.ok(account.detailsOf({ sessionId: 's', login: { method }, report }).behaviors, method);
  for (const method of account.CLOUD) assert.equal(account.detailsOf({ sessionId: 's', login: { method }, report }).behaviors, null, method);
  assert.equal(account.detailsOf({ sessionId: 's', login: { method: 'claudeAi' }, report: null }).behaviors, null, 'none before an answer');
  assert.match(ENGINE, /e\.report = \{ session, subscription_type: r\.subscription_type, rate_limits_available: r\.rate_limits_available, rate_limits: r\.rate_limits, behaviors: r\.behaviors, at: now\(\) \};/,
    'each get_usage answer\'s are kept with its other figures');
  assert.match(ENGINE, /e\.report = \{ \.\.\.e\.report, subscription_type: undefined, rate_limits_available: false, rate_limits: undefined, behaviors: undefined \};/,
    'and dropped with them when the window signs in or out');
});

test('the page words them as the panel\'s new look does: the advice, and the skills, subagents, plugins and MCP servers by their share', () => {
  const v = X.insightsView(account.behaviorsOf(BEHAVIORS));
  assert.deepEqual(v.day.advice, [{ key: 'cache_miss', title: 'Compact before you step away', detail: '', pct: 34 }],
    'a kind of use over a tenth, in the panel\'s words; one under a tenth, and one the panel has no words for, have none');
  assert.deepEqual(v.day.uses, [{ kind: 'Skill', name: '/release-notes', pct: 23 }, { kind: 'Subagent', name: 'Explore', pct: 12 }, { kind: 'MCP', name: 'github', pct: 8 },
    { kind: 'Skill', name: '/deploy-check', pct: 6 }, { kind: 'Plugin', name: 'agent-work-plan', pct: 5 }], 'the largest share first, a skill as /<name>, each share a whole percent');
  assert.deepEqual(v.week.advice, [{ key: 'cron', title: 'Review sessions active over many hours', detail: 'whole sessions with requests in 8 or more separate hours', pct: 12 }],
    'the program\'s own advice where it gives it');
  assert.deepEqual(v.week.uses, [{ kind: 'Skill', name: '/release-notes', pct: 100 }]);
  assert.deepEqual(X.insightsView({ day: { behaviors: [{ key: 'cron', pct: 10 }] }, week: null }).day.advice.map((a) => a.title), ['Review sessions active over many hours'],
    'a tenth is enough');
  assert.equal(X.insightsView({ day: { behaviors: [{ key: 'cron', pct: 9.9 }], skills: [] }, week: { skills: [] } }), null, 'nothing to show in either window: no part');
  assert.equal(X.insightsView(null), null);
  assert.equal(X.INSIGHT_SHOWN, 5, 'five show before Show N more');
});

test('the dialog draws the part under Usage once the answer has come, with Day and Week and Show N more', () => {
  assert.match(EXTRAS, /const insights = waiting \? null : insightsView\(d && d\.behaviors\);\s*return waiting && !v\.account\.length \? \[use\] : \[acct, use, \.\.\.\(insights \? \[drawInsights\(insights\)\] : \[\]\)\];/);
  const at = EXTRAS.indexOf('function drawInsights(v) {');
  assert.ok(at > 0);
  const body = EXTRAS.slice(at, EXTRAS.indexOf('\n    }\n', EXTRAS.indexOf('paint();', at)));
  assert.match(body, /section\(INSIGHT_TITLE\)/, 'the part\'s heading in sight');
  assert.match(body, /el\('span', 'cl-section-title cl-spoken', INSIGHT_USES\)/, 'the list\'s heading for a screen reader alone, as the panel has it');
  assert.match(body, /const folds = w\.uses\.length > INSIGHT_SHOWN \+ 1;/, 'Show N more once there are more than one over five');
  assert.match(body, /insightAll \? 'Show less' : `Show \$\{w\.uses\.length - INSIGHT_SHOWN\} more`/);
  assert.match(body, /b\.setAttribute\('aria-pressed', String\(b\.dataset\.period === insightPeriod\)\)/, 'Day and Week say which is picked');
});

test('Show N more is the panel\'s fold button: its words and the small caret after them, turned down, and up on Show less', () => {
  const at = EXTRAS.indexOf('function drawInsights(v) {');
  const body = EXTRAS.slice(at, EXTRAS.indexOf('\n    }\n', EXTRAS.indexOf('paint();', at)));
  assert.match(body, /more\.setAttribute\('aria-expanded', String\(insightAll\)\);\s*more\.append\(Signs\.sign\('chevron'\)\);/,
    'the caret in lines after the words, the button saying whether the list is open');
  const rule = (sel) => { const i = CSS.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  const more = rule('.cl-insight-more');
  assert.match(more, /padding: 3px 7px;/, 'room round its words, as the panel\'s');
  assert.match(more, /margin: 2px 0 0 -8px;/, 'set out to the left by its padding and edge, so that its words line up with the rows\'');
  assert.match(more, /color: var\(--at-ink-quiet, var\(--muted\)\);/, 'in the quiet ink');
  assert.match(more, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/, 'a step smaller, the panel\'s secondary size');
  assert.match(rule('.cl-insight-more:hover'), /background: var\(--at-fill-hover\);/, 'on the hover fill under the pointer');
  const caret = rule('body[data-look="panel"] .cl-insight-more > .cl-sign-chevron');
  assert.match(caret, /width: var\(--small\);\s*height: var\(--small\);/, 'the panel\'s small icon size');
  assert.match(caret, /rotate: 90deg;/, 'turned to point down');
  assert.match(rule('body[data-look="panel"] .cl-insight-more[aria-expanded="true"] > .cl-sign-chevron'), /rotate: -90deg;/, 'and up once it says Show less');
  assert.match(rule('body[data-look="panel"] .cl-cover > .cl-dialog-box.cl-usage-box > .cl-dialog-content'), /margin-left: -8px;\s*padding-left: 8px;/,
    'what scrolls in the dialog reaches into its padding, so that the fill set out to the left of the rows is not cut off');
});
