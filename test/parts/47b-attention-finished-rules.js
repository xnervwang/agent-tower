// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which stops with an unread reply are announced (src/attention.js). Not one that no VS Code window shows, one that a
 * supervisor manages, one whose latest turn a supervisor's message for the user started, or a temporary one; a wait is
 * announced in each of those cases. A conversation a window shows, whose latest turn the user started, is announced as
 * before. A window of an older version, which does not write those marks, is read as having none of them, and one that
 * does not mark the conversations it shows is read as one that may show it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const at = require(path.join(root, 'src', 'attention.js'));
  const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  let clock = 7000000;
  const settings = { enabled: true, finished: true, waiting: true };
  const conv = (id, activity, more = {}) => Object.assign({ sessionId: id, state: 'idle', activity, unseen: activity === 'stopped', title: id, cwd: '/w',
    running: true }, more);
  const lists = (...cs) => [{ sourceId: 'claude-code', label: 'Claude Code', conversations: cs }];
  /* A window of this version: `shows` the ids it shows, `led` those it knows a supervisor manages, `temp` the temporary
     ones. */
  const win = (dir, name, { focused = false, shows = [], led = [], temp = [] } = {}) => {
    const w = { shown: [] };
    w.att = at.createAttention({ dir, windowId: `${name}-00000000`, now: () => clock, focused: () => focused, settings: () => settings,
      warmupMs: 0, batchMs: 10, shownHere: (it) => shows.includes(it.sessionId), led: (it) => led.includes(it.sessionId),
      temporary: (it) => temp.includes(it.sessionId), show: (text) => { w.shown.push(text); } });
    return w;
  };
  /* A window of an older version, as a file it would write: `marksShown` false for one older than the `here` mark. */
  const oldWindow = (dir, name, items, { marksShown = true } = {}) => {
    fs.mkdirSync(dir, { recursive: true });
    const d = Object.assign({ format: 1, at: clock, items, front: [], settled: [] }, marksShown ? { needs: [], quiet: [], project: 'old' } : {});
    fs.writeFileSync(path.join(dir, `${name}-00000000.json`), JSON.stringify(d));
  };
  const item = (id, activity, more = {}) => Object.assign({ sourceId: 'claude-code', source: 'Claude Code', sessionId: id, state: 'idle', activity,
    unseen: activity === 'stopped', title: id, cwd: '/w', lastActiveAt: 0 }, more);
  /* `before` then `after` through the focused window (which lists the conversation unless `listed` is false) and, with
     `viewer`, an unfocused one that lists it too; `old(phase)` writes an older window's file before each step. Returns
     what the focused window showed once the stable period is over. */
  const scene = async (name, { shows = [], led = [], temp = [], before, after, viewer = true, listed = true, old = null }) => {
    const dir = path.join(tmp(name), 'attention');
    const front = win(dir, 'a', { focused: true, led, temp });
    const back = viewer ? win(dir, 'b', { shows, led, temp }) : null;
    const step = async (c, phase) => {
      if (old) old(dir, phase);
      if (back) back.att.publish(lists(c));
      front.att.publish(listed ? lists(c) : lists());
      front.att.refresh(); await settle(); front.att.refresh();
    };
    await step(before, 'before');
    clock += 1000;
    await step(after, 'after');
    clock += at.STABLE_MS;
    await step(after, 'after');
    await settle();
    front.att.refresh();
    front.att.dispose();
    if (back) back.att.dispose();
    return front.shown;
  };
  const waits = (id) => [`"${id}" is waiting for you.`];

  eq(await scene('plain', { shows: ['plain'], before: conv('plain', 'working'), after: conv('plain', 'stopped') }), ['"plain" finished.'],
    'a conversation another window shows, stopped after a turn the user started with a reply not read, is announced');

  eq(await scene('none', { viewer: false, before: conv('none', 'working'), after: conv('none', 'stopped') }), [],
    'one no window shows, running on with no tab, is not announced when it stops with a reply not read');
  eq(await scene('none-wait', { viewer: false, before: conv('none-wait', 'working'), after: conv('none-wait', 'waiting') }), waits('none-wait'),
    'one no window shows is announced when it starts to wait for the user');

  eq(await scene('led', { shows: ['led'], led: ['led'], before: conv('led', 'working'), after: conv('led', 'stopped') }), [],
    'one a supervisor manages is not announced when it stops with a reply not read');
  eq(await scene('led-wait', { shows: ['led-wait'], led: ['led-wait'], before: conv('led-wait', 'working'), after: conv('led-wait', 'waiting') }),
    waits('led-wait'), 'one a supervisor manages is announced when it starts to wait for the user');

  eq(await scene('relay', { shows: ['relay'], before: conv('relay', 'working'), after: conv('relay', 'stopped', { lastTurnBySupervisor: true }) }), [],
    'one whose latest turn a supervisor\'s message for the user started is not announced when it stops with a reply not read');
  eq(await scene('relay-wait', { shows: ['relay-wait'], before: conv('relay-wait', 'working'),
    after: conv('relay-wait', 'waiting', { lastTurnBySupervisor: true }) }), waits('relay-wait'),
  'one whose latest turn a supervisor\'s message started is announced when it waits for the user');

  eq(await scene('temp', { shows: ['temp'], temp: ['temp'], before: conv('temp', 'working'), after: conv('temp', 'stopped') }), [],
    'a temporary conversation is not announced when it stops with a reply not read');
  eq(await scene('temp-wait', { shows: ['temp-wait'], temp: ['temp-wait'], before: conv('temp-wait', 'working'), after: conv('temp-wait', 'waiting') }),
    waits('temp-wait'), 'a temporary conversation is announced when it starts to wait for the user');

  /* An older window that shows the conversation and writes none of the new marks: no supervisor, not temporary, a turn
     the user started; the focused window here does not list it. */
  const oldShows = (id) => (dir, phase) => oldWindow(dir, 'c', [item(id, phase === 'before' ? 'working' : 'stopped', { here: true, lastActiveAt: clock })]);
  eq(await scene('old', { viewer: false, listed: false, before: conv('old', 'working'), after: conv('old', 'stopped'),
    old: oldShows('old') }), ['"old" finished.'], 'a report from an older window, which writes no supervisor or temporary mark, reads as having neither');
  /* One older still, from before windows marked what they show: it may show the conversation, so it is not taken for one
     no window shows. */
  const oldest = (id) => (dir, phase) => oldWindow(dir, 'c', [item(id, phase === 'before' ? 'working' : 'stopped', { lastActiveAt: clock })], { marksShown: false });
  eq(await scene('oldest', { viewer: false, listed: false, before: conv('oldest', 'working'), after: conv('oldest', 'stopped'), old: oldest('oldest') }),
    ['"oldest" finished.'], 'a report from a window that does not mark what it shows does not count as no window showing it');
  eq(await scene('oldest-led', { viewer: false, before: conv('oldest-led', 'working'), after: conv('oldest-led', 'stopped'), led: ['oldest-led'],
    old: oldest('oldest-led') }), [], 'while a window of this version that knows its supervisor reports it too, its supervisor still counts');

  /* What a window writes: the marks only when true, and only on a conversation that has stopped. */
  const dir = path.join(tmp('written'), 'attention');
  const w = win(dir, 'd', { shows: ['s1', 's2'], led: ['s1', 'w1'], temp: ['s1', 'w1'] });
  w.att.publish(lists(conv('s1', 'stopped', { lastTurnBySupervisor: true }), conv('s2', 'stopped'), conv('w1', 'working', { lastTurnBySupervisor: true })));
  const file = JSON.parse(fs.readFileSync(path.join(dir, 'd-00000000.json'), 'utf8'));
  const pick = (id) => { const x = file.items.find((it) => it.sessionId === id) || {}; return [x.led, x.temp, x.lastTurnBySupervisor]; };
  eq([pick('s1'), pick('s2'), pick('w1')], [[true, true, true], [undefined, undefined, undefined], [undefined, undefined, true]],
    'a window marks a stopped conversation it knows a supervisor manages or that is temporary, and any whose latest turn a supervisor started');
  w.att.dispose();

  /* The conversation's source gives lastTurnBySupervisor, and the conversations the conversation host runs with no tab
     keep it. */
  const sources = require(path.join(root, 'src', 'sources.js'));
  eq(sources.conversations([{ sessionId: 'a', title: 'a', lastTurnBySupervisor: true }, { sessionId: 'b', title: 'b' }]).map((c) => c.lastTurnBySupervisor),
    [true, undefined], 'a source\'s conversation keeps lastTurnBySupervisor only when it is true');
  const { createUnshown } = require(path.join(root, 'src', 'unshown-runs.js'));
  const u = createUnshown({ now: () => clock });
  const got = u.lists([], [{ key: 'k', sourceId: 'claude-code', sessionId: 'h1', title: 'h1', activity: 'working', running: true, lastTurnBySupervisor: true }], () => 'Claude Code');
  eq(got[0].conversations[0].lastTurnBySupervisor, true, 'a conversation the conversation host runs with no tab keeps lastTurnBySupervisor');
};
