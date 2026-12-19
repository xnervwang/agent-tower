// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's part of the chat sidebar's home page (media/codex-home.js), as Codex's own sidebar has it before there is a
 * conversation: "+" and "@" open one menu with Add (Files and folders, Goal, Plan mode), Codex's plugins and Files; a
 * file or plugin picked goes in as an @ token; the model button names the model and effort the new conversation runs,
 * and its box has Reset to default while the choice is explicit; IDE context is the switch every chat page shares.
 * What was picked goes with the first message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const HOME = require('../../media/codex-home.js');

const ROOT = path.join(__dirname, '..', '..');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-home.js'), 'utf8');

const PLUGIN = { name: 'Work plan', description: 'A per-conversation tree', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@x' } };

test('"+" on the home page has Codex\'s groups: Add with Files and folders, Goal and Plan mode, then the plugins, then Files', () => {
  const rows = HOME.plusRows({ plan: false, plugins: [PLUGIN] });
  assert.deepEqual(rows.map((r) => [r.group, r.name, r.description || '']), [
    ['Add', 'Files and folders', ''], ['Add', 'Goal', 'Set a goal to keep pursuing'], ['Add', 'Plan mode', 'Turn plan mode on'],
    ['Plugins', 'Work plan', 'A per-conversation tree'], ['Files', 'Type to search for files', '']]);
  assert.equal(HOME.plusRows({ plan: true }).find((r) => r.id === 'plan').description, 'Turn plan mode off');
  assert.match(OWN, /if \(it\.id === 'search'\) \{/, 'the Files row puts an @ in the box, whose words then search the files');
});

test('"@" being typed opens the same menu, with the rows and files matching the words after it', () => {
  assert.deepEqual(HOME.atToken('look at @bud', 12), { start: 8, end: 12, query: 'bud' });
  assert.deepEqual(HOME.atToken('@', 1), { start: 0, end: 1, query: '' });
  assert.equal(HOME.atToken('mail me@host', 12), null, 'an @ inside a word is not a mention');
  assert.match(OWN, /const items = CC\.atItems\(rowsNow\(\), q, files \|\| \[\]\);/, 'the conversation page\'s own "@" rows (codex-composer.js atItems)');
  assert.match(OWN, /api\.postMessage\(\{ type: 'homeFiles', seq: \+\+seq, query: q \}\)/, 'the files for the words are asked of the host');
  assert.match(OWN, /api\.postMessage\(\{ type: 'homePlugins', seq: \+\+seq \}\)/, 'and the plugins once');
});

test('what the home page picked goes with the first message: files, @ files and plugins still in the text, goal, model, effort, IDE context', () => {
  const H = { codex: {}, mode: 'ask', plan: true, goal: false, files: [{ path: '/w/a.png', name: 'a.png' }], model: 'codex/gpt-5.5', effort: 'high', ide: false,
    refs: [{ token: '@budget.py', path: '/w/budget.py' }, { token: '@tests/old.py', path: '/w/tests/old.py' }, { token: '@Work plan', mention: PLUGIN.mention }] };
  assert.deepEqual(HOME.picksOf(H, 'Check @budget.py with @Work plan'), {
    mode: 'ask', plan: true, files: ['/w/a.png', '/w/budget.py'], model: 'codex/gpt-5.5', effort: 'high', ide: false, mentions: [PLUGIN.mention] },
    'an @ taken out of the text no longer goes');
  assert.equal(HOME.picksOf({ ...H, goal: true }, 'Make every test pass').goal, true);
  assert.deepEqual(HOME.picksOf({ ...H, codex: null }, 'x'), {}, 'another agent\'s home page picks nothing');
});

test('the model button names the model as a conversation\'s pill does, and a model picked keeps the effort it takes', () => {
  const info = { models: [{ id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' },
    { id: 'codex/gpt-mini', name: 'GPT Mini', efforts: ['low', 'medium'], defaultEffort: 'low' }] };
  assert.equal(HOME.modelLabel(info, 'codex/gpt-5.5', 'high'), '5.5 High');
  assert.equal(HOME.modelLabel(info, 'codex/openai.gpt-6.1-sol', 'medium'), 'openai.gpt-6.1-sol Medium', 'a model Codex does not list goes by its own name, as the pill names it');
  assert.deepEqual(HOME.pickModel(info.models, 'codex/gpt-mini', 'medium'), { model: 'codex/gpt-mini', effort: 'medium' });
  assert.deepEqual(HOME.pickModel(info.models, 'codex/gpt-mini', 'xhigh'), { model: 'codex/gpt-mini', effort: 'low' }, 'an effort the model does not take gives way to its default');
  assert.equal(HOME.pickModel(info.models, 'codex/none', 'low'), null);
});

test('the model box has Reset to default while the choice is explicit, and IDE context and Goal are on the toolbar', () => {
  assert.match(OWN, /const explicit = H\.picked \|\| H\.explicit === true;/);
  assert.match(OWN, /if \(CH\.resetShown\(set, \{ model: H\.model, effort: H\.effort, picked: explicit \}\)\) \{/, 'the conversation page\'s rule (codex-chrome.js resetShown)');
  assert.match(OWN, /const t = CH\.resetTarget\(set, info\.def\);\n\s+if \(!t\) return;\n\s+H\.model = `codex\/\$\{t\.model\}`;\n\s+H\.effort = t\.effort;\n\s+H\.picked = false;/);
  assert.match(OWN, /api\.postMessage\(\{ type: 'homeIde', on: H\.ide \}\)/, 'IDE context turned here is the switch every chat page shares');
  assert.match(OWN, /hover\(ideBtn, ideTip, \{ center: true, tight: true \}\);/, 'with Codex\'s hover, centred by it');
  assert.match(OWN, /box\.placeholder = H\.goal \|\| H\.plan \? CH\.placeholderOf\(\{ goal: H\.goal, plan: H\.plan \}\) : PLACEHOLDER;/, 'Goal and plan mode give the box Codex\'s placeholders');
  assert.match(OWN, /goalBtn\.addEventListener\('click', \(\) => \{ H\.goal = false; paint\(\); box\.focus\(\); \}\);/, 'Clear goal on the toolbar');
});
