// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model and effort a new conversation starts with where its caller names none (src/engines/start-choice.js), for
 * each of the four agents, and the router that applies them to every new conversation (src/engines/index.js
 * createSession), in a window and in the conversation host alike:
 *   - a model or effort the caller names (a supervisor's, a scheduled task's, a page's pick) is used as it is;
 *   - else a fixed setting, while the agent lists the model and the model takes the effort;
 *   - else the last one used: nothing for Claude Code and Codex models (their own files decide), the model kept for
 *     OpenCode and Antigravity, the effort kept by model for Codex, OpenCode and Antigravity (Codex's through
 *     effortFor, for the model config.toml names);
 *   - a fixed one passed over is said in the conversation's startNotes;
 *   - the file of what was used last keeps a pick only where Agent Tower keeps it, at most EFFORTS_KEPT models.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const sc = require(path.join(root, 'src', 'engines', 'start-choice.js'));
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));

  eq(sc.SETTINGS, {
    claude: { model: 'claudeNewConversationModel', effort: 'claudeNewConversationEffort' },
    codex: { model: 'codexNewConversationModel', effort: 'codexNewConversationEffort' },
    antigravity: { model: 'antigravityNewConversationModel', effort: 'antigravityNewConversationEffort' },
    opencode: { model: 'openCodeNewConversationModel', effort: 'openCodeNewConversationEffort' },
  }, 'each agent has its two settings, named with the agent first as the other per-agent settings are, in the registry\'s order');
  eq(sc.KEPT, { claude: { model: false, effort: false }, codex: { model: false, effort: true }, antigravity: { model: true, effort: true }, opencode: { model: true, effort: true } },
    'Agent Tower keeps what the agents\' own files do not: Codex\'s efforts by model, OpenCode\'s and Antigravity\'s models and efforts');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const props = Object.assign({}, ...[].concat(pkg.contributes.configuration).map((c) => c.properties));
  for (const s of Object.values(sc.SETTINGS)) {
    for (const k of [s.model, s.effort]) eq([props[`agentTower.chat.${k}`] && props[`agentTower.chat.${k}`].type, props[`agentTower.chat.${k}`] && props[`agentTower.chat.${k}`].default], ['string', ''], `package.json declares ${k}, empty by default`);
  }
  eq(props['agentTower.chat.model'], undefined, 'the one model setting of every agent is gone');

  eq([sc.modelIdOf('claude', 'sonnet'), sc.modelIdOf('claude', 'claude/sonnet'), sc.modelIdOf('codex', 'gpt-5.5'), sc.modelIdOf('antigravity', 'gemini-3-pro'), sc.modelIdOf('opencode', 'amazon-bedrock/m')],
    ['claude/sonnet', 'claude/sonnet', 'codex/gpt-5.5', 'antigravity/gemini-3-pro', 'amazon-bedrock/m'], 'a setting\'s model as the router takes it, with or without the prefix');
  eq([sc.valueOf('codex', 'codex/gpt-5.5'), sc.valueOf('opencode', 'amazon-bedrock/m')], ['gpt-5.5', 'amazon-bedrock/m'], 'and back');

  /* ---- pick() ---- */
  const claudeList = [{ id: 'claude/opus', known: true, efforts: ['low', 'high', 'xhigh'] }, { id: 'claude/haiku', known: true }];
  const codexList = [{ id: 'codex/gpt-5.5', efforts: ['low', 'medium', 'high'] }, { id: 'codex/gpt-5.4-mini', efforts: ['low', 'medium'] }];
  const ocList = [{ id: 'amazon-bedrock/a', providerId: 'amazon-bedrock' }, { id: 'amazon-bedrock/b', providerId: 'amazon-bedrock' }];
  const agList = [{ id: 'antigravity/gemini-3-pro' }, { id: 'antigravity/gemini-3-flash' }];
  const none = { model: '', efforts: {} };
  const pick = (engine, o) => sc.pick({ engine, kept: none, ...o });

  eq(pick('claude', { asked: { model: 'claude/haiku', effort: 'low' }, fixed: { model: 'opus', effort: 'high' }, models: claudeList }),
    { model: 'claude/haiku', effort: 'low', effortFor: null, notes: [] }, 'a model and effort the caller names win over the settings');
  eq(pick('claude', { fixed: { model: 'opus', effort: 'xhigh' }, models: claudeList }), { model: 'claude/opus', effort: 'xhigh', effortFor: null, notes: [] },
    'Claude Code: the fixed model and effort');
  eq(pick('claude', { fixed: {}, models: claudeList }), { model: '', effort: '', effortFor: null, notes: [] },
    'Claude Code, nothing fixed: the program\'s settings.json decides both, so nothing is given');
  eq(pick('claude', { fixed: { model: 'gone' }, models: claudeList }), { model: '', effort: '', effortFor: null, notes: [{ part: 'model', value: 'gone' }] },
    'a fixed model the agent no longer lists is passed over and said');
  eq(pick('claude', { fixed: { model: 'gone' }, models: [{ id: 'claude/default', known: false }] }).model, 'claude/gone',
    'a list of the engine\'s own fallback names judges nothing: the fixed model is given');
  eq(pick('claude', { fixed: { model: 'opus', effort: 'max' }, models: claudeList }), { model: 'claude/opus', effort: '', effortFor: null, notes: [{ part: 'effort', value: 'max', model: 'opus' }] },
    'a fixed effort the model does not take is passed over and said');
  eq(pick('claude', { fixed: { effort: 'high' }, models: claudeList }).effort, 'high', 'with the model left to settings.json, a fixed effort is given as it is');
  eq(pick('claude', { asked: { model: 'claude/haiku' }, fixed: { effort: 'high' }, models: claudeList }).effort, 'high', 'a model without a list of efforts takes the fixed one');

  eq(pick('codex', { fixed: { model: 'gpt-5.5', effort: 'high' }, models: codexList }), { model: 'codex/gpt-5.5', effort: 'high', effortFor: null, notes: [] }, 'Codex: the fixed model and effort');
  eq(pick('codex', { fixed: {}, kept: { model: '', efforts: { 'gpt-5.5': 'low' } }, models: codexList }),
    { model: '', effort: '', effortFor: { byModel: { 'gpt-5.5': 'low' } }, notes: [] }, 'Codex, nothing fixed: config.toml\'s model, with the efforts kept by model for the engine to apply');
  eq(pick('codex', { fixed: { effort: 'high' }, models: codexList }), { model: '', effort: '', effortFor: { fixed: 'high', byModel: {} }, notes: [], fixedEffort: 'high' },
    'Codex with its model left to config.toml: the fixed effort goes to the engine, which knows the model');
  eq(pick('codex', { fixed: { model: 'gpt-5.4-mini' }, kept: { model: '', efforts: { 'gpt-5.4-mini': 'medium' } }, models: codexList }).effort, 'medium',
    'Codex, a fixed model: the effort kept for it');
  eq(pick('codex', { fixed: { model: 'gpt-5.4-mini' }, kept: { model: '', efforts: { 'gpt-5.4-mini': 'high' } }, models: codexList }).effort, '',
    'a kept effort the model no longer takes is not given');
  eq(pick('codex', { asked: { model: 'codex/gpt-5.5' }, kept: { model: 'x', efforts: { 'gpt-5.5': 'medium' } }, models: codexList }), { model: 'codex/gpt-5.5', effort: 'medium', effortFor: null, notes: [] },
    'a model a supervisor names, with no effort: the one kept for that model; Codex keeps no model of its own');

  eq(pick('opencode', { fixed: { model: 'amazon-bedrock/b' }, kept: { model: 'amazon-bedrock/a', efforts: { 'amazon-bedrock/b': 'high' } }, models: ocList }),
    { model: 'amazon-bedrock/b', effort: 'high', effortFor: null, notes: [] }, 'OpenCode: the fixed model, at the effort kept for it');
  eq(pick('opencode', { fixed: {}, kept: { model: 'amazon-bedrock/a', efforts: { 'amazon-bedrock/a': 'low' } }, models: ocList }),
    { model: 'amazon-bedrock/a', effort: 'low', effortFor: null, notes: [] }, 'OpenCode, nothing fixed: the model and effort used last');
  eq(pick('opencode', { fixed: {}, kept: { model: 'gone/x', efforts: {} }, models: ocList }).model, '', 'a model used last that OpenCode no longer lists is not given');
  eq(pick('opencode', { fixed: {}, kept: { model: 'amazon-bedrock/a', efforts: {} }, models: [] }).model, '', 'nor one OpenCode has not listed yet');
  eq(pick('opencode', { fixed: { model: 'gone/x' }, kept: { model: 'amazon-bedrock/a', efforts: {} }, models: ocList }),
    { model: 'amazon-bedrock/a', effort: '', effortFor: null, notes: [{ part: 'model', value: 'gone/x' }] }, 'a fixed model passed over: the last one used');

  eq(pick('antigravity', { fixed: {}, kept: { model: 'gemini-3-flash', efforts: { 'gemini-3-flash': 'low' } }, models: agList }),
    { model: 'antigravity/gemini-3-flash', effort: 'low', effortFor: null, notes: [] }, 'Antigravity, nothing fixed: the model and effort used last, which Agent Tower keeps now');
  eq(pick('antigravity', { fixed: { model: 'gemini-3-pro', effort: 'high' }, kept: { model: 'gemini-3-flash', efforts: {} }, models: agList }),
    { model: 'antigravity/gemini-3-pro', effort: 'high', effortFor: null, notes: [], fixedEffort: 'high' }, 'Antigravity: the fixed model and effort, the effort checked once the conversation is made (its list names no levels)');

  eq(pick('antigravity', { fixed: {}, kept: { model: 'gemini-2-old', efforts: {} }, models: agList }),
    { model: '', effort: '', effortFor: null, notes: [{ part: 'kept', value: 'gemini-2-old' }] },
    'Antigravity: a model used last that agy no longer lists is passed over and said, the conversation starting on agy\'s own default');
  eq(pick('antigravity', { fixed: {}, kept: { model: 'gemini-2-old', efforts: {} }, models: [] }).notes, [], 'nothing is said before agy has listed its models');
  eq(pick('antigravity', { fixed: { model: 'gone' }, kept: { model: 'gemini-2-old', efforts: {} }, models: agList }).notes,
    [{ part: 'model', value: 'gone', then: 'default' }], 'a fixed model passed over while the one used last is not listed either: one note, saying the conversation starts on agy\'s default');
  eq(pick('antigravity', { fixed: { model: 'gone' }, kept: none, models: agList }).notes, [{ part: 'model', value: 'gone', then: 'default' }], 'and so with none used last');
  eq(pick('opencode', { fixed: {}, kept: { model: 'gone/x', efforts: {} }, models: ocList }).notes, [], 'OpenCode says nothing of it: its first message asks for a model');
  eq(sc.noteText('antigravity', { part: 'kept', value: 'gemini-2-old' }),
    "Antigravity doesn't list the model you used last, gemini-2-old, on this machine: this conversation starts on Antigravity's default model.", 'the note of a model used last that is passed over');
  eq(sc.noteText('antigravity', { part: 'model', value: 'gone', then: 'default' }),
    "Antigravity doesn't list the model set for new conversations, gone (agentTower.chat.antigravityNewConversationModel), on this machine: this conversation starts on Antigravity's default model.",
    'and of a fixed one passed over with it');
  eq(/doesn't list the model set for new conversations, gone \(agentTower\.chat\.claudeNewConversationModel\)/.test(sc.noteText('claude', { part: 'model', value: 'gone' })), true, 'a passed-over model\'s note names the setting');
  eq(/doesn't take the effort set for new Codex conversations, max \(agentTower\.chat\.codexNewConversationEffort\)/.test(sc.noteText('codex', { part: 'effort', value: 'max', model: 'gpt-5.5' })), true, 'and an effort\'s');
  eq(sc.checkAfter('codex', { fixedEffort: 'high', effortFor: { fixed: 'high' } }, { options: () => [{ id: 'effort', value: 'medium' }], getModel: () => 'codex/gpt-5.4-mini' }),
    [{ part: 'effort', value: 'high', model: 'gpt-5.4-mini' }], 'a fixed effort given to the engine that the conversation did not take is said once it is made');
  eq(sc.checkAfter('codex', { fixedEffort: 'high', effortFor: { fixed: 'high' } }, { options: () => [{ id: 'effort', value: 'high' }], getModel: () => 'codex/gpt-5.5' }), [], 'one it took is not');
  const levels = (...v) => [{ id: 'effort', value: v[0], values: v.map((x) => ({ value: x, name: x })) }];
  eq(sc.checkAfter('antigravity', { fixedEffort: 'high' }, { options: () => levels('low', 'medium'), getModel: () => 'antigravity/gemini-3-flash' }),
    [{ part: 'effort', value: 'high', model: 'gemini-3-flash' }], 'Antigravity: a fixed effort its model does not list, said once the conversation is made');
  eq(sc.checkAfter('opencode', { fixedEffort: 'high' }, { options: () => levels('default', 'high'), getModel: () => 'p/m' }), [], 'OpenCode: one its model lists is not');
  eq(sc.checkAfter('opencode', { fixedEffort: 'high' }, { options: () => [], getModel: () => 'p/m' }), [], 'nor is one whose levels the conversation does not say');
  eq(sc.checkAfter('claude', { fixedEffort: 'xhigh' }, { options: () => levels('low'), getModel: () => 'claude/opus' }), [], 'Claude Code\'s options before its program starts are not read');

  /* ---- the file of what was used last ---- */
  const file = path.join(tmp('kept'), 'new-conversations.json');
  const kept = sc.createKept({ file });
  eq(kept.read('opencode'), none, 'nothing kept at first');
  eq(kept.keep('claude', { model: 'opus', effort: 'high' }), false, 'Claude Code\'s picks are its own settings.json\'s, not kept here');
  eq(kept.keep('codex', { model: 'codex/gpt-5.5' }), false, 'a Codex model alone is config.toml\'s');
  kept.keep('codex', { model: 'codex/gpt-5.5', effort: 'low' });
  kept.keep('codex', { model: 'gpt-5.4-mini', effort: 'medium' });
  eq(kept.read('codex'), { model: '', efforts: { 'gpt-5.5': 'low', 'gpt-5.4-mini': 'medium' } }, 'Codex\'s efforts are kept by model, without the prefix');
  kept.keep('antigravity', { model: 'antigravity/gemini-3-pro', effort: 'high' });
  kept.keep('antigravity', { model: 'gemini-3-flash' });
  eq(kept.read('antigravity'), { model: 'gemini-3-flash', efforts: { 'gemini-3-pro': 'high' } }, 'Antigravity\'s last model, and its efforts by model');
  kept.keep('antigravity', { model: 'gemini-3-pro', effort: 'low', asLast: false });
  eq(kept.read('antigravity'), { model: 'gemini-3-flash', efforts: { 'gemini-3-pro': 'low' } }, 'an effort kept without its model as the last one used (the model is fixed)');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  eq([raw.format, Object.keys(raw).sort()], [sc.FORMAT, ['antigravity', 'codex', 'format']], 'one file for every agent, of its format');
  for (let i = 0; i < sc.EFFORTS_KEPT + 5; i++) kept.keep('opencode', { model: `p/m${i}`, effort: 'low' });
  const oc = kept.read('opencode');
  eq([oc.model, Object.keys(oc.efforts).length, oc.efforts['p/m0'], oc.efforts[`p/m${sc.EFFORTS_KEPT + 4}`]], [`p/m${sc.EFFORTS_KEPT + 4}`, sc.EFFORTS_KEPT, undefined, 'low'],
    'at most EFFORTS_KEPT models\' efforts, the oldest dropped');
  eq(kept.clear('opencode'), true, 'clear() forgets one agent');
  eq([kept.read('opencode'), kept.read('codex').efforts['gpt-5.5']], [none, 'low'], 'and leaves the others');
  fs.writeFileSync(file, '{ not json');
  eq(sc.createKept({ file }).read('codex'), none, 'a file that is not JSON keeps nothing');
  fs.writeFileSync(file, JSON.stringify({ format: sc.FORMAT + 1, codex: { efforts: { a: 'b' } } }));
  eq(sc.createKept({ file }).read('codex'), none, 'nor one of a newer format');

  /* ---- the router ---- */
  const made = [];
  const listed = { claude: claudeList, codex: codexList, opencode: ocList, antigravity: agList };
  const engineOf = (id) => ({
    createEngine: () => ({
      id,
      listSessions: async () => [],
      listModels: async () => listed[id].map((m) => ({ ...m })),
      createSession: async (cwd, opts) => { made.push([id, opts]); return { id: `${id}-${made.length}`, options: () => [{ id: 'effort', value: id === 'codex' ? 'medium' : opts.effort || '' }], getModel: () => opts.model || '' }; },
    }),
  });
  const settings = { claude: {}, codex: {}, opencode: {}, antigravity: {} };
  const ctx = {
    claude: { claudeSettings: () => settings.claude },
    codex: { codexSettings: () => settings.codex },
    opencode: { opencodeSettings: () => settings.opencode },
    antigravity: { antigravitySettings: () => settings.antigravity },
  };
  const rfile = path.join(tmp('router'), 'new-conversations.json');
  const rkept = sc.createKept({ file: rfile });
  const router = createBackend({ engines: ctx, loadEngine: engineOf, kept: rkept });
  const plainRouter = createBackend({ engines: ctx, loadEngine: engineOf });
  const last = () => made[made.length - 1];

  settings.claude = { newModel: 'opus', newEffort: 'high' };
  await router.createSession('/w', { engine: 'claude' });
  eq(last(), ['claude', { model: 'opus', effort: 'high' }], 'Claude Code: the fixed model and effort reach the engine, the model without its prefix');
  await plainRouter.createSession('/w', { engine: 'claude' });
  eq(last(), ['claude', {}], 'a router given nothing kept applies no settings, as before');
  await router.createSession('/w', { engine: 'claude', model: 'claude/haiku', effort: 'low' });
  eq(last(), ['claude', { model: 'haiku', effort: 'low' }], 'a model and effort the caller names, as a supervisor\'s and a scheduled task\'s');
  settings.claude = { newModel: 'gone' };
  const noted = await router.createSession('/w', { engine: 'claude' });
  eq([last(), noted.startNotes && noted.startNotes.length], [['claude', {}], 1], 'a fixed model no longer listed: the conversation starts as with the last one used, and says why');

  settings.codex = { newEffort: 'high' };
  rkept.keep('codex', { model: 'gpt-5.5', effort: 'low' });
  const cx = await router.createSession('/w', { engine: 'codex' });
  eq(last(), ['codex', { effortFor: { fixed: 'high', byModel: { 'gpt-5.5': 'low' } } }], 'Codex with its model left to config.toml: the fixed effort and the ones kept, for the engine');
  eq((cx.startNotes || []).length, 1, 'a fixed effort the conversation did not take is said');
  settings.codex = {};
  await router.createSession('/w', { engine: 'codex', model: 'codex/gpt-5.5' });
  eq(last(), ['codex', { model: 'gpt-5.5', effort: 'low' }], 'Codex: a model named with no effort takes the one used last with it');

  settings.opencode = {};
  rkept.keep('opencode', { model: 'amazon-bedrock/b', effort: 'high' });
  await router.createSession('/w', { engine: 'opencode' });
  eq(last(), ['opencode', { model: 'amazon-bedrock/b', effort: 'high' }], 'OpenCode: the model and effort used last, in the host too, where no window\'s list is');
  settings.opencode = { newModel: 'amazon-bedrock/a' };
  await router.createSession('/w', {});
  eq(last(), ['opencode', { model: 'amazon-bedrock/a' }], 'OpenCode, the default engine: its fixed model, for a conversation that names no engine');

  settings.antigravity = {};
  rkept.keep('antigravity', { model: 'gemini-3-flash', effort: 'low' });
  await router.createSession('/w', { engine: 'antigravity' });
  eq(last(), ['antigravity', { model: 'gemini-3-flash', effort: 'low' }], 'Antigravity: the model and effort used last');
  settings.antigravity = { newModel: 'gemini-3-pro', newEffort: 'high' };
  await router.createSession('/w', { engine: 'antigravity' });
  eq(last(), ['antigravity', { model: 'gemini-3-pro', effort: 'high' }], 'Antigravity: the fixed model and effort');
  settings.antigravity = {};
  rkept.keep('antigravity', { model: 'gemini-2-old' });
  const agyNoted = await router.createSession('/w', { engine: 'antigravity' });
  eq([last(), agyNoted.startNotes], [['antigravity', {}], ["Antigravity doesn't list the model you used last, gemini-2-old, on this machine: this conversation starts on Antigravity's default model."]],
    'Antigravity: a model used last that agy no longer lists, said on the conversation\'s page');

  /* ---- the model each agent's new conversations start with (startModels), for Choose Model for New Conversations ---- */
  const asks = [];
  const ownOf = (id) => ({
    createEngine: () => ({
      id,
      listSessions: async () => [],
      listModels: async () => listed[id].map((m) => ({ ...m })),
      createSession: async () => ({ id: `${id}-s` }),
      ...(id === 'claude' ? { startModel: async (o) => { asks.push([id, o]); return 'claude/haiku'; } } : {}),
      ...(id === 'codex' ? { newConversationModel: async (o) => { asks.push([id, o]); return { model: 'codex/gpt-5.4-mini', effort: 'low', models: [], def: null }; } } : {}),
    }),
  });
  const skept = sc.createKept({ file: path.join(tmp('starts'), 'new-conversations.json') });
  const starts = createBackend({ engines: ctx, loadEngine: ownOf, kept: skept });
  for (const k of Object.keys(settings)) settings[k] = {};
  skept.keep('antigravity', { model: 'gemini-3-flash' });
  eq(await starts.startModels({ cwd: '/w' }), { claude: 'claude/haiku', codex: 'codex/gpt-5.4-mini', antigravity: 'antigravity/gemini-3-flash' },
    'nothing fixed: Claude Code\'s and Codex\'s as their own files name them, Antigravity\'s used last; OpenCode, with none kept, asks with the first message');
  eq(asks.slice().sort(), [['claude', { cwd: '/w' }], ['codex', { cwd: '/w' }]], 'the engines are asked, with the folder, for the agents whose own files decide');
  settings.claude = { newModel: 'opus' };
  settings.codex = { newModel: 'gpt-5.5' };
  settings.opencode = { newModel: 'amazon-bedrock/a' };
  asks.length = 0;
  eq(await starts.startModels({ cwd: '/w' }), { claude: 'claude/opus', codex: 'codex/gpt-5.5', antigravity: 'antigravity/gemini-3-flash', opencode: 'amazon-bedrock/a' },
    'a fixed model the agent lists is the one new conversations start with');
  eq(asks, [], 'and no engine is asked for it');
  settings.claude = { newModel: 'gone' };
  eq((await starts.startModels({ cwd: '/w' })).claude, 'claude/haiku', 'a fixed model no longer listed is passed over, as for a new conversation');
  skept.keep('antigravity', { model: 'gemini-2-old' });
  eq((await starts.startModels({ cwd: '/w' })).antigravity, undefined, 'a model used last that agy no longer lists: none, as the conversation starts on agy\'s default');
  eq(await plainRouter.startModels({ cwd: '/w' }), {}, 'a router given nothing kept names none');
};
