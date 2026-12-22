// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the README screenshots
   (test/vscode/readme-shots.js): it lists the rows Claude Code lists, Default, Sonnet and Haiku, with no model version
   in their lines, each resolving to a stand-in model; its Default resolves to the stand-in's own (MODEL), which the
   demo conversation's copied records name in place of the model they ran on (readme-shots.js standInModels()), and it
   says it applies that model at the effort the conversation last ran at. A Default that resolves to a model of no known
   family is named Default on the model button, as Claude Code's panel names it, so that no picture names a real model.
   Default and Sonnet run auto mode (supportsAutoMode), so that the mode menu lists Auto, which Claude Code's page leaves
   out where no model's row says it runs it. */
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODEL = 'claude-stand-in-1';
const MODELS = Object.freeze([
  { value: 'default', resolvedModel: MODEL, displayName: 'Default (recommended)', description: 'Most capable for complex work', supportsEffort: true, supportedEffortLevels: LEVELS,
    supportsAutoMode: true },
  { value: 'sonnet', resolvedModel: 'claude-stand-in-2', displayName: 'Sonnet', description: 'Best for everyday tasks', supportsEffort: true, supportedEffortLevels: LEVELS,
    supportsAutoMode: true },
  { value: 'haiku', resolvedModel: 'claude-stand-in-3', displayName: 'Haiku', description: 'Fastest for quick answers', supportsEffort: false },
]);
const EFFORT = 'xhigh';

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), models: MODELS.map((m) => ({ ...m })) };
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, model: MODELS[0].resolvedModel, effort: EFFORT } };
  }
  return undefined;
}

module.exports = { control, MODELS, EFFORT, MODEL };
