// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Learn Claude Code, the checklist on a Claude Code conversation's empty page (media/learn.js): what ticks each
 * milestone, what is kept, Hide onboarding and agentTower.chat.hideOnboarding.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../../media/learn.js');
const { stand } = require('../../../test/page-stand');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const call = (name, file, extra = {}) => ({ kind: 'tool', name, state: 'done', doneAt: 5000, file: file ? { path: file } : undefined, ...extra });

test('what ticks each milestone, as the Claude Code panel counts them', () => {
  assert.deepEqual(L.MILESTONES.map((m) => m.title), ['Prompt Claude to write code', 'Highlight code and ask for edits', 'Give Claude rules to remember',
    'Choose how much Claude asks', 'Use Plan mode for complex changes']);
  assert.deepEqual(L.doneBy(call('Edit', '/w/a.js')), ['write-code']);
  assert.deepEqual(L.doneBy(call('Write', '/w/CLAUDE.md')), ['write-code', 'claude-rules']);
  assert.deepEqual(L.doneBy(call('ExitPlanMode')), ['plan-mode']);
  assert.deepEqual(L.doneBy(call('Edit', '/w/a.js', { state: 'error' })), [], 'an edit that failed');
  assert.deepEqual(L.doneBy(call('Bash')), []);
  assert.deepEqual([L.doneByMode('acceptEdits'), L.doneByMode('auto'), L.doneByMode('default')], [['auto-accept'], ['auto-accept'], []]);
});

test('the checklist ticks what the conversation did since the page started, keeps it, and goes once hidden', () => {
  const doc = stand();
  /* What learn.js uses of an element beyond what the stand has. */
  const proto = Object.getPrototypeOf(doc.createElement('div'));
  proto.append = function append(...kids) { for (const k of kids) this.appendChild(typeof k === 'string' ? Object.assign(doc.createElement('#text'), { textContent: k }) : k); };
  proto.replaceChildren = function replaceChildren(...kids) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...kids); };
  proto.removeAttribute = function removeAttribute(k) { delete this.attrs[k]; };
  global.document = doc;
  try {
    const box = doc.createElement('div');
    const store = memory();
    let off = false;
    const put = [];
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const lp = L.mount(box, { el, icon: () => el('span', 'codicon'), store, since: 1000, hidden: () => off, put: (t) => put.push(t), open() {} });
    assert.equal(box.hidden, false);
    assert.equal(box.all((c) => c.className.startsWith('learn-row')).length, 5);
    lp.noteCall(call('Edit', '/w/a.js', { doneAt: 500 }));
    assert.deepEqual(L.doneIn(store), [], 'a call drawn again from before the page started does not count');
    lp.noteCall(call('Edit', '/w/a.js'));
    lp.noteSent(true);
    lp.noteMode('acceptEdits');
    assert.deepEqual(L.doneIn(store), ['write-code', 'highlight-code', 'auto-accept']);
    const rows = box.all((c) => c.className.startsWith('learn-row'));
    assert.deepEqual(rows.map((r) => r.className.includes('done')), [true, true, false, true, false]);
    assert.ok(rows[2].className.includes('next'), 'the first not done is the next');
    rows[0].find('learn-show').fire('click');
    const tries = box.all((c) => c.className === 'learn-try');
    assert.equal(tries.length, 4, 'Show me opens its prompts');
    tries[0].fire('click');
    assert.deepEqual(put, ['Update or create a helpful README']);
    lp.noteCall(call('Write', '/w/CLAUDE.md'));
    lp.noteCall(call('ExitPlanMode'));
    assert.ok(box.find('learn-finish'), 'Finish onboarding once all are done');
    box.find('learn-finish').fire('click');
    assert.equal(box.hidden, true);
    assert.equal(store.getItem(L.HIDDEN_KEY), 'true');
    const again = doc.createElement('div');
    L.mount(again, { el, icon: () => el('span'), store: memory(), since: 0, hidden: () => true, put() {}, open() {} });
    assert.equal(again.hidden, true, 'agentTower.chat.hideOnboarding hides it');
  } finally { delete global.document; }
});

test('the page mounts it on a Claude Code page and tells it what it draws and sends; the setting reaches it', () => {
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  assert.deepEqual([props['agentTower.chat.hideOnboarding'].type, props['agentTower.chat.hideOnboarding'].default], ['boolean', false]);
  assert.match(INDEX, /hideOnboarding: cfg\(\)\.get\('hideOnboarding'\) === true \}\);/);
  assert.match(INDEX, /'attachSelection', 'hideOnboarding', 'replyStreaming', 'codex\.followUpQueueMode'\]\.some/);
  assert.match(PANEL, /hideOnboarding: c\.hideOnboarding === true, \.\.\.\(this\.takesQueue\(\) \? \{ followUp: this\.followUpMode\(\) \} : \{\}\) \}\);/);
  assert.match(PANEL, /<div id="recent" hidden><\/div><\/div><div id="learn" hidden><\/div><template id="agentMarks">\$\{engine === 'codex' \? AGENT_MARK_SET : ROW_MARK_SET\}<\/template><\/div>/);
  assert.ok(pageAt('learn.js') > 0);
  assert.match(PAGE, /if \(learnt \|\| AGENT !== 'Claude Code' \|\| !NEW_LOOK \|\| !window\.Learn \|\| !\$\('learn'\)\) return learnt;/);
  assert.match(PAGE, /if \(learn\(\)\) learn\(\)\.noteCall\(item\);/);
  assert.match(PAGE, /if \(lp\) lp\.noteSent\(ranges\.length > 0 \|\| selections\.length > 0 \|\| \(!!auto && auto\.kind === 'selection'\)\);/);
  assert.match(PAGE, /if \(lp && mode\) lp\.noteMode\(mode\.value\);/);
});
