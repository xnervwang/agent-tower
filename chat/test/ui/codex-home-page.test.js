// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's home page as Codex's own home page has it, driven on a stand-in DOM of the page's own markup
 * (home-dom.js):
 *   Full access          picked from the approval mode's menu, Codex's "Turn on Full Access?" dialog first; Cancel, Esc
 *                        or a click beside it leaves the mode as it was; while it is open the focus stays among its
 *                        three controls and Esc closes it wherever the focus is
 *   plan and goal        the plan placeholder while plan mode is on; Goal turns plan mode off; each is a pill in the
 *                        toolbar ("Plan", "Goal"), not a chip over the box, its icon an × under the pointer
 *   the hovers           "+" says "Add files and more" with an @ key, IDE context its three lines with /ide a key, Reset
 *                        to default its words, the approval mode "Change permissions", the model "Select model" with
 *                        its key: drawn by the page, centred 4px from the button, the keys the page's .home-tip-key
 *   "/"                  Goal for "goo" and "gooal"; Init only while the box holds no more than its "/" command; MCP's
 *                        list filtered by the words typed after the "/", by a server's name and its state
 *   ℹ and ♪              left where they are while the pointer is on them or the box they opened
 *   notes                five seconds, held while the pointer is on them
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { homePage } = require('./home-dom.js');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const pick = (p, sel, words) => p.$('homePop').querySelectorAll(sel).find((b) => b.textContent.startsWith(words));
const tip = (p) => p.doc.querySelector('.home-tip');
const dialog = (p) => p.doc.querySelector('.cx-fa');
const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();

test('Full access picked on the home page asks first, in Codex\'s dialog; Cancel, Esc and a click beside it keep the mode', () => {
  const p = homePage();
  p.codex();
  const mode = () => p.home.picks('').mode;
  p.$('homeMode').click();
  pick(p, '.home-item', 'Full access').click();
  const d = dialog(p);
  assert.ok(d, 'the dialog is over the page');
  assert.equal(mode(), 'ask', 'the mode stays until Confirm');
  assert.equal(d.getAttribute('role'), 'dialog');
  assert.equal(words(d.querySelector('.cx-fa-title')), 'Turn on Full Access?');
  assert.equal(words(d.querySelector('.cx-fa-text')), 'Codex will be able to run commands, use the internet, and create and edit files anywhere on this computer without your permission. This includes but is not limited to:');
  assert.deepEqual(d.querySelectorAll('.cx-fa-cap').map((r) => [words(r.querySelector('.cx-fa-cap-title')), words(r.querySelector('.cx-fa-cap-desc'))]), [
    ['Files and folders', 'Read, create, modify, upload, or delete files anywhere on this computer'],
    ['Terminal commands', 'Run commands, install software, and change system settings'],
    ['Internet and connected apps', 'Access websites, send data, and use enabled plugins']]);
  assert.equal(words(d.querySelector('.cx-fa-risk')), 'This comes with risks like loss or exposure of sensitive data and prompt injection. You can turn this off. Learn more');
  assert.equal(!!d.querySelector('.cx-fa-danger'), false, 'no cyber line for another model');
  assert.deepEqual(d.querySelectorAll('.cx-fa-foot button').map(words), ['Cancel', 'Confirm']);
  assert.equal(p.doc.activeElement.className, 'cx-fa-learn', 'its first control has the focus, as in Codex\'s');
  assert.ok(p.doc.querySelector('.cx-fa-cover').classList.contains('cx-fb-cover'), 'over the page, in the Share feedback dialog\'s layer');
  d.querySelector('.cx-fa-cancel').click();
  assert.equal(!!dialog(p), false);
  assert.equal(mode(), 'ask', 'Cancel keeps the mode');

  p.$('homeMode').click();
  pick(p, '.home-item', 'Full access').click();
  p.key('Escape');
  assert.equal(!!dialog(p), false, 'Esc closes it');
  assert.equal(mode(), 'ask');
  p.$('homeMode').click();
  pick(p, '.home-item', 'Full access').click();
  const cover = p.doc.querySelector('.cx-fa-cover');
  cover.dispatchEvent(p.doc.event('mousedown'));
  assert.equal(!!dialog(p), false, 'a click beside it closes it');
  assert.equal(mode(), 'ask');

  p.$('homeMode').click();
  pick(p, '.home-item', 'Full access').click();
  dialog(p).querySelector('.cx-fa-learn').click();
  assert.deepEqual(p.sent.pop(), { type: 'homeLearn', what: 'fullAccess' }, 'Learn more opens Codex\'s page on sandboxing');
  dialog(p).querySelector('.cx-fa-confirm').click();
  assert.equal(!!dialog(p), false);
  assert.equal(mode(), 'full-access', 'Confirm turns it on');
  assert.ok(p.$('homeMode').classList.contains('warn'));
  p.$('homeMode').click();
  pick(p, '.home-item', 'Ask for approval').click();
  assert.equal(!!dialog(p), false, 'another mode is set at once');
  assert.equal(mode(), 'ask');
});

test('with a Cyber model the dialog says so, as Codex\'s does', () => {
  const p = homePage();
  const models = [{ id: 'codex/gpt-5.5-cyber', name: 'GPT-5.5 Cyber', efforts: ['low', 'medium', 'high'] }];
  p.codex({ model: { model: 'codex/gpt-5.5-cyber', effort: 'high', def: null, models } });
  p.$('homeMode').click();
  pick(p, '.home-item', 'Full access').click();
  const d = dialog(p);
  assert.equal(words(d.querySelector('.cx-fa-title')), 'Enable Full Access for Cyber model?');
  assert.equal(words(d.querySelector('.cx-fa-danger')), 'Cyber models carry a higher risk of dangerous actions. Ensure proper safeguards are in place before granting full access.');
  assert.equal(words(d.querySelector('.cx-fa-risk')), 'This comes with risks like loss or exposure of sensitive data and prompt injection. We strongly recommend selecting "Approve for me" instead, and customizing the reviewer policy for your use case. Learn more');
  d.querySelector('.cx-fa-learn').click();
  assert.deepEqual(p.sent.pop(), { type: 'homeLearn', what: 'fullAccessCyber' });
  assert.deepEqual([HOME.cyberModel('codex/gpt-5.5-cyber'), HOME.cyberModel('codex/Daybreak-1'), HOME.cyberModel('codex/gpt-5.5')], [true, true, false]);
});

test('the Full access dialog keeps the focus among Learn more, Cancel and Confirm, as Codex\'s does, and Esc closes it wherever the focus is', () => {
  const p = homePage();
  p.codex();
  const mode = () => p.home.picks('').mode;
  p.$('homeMode').click();
  pick(p, '.home-item', 'Full access').click();
  const d = dialog(p);
  const at = () => p.doc.activeElement.className;
  assert.equal(at(), 'cx-fa-learn');
  const on = [];
  for (let i = 0; i < 4; i++) { const ev = p.key('Tab'); on.push([at(), ev.defaultPrevented]); }
  assert.deepEqual(on, [['cx-fa-cancel', true], ['cx-fa-confirm', true], ['cx-fa-learn', true], ['cx-fa-cancel', true]], 'Tab goes round its three controls, from Confirm on to Learn more');
  const back = [];
  for (let i = 0; i < 4; i++) { const ev = p.key('Tab', { shiftKey: true }); back.push([at(), ev.defaultPrevented]); }
  assert.deepEqual(back, [['cx-fa-learn', true], ['cx-fa-confirm', true], ['cx-fa-cancel', true], ['cx-fa-learn', true]], 'and Shift+Tab back round them, from Learn more back to Confirm');
  assert.equal(mode(), 'ask', 'none of it moves the approval mode on');
  p.box.focus();
  assert.equal(at(), 'cx-fa-learn', 'a focus that comes to rest outside the dialog is brought back to the control that had it');
  assert.equal(dialog(p), d, 'and the dialog stays');
  p.doc.activeElement.blur();
  assert.equal(p.doc.activeElement, p.doc.body);
  p.key('Escape');
  assert.equal(!!dialog(p), false, 'Esc closes it with the focus nowhere in it');
  assert.equal(mode(), 'ask');
  assert.equal(p.doc.activeElement.id, 'homeMode', 'the focus back on the approval mode');
  assert.equal(p.key('Tab').defaultPrevented, false, 'once it is closed Tab is the page\'s again');
});

test('plan mode gives the box Codex\'s plan placeholder, and Goal turns plan mode off', () => {
  const p = homePage();
  p.codex();
  p.$('homeAdd').click();
  pick(p, '.home-item', 'Plan mode').click();
  assert.equal(p.box.placeholder, CH.placeholderOf({ plan: true }));
  p.type('/');
  pick(p, '.home-item', 'Goal').click();
  assert.equal(p.box.placeholder, CH.placeholderOf({ goal: true }));
  const out = p.home.picks('Make every test pass');
  assert.deepEqual([out.plan, out.goal], [false, true], 'the "/" Goal turned plan mode off');
  p.$('homeAdd').click();
  pick(p, '.home-item', 'Plan mode').click();
  p.$('homeAdd').click();
  pick(p, '.home-item', 'Goal').click();
  const again = p.home.picks('x');
  assert.deepEqual([again.plan, again.goal], [false, true], 'so does the "+" Goal');
});

test('Goal and plan mode are pills in the toolbar after a rule, not chips over the box, their hovers under them', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = homePage();
  p.codex();
  const { icons } = p;
  const rule = p.$('homeTools').querySelector('.home-pill-rule');
  assert.ok(rule && rule.hidden, 'the rule, while there is no pill');
  p.type('/');
  pick(p, '.home-item', 'Plan mode').click();
  const plan = p.$('homePlan');
  assert.ok(plan && !plan.hidden, 'the Plan pill');
  assert.equal(plan.parentElement.id, 'homeTools');
  assert.equal(plan.nextElementSibling.id, 'homeGoal', 'before Goal, as in Codex\'s footer');
  assert.ok(plan.previousElementSibling === rule && !rule.hidden, 'after the rule');
  assert.deepEqual([words(plan), plan.getAttribute('aria-label'), plan.hasAttribute('title')], ['Plan', 'Plan', false]);
  assert.deepEqual(plan.children.map((c) => c.className), ['home-plan-icon home-glyph', 'home-plan-x home-glyph', 'home-plan-word home-words'], 'its parts named as Goal\'s are in the page\'s markup');
  assert.deepEqual([plan.querySelector('.home-plan-icon').innerHTML, plan.querySelector('.home-plan-x').innerHTML], [icons.bulb, HOME.CLEAR_MARK], 'its icon, and the round × the style shows in its place');
  assert.equal(p.$('homeChips').querySelectorAll('.home-chip').length, 0, 'no Plan mode chip');
  plan.rect = { left: 150, top: 700, width: 63.5, height: 28 };
  p.doc.sizer = (el) => (el.classList.contains('home-tip') ? { width: 136, height: 30 } : null);
  p.hover(plan);
  t.mock.timers.tick(300);
  assert.equal(words(tip(p)), 'Turn plan mode off');
  assert.deepEqual([tip(p).style.left, tip(p).style.top, tip(p).dataset.side], [`${150 + 63.5 / 2 - 68}px`, `${700 + 28 + 4}px`, 'bottom'], 'under it, where the page has room, as Codex\'s composer puts it');
  p.leave(plan);
  assert.equal(!!tip(p), false, 'gone as the pointer leaves');
  plan.click();
  assert.equal(p.home.picks('x').plan, false, 'a click turns plan mode off');
  assert.ok(p.$('homePlan').hidden);

  p.type('/');
  pick(p, '.home-item', 'Goal').click();
  const goal = p.$('homeGoal');
  assert.ok(!goal.hidden);
  assert.deepEqual([words(goal), goal.getAttribute('aria-label'), goal.hasAttribute('title')], ['Goal', 'Clear goal', false]);
  assert.ok(goal.classList.contains('home-pill'));
  assert.equal(p.$('homeChips').querySelectorAll('.home-chip').length, 0, 'no Goal chip');
  assert.ok(!rule.hidden, 'the rule before Goal too');
  assert.deepEqual(goal.children.map((c) => c.className), ['home-goal-icon home-glyph', 'home-goal-x home-glyph', 'home-goal-word home-words'], 'the page\'s own three parts, none added beside them');
  const d = (svg) => /<path d="([^"]+)"/.exec(svg)[1];
  assert.deepEqual([goal.querySelector('.home-goal-icon path').getAttribute('d'), goal.querySelector('.home-goal-x').innerHTML, goal.querySelector('.home-goal-word').textContent], [d(icons.target), HOME.CLEAR_MARK, 'Goal'],
    'the markup\'s target icon, Codex\'s round × in its place, and its word');
  p.hover(goal);
  t.mock.timers.tick(300);
  assert.equal(words(tip(p)), 'Clear goal');
  p.leave(goal);
  goal.click();
  assert.equal(p.home.picks('x').goal, undefined, 'Clear goal');
  assert.ok(rule.hidden);
  const css = read('media', 'codex-composer.css');
  assert.match(css, /#homeGoal:focus-visible \.home-goal-icon,\n#homePlan:hover \.home-plan-icon,\n#homePlan:focus-visible \.home-plan-icon,\n#homeIde:hover \.home-ico,\n#homeIde:focus-visible \.home-ico \{\n\s+display: none;/, 'the icon gives way under the pointer or the keys\' focus (Goal\'s under the pointer by the page\'s own style)');
  assert.match(css, /#homeGoal:focus-visible \.home-goal-x,\n#homePlan:hover \.home-plan-x,\n#homePlan:focus-visible \.home-plan-x \{\n\s+display: inline-flex;/, 'to the round ×');
  assert.doesNotMatch(css, /home-pill-ico|home-pill-words|home-kbd/, 'no second set of names beside the page\'s');
  assert.match(css, /\.home-pill-rule \{\n\s+flex: none;\n\s+width: 1px;\n\s+height: 16px;/, 'Codex\'s 1px rule, 16px high');
  assert.ok(p.$('homeIde').querySelector('.home-x-mark'), 'IDE context has the round × too');
});

test('"+" has Codex\'s hover drawn by the page: "Add files and more" with an @ key, centred 4px over it where the page has no room under it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = homePage();
  p.codex();
  const add = p.$('homeAdd');
  assert.equal(add.hasAttribute('title'), false, 'no native tooltip');
  assert.equal(add.getAttribute('aria-label'), 'Add files and more');
  add.rect = { left: 200, top: 760, width: 28, height: 28 };
  p.doc.sizer = (el) => (el.classList.contains('home-tip') ? { width: 120, height: 30 } : null);
  p.hover(add);
  t.mock.timers.tick(300);
  const b = tip(p);
  assert.ok(b, 'the hover box');
  assert.equal(b.textContent, 'Add files and more@');
  const key = b.querySelector('.home-tip-key');
  assert.ok(key && key.tagName === 'SPAN' && key.classList.contains('home-tip-key-tooltip'), 'the @ a key, the page\'s .home-tip-key');
  assert.equal(key.textContent, '@');
  assert.deepEqual([b.style.left, b.style.top, b.dataset.side], [`${200 + 14 - 60}px`, `${760 - 30 - 4}px`, 'top'], 'centred over the button, 4px from it, the page having no room under it');
  assert.ok(b.classList.contains('home-tip-center'));
});

test('IDE context\'s hover: centred 4px over it, a break after "such as", /ide a key before "to toggle"', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = homePage();
  p.codex();
  const ide = p.$('homeIde');
  ide.rect = { left: 300, top: 760, width: 107, height: 28 };
  p.doc.sizer = (el) => (el.classList.contains('home-tip') ? { width: 200, height: 52 } : null);
  p.hover(ide);
  t.mock.timers.tick(300);
  const b = tip(p);
  assert.deepEqual([b.style.left, b.style.top], [`${300 + 53.5 - 100}px`, `${760 - 52 - 4}px`]);
  assert.ok(b.classList.contains('home-tip-center') && b.classList.contains('home-tip-tight'), 'its words centred and set close, as Codex\'s');
  const [first, second] = b.children;
  assert.deepEqual(first.childNodes.map((n) => (n.nodeType === 1 ? `<${n.tagName.toLowerCase()}>` : n.textContent)), ['Include context from IDE such as', '<br>', 'selection state and open files']);
  const key = second.querySelector('.home-tip-key');
  assert.ok(key.classList.contains('home-tip-key-button'));
  assert.equal(key.textContent, '/ide');
  assert.equal(second.textContent, '/ideto toggle');
  assert.equal(`${first.textContent.replace('such as', 'such as ')}`, CH.IDE_HOVER[0], 'the words a conversation\'s page has');
  assert.deepEqual(HOME.IDE_WORDS, { lines: ['Include context from IDE such as', 'selection state and open files'], key: '/ide', after: 'to toggle' }, 'in the shape of a conversation\'s page\'s IDE_TIP, read from it where it has one');
});

test('the approval mode\'s and the model\'s hovers are Codex\'s footer hovers: centred 2px under them where the page has room, the model\'s key after its words', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = homePage();
  p.codex();
  const mode = p.$('homeMode');
  mode.rect = { left: 40, top: 600, width: 120, height: 28 };
  p.doc.sizer = (el) => (el.classList.contains('home-tip') ? { width: 130, height: 30 } : null);
  p.hover(mode);
  t.mock.timers.tick(300);
  let b = tip(p);
  assert.equal(words(b), 'Change permissions');
  assert.ok(b.classList.contains('home-tip-center'), 'in Codex\'s footer hover box, 16px round');
  assert.equal(HOME.TIP_GAP_MENU, 2, 'Codex\'s dropdowns have their hovers 2px from them, its other buttons 4px');
  assert.deepEqual([b.style.left, b.style.top, b.dataset.side], [`${40 + 60 - 65}px`, `${600 + 28 + 2}px`, 'bottom'], 'centred under it, 2px from it');
  p.leave(mode);
  const model = p.$('homeModel');
  model.rect = { left: 250, top: 760, width: 90, height: 28 };
  p.doc.sizer = (el) => (el.classList.contains('home-tip') ? { width: 160, height: 30 } : null);
  p.hover(model);
  t.mock.timers.tick(300);
  b = tip(p);
  assert.ok(b.classList.contains('home-tip-center'));
  assert.deepEqual([b.style.left, b.style.top, b.dataset.side], [`${250 + 45 - 80}px`, `${760 - 30 - 2}px`, 'top'], 'over it where the page has no room under it');
  assert.equal(b.children.length, 1, 'one line');
  const line = b.children[0];
  assert.ok(line.classList.contains('home-tip-row'), 'its words and key in a row, as Codex\'s tooltip lays a shortcut');
  assert.deepEqual(line.childNodes.map((n) => (n.nodeType === 1 ? [n.className, n.textContent] : n.textContent)), ['Select effort', ['home-tip-key home-tip-key-tooltip', 'Ctrl+Shift+M']],
    'Select effort, the model and effort being no pair of a default slider here, then its key');
});

test('the model box\'s Reset to default has its hover drawn by the page, over it, and no native one', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = homePage();
  const models = [{ id: 'codex/gpt-5.6-terra', name: 'GPT-5.6-Terra', efforts: ['low', 'medium', 'high', 'xhigh'] }, { id: 'codex/gpt-5.6-sol', name: 'GPT-5.6-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra'] },
    { id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high', 'xhigh'] }];
  p.codex({ model: { model: 'codex/gpt-5.5', effort: 'high', def: { model: 'codex/gpt-5.6-sol', effort: 'medium' }, models } });
  p.$('homeModel').click();
  const reset = p.$('homePop').querySelector('.home-reset');
  assert.ok(reset, 'Reset to default while the choice is explicit');
  assert.equal(reset.hasAttribute('title'), false);
  assert.equal(reset.getAttribute('aria-label'), 'Reset to default');
  reset.rect = { left: 300, top: 400, width: 24, height: 24 };
  p.doc.sizer = (el) => (el.classList.contains('home-tip') ? { width: 110, height: 26 } : null);
  p.hover(reset);
  t.mock.timers.tick(300);
  const b = tip(p);
  assert.equal(words(b), 'Reset to default');
  assert.deepEqual([b.style.left, b.style.top, b.dataset.side], [`${300 + 12 - 55}px`, `${400 - 26 - 4}px`, 'top'], 'over it, though the page has room under it');
  p.key('Escape');
  assert.equal(!!tip(p), false, 'and gone with the box');
});

test('"/" lists Goal for "goo" and "gooal", as Codex\'s menu reads its query', () => {
  for (const q of ['go', 'goo', 'gooal', 'gooo', 'GOAL']) assert.ok(HOME.slashRows(q).some((r) => r.id === 'goal'), q);
  assert.ok(!HOME.slashRows('goox').some((r) => r.id === 'goal'));
  assert.equal(HOME.slashRows('goo').find((r) => r.id === 'goal').query, undefined, 'the rows the page draws have no query of their own');
});

test('Init only while the box holds no more than its "/" command, as Codex\'s', () => {
  const has = (whole) => HOME.slashRows('in', { init: true, whole }).some((r) => r.id === 'init');
  assert.deepEqual(['/in', '/in foo', ' /in ', '/in\nfoo', '/in a/b', 'x /in'].map(has), [true, true, true, false, false, false]);
  assert.equal(has(undefined), true, 'without the box\'s words, as before');
  const p = homePage();
  p.codex({ init: true });
  p.type('/in\nfoo', 3);
  assert.ok(!p.$('homePop').querySelectorAll('.home-item').some((b) => b.textContent.startsWith('Init')), 'the page gives the box\'s words');
  p.type('/in', 3);
  assert.ok(p.$('homePop').querySelectorAll('.home-item').some((b) => b.textContent.startsWith('Init')));
});

test('MCP\'s list stays open while words are typed after the "/", and keeps the servers they name or whose state they say', () => {
  const m = { servers: [{ name: 'notes', state: 'Enabled', how: 'Auth unsupported' }, { name: 'search', state: 'Disabled', how: 'Not authenticated' }] };
  assert.deepEqual(HOME.mcpRows(m, 'notes').map((r) => r.label), ['notes']);
  assert.deepEqual(HOME.mcpRows(m, 'disab').map((r) => r.label), ['search'], 'by its state');
  assert.deepEqual(HOME.mcpRows(m, 'auth').map((r) => r.label).sort(), ['notes', 'search'], 'and how it signs in');
  assert.deepEqual(HOME.mcpRows(m, '').map((r) => r.label), ['notes', 'search']);
  const p = homePage();
  p.codex();
  p.type('/');
  pick(p, '.home-item', 'MCP').click();
  const ask = p.sent.pop();
  assert.equal(ask.type, 'homeMcp');
  p.home.onMessage({ type: 'homeMcp', seq: ask.seq, ...m });
  const rows = () => p.$('homePop').querySelectorAll('.home-mcp-row').map((r) => r.querySelector('.home-mcp-name').textContent);
  assert.deepEqual(rows(), ['notes', 'search']);
  assert.equal(p.box.value, '/');
  p.type('/notes');
  assert.ok(p.$('homePop').classList.contains('home-mcp'), 'still MCP\'s list, not the "/" menu');
  assert.deepEqual(rows(), ['notes']);
  p.type('/disab');
  assert.deepEqual(rows(), ['search']);
  p.type('/');
  assert.deepEqual(rows(), ['notes', 'search']);
  p.type('/qqq');
  assert.deepEqual(p.$('homePop').querySelectorAll('.home-mcp-row').map((r) => r.textContent), ['No commands'], 'none answering, Codex\'s words for it');
  p.type('/');
  assert.deepEqual(rows(), ['notes', 'search'], 'and back as the words go');
  p.type('hello');
  assert.ok(p.$('homePop').hidden, 'no "/" left, no list');
});

test('the information and chime buttons stay where they are while the pointer is on them or their box, and move once it leaves', () => {
  const p = homePage();
  let width = 520;
  const tools = p.$('homeTools');
  const info = p.$('homeInfo');
  p.doc.sizer = (el) => {
    if (el.classList.contains('home-tools-gap')) return { width: width - 300 - (info.parentElement === tools ? 61 : 0), height: 1 };
    if (el.classList.contains('home-fit-slot')) return { width: 10, height: 28 };
    if (el.id === 'homeInfo' || el.id === 'homeSound') return { width: 28, height: 28 };
    return null;
  };
  p.codex();
  const where = () => info.parentElement.id;
  assert.equal(where(), 'homeTools', 'in the row with room for them');
  width = 330;
  p.hover(info);
  p.win.fire('resize');
  assert.equal(where(), 'homeTools', 'left there under the pointer');
  p.leave(info);
  assert.equal(where(), 'homeToolsLine', 'moved once the pointer leaves');
  width = 520;
  info.click();
  const boxEl = p.$('homeInfoBox');
  assert.ok(!boxEl.hidden);
  p.hover(boxEl);
  p.win.fire('resize');
  assert.equal(where(), 'homeToolsLine', 'nor while the pointer is on the box it opened');
  p.leave(boxEl);
  assert.equal(where(), 'homeTools');
});

test('a note at the top of the home page stays five seconds, held while the pointer is on it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  assert.equal(HOME.TOAST_MS, 5000);
  const p = homePage();
  p.codex();
  p.home.onMessage({ type: 'homeToast', text: 'AGENTS.md already exists here. Skipping /init to avoid overwriting it' });
  const note = () => p.doc.querySelector('.home-toast');
  t.mock.timers.tick(3000);
  p.hover(note());
  t.mock.timers.tick(10000);
  assert.ok(note(), 'held under the pointer');
  p.leave(note());
  t.mock.timers.tick(1999);
  assert.ok(note(), 'the time it had left');
  t.mock.timers.tick(1);
  assert.equal(!!note(), false);
});

test('the styles the home page embeds have the dialog, the pills, the centred hover and the keys', () => {
  const sidebar = require('../../src/host/chat-sidebar.js');
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(html, /\.cx-fa-caps \{/, 'the Full Access dialog\'s capabilities');
  assert.match(html, /#homeGoal\.home-pill,\s*#homePlan\.home-pill \{[^}]*width: auto;[^}]*padding: 0 8px;/, 'the pills take their words');
  assert.match(html, /\.home-tip\.home-tip-center \{[^}]*text-align: center;[^}]*padding: 5px 12px;[^}]*border-radius: 16px;[^}]*font-size: 12px;\n\s+line-height: 18px;[^}]*pointer-events: none;/, 'Codex\'s hover box, which takes no pointer');
  assert.match(html, /\.home-tip \.home-tip-key \{[^}]*margin: 0;[^}]*border: 0;/, 'the page\'s key drawn at Codex\'s sizes');
  assert.match(html, /\.home-tip \.home-tip-key-tooltip \{[^}]*height: 18px;[^}]*margin-inline-end: -7px;[^}]*border-radius: 10px;/);
  assert.match(html, /\.home-tip \.home-tip-key-button \{/);
  assert.match(read('media', 'codex-home.js'), /const TOAST_MS = 5000;/);
});

test('the Share feedback dialog\'s sent box copies its ID and opens its links through the host, as on a conversation\'s page', () => {
  const own = read('media', 'codex-home.js');
  assert.match(own, /copy: \(text\) => api\.postMessage\(\{ type: 'homeCopy', text: String\(text\) \}\),\n\s+open: \(url\) => api\.postMessage\(\{ type: 'homeSignIn', how: 'open', url: String\(url\) \}\),/);
  assert.doesNotMatch(own, /m\.said/, 'the host says nothing of its own once it is sent');
});

test('the information and chime buttons give up the row once a pill leaves less than ROW_KEEP between the groups, as Codex\'s composer', () => {
  const p = homePage();
  let width = 520;
  const tools = p.$('homeTools');
  const info = p.$('homeInfo');
  /* The gap the row has: the page's width less the other buttons, and less the two while they are in it; the slots no
     room of their own. */
  p.doc.sizer = (el) => {
    if (el.classList.contains('home-tools-gap')) return { width: width - 300 - (info.parentElement === tools ? 61 : 0), height: 1 };
    if (el.classList.contains('home-fit-slot')) return { width: 1, height: 28 };
    if (el.id === 'homeInfo' || el.id === 'homeSound') return { width: 28, height: 28 };
    return null;
  };
  p.codex();
  const where = () => info.parentElement.id;
  assert.equal(where(), 'homeTools');
  width = 300 + 61 + HOME.ROW_KEEP - 2;
  p.win.fire('resize');
  assert.equal(where(), 'homeToolsLine', 'ROW_KEEP - 2 of real room, which room() counts with TOOLS_GAP over it, is not enough');
  width = 520;
  p.win.fire('resize');
  assert.equal(where(), 'homeTools', 'and back with room');
});

test('the "@" menu\'s Files says the files could not be searched, and is left out once none match; a plugin has its own icon', () => {
  const CX = require('../../media/codex-composer.js');
  const hint = CX.filesHint;
  const plus = CX.plusItems;
  /* The words and rows a conversation's page gives them: Files' hint with the search's error, none once none match;
     a plugin's row with its icon where the host gives a data: address. */
  CX.filesHint = (query, loading, error) => (!String(query || '') ? 'Type to search for files' : loading ? 'Searching files…' : error ? 'Unable to search files' : '');
  CX.plusItems = (o) => plus(o).map((it) => (it.kind === 'plugin' ? { ...it, iconImage: 'data:image/png;base64,AAAA' } : it));
  try {
    const p = homePage();
    p.codex();
    const files = () => p.$('homePop').querySelectorAll('.home-hint').map((h) => h.textContent);
    p.type('@bud');
    const ask = p.sent.filter((m) => m.type === 'homeFiles').pop();
    p.home.onMessage({ type: 'homeFiles', seq: ask.seq, query: 'bud', files: [], error: 'the search failed' });
    assert.ok(files().includes('Unable to search files'), 'the search\'s error');
    p.type('@budg');
    const again = p.sent.filter((m) => m.type === 'homeFiles').pop();
    p.home.onMessage({ type: 'homeFiles', seq: again.seq, query: 'budg', files: [] });
    assert.ok(!p.$('homePop').querySelectorAll('.home-group').some((g) => g.textContent === 'Files'), 'no Files group once none match');
    p.home.onMessage({ type: 'homePlugins', plugins: [{ name: 'Work plan', description: 'A tree', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://x' }, icon: 'data:image/png;base64,AAAA' }] });
    p.box.value = '';
    p.$('homeAdd').click();
    const row = p.$('homePop').querySelectorAll('.home-item').find((b) => b.textContent.startsWith('Work plan'));
    const img = row.querySelector('img');
    assert.ok(img && img.classList.contains('home-plugin-icon'), 'its own icon');
    assert.equal(img.getAttribute('src'), 'data:image/png;base64,AAAA');
    assert.match(read('media', 'codex-composer.css'), /\.home-plugin-icon \{[^}]*width: 16px;[^}]*height: 16px;/);
  } finally {
    CX.filesHint = hint;
    CX.plusItems = plus;
  }
});

test('Backspace at the start of the box turns plan mode off, as in Codex\'s composer, and only there', () => {
  const p = homePage();
  p.codex();
  p.type('/');
  pick(p, '.home-item', 'Plan mode').click();
  assert.ok(!p.$('homePlan').hidden);
  p.type('words', 3);
  p.key('Backspace');
  assert.ok(!p.$('homePlan').hidden, 'not with the caret in the words');
  p.type('', 0);
  p.key('Backspace', { ctrlKey: true });
  assert.ok(!p.$('homePlan').hidden, 'nor with a modifier');
  const ev = p.key('Backspace');
  assert.ok(p.$('homePlan').hidden && ev.defaultPrevented, 'at the start, plan mode goes');
  assert.equal(p.box.placeholder, 'Do anything');
});
