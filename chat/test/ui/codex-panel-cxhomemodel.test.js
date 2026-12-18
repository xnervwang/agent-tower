// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model button of Codex's part of the chat sidebar's home page (media/codex-home.js), with the words a new
 * conversation's pill has (media/codex-chrome.js pillWords) where Codex's own home page says Custom: a model Codex does
 * not have by its own name, as config.toml gives it, with the effort after it; a long name cut short with an ellipsis
 * past 200px, the effort still after it, and the hidden copy that keeps the button's room in the row cut the same; its
 * hover naming it whole over Codex's words; a model Codex lists by Codex's short name, as before. Driven on the stand-in
 * DOM of the page's own markup (home-dom.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { homePage } = require('./home-dom.js');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');
const SIDEBAR = require('../../src/host/chat-sidebar.js');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const LONG = 'us.anthropic.claude-sonnet-4-5-20250929-v1:0';
const LISTED = [{ id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' }];
const modelOf = (model, effort) => ({ model, effort, def: null, models: LISTED });
const parts = (el) => el.childNodes.filter((n) => n.nodeType === 1).map((n) => ({ cls: n.className, text: n.textContent, own: n.dataset.cxOwn !== undefined }));

test('the home page\'s model button has the words of a new conversation\'s pill: a model Codex does not have by its own name and the effort, a listed one Codex\'s short name', () => {
  const info = { models: LISTED };
  for (const [model, effort] of [['codex/gpt-test', 'low'], [`codex/${LONG}`, 'medium'], ['codex/gpt-5.5', 'high']]) {
    const pill = CH.pillWords(model, LISTED.find((m) => m.id === model) || null, effort);
    assert.equal(HOME.modelLabel(info, model, effort), `${pill.model} ${pill.effort}`, `${model}: the pill's words`);
  }
  assert.deepEqual(HOME.modelParts(info, 'codex/gpt-test', 'low'), { model: 'gpt-test', effort: 'Light', own: 'gpt-test' }, 'config.toml\'s gpt-test as "gpt-test Light", not "Custom Light"');
  assert.deepEqual(HOME.modelParts(info, 'codex/gpt-5.5', 'high'), { model: '5.5', effort: 'High', own: '' }, 'a model Codex lists as before, "5.5 High"');
  const hidden = CH.hiddenOf({ id: 'codex/gpt-5.6-sol', name: 'GPT-5.6 Sol', efforts: ['medium', 'high'], defaultEffort: 'high' });
  assert.deepEqual(HOME.modelParts({ models: LISTED, hidden }, 'codex/gpt-5.6-sol', 'high'), { model: '5.6 Sol', effort: 'High', own: '' }, 'a hidden model by Codex\'s catalog, as before');
});

test('the button and its hidden copy draw the name of its own marked to be cut short, the effort after it; a listed model\'s is not marked', () => {
  const p = homePage();
  p.codex({ model: modelOf(`codex/${LONG}`, 'low') });
  const btn = p.$('homeModel');
  const words = btn.querySelector('.home-words');
  const copy = p.$('homeModelFit').querySelector('.home-fit-size');
  const want = [{ cls: 'home-model-name', text: LONG, own: true }, { cls: 'home-model-effort', text: ' Light', own: false }];
  assert.deepEqual(parts(words), want, 'the name marked as one of its own, the effort in a part of its own after it');
  assert.deepEqual(parts(copy), want, 'the copy that keeps the button\'s room in the row the same, so that the row keeps the room the cut name takes');
  assert.equal(btn.getAttribute('aria-label'), `${LONG} Light`, 'named whole');
  assert.equal(btn.hidden, false);
  p.codex({ model: modelOf('codex/gpt-5.5', 'high') });
  assert.deepEqual(parts(p.$('homeModel').querySelector('.home-words')), [{ cls: 'home-model-name', text: '5.5', own: false }, { cls: 'home-model-effort', text: ' High', own: false }], 'a listed model "5.5 High", not marked');
  assert.deepEqual(parts(copy), parts(p.$('homeModel').querySelector('.home-words')), 'and its copy the same');
});

test('a name of its own is cut short with an ellipsis past 200px by Codex\'s sheet, on the home page only, in the part of the sheet the home page embeds', () => {
  const start = SHEET.indexOf('/* ---- Model popup: start ----');
  const end = SHEET.indexOf('/* ---- Model popup: end ---- */');
  const rule = /(^|\n)([^\n{}]*\.home-model-name\[data-cx-own\]) \{([^}]*)\}/.exec(SHEET.slice(start, end));
  assert.ok(rule, 'a rule for it between the markers chat-sidebar.js embeds the part by');
  assert.equal(rule[2].trim(), '#homeModelFit .home-model-name[data-cx-own]', 'only the home page\'s model button');
  for (const d of ['display: inline-block', 'max-width: 200px', 'overflow: hidden', 'white-space: nowrap', 'text-overflow: ellipsis']) assert.ok(rule[3].includes(d), `cut short: ${d}`);
  const page = SIDEBAR.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.ok(page.includes(rule[0].trim()), 'the home page has the rule');
});

test('the hover names a model of its own whole over Codex\'s words and key; a listed model\'s has those alone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = homePage();
  p.codex({ model: modelOf(`codex/${LONG}`, 'low') });
  const btn = p.$('homeModel');
  btn.rect = { left: 200, top: 400, width: 260, height: 28 };
  p.doc.sizer = (el) => (el.classList.contains('home-tip') ? { width: 250, height: 48 } : null);
  p.hover(btn);
  t.mock.timers.tick(300);
  let box = p.doc.querySelector('.home-tip');
  assert.ok(box, 'a hover');
  assert.equal(box.children.length, 2, 'two lines');
  assert.ok(box.children[0].classList.contains('home-tip-main'));
  assert.equal(box.children[0].textContent, LONG, 'the first the whole name');
  const second = box.children[1];
  assert.ok(second.classList.contains('home-tip-sub') && second.classList.contains('home-tip-row'), 'Codex\'s words and key under it');
  assert.match(second.childNodes[0].textContent, /^Select (model|effort)$/);
  assert.equal(second.querySelector('.home-tip-key').textContent, 'Ctrl+Shift+M');
  p.leave(btn);
  p.codex({ model: modelOf('codex/gpt-5.5', 'high') });
  p.hover(btn);
  t.mock.timers.tick(300);
  box = p.doc.querySelector('.home-tip');
  assert.equal(box.children.length, 1, 'a listed model\'s hover one line, as before');
  assert.match(box.children[0].childNodes[0].textContent, /^Select (model|effort)$/);
});
