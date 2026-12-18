// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which conversations the Supervisor panel (src/supervisors/view.js) lists and what it names them, by the session
 * table's fields (src/supervisors/window.js): one the conversation host only keeps, idle, after its tab closed is not
 * listed and counts as not open, as the session list counts it closed, while one the
 * host runs a turn in or one a window shows is listed; a row with no title of its own takes the one the supervisors'
 * table keeps for it before its session id; Codex's '(untitled)' counts as no title in the heading, as the other
 * agents' New conversation does, and a row titled so is named so, as the session list names it; and past 500 open
 * conversations the ticked ones are listed first, a ticked one left out counted with those not open.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const conv = (id, title, extra = {}) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, label: 'Codex', title, open: true, onPanel: true,
    activity: 'stopped', lastActiveAt: NOW - 60000, supervises: true, ...extra });
  const sup = (manages) => ({ manages, names: {}, all: false, since: {} });
  const front = { sourceId: 'codex', sessionId: 'S1' };
  const svcOf = (list, tbl, names = {}) => ({ sessions: () => list, titleOf: (k) => names[k] || (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table: tbl, leads: {} }), now: () => NOW });
  const titles = (m) => m.groups.flatMap((g) => g.rows.map((r) => r.title));

  /* ── Kept by the host, idle; running there; shown by a window ── */
  {
    const list = [conv('S1', 'Lead desk'), conv('K1', 'Kept, idle', { onPanel: false }), conv('R1', 'Running in the host', { activity: 'working' }),
      conv('W1', 'Shown in a window'), conv('L1', 'Older table', { onPanel: undefined })];
    const m = view.model(svcOf(list, { 'codex:S1': sup(['codex:K1', 'codex:R1']) }), front, {});
    eq(titles(m).sort(), ['Older table', 'Running in the host', 'Shown in a window'],
      'one the host only keeps, idle, is not listed; one running there and one a window shows are; a table without onPanel goes by open');
    eq([m.count, m.closed], [2, 1], 'and the ticked idle one counts as not open');
  }

  /* ── Titles ── */
  {
    const list = [conv('S1', 'Lead desk'), conv('N1', ''), conv('N2', ''), conv('U1', '(untitled)'), conv('E1', '', { empty: true })];
    const m = view.model(svcOf(list, { 'codex:S1': sup([]) }, { 'codex:N1': 'Named in the table' }), front, {});
    const by = Object.fromEntries(m.groups.flatMap((g) => g.rows.map((r) => [r.key, r.title])));
    eq([by['codex:N1'], by['codex:N2'], by['codex:U1'], by['codex:E1']], ['Named in the table', 'N2', '(untitled)', 'New conversation'],
      'a row with no title takes the one the supervisors\' table keeps, else its session id; one titled (untitled) is named so, as the session list names it; one with no message yet is New conversation');
    const u = view.model(svcOf([conv('S1', '(untitled)')], {}), front, {});
    eq(u.front && u.front.title, '', 'a Codex conversation in front titled (untitled) has no title, so the heading names it this new conversation');
    const said = view.body(u).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    eq([/Managed by this new conversation\b/.test(said), /\(untitled\)/.test(said)], [true, false], 'and the heading reads this new conversation, not (untitled)');
  }

  /* ── Past 500 ── */
  {
    const many = [conv('S1', 'Lead desk')];
    for (let i = 0; i < 520; i++) many.push(conv(`X${String(i).padStart(3, '0')}`, `Open ${i}`, { lastActiveAt: NOW - (i + 1) * 60000 }));
    const ticked = ['codex:X515', 'codex:X519'];
    const m = view.model(svcOf(many, { 'codex:S1': sup(ticked) }), front, {});
    const keysDrawn = m.groups.flatMap((g) => g.rows.map((r) => r.key));
    eq([keysDrawn.length, ticked.every((k) => keysDrawn.includes(k)), keysDrawn.includes('codex:X000'), keysDrawn.includes('codex:X510')], [500, true, true, false],
      'past 500 open conversations, the ticked ones are listed first, then the last active, whatever the table\'s order');
    const m2 = view.model(svcOf(many, { 'codex:S1': sup(many.slice(1, 503).map((c) => c.key)) }), front, {});
    eq([m2.count, m2.closed], [502, 2], 'and ticked ones left out past 500 count with those not open');
  }
};
