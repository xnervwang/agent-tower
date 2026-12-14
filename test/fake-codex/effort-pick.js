// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A model list of the shape Codex 0.177's model/list gives, for test/parts/96zh-codex-gap5-chrome.js (loaded through
 * FAKE_CODEX_EXTRA): models offering Ultra and Max, one with Persistent, and one with no effort at all, with their
 * default efforts as Codex gives them.
 */
const efforts = (list) => list.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
const MODELS = [
  { id: 'gpt-6.3-astra', model: 'gpt-6.3-astra', displayName: 'GPT-6.3-Astra', isDefault: true, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
    supportedReasoningEfforts: efforts(['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']) },
  { id: 'gpt-6-luna', model: 'gpt-6-luna', displayName: 'GPT-6-Luna', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: efforts(['low', 'medium', 'high', 'xhigh', 'max']) },
  { id: 'gpt-5.6-sol', model: 'gpt-5.6-sol', displayName: 'GPT-5.6-Sol', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
    supportedReasoningEfforts: efforts(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']) },
  { id: 'gpt-5.5', model: 'gpt-5.5', displayName: 'GPT-5.5', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: efforts(['low', 'medium', 'high', 'xhigh']) },
  { id: 'gpt-plain', model: 'gpt-plain', displayName: 'GPT Plain', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low', supportedReasoningEfforts: [] },
];

function handle(method, params, fake) {
  if (method !== 'model/list') return false;
  fake.reply({ data: MODELS, nextCursor: null });
  return true;
}

module.exports = { handle, MODELS };
