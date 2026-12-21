// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* setModel() for another agent's conversation (docs/protocol.md), called through the interface as Agent Tower's relay
   calls it for a supervisor. */
module.exports = {
  order: 920,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const core = (name, arg) => call(`${API} return api.${name}(arg);`, arg);
    const BY = { key: '0199aaaa-0000-4000-8000-0000000000aa', title: 'Release supervisor' };
    await src('return src.closeAll();');
    await src('return src.configure({ modelCalls: [] });');
    await conversations([conv('model-shown', 'Model shown here', 'idle', 'stopped'), conv('model-hidden', 'Model shown nowhere', 'idle', 'stopped')]);
    await openConv('model-shown');
    const features = await call(`${API} return api.features;`);
    check(Array.isArray(features) && features.includes('setModel'), 'Agent Tower lists setModel among its features', features);
    const calls = () => src('return src.state.modelCalls;');
    const shown = await core('setModel', { sourceId: 'codex', sessionId: 'model-shown', model: 'stand-in/b', effort: 'high', by: BY });
    const first = (await calls())[0];
    check(!!shown && shown.outcome === 'set' && shown.reason === '' && shown.model === 'stand-in/b' && shown.effort === 'high' && shown.label === 'Label of stand-in/b'
      && !!shown.from && shown.from.model === 'stand-in/old' && shown.from.effort === 'low',
    'for a conversation this window shows, setModel() answers set with the source\'s model, effort, label and from as they came', shown);
    check(!!first && first.sessionId === 'model-shown' && first.shown === true && first.model === 'stand-in/b' && first.effort === 'high'
      && !!first.by && first.by.key === BY.key && first.by.title === BY.title && first.frozen === true,
    'the source was asked once, with shown true, the model, the effort and who asked', first);
    const hidden = await core('setModel', { sourceId: 'codex', sessionId: 'model-hidden', model: 'stand-in/a', by: BY });
    const second = (await calls())[1];
    check(!!hidden && hidden.outcome === 'set' && hidden.model === 'stand-in/a' && hidden.effort === '' && !!second && second.sessionId === 'model-hidden'
      && second.shown === false && second.effort === '',
    'for one no window shows, the source of this window is asked with shown false once no other window takes the request', { hidden, second });
    const refused = await core('setModel', { sourceId: 'codex', sessionId: 'model-shown', model: 'refuse/model-z', by: BY });
    check(!!refused && refused.outcome === 'refused' && refused.reason === 'refuse/model-z is not offered; it can switch to: stand-in/a, stand-in/b',
      'a refusal from the source comes back with its reason as it gave it', refused);
    const nobody = await core('setModel', { sourceId: 'cursor', sessionId: 'cursor-1', model: 'any/model', by: BY });
    check(!!nobody && nobody.outcome === 'notReceived' && (await calls()).length === 3,
      'for a source this window has not registered and no window takes the request, the answer is notReceived and no source is asked', nobody);
    const bad = await core('setModel', { sourceId: 'codex', sessionId: 'model-shown', by: BY });
    check(!!bad && bad.outcome === 'refused' && (await calls()).length === 3, 'with neither a model nor an effort it is refused before any source is asked', bad);
    await src('return src.closeAll();');
  })(); },
};
