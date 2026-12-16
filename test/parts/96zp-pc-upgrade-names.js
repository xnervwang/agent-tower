// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The retiring model's banner names both models as Codex's composer writes a model's name: model/list's display name
 * "GPT-5.6-Sol" is "GPT-5.6 Sol" in "GPT-5.6 Sol retires on December 23" and in "This conversation will automatically
 * switch to GPT-6.2 Sol". The entries are those Codex 0.177 lists for a ChatGPT sign-in, a hidden model with an
 * upgradeInfo and the one it moves to.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { upgradeOf } = require(path.join(root, 'src', 'engines', 'codex', 'model-offers.js'));
  const efforts = (...names) => names.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
  const list = [
    { id: 'gpt-6.2-sol', model: 'gpt-6.2-sol', displayName: 'GPT-6.2-Sol', hidden: false, defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high') },
    { id: 'gpt-5.6-sol', model: 'gpt-5.6-sol', displayName: 'GPT-5.6-Sol', hidden: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium'),
      upgrade: 'gpt-6.2-sol', upgradeInfo: { model: 'gpt-6.2-sol', upgradeCopy: null, modelLink: null, migrationMarkdown: null, retirementAt: 1798056000 } },
    { id: 'house-model', model: 'house-model', displayName: 'House model', hidden: true, defaultReasoningEffort: 'low', supportedReasoningEfforts: efforts('low'),
      upgradeInfo: { model: 'gpt-6.2-sol', retirementAt: null } },
  ];
  const u = upgradeOf(list, 'gpt-5.6-sol', Date.UTC(2026, 11, 16));
  eq([u && u.modelName, u && u.replacement.displayName], ['GPT-5.6 Sol', 'GPT-6.2 Sol'], 'both models named as Codex\'s composer names them');
  eq([u && u.model, u && u.replacement.model], ['gpt-5.6-sol', 'gpt-6.2-sol'], 'the ids stay as Codex gives them');
  eq(upgradeOf(list, 'house-model', Date.UTC(2026, 11, 16)).modelName, 'House model', 'a name not starting with GPT is left as it is');
};
