// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model the Agent map's card of a conversation names after "Main agent" (media/chat.js mapModelName), as the Claude
 * Code panel's card does: by the name the model button gives the row. A Claude Code page's Default, picked from the
 * menu or run with no model picked, is named by the model the program resolves it to ("Opus 5.5", not "Default"), and
 * so is a model listed by its family alone; any other model gets the button's name for it, and a model the list
 * has no row for gets no name on the card, as on the panel's. The card's function and the button's lines are taken from
 * the page as it is and run here on lists in the shape the chat panel hands the page (chat-panel.js modelForPage), so
 * that the card and the button are compared as the page computes them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const C = require('../../media/composer');
const P = require('../../media/chat.js');
const N = require('../../media/claude-model-name.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* The text of the page from `from` to the end of the block it opens (its closing brace at the same indent). */
function block(from) {
  const at = PAGE.indexOf(from);
  assert.ok(at >= 0, `chat.js has ${from}`);
  const end = PAGE.indexOf('\n  }\n', at);
  assert.ok(end > at, `the end of ${from}`);
  return PAGE.slice(at, end + 4);
}
const CARD = block('  function mapModelName() {');
const LISTED = (/\n {2}const listedName = [^\n]+\n/.exec(PAGE) || [''])[0];
/* The newest reply's model as the button reads it (servedNow). */
const SERVED = (/\n {2}const servedNow = [^\n]+\n/.exec(PAGE) || [''])[0];
/* The model button's lines that name the model, up to where it reads the effort (paintModelBtn). */
const PILL = (() => {
  const from = '  function paintModelBtn(loading) {';
  const at = PAGE.indexOf(from);
  const end = PAGE.indexOf('    const effort = loading', at);
  assert.ok(at >= 0 && end > at, 'chat.js has paintModelBtn and its effort line');
  return PAGE.slice(at + from.length, end);
})();

/* What a page of agent `agent` names model `id` on the map's card and on the model button, with the model list `list`.
   The page puts the model of the head on the button (applyModels). */
function names({ agent = 'Claude Code', list, id }) {
  assert.ok(LISTED && SERVED, 'chat.js has listedName and servedNow');
  const ctx = {
    AGENT: agent, C, P, MN: agent === 'Claude Code' ? N : null, SP: null, models: { list, error: '' },
    head: id ? { model: { id } } : null, modelSel: { dataset: { current: id || '' } },
  };
  vm.createContext(ctx);
  vm.runInContext(`${LISTED}\n${SERVED}\n${CARD}\nfunction buttonName(loading) {${PILL}\nreturn name;\n}`, ctx);
  return { card: ctx.mapModelName(), button: ctx.buttonName(false) };
}

/* A model list as Claude Code gives it on Bedrock, as the chat panel hands it to the page. The ids are made up. */
const BEDROCK = Object.freeze([
  { id: 'claude/default', name: 'Default', vendor: 'Anthropic', description: 'Use the default model (currently Opus 5.5) · Routes requests worldwide',
    resolvedModel: 'global.anthropic.claude-opus-5-5' },
  { id: 'claude/us.anthropic.claude-sonnet-5-5', name: 'Sonnet', vendor: 'Anthropic', description: 'Sonnet 5.5 · Most efficient for simpler tasks',
    resolvedModel: 'us.anthropic.claude-sonnet-5-5' },
  { id: 'claude/sonnet[1m]', name: 'Sonnet (1M context)', vendor: 'Anthropic', description: 'Sonnet 4.6 with a long context',
    resolvedModel: 'global.anthropic.claude-sonnet-4-6[1m]' },
  { id: 'claude/research', name: 'Research profile', vendor: 'Anthropic', description: 'A profile of the organization',
    resolvedModel: 'global.anthropic.claude-opus-5-5' },
]);

test("Default picked from the menu: the card names the model it resolves to, as the Claude Code panel's card does", () => {
  const got = names({ list: BEDROCK, id: 'claude/default' });
  assert.equal(got.card, 'Opus 5.5', 'not "Default"');
  assert.equal(got.card, got.button, 'the name the model button gives it');
});

test('no model picked: the card names the model the program runs, which its Default resolves to', () => {
  const got = names({ list: BEDROCK, id: 'claude/global.anthropic.claude-opus-5-5' });
  assert.equal(got.card, 'Opus 5.5');
  assert.equal(got.card, got.button);
});

test('a model listed by its family alone is named by the model it resolves to; one with a name of its own keeps it', () => {
  for (const [id, name] of [
    ['claude/us.anthropic.claude-sonnet-5-5', 'Sonnet 5.5'],
    ['claude/sonnet[1m]', 'Sonnet 4.6 (1M)'],
    ['claude/research', 'Research profile'],
  ]) {
    const got = names({ list: BEDROCK, id });
    assert.equal(got.card, name, id);
    assert.equal(got.card, got.button, `${id}: the name the model button gives it`);
  }
});

test('a model the list does not have is not on the card; a Default that resolves to no Claude model is "Default"', () => {
  const unlisted = names({ list: BEDROCK, id: 'claude/global.anthropic.claude-opus-4-8' });
  assert.equal(unlisted.card, '', "as on the panel's card");
  assert.equal(unlisted.button, 'Opus 4.8', 'the button names it by its family and version');
  const standIn = [{ id: 'claude/default', name: 'Default', vendor: 'Anthropic', description: 'The model the program picks', resolvedModel: 'claude-stand-in-1' }];
  const got = names({ list: standIn, id: 'claude/claude-stand-in-1' });
  assert.equal(got.card, 'Default', 'the stand-in program that the window tests run, which the panel also names "Default"');
  assert.equal(got.card, got.button);
  const unresolved = names({ list: [{ ...BEDROCK[0], resolvedModel: undefined }], id: 'claude/default' });
  assert.equal(unresolved.card, 'Default', 'a Default whose resolved model the program did not give');
  assert.equal(unresolved.card, unresolved.button);
});

test("an OpenCode page's card names the model as its model button does, by the list's name or its id", () => {
  const list = [{ id: 'amazon-bedrock/model-a', name: 'Model A', vendor: 'Amazon Bedrock' }];
  const got = names({ agent: 'OpenCode', list, id: 'amazon-bedrock/model-a' });
  assert.equal(got.card, 'Model A');
  assert.equal(got.card, got.button);
  assert.equal(names({ agent: 'OpenCode', list, id: 'amazon-bedrock/model-b' }).card, 'amazon-bedrock/model-b', 'one the list does not have, by its id');
});

test('the map has no model to name before the head or the button names one', () => {
  assert.equal(names({ list: BEDROCK, id: '' }).card, '');
});
