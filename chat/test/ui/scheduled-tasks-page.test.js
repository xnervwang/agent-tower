// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's side of the scheduled tasks that send their prompt to its conversation (media/scheduled-tasks.js,
 * media/scheduled-tasks.css, and how media/chat.js and media/composer.js use them): the agent map's Scheduled tasks
 * section, a card for each task with its name, its next run in the task's zone and in the reader's, how its last run
 * ended, its state and its buttons, and the entry that schedules a task for this conversation; the card over the message
 * box for a task a model made or changed, which shows all the task will do and is answered with Approve or Reject for
 * the revision it shows, and goes once the task no longer waits. The pill counts the tasks with the timers. Every page
 * draws them the same way, in its own colours.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ST = require('../../media/scheduled-tasks.js');
const C = require('../../media/composer');
const D = require('../../media/agent-map-detail');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();

function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', attrs: {}, dataset: {}, _text: '', listeners: {}, disabled: false, type: '', title: '',
    get parentNode() { return this.parent; },
    get textContent() { return this._text + this.children.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return { contains: (c) => list().includes(c), add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); } };
    },
    append(...kids) { for (const k of kids) { if (k == null) continue; if (typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    replaceWith(k) { const p = this.parent; if (!p) return; p.insertBefore(k, this); this.remove(); },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    get previousElementSibling() { if (!this.parent) return null; const kids = this.parent.children.filter((c) => c && typeof c === 'object'); return kids[kids.indexOf(this) - 1] || null; },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {} }); },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
/* As chat.js metaParts: each part after the first starts with its own " · ". */
const metaParts = (meta, parts) => meta.replaceChildren(...parts.filter(Boolean).map((p, i) => { const s = el('span', 'map-part'); if (i) s.append(el('span', 'map-sep', ' · ')); s.append(p); return s; }));
const has = (cls) => (c) => c.classList.contains(cls);
const row = (extra = {}) => ({ key: 'schedule:a1a1a1a1a1a1', kind: 'schedule', id: 'a1a1a1a1a1a1', name: 'Morning triage', revision: 2, dot: 'timer', status: { text: '', tone: 'ok' },
  next: { text: 'Mon, Dec 21, 09:03 EST', zone: 'America/New_York', local: 'Mon, Dec 21, 06:03 PST', localZone: 'America/Los_Angeles' },
  last: { text: 'Failed', tone: 'bad', why: 'the agent could not sign in', ago: '2h ago' }, actions: ['run', 'pause', 'edit', 'remove'], off: {}, readOnly: '', ...extra });

test('a task\'s card in the agent map: its name, its next run in both zones, its last run, its state and its buttons', () => {
  const [item] = ST.mapItems([row()], { el, metaParts, acting: new Set() });
  assert.deepEqual([item.className, item.dataset.key], ['map-item', 'schedule:a1a1a1a1a1a1']);
  const card = item.find(has('map-card'));
  assert.deepEqual([card.className, card.find(has('map-dot')).className, card.find(has('map-name')).textContent],
    ['map-card bg-row bg-schedule', 'map-dot dot-timer', 'Morning triage'], 'drawn as the map\'s other cards are, orange while it will run');
  const lines = card.all(has('map-meta')).map((m) => m.textContent);
  assert.deepEqual(lines, ['next Mon, Dec 21, 09:03 EST · your time Mon, Dec 21, 06:03 PST', 'last Failed · the agent could not sign in · 2h ago'],
    'its next run in its own zone and in yours; how its last run ended, why, and when');
  assert.equal(card.dataset.ownHover, '', 'its hover text is its own, which the map\'s clock leaves alone');
  assert.match(card.title, /^Morning triage\nNext run: Mon, Dec 21, 09:03 EST \(America\/New_York\)\nIn your time zone: Mon, Dec 21, 06:03 PST \(America\/Los_Angeles\)\nLast run: Failed: the agent could not sign in$/);
  const buttons = item.find(has('map-acts')).children;
  assert.deepEqual(buttons.map((b) => [b.tagName, b.type, b.textContent, b.dataset.key, b.dataset.act, b.className]), [
    ['BUTTON', 'button', 'Run now', 'schedule:a1a1a1a1a1a1', 'run', 'map-act'], ['BUTTON', 'button', 'Pause', 'schedule:a1a1a1a1a1a1', 'pause', 'map-act'],
    ['BUTTON', 'button', 'Edit', 'schedule:a1a1a1a1a1a1', 'edit', 'map-act'], ['BUTTON', 'button', 'Delete', 'schedule:a1a1a1a1a1a1', 'remove', 'map-act']],
  'Run now, Pause, Edit and Delete, which the map\'s buttons send as mapAction');

  const paused = ST.mapItems([row({ dot: 'idle', status: { text: 'Paused', tone: 'warn' }, next: { text: '', zone: 'UTC', local: '', localZone: '' }, last: null,
    actions: ['run', 'resume', 'edit', 'remove'] })], { el, metaParts, acting: new Set() })[0];
  assert.deepEqual(paused.find(has('map-card')).all(has('map-meta')).map((m) => m.textContent), ['Paused', 'not run yet'], 'a paused one says so, and one that never ran');
  assert.equal(paused.find(has('map-dot')).className, 'map-dot dot-idle');
  assert.deepEqual(paused.find(has('map-acts')).children.map((b) => b.textContent), ['Run now', 'Resume', 'Edit', 'Delete'], 'Resume in place of Pause');
  assert.equal(paused.find(has('map-sched-status')).className, 'map-sched-status tone-warn', 'its state in its tone');

  const off = ST.mapItems([row({ off: { run: 'It waits for your approval', pause: 'It is not active' } })], { el, metaParts, acting: new Set(['schedule:a1a1a1a1a1a1']) })[0];
  const [run, pause, edit] = off.find(has('map-acts')).children;
  assert.deepEqual([run.className, run.getAttribute('aria-disabled'), run.title, pause.title], ['map-act off', 'true', 'It waits for your approval', 'It is not active'],
    'a button it cannot use is greyed out and says why');
  assert.equal(edit.disabled, true, 'while one of its buttons waits for an answer the others wait too');
  assert.deepEqual(ST.mapItems([null, { id: 'x' }, row()], { el, metaParts, acting: new Set() }).length, 1, 'an entry that is not a task is left out');

  const entry = ST.newButton({ el });
  assert.deepEqual([entry.tagName, entry.type, entry.className, entry.textContent], ['BUTTON', 'button', 'map-act map-new-task', 'Schedule a task for this conversation']);
});

test("a task's row in the agent map view's tables takes the card's buttons it names: Pause or Resume, greyed out with the reason the host gives", () => {
  const only = ['pause', 'resume'];
  const of = (t, acting = new Set()) => ST.actButtons(t, { el, acting, only }).map((x) => [x.textContent, x.dataset.key, x.dataset.act, x.className, x.title, x.disabled]);
  assert.deepEqual(of(row()), [['Pause', 'schedule:a1a1a1a1a1a1', 'pause', 'map-act', 'It does not run until you resume it.', false]], 'Pause, as on its card, with its hover text');
  assert.deepEqual(of(row({ actions: ['run', 'resume', 'edit', 'remove'] })), [['Resume', 'schedule:a1a1a1a1a1a1', 'resume', 'map-act', 'It runs at its times again.', false]], 'Resume for a paused one');
  assert.deepEqual(of(row({ off: { pause: 'It is not active' } })), [['Pause', 'schedule:a1a1a1a1a1a1', 'pause', 'map-act off', 'It is not active', false]], 'greyed out, saying why');
  assert.deepEqual(of(row(), new Set(['schedule:a1a1a1a1a1a1'])).map((x) => x[5]), [true], 'waiting while one of its buttons waits for an answer');
  assert.deepEqual(ST.actButtons(row(), { el }).map((x) => x.textContent), ['Run now', 'Pause', 'Edit', 'Delete'], 'without `only`, all the card has');
  assert.deepEqual(ST.actButtons(null, { el, only }), [], 'none for what is not a task');
});

test('a task\'s card says how often it runs, on a line of its own under its name, and its hover text gives the whole schedule and zone', () => {
  const freq = { text: 'Weekdays at 09:03 · 3 9 * * 1-5', title: 'Cron: 3 9 * * 1-5 · Time zone: America/New_York' };
  const card = ST.mapItems([row({ freq })], { el, metaParts, acting: new Set() })[0].find(has('map-card'));
  const lines = card.all(has('map-meta'));
  assert.deepEqual(lines.map((m) => [m.className, m.textContent]), [['map-meta map-sched-freq', 'Weekdays at 09:03 · 3 9 * * 1-5'],
    ['map-meta', 'next Mon, Dec 21, 09:03 EST · your time Mon, Dec 21, 06:03 PST'], ['map-meta map-sched-last', 'last Failed · the agent could not sign in · 2h ago']],
  'how often first, then its next run and its last');
  assert.match(card.title, /^Morning triage\nCron: 3 9 \* \* 1-5 · Time zone: America\/New_York\nNext run: /);
  assert.deepEqual(lines[0].children.map((p) => p.className), ['map-part'], 'drawn as a part of its line, as the other lines are, so that the line\'s clipped room left of it cuts nothing');
  const zh = ST.mapItems([row({ freq: { text: '工作日 09:03 · 3 9 * * 1-5', title: 'cron：3 9 * * 1-5 · 时区：America/New_York' } })], { el, metaParts, acting: new Set() })[0];
  assert.equal(zh.find(has('map-sched-freq')).textContent, '工作日 09:03 · 3 9 * * 1-5', 'in the words the host gave, VS Code\'s language');
  assert.equal(ST.mapItems([row({ freq: { text: 42 } })], { el, metaParts, acting: new Set() })[0].find(has('map-sched-freq')), null, 'no line for words that are not a string');
});

test('a card over the message box for each task that waits for approval, answered with its revision, and gone once it no longer waits', () => {
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(el('div', 'goal-bar'), form);
  const sent = [];
  const part = ST.create({ api: { postMessage: (m) => sent.push(m) }, el, dock, form, joined: ['goal-bar'] });
  assert.deepEqual([part.handles('scheduling'), part.handles('taskAnswered'), part.handles('tokenAsk'), part.on()], [true, true, false, false]);
  const ask = { id: 'a7a7a7a7a7a7', revision: 1, name: 'From the model', prompt: 'Read the build log\nand say what broke', made: 'made', by: { title: 'Budget desk', self: true },
    schedule: 'Weekdays at 09:03', zone: 'America/New_York', next: ['Mon, Dec 21, 09:03 EST', 'Tue, Dec 22, 09:03 EST', 'Wed, Dec 23, 09:03 EST'],
    local: ['Mon, Dec 21, 06:03 PST', 'Tue, Dec 22, 06:03 PST', 'Wed, Dec 23, 06:03 PST'], localZone: 'America/Los_Angeles', target: 'Budget desk', catchUp: true,
    whenClosed: true, expires: 'Sat, Dec 26, 15:00 EST', permission: 'default' };
  part.onMessage({ type: 'scheduling', on: true, asks: [] });
  assert.deepEqual([part.on(), part.shown(), dock.children.length], [true, false, 2], 'with the section on and no task waiting, no card');
  part.onMessage({ type: 'scheduling', on: true, asks: [ask] });
  const card = () => dock.find(has('task-ask-wrap'));
  assert.ok(card() && part.shown(), 'a card is drawn');
  assert.deepEqual(dock.children.map((c) => (c === card() ? 'card' : c.className)), ['card', 'goal-bar', 'form'], 'over the message box and what is joined to its top');
  assert.equal(card().className, 'task-ask-wrap dock-yields', 'it steps aside while a request of the conversation waits');
  const bit = (cls) => card().find(has(cls));
  assert.deepEqual([bit('task-ask').getAttribute('role'), bit('task-ask-title').textContent, bit('task-ask-desc').textContent, bit('task-ask-prompt').tagName,
    bit('task-ask-prompt').textContent], ['group', 'Approve the scheduled task "From the model"?', "This conversation's agent made it. It runs only once you approve it.", 'PRE',
    'Read the build log\nand say what broke'], 'what it asks, who made the task, and its whole prompt');
  /* The prompt has its name over it, as the Approve… dialog names it and the card names its other facts. */
  const promptKey = (c) => { const kids = c.find(has('task-ask-body')).children; const i = kids.findIndex((k) => k.className.split(' ').includes('task-ask-prompt')); return i > 0 && /\btask-ask-key\b/.test(kids[i - 1].className) ? kids[i - 1].textContent : ''; };
  assert.equal(promptKey(card()), 'Prompt', 'the prompt is named over it');
  const facts = card().all(has('task-ask-fact')).map((f) => [f.find(has('task-ask-key')).textContent, f.find(has('task-ask-val')).textContent]);
  assert.deepEqual(facts, [['When', 'Weekdays at 09:03 (America/New_York)'],
    ['Next runs', 'Mon, Dec 21, 09:03 ESTTue, Dec 22, 09:03 ESTWed, Dec 23, 09:03 ESTIn your time zone (America/Los_Angeles)Mon, Dec 21, 06:03 PSTTue, Dec 22, 06:03 PSTWed, Dec 23, 06:03 PST'],
    ['Sends to', 'Budget desk'], ['Catch up', 'A time missed in the last 7 days runs once when it can'], ['VS Code closed', 'Runs also while no VS Code window is open'],
    ['Expires', 'Sat, Dec 26, 15:00 EST'], ['Permission mode', 'default']], 'its schedule and next three times in both zones, its conversation, catch-up, running while closed, when it expires');
  const approve = bit('task-ask-approve'), reject = bit('task-ask-reject');
  assert.deepEqual([approve.tagName, approve.type, approve.textContent, approve.className, reject.textContent, reject.className],
    ['BUTTON', 'button', 'Approve', 'primary task-ask-approve', 'Reject', 'secondary task-ask-reject']);
  approve.click();
  assert.deepEqual(sent, [{ type: 'taskAnswer', id: 'a7a7a7a7a7a7', revision: 1, answer: 'approve' }], 'Approve answers for the revision the card shows');
  assert.deepEqual([bit('task-ask-approve').disabled, bit('task-ask-reject').disabled], [true, true], 'and both buttons wait for the answer');
  bit('task-ask-reject').click();
  assert.equal(sent.length, 1, 'nothing more is sent meanwhile');
  part.onMessage({ type: 'taskAnswered', id: 'a7a7a7a7a7a7', ok: false });
  assert.deepEqual([bit('task-ask-approve').disabled, bit('task-ask-reject').disabled], [false, false], 'an answer that was not done gives the buttons back');
  bit('task-ask-reject').click();
  assert.deepEqual(sent.pop(), { type: 'taskAnswer', id: 'a7a7a7a7a7a7', revision: 1, answer: 'reject' });
  part.onMessage({ type: 'scheduling', on: true, asks: [{ ...ask, revision: 2, made: 'changed', by: { title: 'Release notes', self: false }, catchUp: false, whenClosed: false, expires: '',
    permission: '', local: [], localZone: '' }] });
  assert.equal(dock.children.filter(has('task-ask-wrap')).length, 1, 'one card for the task, drawn again in its place');
  assert.deepEqual([bit('task-ask-desc').textContent, bit('task-ask-approve').disabled], ['Release notes changed it. This version runs only once you approve it.', false],
    'a new revision is a new question, its buttons ready');
  const again = card().all(has('task-ask-fact')).map((f) => [f.find(has('task-ask-key')).textContent, f.find(has('task-ask-val')).textContent]);
  assert.deepEqual(again.slice(1), [['Next runs', 'Mon, Dec 21, 09:03 ESTTue, Dec 22, 09:03 ESTWed, Dec 23, 09:03 EST'], ['Sends to', 'Budget desk'], ['Catch up', 'A missed time is not run'],
    ['VS Code closed', 'Runs only while VS Code is open'], ['Expires', 'Never']], 'no second zone when there is none, no permission mode when none was recorded');
  bit('task-ask-approve').click();
  assert.deepEqual(sent.pop(), { type: 'taskAnswer', id: 'a7a7a7a7a7a7', revision: 2, answer: 'approve' }, 'answered for the revision it shows now');
  part.onMessage({ type: 'scheduling', on: true, asks: [] });
  assert.deepEqual([card(), part.shown()], [null, false], 'once the task no longer waits its card goes');
  part.onMessage({ type: 'scheduling', on: false, asks: [ask] });
  assert.deepEqual([card(), part.on()], [null, false], 'with the setting off there is no card and no section');
});

test("the card names the permission mode the task keeps as the page's mode menu does, and names it again as the menu changes", () => {
  const ask = (mode, permission) => ({ id: 'a7a7a7a7a7a7', revision: 1, name: 'From the model', prompt: 'Look', made: 'made', by: { title: '', self: true },
    schedule: 'Every day at 09:00', zone: 'UTC', next: ['Mon, Dec 21, 09:00 UTC'], local: [], localZone: '', target: 'Here', catchUp: true, whenClosed: false, expires: '',
    permission, mode });
  const shown = (menu, a) => {
    const dock = el('div', 'dock');
    const form = el('form', 'form');
    dock.append(form);
    const part = ST.create({ api: { postMessage() {} }, el, dock, form, joined: [], modeName: (v) => menu[v] || '' });
    part.onMessage({ type: 'scheduling', on: true, asks: [a] });
    const value = () => dock.find(has('task-ask-wrap')).all(has('task-ask-fact')).map((f) => [f.find(has('task-ask-key')).textContent, f.find(has('task-ask-val')).textContent])
      .find(([k]) => k === 'Permission mode')[1];
    return { part, value };
  };
  assert.equal(shown({ default: 'Manual' }, ask({ value: 'default', skip: false }, 'default')).value(), 'Manual', 'by the name the menu gives the mode');
  assert.equal(shown({ default: 'Default' }, ask({ value: 'default', skip: true }, 'mode=default skip=1')).value(), 'Default, agy started with --dangerously-skip-permissions',
    "with agy's flag that runs every tool unasked in any mode");
  assert.equal(shown({}, ask({ value: '', skip: false }, 'asks')).value(), 'asks', 'the kept words where they stand for no one mode');
  const menu = {};
  const late = shown(menu, ask({ value: 'ask', skip: false }, 'approval=on-request sandbox=workspaceWrite reviewer=user'));
  const before = late.value();
  menu.ask = 'Ask for approval';
  late.part.rename();
  assert.deepEqual([before, late.value()], ['approval=on-request sandbox=workspaceWrite reviewer=user', 'Ask for approval'], 'the menu come after the card, the card names it then');
});

test('chat.js makes it on every page and draws the section in the agent map, with the entry while the setting is on', () => {
  assert.match(PAGE, /const ST = window\.ScheduledTasks \? window\.ScheduledTasks\.create\(\{ api, el, dock, form, joined: window\.TokenAsk \? window\.TokenAsk\.JOINED : \[\], modeName \}\) : null;/,
    'on every page, whatever its agent');
  const named = PAGE.slice(PAGE.indexOf('  const modeName = (value) => {'), PAGE.indexOf('\n  };\n', PAGE.indexOf('  const modeName = (value) => {')));
  assert.match(named, /if \(AGENT === 'Claude Code'\) \{ const m = C\.claudeModes\(\[\{ value \}\]\)\[0\]; return \(m && m\.name\) \|\| ''; \}/, "Claude Code's modes in the panel's words");
  assert.match(named, /if \(value === 'unasked'\) return C\.permissionModes\(null, false, true\)\.entries\[0\]\.name;/, "OpenCode's prompts off as its menu's Build");
  assert.doesNotMatch(named, /perm\.shown/, 'whatever the page draws its mode pill as, which every page of an agent the conversation host runs may');
  assert.match(named, /Array\.from\(optionSels\.mode\.options\)\.find\(\(x\) => x\.value === value\)/, "another agent's as its mode menu lists them");
  assert.match(PAGE, /paintTurnControls\(\);\n\s+\/\* A scheduled task's card names its permission mode as the mode menu does now\. \*\/\n\s+if \(ST\) ST\.rename\(\);\n  \}/,
    'each change of the options names it again');
  assert.equal(C.permissionModes(null, false, true).entries[0].name, 'Build');
  assert.match(PAGE, /if \(ST && ST\.handles\(m\.type\)\) \{ ST\.onMessage\(m\); if \(agentMap \|\| soloOpen\) drawMap\(\); return; \}/, 'its messages, and the map drawn again');
  const dialog = PAGE.slice(PAGE.indexOf('  function mapDialog(m) {'), PAGE.indexOf('  function shownMap(m) {'));
  assert.match(dialog, /if \(m\.goal && typeof m\.goal === 'object'\) body\.append\(mapSection\('map-goal', 'Goal', 1, GOAL_NOTE, \[goalItem\(m\.goal\)\]\)\);\n\s+const timed = listOf\(m\.schedules\);\n\s+if \(ST && \(timed\.length \|\| ST\.on\(\)\)\) body\.append\(scheduleSection\(timed\)\);/,
    'after the wake-ups and the goal, on every page, also on the map /tasks opens while nothing runs');
  const section = PAGE.slice(PAGE.indexOf('  function scheduleSection(list) {'), PAGE.indexOf('\n  }\n', PAGE.indexOf('  function scheduleSection(list) {')));
  assert.match(section, /mapSection\('map-sched', 'Scheduled tasks', list\.length, SCHED_NOTE, items\)/);
  assert.match(section, /if \(ST\.on\(\)\) items\.push\(window\.ScheduledTasks\.newButton\(\{ el \}\)\);/, 'the entry while the setting is on');
  assert.match(PAGE, /const SCHED_NOTE = 'Agent Tower\\'s scheduled tasks that send their prompt to this conversation\. The Scheduled tasks view lists every task\.';/);
  assert.match(PAGE, /\['background', 'detached', 'runs', 'subagents', 'codexExec', 'claudeWorkers', 'claudeBg', 'workers', 'sessions', 'scheduled', 'wakeups', 'schedules'\]\.some/,
    'a map whose tasks are all that is left is still shown');
  assert.match(PAGE, /const sched = e\.target\.closest\('\.map-new-task'\);\n\s+if \(sched\) \{\n\s+bgEl\.open = false;\n\s+api\.postMessage\(\{ type: 'scheduleTask' \}\);\n\s+return;\n\s+\}/,
    'the entry closes the map and asks for the form');
  assert.match(PAGE, /if \(!key \|\| act\.disabled \|\| act\.classList\.contains\('off'\) \|\| acting\.has\(key\)\) return;/, 'a greyed out button sends nothing');
  assert.match(PAGE, /if \(act\.dataset\.act === 'edit' && key\.startsWith\('schedule:'\)\) bgEl\.open = false;/, 'Edit closes the map for the form');
  const scripts = pageFiles.SCRIPTS.map((f) => f[1]);
  const styles = pageFiles.STYLES.map((f) => f[1]);
  assert.ok(scripts.includes('scheduled-tasks.js') && scripts.indexOf('scheduled-tasks.js') > scripts.indexOf('token-ask.js') && scripts.indexOf('scheduled-tasks.js') < scripts.indexOf('chat.js'),
    'its script loads after token-ask.js, whose joined parts it reads, and before chat.js');
  assert.ok(styles.includes('scheduled-tasks.css') && styles.indexOf('scheduled-tasks.css') > styles.indexOf('chat.css') && styles.indexOf('scheduled-tasks.css') < styles.indexOf('dock-yield.css'),
    'its style sheet after chat.css, and before dock-yield.css, which hides it while a request waits');
});

test('the pill counts the tasks with what else is scheduled, and is orange while one will run', () => {
  const map = (o) => ({ shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
  assert.equal(C.mapSummary(map({ schedules: [{ dot: 'timer' }] })), '1 scheduled');
  assert.equal(C.mapSummary(map({ wakeups: [{}], schedules: [{ dot: 'idle' }] }), 'Codex'), '2 scheduled', 'with a wake-up');
  assert.equal(C.mapSummary(map({ scheduled: [{}], schedules: [{ dot: 'timer' }, { dot: 'timer' }] }), 'Claude Code'), '3 scheduled', 'with Claude Code\'s own scheduled prompts');
  assert.equal(D.pillWords(map({ scheduled: [{}], schedules: [{ dot: 'timer' }] })), '2 scheduled', 'a Claude Code page\'s words too');
  assert.equal(C.mapDot(map({ schedules: [{ dot: 'timer' }] })), 'timer');
  assert.equal(C.mapDot(map({ schedules: [{ dot: 'idle' }] })), 'idle', 'a paused task sends nothing');
  assert.equal(C.mapDot(map({ detached: [{}], schedules: [{ dot: 'timer' }] })), 'working', 'running work before the timer');
  assert.equal(C.holdsWork(map({ schedules: [{ dot: 'timer' }] })), false, 'a task is no work a rewind would leave behind');
});

test('its look takes each page\'s own colours, the same rules on every page', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'scheduled-tasks.css'), 'utf8');
  /* The pages' own colours: what chat.css holds, and the palette the pages' colours are named in. */
  const chat = `${chatText.style()}\n${fs.readFileSync(path.join(MEDIA, 'palette.css'), 'utf8')}`;
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.:()[\]=">]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); assert.ok(m, `${sel} has a rule`); return m[2]; };
  assert.match(rule('.task-ask'), /border: 1px solid color-mix\(in srgb, var\(--at-page-mark\) 55%, var\(--vscode-input-background\)\);/, 'framed in the page\'s orange, green or blue');
  assert.match(rule('.task-ask'), /border-radius: 8px;/);
  assert.match(rule('.task-ask-title'), /font-size: 1\.15em;\n\s+font-weight: 700;/, 'its question as large and bold as an open request\'s');
  const main = rule('.task-ask-acts button.primary');
  assert.match(main, /background: var\(--at-main-button-fill\);/);
  assert.match(main, /color: var\(--at-main-button-text\);/);
  assert.match(rule('.task-ask-acts button.primary:hover:not(:disabled)'), /background: var\(--at-main-button-hover\);/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, 'it writes no colour of its own');
  assert.doesNotMatch(css, /data-agent/, 'nor does it ask which agent the page is');
  for (const [page, sel] of [['Claude Code', 'body[data-agent="Claude Code"]'], ['OpenCode', 'body[data-agent="OpenCode"]'], ['Codex', 'body[data-look="codex"]']]) {
    assert.ok(new RegExp(`${sel.replace(/[[\]"=]/g, '\\$&')} \\{\\n\\s+--at-page-mark: `).test(chat), `the ${page} page has its mark colour`);
  }
  assert.match(chat, /body\[data-agent="Claude Code"\]:is\(\.vscode-dark, \.vscode-light\) \{[^}]*--at-main-button-fill: var\(--palette-claude-code-deep\);/);
  assert.match(chat, /--palette-claude-code-deep: #c35422;/);
  assert.match(chat, /body\[data-agent="OpenCode"\]:is\(\.vscode-dark, \.vscode-light\) \{[^}]*--at-main-button-fill: var\(--palette-opencode-deep\);/);
  assert.match(chat, /--palette-opencode-deep: #2a78cc;/);
  assert.match(chat, /body\[data-look="codex"\]:not\(\.vscode-high-contrast\) \{[^}]*--at-main-button-fill: var\(--cx-accent-fill\);/);
  assert.match(rule('.map-sched-status.tone-bad, .map-sched-out.tone-bad'), /color: var\(--vscode-errorForeground\);/, 'a task in trouble in the theme\'s error colour');
});

test("a task's number comes before its name on its card, keeps its room, and starts its hover text; the card over the message box names the task by it", () => {
  const card = ST.mapItems([row({ number: 3 })], { el, metaParts, acting: new Set() })[0].find(has('map-card'));
  const line = card.find(has('map-line'));
  assert.deepEqual(line.children.map((c) => [c.className, c.textContent]), [['map-dot dot-timer', ''], ['map-sched-num', '#3'], ['map-name', 'Morning triage']],
    'the dot, the number, then the name');
  assert.match(card.title, /^#3 Morning triage\n/, 'its hover text starts with its number and its name');
  const none = ST.mapItems([row({ number: 0 }), row({ key: 'schedule:a2a2a2a2a2a2', id: 'a2a2a2a2a2a2', number: '3' })], { el, metaParts, acting: new Set() });
  assert.deepEqual(none.map((x) => [x.find(has('map-sched-num')), x.find(has('map-card')).title.split('\n')[0]]), [[null, 'Morning triage'], [null, 'Morning triage']],
    'no number for a task that holds none, nor for one that is not a whole number');
  const css = fs.readFileSync(path.join(MEDIA, 'scheduled-tasks.css'), 'utf8');
  assert.match(css, /\.map-sched-num \{[^}]*flex: 0 0 auto;/, 'the number keeps its room while the name is cut short');
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const part = ST.create({ api: { postMessage: () => {} }, el, dock, form, joined: [] });
  const ask = { id: 'a7a7a7a7a7a7', revision: 1, number: 4, name: 'From the model', prompt: 'p', made: 'made', by: { title: '', self: true }, schedule: 'Every 30 minutes', zone: 'UTC',
    next: [], local: [], localZone: '', target: '', catchUp: true, whenClosed: true, expires: '', permission: '' };
  part.onMessage({ type: 'scheduling', on: true, asks: [ask] });
  const box = dock.find(has('task-ask'));
  assert.deepEqual([box.find(has('task-ask-title')).textContent, box.getAttribute('aria-label')],
    ['Approve the scheduled task #4 "From the model"?', 'Scheduled task waiting for your approval: #4 From the model']);
});

test('the card of a task that starts a new conversation each time says where, what those run with and what they may run without asking', () => {
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const part = ST.create({ api: { postMessage() {} }, el, dock, form, joined: [] });
  const ask = { id: 'a9a9a9a9a9a9', revision: 1, name: 'Daily check', prompt: 'Look', made: 'made', by: { title: '', self: true },
    schedule: 'Every day at 09:00', zone: 'UTC', next: ['Mon, Dec 21, 09:00 UTC'], local: [], localZone: '', target: 'A new temporary conversation in /w/project each time (Codex)',
    catchUp: true, whenClosed: true, expires: '', permission: '', mode: { value: '', skip: false },
    runsWith: "Codex's own default model, effort and permission mode", allowed: 'Not every tool; a run whose new conversation would run every tool without asking pauses the task' };
  part.onMessage({ type: 'scheduling', on: true, asks: [ask] });
  const facts = () => dock.find(has('task-ask-wrap')).all(has('task-ask-fact')).map((f) => [f.find(has('task-ask-key')).textContent, f.find(has('task-ask-val')).textContent]);
  assert.deepEqual(facts().slice(2, 5), [['Sends to', 'A new temporary conversation in /w/project each time (Codex)'], ['Runs with', "Codex's own default model, effort and permission mode"],
    ['Allowed without asking', 'Not every tool; a run whose new conversation would run every tool without asking pauses the task']],
  'its folder and agent, then what its conversations run with and may run unasked');
  part.onMessage({ type: 'scheduling', on: true, asks: [{ ...ask, revision: 2, target: '"Release notes" (Codex)', runsWith: '', allowed: '' }] });
  assert.deepEqual(facts().map(([k]) => k).filter((k) => k === 'Runs with' || k === 'Allowed without asking'), [], 'neither line for a task that sends to an existing conversation');
});

test('the card of a task whose new conversations run every tool without asking says so in a warning of its own, apart from its facts', () => {
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const part = ST.create({ api: { postMessage() {} }, el, dock, form, joined: [] });
  const WARN = 'Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it '
    + 'sees fit, as soon as the task runs. Approve it only if that is what you want.';
  const ask = { id: 'a8b8a8b8a8b8', revision: 1, name: 'Loose look', prompt: 'Look', made: 'made', by: { title: '', self: true },
    schedule: 'Every day at 09:00', zone: 'UTC', next: ['Mon, Dec 21, 09:00 UTC'], local: [], localZone: '', target: 'A new conversation in /w/project each time (OpenCode)',
    catchUp: true, whenClosed: true, expires: '', permission: '', mode: { value: '', skip: false }, runsWith: "OpenCode's own default model, effort and permission mode",
    allowed: 'Every tool', warning: WARN };
  part.onMessage({ type: 'scheduling', on: true, asks: [ask] });
  const box = () => dock.find(has('task-ask-wrap'));
  const warn = box().find(has('task-ask-warn'));
  assert.deepEqual([!!warn && warn.textContent, !!warn && warn.getAttribute('role')], [WARN, 'note'], 'the warning is drawn in words of its own');
  assert.ok(!box().all(has('task-ask-fact')).some((f) => f.textContent.includes('nobody watching')), 'apart from the facts');
  const kids = box().find(has('task-ask')).all(() => true).map((c) => c.className);
  assert.ok(kids.indexOf('task-ask-warn') > kids.indexOf('task-ask-desc') && kids.indexOf('task-ask-warn') < kids.indexOf('task-ask-prompt'), `under who made it, over the prompt: ${kids}`);
  part.onMessage({ type: 'scheduling', on: true, asks: [{ ...ask, revision: 2, warning: '' }] });
  assert.equal(box().find(has('task-ask-warn')), null, 'a task without it has no warning');
});

test('a card keeps its question and its buttons in sight together, and of several waiting cards the first shows alone, saying how many wait after it', () => {
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const part = ST.create({ api: { postMessage() {} }, el, dock, form, joined: [] });
  const ask = (id, number, name) => ({ id, revision: 1, number, name, prompt: 'Look at what changed', made: 'made', by: { title: '', self: true }, schedule: 'Every day at 09:00', zone: 'UTC',
    next: ['Mon, Dec 21, 09:00 UTC'], local: [], localZone: '', target: 'Here', catchUp: true, whenClosed: true, expires: '', permission: '',
    warning: number === 2 ? 'Its new conversations run every tool without asking.' : '' });
  const three = [ask('c1c1c1c1c1c1', 1, 'Notes for B'), ask('c2c2c2c2c2c2', 2, 'Fresh look'), ask('c3c3c3c3c3c3', 3, 'Quick look')];
  part.onMessage({ type: 'scheduling', on: true, asks: three });
  const wraps = () => dock.children.filter(has('task-ask-wrap'));
  assert.deepEqual(wraps().map((w) => w.dataset.id), ['c1c1c1c1c1c1', 'c2c2c2c2c2c2', 'c3c3c3c3c3c3'], 'a card for each, in the order they came');
  const parts = (w) => w.find(has('task-ask')).children.map((c) => c.className);
  assert.deepEqual(parts(wraps()[1]), ['task-ask-head', 'task-ask-body', 'task-ask-acts'], 'its question over the rest and its buttons under it');
  const inside = (w, part, cls) => !!w.find(has(part)).find(has(cls));
  assert.deepEqual(['task-ask-title', 'task-ask-desc', 'task-ask-more'].map((c) => inside(wraps()[1], 'task-ask-head', c)), [true, true, true], 'the question and who made it at the top');
  assert.deepEqual(['task-ask-warn', 'task-ask-prompt', 'task-ask-facts'].map((c) => inside(wraps()[1], 'task-ask-body', c)), [true, true, true], 'what it will do between them');
  assert.deepEqual(['task-ask-approve', 'task-ask-reject'].map((c) => inside(wraps()[1], 'task-ask-acts', c)), [true, true], 'Approve and Reject at the bottom');
  const more = () => wraps().map((w) => w.find(has('task-ask-more')).textContent);
  assert.deepEqual(more(), ['2 more scheduled tasks wait for your approval after this one.', '1 more scheduled task waits for your approval after this one.', ''],
    'each says how many wait after it, the first while it is the one shown');
  part.onMessage({ type: 'scheduling', on: true, asks: three.slice(1) });
  assert.deepEqual([wraps().map((w) => w.dataset.id), more()], [['c2c2c2c2c2c2', 'c3c3c3c3c3c3'], ['1 more scheduled task waits for your approval after this one.', '']],
    'the first answered, the next is first and counts again');
  part.onMessage({ type: 'scheduling', on: true, asks: [three[2]] });
  assert.deepEqual(more(), [''], 'alone, it says nothing of others');

  const css = fs.readFileSync(path.join(MEDIA, 'scheduled-tasks.css'), 'utf8');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.:()[\]=">~]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); assert.ok(m, `${sel} has a rule`); return m[2]; };
  assert.match(rule('#dock > .task-ask-wrap ~ .task-ask-wrap'), /display: none;/, 'a card after the first does not show');
  assert.match(rule('.task-ask'), /display: flex;\n\s+flex-direction: column;/, 'the card lays out its parts one under another');
  assert.match(rule('.task-ask-head, .task-ask > .task-ask-acts'), /flex: none;/, 'its question and its buttons keep their room');
  const body = rule('.task-ask-body');
  assert.match(body, /overflow-y: auto;/, 'what lies between them scrolls');
  assert.match(body, /flex: 0 1 auto;/, 'and gives way first');
  assert.match(rule('.task-ask-more:empty'), /display: none;/, 'no line when none waits after it');
});

test("a card of a task that runs a command and wakes this conversation names its command, in the editor's font, and when it wakes it, with its results that wait", () => {
  const command = { line: './check.sh --since 1d', title: './check.sh --since 1d\nin /w/proj', when: 'when it fails' };
  const card = ST.mapItems([row({ command, wake: { text: 'Result not delivered yet: the conversation was in a turn', tone: 'warn' } })], { el, metaParts, acting: new Set() })[0].find(has('map-card'));
  const lines = card.all(has('map-meta'));
  assert.deepEqual([lines[0].className, lines[0].textContent, lines[lines.length - 1].textContent], ['map-meta map-sched-cmd', './check.sh --since 1d · wakes it when it fails',
    'Result not delivered yet: the conversation was in a turn'], 'its command and when under its name, its results that wait last');
  assert.ok(card.find(has('map-sched-line')), 'the command in a part of its own');
  assert.ok(card.find((c) => c.classList.contains('map-sched-out') && c.classList.contains('tone-warn')), 'the results that wait in the warning colour');
  assert.match(card.title, /^Morning triage\n\.\/check\.sh --since 1d\nin \/w\/proj\nWakes this conversation when it fails\n/, 'its hover text gives the whole command, its folder and when');
  assert.match(fs.readFileSync(path.join(MEDIA, 'scheduled-tasks.css'), 'utf8'), /\.map-sched-line\s*\{[^}]*font-family: var\(--vscode-editor-font-family\)/, "the command in the editor's font");
  const plain = ST.mapItems([row()], { el, metaParts, acting: new Set() })[0];
  assert.equal(plain.find(has('map-sched-cmd')), null, 'a prompt task has no such line');
});

test("the card of a model's command task shows what runs, each part as given, its folder, files and whole script, with Approve greyed out until they were read", () => {
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const posted = [];
  const part = ST.create({ api: { postMessage: (m) => posted.push(m) }, el, dock, form, joined: [] });
  const SCRIPT = '#!/bin/sh\nmake check "$@"\n';
  const command = { ready: true, error: '', shell: false, runs: ['/usr/bin/bash', '/w/project/check.sh', '--since', '1d'], cwd: '/w/project', timeout: '30 minutes', when: 'when it fails',
    quiet: 'A run that succeeds wakes nobody; you see it only in the Scheduled tasks view.', files: ['/w/project/check.sh: 28 bytes, changed 2026-12-28 10:00 UTC, SHA-256 0123456789ab…', '/usr/bin/bash: a file of the system, kept by its path'],
    script: SCRIPT, changes: [], notes: ['You approve this script and its program as they are now.'], again: false };
  const ask = { id: 'c7c7c7c7c7c7', revision: 1, name: 'Nightly check', prompt: 'The check failed. Find the cause.', made: 'made', by: { title: '', self: true },
    schedule: 'Every day at 06:00', zone: 'UTC', next: ['Mon, Dec 21, 06:00 UTC'], local: [], localZone: '', target: 'This conversation',
    catchUp: true, whenClosed: true, expires: 'Mon, Dec 28, 06:00 UTC', permission: '', mode: { value: '', skip: false }, runsWith: '', allowed: '', warning: '', command };
  part.onMessage({ type: 'scheduling', on: true, asks: [ask] });
  const box = () => dock.find(has('task-ask'));
  const facts = () => box().all(has('task-ask-fact')).map((f) => [f.find(has('task-ask-key')).textContent, f.find(has('task-ask-val')).textContent]);
  const keys = facts().map(([k]) => k);
  assert.deepEqual(keys.slice(2, 8), ['Runs, each part as given', 'Folder', 'Time limit', 'Its files', 'Its result goes to', 'Wakes it'], `what runs and where first, then where its result goes: ${keys}`);
  const argv = box().find(has('task-ask-argv'));
  assert.deepEqual(argv.children.map((c) => c.textContent), command.runs, 'each part of what runs on a line of its own');
  const script = box().all(has('task-ask-script'));
  assert.deepEqual([script.length, script[0].textContent, script[0].tagName], [1, SCRIPT, 'PRE'], 'the script whole, as it is');
  assert.ok(box().all(has('task-ask-note')).some((n) => n.textContent.startsWith('You approve this script')), 'with the notes on what the approval holds');
  const kids = box().find(has('task-ask-body')).children, at = kids.findIndex((k) => k.className.split(' ').includes('task-ask-prompt'));
  assert.deepEqual([at > 0 && kids[at - 1].className.includes('task-ask-key') ? kids[at - 1].textContent : '', kids[at].textContent], ['Message before the result', ask.prompt],
    'the words that go before the command\'s result are named over them, as the Approve… dialog names them');
  assert.equal(box().find(has('task-ask-approve')).disabled, false, 'read, it can be approved');
  part.onMessage({ type: 'scheduling', on: true, asks: [{ ...ask, revision: 2, command: { ...command, ready: false, runs: [], files: [], script: '' } }] });
  const wait = box();
  assert.deepEqual([wait.find(has('task-ask-approve')).disabled, facts().find(([k]) => k === 'Command')[1]], [true, 'Reading its command and its files…'], 'not read yet, Approve is greyed out');
  part.onMessage({ type: 'scheduling', on: true, asks: [{ ...ask, revision: 3, command: { ...command, again: true, changes: ['/w/project/check.sh:', '- make check', '+ make check --all'] } }] });
  assert.equal(box().find(has('task-ask-title')).textContent, 'Approve the scheduled task "Nightly check" again? Its script changed.', 'waiting again, its title says its script changed');
  assert.equal(box().all(has('task-ask-changes'))[0].textContent, '/w/project/check.sh:\n- make check\n+ make check --all', 'and it shows what changed');
});
