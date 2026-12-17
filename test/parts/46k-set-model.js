// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * setModel({ sourceId, sessionId, model, effort, by }) (docs/protocol.md; src/set-model.js; src/window-open.js
 * modelElsewhere). The source in the window that shows the conversation makes the change, whether that is this window
 * or another one that takes a request of kind 'model'. When no window takes the request, this window's source makes it
 * with shown false; with no such source the outcome is notReceived. A source that does not list 'setModel' is refused.
 * The call never rejects and settles within its time limits.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root }) => {
  const wo = require(path.join(root, 'src', 'window-open.js'));
  const core = require(path.join(root, 'src', 'set-model.js'));
  const sources = require(path.join(root, 'src', 'sources.js'));
  const BY = { key: '11111111-0000-4000-8000-111111111111', title: 'Release supervisor' };
  const SET = (model, effort) => ({ outcome: 'set', reason: '', model, effort, label: `Label of ${model}`, from: { model: 'old', effort: 'high' } });

  /* ── The model request between windows ── */
  {
    const dir = path.join(tmp('shared-model'), 'open');
    const make = (name, opts) => wo.createWindowOpen(Object.assign({ dir, windowId: `${name}-00000000`, waitMs: 300, every: 10, modelMs: 600,
      here: () => false, reveal: async () => false, front: () => {} }, opts));
    const asked = [], closed = [];
    const asker = make('a', {});
    const taker = make('b', { canModel: (s, id) => ['shown', 'hung', 'throws'].includes(id),
      model: async (s, id, args) => {
        asked.push([s, id, args]);
        if (id === 'hung') return new Promise(() => {});
        if (id === 'throws') throw new Error('the picker is gone');
        return SET(args.model, args.effort);
      } });
    const closer = make('c', { canClose: () => true, close: async (s, id) => { closed.push(id); return { outcome: 'closed', reason: '' }; } });
    const pump = setInterval(() => { taker.take(); closer.take(); }, 10);
    try {
      eq([await asker.modelElsewhere({ sourceId: 'opencode-plus', sessionId: 'shown', model: 'm/b', effort: 'low', by: BY }), asked],
        [{ taken: true, outcome: 'set', reason: '', model: 'm/b', effort: 'low', label: 'Label of m/b', from: { model: 'old', effort: 'high' } },
          [['opencode-plus', 'shown', { model: 'm/b', effort: 'low', by: BY }]]],
        'the window that shows the conversation takes the request, has its source make the change and answers with the source\'s result');
      const hung = await asker.modelElsewhere({ sourceId: 'opencode-plus', sessionId: 'hung', model: 'm/b', effort: '', by: BY });
      eq([hung.taken, hung.outcome, /^the window that took it did not answer within \d+ seconds; the model may have changed$/.test(hung.reason)], [true, 'failed', true],
        'when the window that took it does not answer in time, the outcome is failed and says the model may have changed');
      eq(await asker.modelElsewhere({ sourceId: 'opencode-plus', sessionId: 'throws', model: 'm/b', by: 'not an object' }),
        { taken: true, outcome: 'failed', reason: 'the picker is gone', model: '', effort: '', label: '', from: { model: '', effort: '' } },
        'a change that throws in the other window comes back failed with the error\'s message');
      eq([asked[2] && asked[2][2], closed], [{ model: 'm/b', effort: '', by: { key: '', title: '' } }, []],
        'a missing effort and a `by` that is not an object reach the source as empty strings, and a window that only closes conversations never takes a model request');
    } finally { clearInterval(pump); }
    const nobody = await asker.modelElsewhere({ sourceId: 'opencode-plus', sessionId: 'nobody', model: 'm/b', effort: 'low', by: BY });
    const gone = fs.readdirSync(dir).filter((n) => n.endsWith('.gone')).map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')))
      .find((r) => r.sessionId === 'nobody');
    eq([nobody, gone && [gone.format, gone.kind, gone.sourceId, gone.model, gone.effort, gone.by]],
      [{ taken: false }, [2, 'model', 'opencode-plus', 'm/b', 'low', BY]], 'a model request nobody takes is withdrawn');
    /* What earlier builds take: format 1, and format 2 of kind answer or close. */
    eq((gone.format === 1) || (gone.format === 2 && ['answer', 'close'].includes(gone.kind)), false, 'so no earlier build of Agent Tower takes it');
    asker.dispose(); taker.dispose(); closer.dispose();
  }

  /* ── src/set-model.js against a stand-in registry ── */
  {
    const registry = new sources.Registry();
    const calls = [];
    let answer = (id, args) => SET(args.model || 'kept', args.effort);
    registry.add({ protocol: 1, id: 'opencode-plus', label: 'OpenCode', features: ['setModel'], setModel(id, args) { calls.push([id, args, Object.isFrozen(args)]); return answer(id, args); } });
    registry.add({ protocol: 1, id: 'codex', label: 'Codex', features: [], setModel: () => SET('x', '') });
    let trusted = true, closing = false;
    const shown = new Set(['here']);
    const far = [];
    let elsewhere = async (t) => { far.push(t); return t.sessionId === 'there' ? Object.assign({ taken: true }, SET(t.model, 'medium')) : { taken: false }; };
    const said = [];
    const m = core.create({ registry, trusted: () => trusted, closing: () => closing, shows: (s, id) => shown.has(id), elsewhere: (t) => elsewhere(t),
      say: (x) => said.push(x), sourceMs: 200 });
    const set = (sessionId, more) => m.setModel(Object.assign({ sourceId: 'opencode-plus', sessionId, model: 'm/b', effort: 'low', by: BY }, more));

    const here = await set('here');
    eq([here, Object.isFrozen(here), Object.isFrozen(here.from), calls.map((c) => [c[0], c[1], c[2]]), far],
      [{ outcome: 'set', reason: '', model: 'm/b', effort: 'low', label: 'Label of m/b', from: { model: 'old', effort: 'high' } }, true, true,
        [['here', { model: 'm/b', effort: 'low', by: BY, shown: true }, true]], []],
      'a conversation this window shows is changed by this window\'s source, with shown true, and no other window is asked');
    calls.length = 0;
    const there = await set('there');
    eq([there.outcome, there.effort, calls, far.map((t) => [t.sessionId, t.model, t.effort, t.by])],
      ['set', 'medium', [], [['there', 'm/b', 'low', BY]]], 'one another window shows is changed there, and that window\'s result comes back');
    far.length = 0;
    const nowhere = await set('closed', { model: '', effort: 'high' });
    eq([nowhere.outcome, calls.map((c) => [c[0], c[1].model, c[1].effort, c[1].shown]), far.length],
      ['set', [['closed', '', 'high', false]], 1], 'one no window takes is kept by this window\'s source with shown false');
    calls.length = 0;
    eq(await m.setModel({ sourceId: 'cursor', sessionId: 'x1', model: 'a', by: BY }),
      { outcome: 'notReceived', reason: 'no VS Code window that shows it took the request, and no extension in this window registered cursor', model: '', effort: '', label: '', from: { model: '', effort: '' } },
      'a source not registered here, with no window taking the request, is notReceived');
    elsewhere = async (t) => (t.sourceId === 'cursor' ? Object.assign({ taken: true }, SET(t.model, '')) : { taken: false });
    eq((await m.setModel({ sourceId: 'cursor', sessionId: 'x1', model: 'a', by: BY })).outcome, 'set',
      'and the window that shows it changes it even when this window has no such source');
    eq(await m.setModel({ sourceId: 'codex', sessionId: 'here', model: 'a', by: BY }),
      { outcome: 'refused', reason: 'Codex cannot change a conversation\'s model from here', model: '', effort: '', label: '', from: { model: '', effort: '' } },
      'a source that does not list setModel is refused');
    answer = () => new Promise(() => {});
    const late = await set('here');
    eq([late.outcome, late.reason], ['failed', 'OpenCode did not answer within 0 seconds; the model may have changed'], 'a source that does not answer in time gives failed');
    answer = () => { throw new Error('no such model'); };
    eq([(await set('here')).outcome, (await set('here')).reason], ['failed', 'no such model'], 'a source that throws gives failed with its message');
    answer = () => ({ outcome: 'moved', reason: 'r'.repeat(4400), model: 'm'.repeat(300), label: 5, from: 'x' });
    const odd = await set('here');
    eq([odd.outcome, odd.reason.length, odd.model.length, odd.label, odd.from], ['failed', 4000, 200, '', { model: '', effort: '' }],
      'an outcome it does not know reads as failed, strings are cut and a field of another type reads as empty');
    answer = () => ({ outcome: 'refused', reason: 'it can switch to: m/a, m/b' });
    eq((await set('here', { model: 'm/z' })).reason, 'it can switch to: m/a, m/b', 'a refusal from the source keeps its reason');
    const bad = await Promise.all([
      m.setModel({ sourceId: 'opencode-plus', model: 'a' }), m.setModel(null), set('here', { model: 'a\nb' }), set('here', { model: 'a'.repeat(201) }),
      set('here', { model: 7 }), set('here', { model: '', effort: '' }), set('here', { model: undefined, effort: null })]);
    eq(bad.map((r) => [r.outcome, r.reason]), [
      ['refused', 'the target has no usable sourceId and sessionId'], ['refused', 'the target has no usable sourceId and sessionId'],
      ['refused', 'model and effort are strings of at most 200 characters with no control characters'],
      ['refused', 'model and effort are strings of at most 200 characters with no control characters'],
      ['refused', 'model and effort are strings of at most 200 characters with no control characters'],
      ['refused', 'name a model, an effort or both'], ['refused', 'name a model, an effort or both']],
    'a target without usable ids, a model that is not a short plain string, and nothing to change are refused');
    trusted = false;
    eq((await set('here')).reason, 'Agent Tower changes nothing in Restricted Mode', 'nothing is changed in Restricted Mode');
    trusted = true; closing = true;
    eq((await set('here')).reason, 'this window is closing', 'nor while the window is closing');
    eq(said.some((x) => /^set model opencode-plus\/here \(shown here\): set$/.test(x)), true, 'the output channel has a line for each change');
  }

  /* ── Through the interface ── */
  {
    const ws = tmp('ws-model'), plans = tmp('plans-model');
    let views = null;
    const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9, answerPollMs: 25, attentionMs: 20, openWaitMs: 200,
      modelWaitMs: 400, modelSourceMs: 300, debounceMs: 10 }, views: (h, o) => (views = require(path.join(root, 'src', 'views.js')).create(h, o)) });
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(ws) }];
    const got = [];
    b.api.registerSource({ protocol: 1, id: 'opencode-plus', label: 'OpenCode', features: ['shows', 'setModel'], planDir: () => plans,
      listConversations: async () => [], shows: (id) => id === 'ses_Shown01',
      setModel: async (id, args) => { got.push([id, args.model, args.effort, args.by, args.shown]); return SET(args.model, args.effort); } });
    const r = await b.api.setModel({ sourceId: 'opencode-plus', sessionId: 'ses_Shown01', model: 'm/b', effort: 'low', by: BY });
    eq([b.api.features.includes('setModel'), r.outcome, got], [true, 'set', [['ses_Shown01', 'm/b', 'low', BY, true]]],
      'the core lists setModel, and a conversation this window shows is changed by its source with shown true');
    const other = wo.createWindowOpen({ dir: path.join(b.home, 'open'), windowId: 'other-00000000', waitMs: 200, every: 10, here: () => false,
      reveal: async () => false, canModel: (s, id) => id === 'ses_Far01', model: async (s, id, args) => SET(args.model, 'max') });
    const t = setInterval(() => other.take(), 10);
    try {
      eq([(await b.api.setModel({ sourceId: 'opencode-plus', sessionId: 'ses_Far01', model: 'm/c', by: BY })).effort, got.length], ['max', 1],
        'a conversation another window shows is changed there');
      const kept = await b.api.setModel({ sourceId: 'opencode-plus', sessionId: 'ses_Nowhere01', model: 'm/c', by: BY });
      eq([kept.outcome, got[1]], ['set', ['ses_Nowhere01', 'm/c', '', BY, false]], 'and one no window shows is kept by this window\'s source');
    } finally { clearInterval(t); other.dispose(); }
    const asker = wo.createWindowOpen({ dir: path.join(b.home, 'open'), windowId: 'asker-00000000', waitMs: 300, every: 10, modelMs: 2000,
      here: () => false, reveal: async () => false });
    eq([(await asker.modelElsewhere({ sourceId: 'opencode-plus', sessionId: 'ses_Shown01', model: 'm/d', effort: 'low', by: BY })).outcome, got[2]],
      ['set', ['ses_Shown01', 'm/d', 'low', BY, true]], 'this window takes another window\'s request for a conversation it shows');
    asker.dispose();
    b.close();
    const u = boot(root, tmp, { trusted: false });
    const n = boot(root, tmp, { views: false });
    eq([await u.api.setModel({ sourceId: 'opencode-plus', sessionId: 'a', model: 'm' }), await n.api.setModel({ sourceId: 'opencode-plus', sessionId: 'a', model: 'm' })].map((x) => [x.outcome, x.reason, Object.isFrozen(x)]),
      [['refused', 'Agent Tower changes nothing in Restricted Mode', true], ['refused', 'Agent Tower\'s views are not running in this window', true]],
      'in Restricted Mode, and without the views, it is refused');
    u.close(); n.close();
    eq(views !== null, true, 'the views were built');
  }
};
