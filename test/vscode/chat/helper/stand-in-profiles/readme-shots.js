// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the README screenshots
   (test/vscode/readme-shots.js): it lists the models Claude Code lists, its default resolving to the model the demo
   conversation ran on, and says it applies that model at the effort the conversation last ran at, so that no picture
   names the stand-in's own model. Default and Sonnet run auto mode (supportsAutoMode), so that the mode menu lists Auto,
   which Claude Code's page leaves out where no model's row says it runs it. */
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODELS = Object.freeze([
  { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)', description: 'Opus 5.5 · Most capable for complex work', supportsEffort: true, supportedEffortLevels: LEVELS,
    supportsAutoMode: true },
  { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet', description: 'Sonnet 5.5 · Best for everyday tasks', supportsEffort: true, supportedEffortLevels: LEVELS,
    supportsAutoMode: true },
  { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku', description: 'Haiku 5.5 · Fastest for quick answers', supportsEffort: false },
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

module.exports = { control, MODELS, EFFORT };
