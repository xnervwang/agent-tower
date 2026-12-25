// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rows handed to another conversation on the plan bar: waiting rows with `waitingOn: session` get a bubble of their own,
 * before the clock of the other waiting rows (src/plan-summary.js gives `handoff` and each open row's `waitingOn`,
 * shared/page/plan-bar.js draws them), with its words in English, Simplified and Traditional Chinese.
 */
const path = require('path');
const { stand } = require('../page-stand');

module.exports = async ({ eq, root, wait }) => {
  const { summarize, MAX_OPEN } = require(path.join(root, 'src', 'plan-summary.js'));
  const bar = require(path.join(root, 'shared', 'page', 'plan-bar.js'));
  const X = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61', Y = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a62';
  const row = (title, state, more = {}) => Object.assign({ title, state }, more);
  const to = (sessionId, title) => ({ kind: 'session', key: 'codex:' + sessionId, sourceId: 'codex', sessionId, title });
  const plan = (nodes) => ({ session: 's', file: '', nodes, error: '' });
  const live = { [X]: { title: 'Review the parser', doing: ['Read the diff'] }, [Y]: { title: 'Port the tests', doing: [] } };
  const waitedFor = (sourceId, sessionId) => live[sessionId] || null;

  /* The core's summary: how many rows are handed off, and which open rows. */
  const s = summarize(plan([
    row('Export', 'doing'),
    row('Wait for review', 'waiting', { waitingOn: 'session', awaits: to(X, 'Review') }),
    row('CI', 'waiting', { waitingOn: 'build' }),
    row('Which month', 'waiting', { waitingOn: 'user', question: 'This month or last month?' }),
    row('Wait for the tests', 'waiting', { waitingOn: 'session', awaits: to(Y, 'Tests') }),
  ]), { waitedFor });
  eq([s.counts.waiting, s.asking.waiting, s.handoff, s.open.map((r) => [r.number, r.waitingOn || ''])],
    [4, 1, 2, [['1', ''], ['2', 'session'], ['3', 'build'], ['4', 'user'], ['5', 'session']]],
    'the summary counts the waiting rows handed to another conversation, and each open row says what it waits on');
  {
    const run = (n, prefix, more) => Array.from({ length: n }, (_, i) => row(prefix + ' ' + (i + 1), 'waiting', more));
    const many = summarize(plan(run(32, 'Build', { waitingOn: 'build' }).concat(run(33, 'Handed', { waitingOn: 'session', awaits: to(X, 'Review') }))),
      { waitedFor });
    const of = (on) => many.open.filter((r) => r.waitingOn === on).length;
    eq([many.handoff, of('build'), of('session'), MAX_OPEN], [33, 30, 30, 30],
      'open holds the first 30 handed-off rows as it does each bubble\'s, however many other waiting rows come before them');
  }

  /* The bar's model. */
  const en = bar.model(s, 600, false, 'en');
  const items = (m, k) => m.lists[k].rows.map((r) => [r.state, r.text, r.wait || '']);
  eq([en.bubbles, en.questions], [[{ state: 'doing', n: 1 }, { state: 'handoff', n: 2 }, { state: 'waiting', n: 1 }], '1 to decide'],
    'handed-off rows get their own bubble before the clock; the clock keeps the other waiting rows, and the question mark the user\'s');
  eq([en.lists.handoff.head, items(en, 'handoff'), items(en, 'waiting')],
    ['2 rows handed to other conversations',
      [['handoff', '2 Wait for review', 'waiting for "Review the parser"'], ['handoff', '5 Wait for the tests', 'waiting for "Port the tests"']],
      [['waiting', '3 CI', '']]],
    'its hover list has its rows, each naming the conversation it waits for; the clock\'s list no longer has them');
  eq(items(en, '').map((r) => r[0]), ['doing', 'handoff', 'waiting', 'question', 'handoff'],
    'in the list of all open rows, a handed-off row has the bubble\'s icon');
  eq(en.label, 'Work plan: 1 doing, 2 rows handed to other conversations, 1 waiting; 1 question waits for your answer',
    'the spoken label names them');
  const zh = bar.model(s, 600, false, 'zh-CN'), tw = bar.model(s, 600, false, 'zh-TW');
  eq([zh.lists.handoff.head, tw.lists.handoff.head, zh.label.split(', ')[1], tw.label.split(', ')[1],
    bar.model(summarize(plan([row('One', 'waiting', { waitingOn: 'session', awaits: to(X, 'Review') })]), { waitedFor }), 600, false, 'en').lists.handoff.head],
  ['交给别的对话 2 行', '交給別的對話 2 行', '交给别的对话 2 行', '交給別的對話 2 行', '1 row handed to another conversation'],
  'the words in Simplified and Traditional Chinese, and in English for one row');
  {
    const old = JSON.parse(JSON.stringify(s));
    delete old.handoff;
    old.open.forEach((r) => { delete r.waitingOn; });
    eq(bar.model(old, 600, false, 'en').bubbles, [{ state: 'doing', n: 1 }, { state: 'waiting', n: 3 }],
      'a summary from a core without `handoff` keeps every waiting row under the clock');
  }

  /* In a page. */
  const doc = stand();
  const b = bar.create(doc, { lang: 'zh-CN' });
  doc.body.appendChild(b.el);
  b.fit(600);
  b.update(s);
  const bubbles = b.el.all((c) => c.className === 'apb-b');
  const shape = (e) => { const i = e.find('apb-icon'); return i ? i.innerHTML : ''; };
  /* The doing icon's colour: blue, with black mixed in where a light theme sets --apb-deep-doing. */
  const DOING_INK = 'color-mix(in srgb, ' + bar.COLOR.doing + ', black var(--apb-deep-doing, 0%))';
  eq([bubbles.map((x) => x.getAttribute('data-state') + ' ' + x.textContent), bubbles[1].style.background, bubbles[1].style.border,
    bubbles[1].style.color, bubbles[1].getAttribute('data-outline'), bubbles[0].getAttribute('data-outline'), bubbles[2].style.background,
    bubbles[1].find('apb-icon').style.color, bubbles[2].find('apb-icon').style.color, shape(bubbles[1]) === bar.ICON.handoff],
  [['doing 1', 'handoff 2', 'waiting 1'], 'transparent', '1px solid ' + DOING_INK, DOING_INK, '', null,
    'color-mix(in srgb, ' + bar.COLOR.waiting + ' var(--apb-quiet), transparent)', DOING_INK, bar.COLOR.waiting, true],
  'the bubble shows the arrow out of a box and its count as a 1px outline in the blue of the doing bubble with no fill, its icon and number in that blue, darkened as doing is in a light theme; the solid bubbles keep their tint');
  bubbles[1].fire('mouseover');
  await wait(bar.HOVER_MS + 50);
  const list = doc.body.childNodes[1];
  eq([list.find('apb-head').textContent, list.all((n) => n.className === 'apb-wait').map((n) => n.textContent),
    list.all((n) => n.className === 'apb-li').map((n) => n.find('apb-icon').style.color)],
    ['交给别的对话 2 行', ['在等「Review the parser」', '在等「Port the tests」'], [DOING_INK, DOING_INK]],
    'hovering it lists its rows under its heading, each with the conversation it waits for and its icon in the doing blue');
  b.destroy();
};
