// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards (src/attention.js): every conversation announced is kept, in every window, until its conversation no longer
 * needs the user that way, the user looks at it in any window, or a window dismisses it. Then the hand-over to the
 * sources in a running window (src/views.js): with agentPlus.notifications.style on panel, a source that lists
 * showNotices among its features gets the whole list through it, and the focused window shows its plain message only
 * when no source says it has a panel on screen.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const conv = (id, activity, title = id, extra) => Object.assign({ sessionId: id, activity, title, cwd: '/w', running: true,
  state: activity === 'waiting' ? 'prompt' : activity === 'working' ? 'working' : 'idle' }, extra);

module.exports = async ({ eq, tmp, root, wait }) => {
  const at = require(path.join(root, 'src', 'attention.js'));
  const dir = path.join(tmp('cards'), 'attention');
  let clock = 5000000;
  const settle = () => new Promise((r) => setTimeout(r, 30));
  const settings = { enabled: true, finished: true, waiting: true };
  let n = 0;
  const make = (name, { focused = false, looking = [], warmupMs = 0 } = {}) => {
    const w = { focused, looking, shown: [], told: [] };
    w.att = at.createAttention({ dir, windowId: `${name}-0000000${n++}`, now: () => clock, focused: () => w.focused,
      lookedAt: (it) => w.looking.includes(it.sessionId), settings: () => settings, warmupMs, batchMs: 10,
      show: (text) => { w.shown.push(text); }, cardsChanged: (cards) => { w.told.push(cards); } });
    return w;
  };
  const lists = (...cs) => [{ sourceId: 'claude-code', label: 'Claude Code', conversations: cs }];
  const ids = (w) => w.att.cards().map((c) => `${c.sessionId}:${c.kind}`);
  /* Every window reads the folder once, a second apart. */
  const round = async (...ws) => { clock += 1000; for (const w of ws) w.att.refresh(); await settle(); for (const w of ws) w.att.refresh(); };

  const a = make('a', { focused: true }), b = make('b');
  a.att.publish(lists(conv('x', 'working', 'Fix the build'), conv('y', 'working', 'Write the docs')));
  await round(a, b);
  a.att.publish(lists(conv('x', 'waiting', 'Fix the build'), conv('y', 'working', 'Write the docs')));
  const xSince = clock;
  await round(a, b);
  eq([ids(a), ids(b), a.att.cards()[0] && a.att.cards()[0].at, a.att.cards()[0] && a.att.cards()[0].title],
    [['x:waiting'], ['x:waiting'], xSince, 'Fix the build'],
    'a conversation that starts to wait gets a card in every window, timed from when its window first reported it waiting');
  eq(a.told.length && a.told[a.told.length - 1].map((c) => c.sessionId), ['x'], 'and the list is handed over whole when it changes');

  a.att.publish(lists(conv('x', 'waiting', 'Fix the build'), conv('y', 'stopped', 'Write the docs', { unseen: true })));
  await round(a, b);
  clock += at.STABLE_MS;
  await round(a, b);
  eq([ids(a), ids(b)], [['y:finished', 'x:waiting'], ['y:finished', 'x:waiting']], 'a second card goes on top: newest first, in both windows');

  const toldBefore = b.told.length;
  a.att.publish(lists(conv('x', 'waiting', 'Fix the CI build', { steward: true }), conv('y', 'stopped', 'Write the docs', { unseen: true })));
  await round(a, b);
  eq([b.att.cards().map((c) => c.title), b.told.length > toldBefore],
    [['Write the docs', '\u{1F451} Fix the CI build'], true], 'a card follows its conversation: a rename, and the crown of a steward');

  const late = make('late', { warmupMs: 60000 });
  late.att.refresh();
  eq(ids(late), ['y:finished', 'x:waiting'], 'a window that opens shows the cards at once, though it announces nothing in its first seconds');

  a.looking = ['x'];
  await round(a, b, late);
  a.looking = [];
  await round(a, b, late);
  await round(a, b, late);
  eq([ids(a), ids(b), ids(late)], [['y:finished'], ['y:finished'], ['y:finished']],
    'looking at a conversation in the focused window takes its card away in every window, for good, though it still waits');

  const yAt = (b.att.cards().find((c) => c.sessionId === 'y') || {}).at;
  b.att.dismiss('claude-code', 'y');
  eq(ids(b), [], 'Dismiss takes a card away at once in its window');
  await round(a, b, late);
  eq([ids(a), ids(late)], [[], []], 'and in every other window');
  const stale = make('stale');
  fs.writeFileSync(path.join(dir, 'zz-00000009.json'), JSON.stringify({ format: 1, at: clock, items: [], front: [],
    cards: [['claude-code', 'y', 'finished', yAt]], gone: [] }));
  await round(a, b, late, stale);
  eq([ids(a), ids(b), ids(stale)], [[], [], []], 'a window that still lists a dismissed card does not bring it back');
  fs.unlinkSync(path.join(dir, 'zz-00000009.json'));

  a.att.publish(lists(conv('x', 'working', 'Fix the CI build'), conv('y', 'working', 'Write the docs')));
  await round(a, b, late, stale);
  a.att.publish(lists(conv('x', 'working', 'Fix the CI build'), conv('y', 'waiting', 'Write the docs')));
  await round(a, b, late, stale);
  eq([ids(a), ids(b)], [['y:waiting'], ['y:waiting']], 'the same conversation needing the user again later gets a new card');

  a.att.publish(lists(conv('x', 'working', 'Fix the CI build'), conv('y', 'working', 'Write the docs')));
  await round(a, b, late, stale);
  eq([ids(a), ids(b), ids(late)], [[], [], []], 'a card goes once its conversation no longer needs the user');

  a.att.publish(lists(conv('x', 'waiting', 'Fix the CI build'), conv('y', 'waiting', 'Write the docs')));
  await round(a, b, late, stale);
  eq(ids(b).sort(), ['x:waiting', 'y:waiting'], 'two at once');
  late.att.dismissAll();
  await round(a, b, late, stale);
  eq([ids(a), ids(b), ids(late)], [[], [], []], 'Dismiss all takes every card away, in every window');

  settings.enabled = false;
  a.att.publish(lists(conv('x', 'working'), conv('y', 'working')));
  await round(a, b);
  a.att.publish(lists(conv('x', 'waiting'), conv('y', 'working')));
  await round(a, b);
  eq([ids(a), ids(b)], [[], []], 'with notifications off there are no cards');
  settings.enabled = true;
  for (const w of [a, b, late, stale]) w.att.dispose();

  /* A window that is not focused keeps the cards and shows no message; the focused one shows it once. */
  {
    const d2 = path.join(tmp('cards2'), 'attention');
    const mk = (name, focused) => {
      const w = { focused, shown: [] };
      w.att = at.createAttention({ dir: d2, windowId: `${name}-00000000`, now: () => clock, focused: () => w.focused, settings: () => settings,
        warmupMs: 0, batchMs: 10, show: (text) => { w.shown.push(text); } });
      return w;
    };
    const p = mk('p', true), q = mk('q', false);
    p.att.publish(lists(conv('z', 'working', 'Quick one')));
    await round(p, q);
    p.att.publish(lists(conv('z', 'waiting', 'Quick one')));
    await round(p, q);
    eq([p.shown, q.shown, ids(q)], [['"Quick one" is waiting for you.'], [], ['z:waiting']],
      'the focused window shows its message once, and the other window keeps the card without one');
    p.att.dispose(); q.att.dispose();
  }

  /* In a running window. */
  const run = async ({ style, features = ['showNotices'], answer = true, has = true }) => {
    const b = boot(root, tmp, { config: style ? { 'agentPlus.notifications.style': style } : {},
      viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 20, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    b.vscode.window.state = { focused: true };
    const handed = [], options = [];
    const source = { protocol: 1, features, id: 'claude-code', label: 'Claude Code', listConversations: async () => [],
      listAllConversations: async () => [conv('n', 'waiting', 'Needs you')], open: async () => 'here' };
    if (has) source.showNotices = (cards, o) => { handed.push(cards); options.push(o); return answer; };
    b.api.registerSource(source);
    const said = () => b.control.state.said.filter((m) => /waiting for you/.test(m.message)).map((m) => m.message);
    const lastHanded = () => (handed.length ? handed[handed.length - 1] : null);
    /* The message, when there is one, is shown in the same pass that hands the card over. */
    for (let i = 0; i < 100 && !said().length && !(lastHanded() && lastHanded().length); i++) await wait(50);
    return { b, handed, said, lastHanded, lastOptions: () => (options.length ? options[options.length - 1] : null) };
  };
  {
    const r = await run({ style: 'panel' });
    const card = r.lastHanded() && r.lastHanded()[0];
    eq([r.said(), card && [card.sourceId, card.sessionId, card.kind, card.title, card.agent, typeof card.at]],
      [[], ['claude-code', 'n', 'waiting', 'Needs you', '', 'number']],
      'with the style on panel, a source with a panel on screen gets the card, and no message is shown');
    await r.b.vscode.commands.executeCommand('agentPlus.dismissAttention', 'claude-code', 'n');
    eq(r.lastHanded(), [], 'agentPlus.dismissAttention takes the card away and hands over the shorter list');
    r.b.close();
  }
  {
    const r = await run({ style: 'panel', answer: false });
    eq([r.said(), (r.lastHanded() || []).length], [['"Needs you" is waiting for you.'], 1],
      'a source with no panel on screen still gets the card, and the focused window shows its message');
    r.b.close();
  }
  {
    const r = await run({ style: 'panel', features: [] });
    eq([r.said(), r.handed.length], [['"Needs you" is waiting for you.'], 0],
      'a source that does not list showNotices among its features is not asked, and the message is shown');
    r.b.close();
  }
  {
    const r = await run({ style: 'popup' });
    eq([r.said(), r.handed.every((c) => c.length === 0)], [['"Needs you" is waiting for you.'], true],
      'with the style left at popup, the message is shown as before and the sources are handed no cards');
    r.b.close();
  }
  /* How the cards show: agentPlus.notifications.cards, handed over with the list, chosen with its command, and shown in a
     status bar entry while the style is panel. */
  {
    const r = await run({ style: 'panel' });
    const { b } = r;
    const entry = () => b.control.state.status.find((s) => s.id === 'agentPlus.cardMode') || {};
    eq(r.lastOptions(), { mode: 'normal' }, 'the cards are handed over with the mode, normal unless agentPlus.notifications.cards says otherwise');
    eq([entry().shown, entry().text, entry().command, /1 card kept/.test(String(entry().tooltip || ''))],
      [true, '$(bell) Normal', 'agentPlus.chooseCardMode', true], 'with the style on panel a status bar entry names the mode and the cards kept, and opens the choice');
    let listed = null;
    b.control.state.onQuickPick = (qp) => { listed = qp.items.map((i) => i.mode); qp.accept(qp.items.find((i) => i.mode === 'folded')); };
    await b.vscode.commands.executeCommand('agentPlus.chooseCardMode');
    eq([listed, b.control.state.config['agentPlus.notifications.cards']], [['normal', 'folded', 'quiet'], 'folded'],
      'the command lists the three modes and writes the one picked as the setting');
    b.control.changeConfig(['agentPlus.notifications.cards']);
    eq([r.lastOptions(), entry().text], [{ mode: 'folded' }, '$(fold) Folded'], 'and the cards are handed over again with that mode, which the entry shows');
    const picks = b.control.state.quickPicks.length;
    await b.vscode.commands.executeCommand('agentPlus.chooseCardMode', 'quiet');
    b.control.changeConfig(['agentPlus.notifications.cards']);
    eq([b.control.state.config['agentPlus.notifications.cards'], b.control.state.quickPicks.length - picks, r.lastOptions(), entry().text],
      ['quiet', 0, { mode: 'quiet' }, '$(bell-slash) Do not disturb'], 'a mode named with the command is set without asking');
    eq((r.lastHanded() || []).length, 1, 'in every mode the cards are kept and handed over');
    b.control.state.config['agentPlus.notifications.style'] = 'popup';
    b.control.changeConfig(['agentPlus.notifications.style']);
    eq(entry().shown, false, 'with the style back at popup the entry goes');
    r.b.close();
  }
  {
    const pkg = require(path.join(root, 'package.json'));
    const prop = pkg.contributes.configuration.properties['agentPlus.notifications.style'];
    eq([prop && prop.enum, prop && prop.default, pkg.contributes.commands.some((c) => c.command === 'agentPlus.dismissAttention')],
      [['popup', 'panel'], 'popup', true], 'agentPlus.notifications.style is popup or panel, popup by default, and the dismiss command is declared');
    const mode = pkg.contributes.configuration.properties['agentPlus.notifications.cards'];
    eq([mode && mode.enum, mode && mode.default, pkg.contributes.commands.some((c) => c.command === 'agentPlus.chooseCardMode')],
      [['normal', 'folded', 'quiet'], 'normal', true], 'agentPlus.notifications.cards is normal, folded or quiet, normal by default, and its command is declared');
  }
};
