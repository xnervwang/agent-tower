// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's model change while the conversation's turn runs is the model and effort its next message uses
 * (chat/src/host/set-model.js), and the model file says so with the change (chat/src/host/model-file.js), as Codex's
 * own extension keeps the settings it set until Codex reports others: with a Codex conversation run in the conversation
 * host, whose window reports each step of the change after the call returns, the file keeps the effort set and the
 * change while the conversation still reports the effort before; it keeps them once the conversation reports them,
 * when Codex reports the change's steps again (thread/settings/updated of each), at the turn's end and at the next
 * message's start; and the change goes when the user picks another effort after that, an effort the change did not pass
 * through before a turn starts, or another model before the conversation reports the change. The notice names the
 * supervisor without the crown an earlier build put after its title.
 */
const fs = require('fs');
const path = require('path');

const CX = '01a20000-0000-7000-8000-0000000006a1';
const LEAD = 'codex:01a20000-0000-7000-8000-0000000006b2';

module.exports = async ({ eq, root, tmp, wait }) => {
  const { createSetModel } = require(path.join(root, 'chat', 'src', 'host', 'set-model.js'));
  const { createModelFiles } = require(path.join(root, 'chat', 'src', 'host', 'model-file.js'));
  const M1 = { id: 'codex/gpt-a', invokeId: 'gpt-a', name: 'GPT A', efforts: ['low', 'medium', 'high'] };
  const M2 = { id: 'codex/gpt-b', invokeId: 'gpt-b', name: 'GPT B', efforts: ['low', 'medium', 'high'] };
  const M3 = { id: 'codex/gpt-c', invokeId: 'gpt-c', name: 'GPT C', efforts: ['low', 'medium', 'high'] };
  /* A conversation of the conversation host as a window sees it: a call returns before the event that reports it, which
     comes when flush() lets it. */
  const conversation = () => {
    const listeners = new Set(), queued = [];
    const c = {
      modelName: M1.id, effort: 'high',
      options() { return [{ id: 'effort', value: this.effort, values: [{ value: 'low' }, { value: 'medium' }, { value: 'high' }] }]; },
      emit(ev) { for (const fn of [...listeners]) fn(ev); },
      later(fn) { queued.push(fn); },
      flush() { const fn = queued.shift(); if (fn) fn(); },
      async setModel(m) { this.modelName = m.id; this.later(() => this.emit({ type: 'options', options: this.options() })); },
      preferEffort(v) { this.later(() => { this.effort = v; this.emit({ type: 'options', options: this.options() }); }); },
      async setOption(id, v) { if (id === 'effort') { this.effort = v; this.emit({ type: 'options', options: this.options() }); } },
      on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
    return c;
  };
  const settle = () => wait(5);
  const setup = (name) => {
    const conv = conversation();
    const dir = tmp(`next-effort-${name}`);
    const files = createModelFiles({ dir: () => dir, models: () => [M1, M2, M3], as: () => ({ agent: 'codex', prefix: 'codex/' }) });
    const notices = [];
    const entry = { conversation: conv, state: 'working' };
    const s = createSetModel({ manager: { get: () => entry }, models: async () => [M1, M2, M3], engineOf: () => 'codex', files,
      keep: async () => true, title: () => 'Budget', notify: (t) => notices.push(t), language: () => 'en', log: () => {} });
    const stop = files.track(CX, conv);
    const file = () => { const f = JSON.parse(fs.readFileSync(path.join(dir, `${CX}.model.json`), 'utf8')); return [f.model, f.effort, !!f.change]; };
    return { conv, entry, s, file, notices, stop };
  };

  /* ── The change while a turn runs, then the next message ── */
  {
    const t = setup('next');
    const r = await t.s.setModel(CX, { model: 'gpt-b', effort: 'low', by: { key: LEAD, title: 'Lead' } });
    await settle();
    eq([r.outcome, r.model, r.effort, t.file()], ['set', 'gpt-b', 'low', ['gpt-b', 'low', true]],
      'the model file says what the next message uses, with the change');
    t.conv.flush();
    await settle();
    eq(t.file(), ['gpt-b', 'low', true], 'it keeps them while the conversation still reports the effort before the change');
    t.conv.flush();
    await settle();
    eq(t.file(), ['gpt-b', 'low', true], 'and once the conversation reports the effort set');
    /* Codex tells of each update it took: the model with the effort before, then the effort set. */
    t.conv.effort = 'high';
    t.conv.emit({ type: 'options', options: t.conv.options() });
    await settle();
    eq(t.file(), ['gpt-b', 'low', true], 'Codex reporting a step of the change again is not the user\'s pick');
    t.conv.effort = 'low';
    t.conv.emit({ type: 'options', options: t.conv.options() });
    await settle();
    eq(t.file(), ['gpt-b', 'low', true], 'nor is it reporting the change\'s effort again');
    t.entry.state = 'stopped';
    t.conv.emit({ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: 1 });
    await settle();
    eq(t.file(), ['gpt-b', 'low', true], 'and after the turn that ran ends');
    t.conv.emit({ type: 'turnStart', turnId: 'turn-2', at: 2 });
    t.conv.emit({ type: 'options', options: t.conv.options() });
    await settle();
    eq([t.file(), t.notices], [['gpt-b', 'low', true], ['Supervisor "Lead" changed the model of "Budget" to GPT B, effort low, as you asked.']],
      'the next message goes with them, the change is kept, and the user was told once, of the effort set');
    await t.conv.setOption('effort', 'high');
    await settle();
    eq(t.file(), ['gpt-b', 'high', false], 'the change goes when the user picks another effort');
    t.stop();
  }

  /* ── A supervisor named with the crown an earlier build put after it ── */
  {
    const t = setup('crown');
    await t.s.setModel(CX, { model: 'gpt-b', effort: 'low', by: { key: LEAD, title: 'Lead \u{1F451}' } });
    eq(t.notices, ['Supervisor "Lead" changed the model of "Budget" to GPT B, effort low, as you asked.'], "the notice names the supervisor without the crown, as Codex's own extension does");
    t.stop();
  }

  /* ── The user picks an effort the change did not pass through, before the next message ── */
  {
    const t = setup('effort');
    await t.s.setModel(CX, { model: 'gpt-b', effort: 'low', by: { key: LEAD, title: 'Lead' } });
    t.conv.flush();
    t.conv.flush();
    await settle();
    eq(t.file(), ['gpt-b', 'low', true], 'the change is reported');
    await t.conv.setOption('effort', 'medium');
    await settle();
    eq(t.file(), ['gpt-b', 'medium', false], 'an effort the change did not pass through is the user\'s own pick, and the change goes');
    t.stop();
  }

  /* ── The user picks another model before the conversation reports the change ── */
  {
    const t = setup('user');
    await t.s.setModel(CX, { model: 'gpt-b', effort: 'low', by: { key: LEAD, title: 'Lead' } });
    await settle();
    t.conv.modelName = M3.id;
    t.conv.emit({ type: 'options', options: t.conv.options() });
    await settle();
    eq(t.file(), ['gpt-c', 'high', false], 'a model the change neither set nor left is the user\'s own pick, and the change goes');
    t.stop();
  }
};
