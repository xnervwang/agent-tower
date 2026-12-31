// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The settings that turn parts of the chat page off (agentTower.chat.timestamps, .turnFigures, .replyDuration,
 * .conversationNavigation, .userMessageEdge, .infoButton, .lowContextOutline, .chimeButton, .contextMeter, and .scrollToBottomOnSend for
 * the scroll on sending): the panel names them to the page with the view, the page puts them on its body and chat.css hides each; the chimes follow agentTower.chat.chime;
 * and the work plan's offer and quiet pattern go into every agent's plugin settings.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const planOffer = require('../../src/host/plan-offer');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const PROPS = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));
const PARTS = ['timestamps', 'turnFigures', 'replyDuration', 'conversationNavigation', 'userMessageEdge', 'infoButton', 'lowContextOutline', 'chimeButton',
  'contextMeter', 'contextShare', 'cost', 'modelName', 'subAgentTags', 'focusViewButton', 'viewFilter', 'detachedCommands', 'backgroundSessions', 'scrollToBottomOnSend'];

test('each part has a setting, on by default, and the extension tells every page again when one changes', () => {
  for (const k of [...PARTS, 'chime']) {
    const p = PROPS[`agentTower.chat.${k}`];
    assert.deepEqual([p && p.type, p && p.default], ['boolean', true], k);
  }
  const listed = /const PAGE_PARTS = Object\.freeze\(\[([^\]]*)\]\)/.exec(INDEX);
  assert.ok(listed, 'chat/index.js lists them');
  assert.deepEqual(listed[1].match(/'([A-Za-z]+)'/g).map((s) => s.slice(1, -1)), PARTS);
  assert.match(INDEX, /else if \(\[\.\.\.PAGE_PARTS, 'spinnerVerbs', 'transcriptWidth'\]\.some\(\(k\) => e\.affectsConfiguration\(`\$\{brand\.prefix\}\.\$\{k\}`\)\)\) for \(const c of chats\) c\.postView\(\);/);
});

test('the panel names the parts turned off with the view, and drops what is not a name', async () => {
  const posted = (partsOff) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
      listModels: async () => [], respond: () => {}, view: { focus: () => false, pin: () => true, ...(partsOff ? { partsOff } : {}) } });
    try {
      panel.fromPage({ type: 'ready' });
      chat.postView();
      return panel.posted.filter((m) => m.type === 'parts').map(({ now, ...m }) => m);
    } finally { panel.dispose(); }
  };
  assert.deepEqual(posted(() => ['timestamps', 'chimeButton']), [{ type: 'parts', off: ['timestamps', 'chimeButton'] }, { type: 'parts', off: ['timestamps', 'chimeButton'] }]);
  assert.deepEqual(posted(() => ['x y', 7, 'infoButton'])[0], { type: 'parts', off: ['infoButton'] });
  assert.deepEqual(posted(() => { throw new Error('no settings'); })[0], { type: 'parts', off: [] });
  assert.deepEqual(posted(null)[0], { type: 'parts', off: [] });
});

test('scrollToBottomOnSend off leaves the log where it is when a message is sent', () => {
  assert.match(PAGE, /const toEnd = !\(document\.body\.dataset\.off \|\| ''\)\.split\(' '\)\.includes\('scrollToBottomOnSend'\);\n[\s\S]{0,400}?api\.postMessage\(msg\);[\s\S]*?if \(toEnd\) stick = true;\n    return true;\n  \}\n\n(?:  const [^\n]*\n)?  input\.addEventListener\('keydown'/);
});

test('the panel sends the working line\'s words of its conversation\'s agent, and the page picks one for each turn', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const asked = [];
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const cp = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation,
    listModels: async () => [], respond: () => {}, view: { focus: () => false, pin: () => true, workingVerbs: (engine) => { asked.push(engine); return ['Pondering', '', 7, 'Brewing']; } } });
  panel.fromPage({ type: 'ready' });
  cp.postView();
  const sent = panel.posted.filter((m) => m.type === 'verbs').map(({ now, ...m }) => m).pop();
  assert.deepEqual([asked.every((e) => e === 'claude'), sent], [true, { type: 'verbs', verbs: ['Pondering', 'Brewing'] }]);
  const list = ['Working', 'Pondering', 'Brewing'];
  const at = 1797230000000;
  assert.equal(P.workingVerb(list, at), P.workingVerb(list, at), 'the same word all through a turn');
  assert.ok(list.includes(P.workingVerb(list, at)));
  assert.deepEqual(new Set(Array.from({ length: 30 }, (_, i) => P.workingVerb(list, at + i * 7919))), new Set(list), 'turns that start at other times get the other words');
  assert.deepEqual([P.workingVerb([], at), P.workingVerb(null, at), P.workingVerb(['Only'], 0)], ['Working', 'Working', 'Only']);
  assert.match(PAGE, /const word = P\.workingVerb\(verbs, head\.turnStartedAt\);/);
  panel.dispose();
});

test('the page puts the names on its body, and chat.css hides each part they name', () => {
  assert.match(PAGE, /\} else if \(m\.type === 'parts'\) \{[\s\S]{0,200}document\.body\.dataset\.off = /);
  for (const [name, selector] of [['timestamps', '.meta .time'], ['timestamps', '.reasoning > summary > .time'], ['turnFigures', '.figures'], ['replyDuration', '.figures .dur'], ['conversationNavigation', '#rail'],
    ['infoButton', '#infoBtn'], ['chimeButton', '#sound'], ['lowContextOutline', '.ring.low'], ['userMessageEdge', '.msg.user:not(.supervisor, .peer) .user-box'], ['contextMeter', '#ring'],
    ['contextShare', '.figures .fig.contextShare'], ['cost', '.figures .fig.cost'], ['modelName', '.figures .fig.modelName'], ['subAgentTags', '.from-sub'],
    ['focusViewButton', '#focusBtn'], ['viewFilter', '#subBtn']]) {
    assert.ok(CSS.includes(`body[data-off~="${name}"] ${selector}`), `${name} hides ${selector}`);
  }
});

/* An element with just what figuresInto uses. */
function fakeEl(doc) {
  const el = {
    ownerDocument: doc, children: [], className: '', cls: new Set(),
    classList: { add: (c) => el.cls.add(c), remove: (c) => el.cls.delete(c) },
    set textContent(t) { el.children = t ? [{ text: String(t) }] : []; },
    get textContent() { return el.children.map((c) => c.text != null ? c.text : c.textContent).join(''); },
    appendChild(c) { el.children.push(c); return c; },
    append(...cs) { for (const c of cs) el.children.push(c); },
  };
  return el;
}
const doc = { createElement: () => fakeEl(doc), createTextNode: (t) => ({ text: t }) };

test("a turn's duration is a part of its own at the front of the figures, so that replyDuration can hide it", () => {
  const el = fakeEl(doc);
  P.figuresInto(el, { text: '9s · ctx 4% · gpt-5.5 high', durationMs: 9000 });
  assert.deepEqual([el.children[0].className, el.children[0].textContent, el.children[1].className, el.textContent, el.cls.has('only-dur')],
    ['dur', '9s', 'dur-sep', '9s · ctx 4% · gpt-5.5 high', false]);
  P.figuresInto(el, { text: '12s', durationMs: 12000 });
  assert.deepEqual([el.children.length, el.cls.has('only-dur')], [1, true], 'the duration alone: the whole figures go with it');
  P.figuresInto(el, { text: 'ctx 4% · gpt-5.5', durationMs: 400 });
  assert.deepEqual([el.children[0].className, el.textContent, el.cls.has('only-dur')], ['fig contextShare', 'ctx 4% · gpt-5.5', false], 'no duration under a second: the text as it is');
});

test('each figure after the duration is a part of its own, and one whose setting is off is left out with its separator', () => {
  const el = fakeEl(doc);
  const item = { text: '9s · ctx 4% · cost $0.19 · claude-opus-5-5 medium', durationMs: 9000 };
  P.figuresInto(el, item);
  assert.deepEqual(el.children.filter((c) => c.className).map((c) => [c.className, c.textContent]),
    [['dur', '9s'], ['dur-sep', ' · '], ['fig contextShare', 'ctx 4%'], ['fig-sep', ' · '], ['fig cost', 'cost $0.19'], ['fig-sep', ' · '], ['fig modelName', 'claude-opus-5-5 medium']],
    'the separators are elements too, so that a page can hide every part but the duration');
  P.figuresInto(el, item, ['cost']);
  assert.equal(el.textContent, '9s · ctx 4% · claude-opus-5-5 medium');
  P.figuresInto(el, item, ['contextShare', 'modelName']);
  assert.equal(el.textContent, '9s · cost $0.19');
  P.figuresInto(el, item, ['contextShare', 'cost', 'modelName']);
  assert.deepEqual([el.textContent, el.cls.has('only-dur')], ['9s', true], 'the duration alone is left, and goes with replyDuration');
  P.figuresInto(el, { text: 'ctx 4% · gpt-5.5', durationMs: 400 }, ['contextShare']);
  assert.equal(el.textContent, 'gpt-5.5', 'no separator in front of the first figure shown');
  assert.deepEqual(['ctx 1%', 'cost $1', 'gpt-5.5 high', 'opus-5-5'].map(P.figurePart), ['contextShare', 'cost', 'modelName', 'modelName']);
  assert.match(PAGE, /P\.figuresInto\(entry\.el, item, partsOff\(\)\);/, 'a turn\'s figures are drawn without the parts turned off');
  assert.match(PAGE, /for \(const e of nodes\.values\(\)\) if \(e\.item && e\.item\.kind === 'figures' && e\.el\) P\.figuresInto\(e\.el, e\.item, partsOff\(\)\);/,
    'and drawn again when the settings change');
  assert.match(PAGE, /if \(partsOff\(\)\.includes\('viewFilter'\) && subView !== 'all'\) \{ setSubView\('all'\);/, 'with the filter off every row shows');
});

test('a turn whose figures say they begin with its duration has it drawn as the duration, under a second too', () => {
  const el = fakeEl(doc);
  P.figuresInto(el, { text: '0s · ctx 4% · gpt-6.1-sol high', durationMs: 400, showsDuration: true });
  assert.deepEqual(el.children.filter((c) => c.className).map((c) => [c.className, c.textContent]).slice(0, 2), [['dur', '0s'], ['dur-sep', ' · ']]);
  P.figuresInto(el, { text: 'ctx 4% · gpt-6.1-sol high', durationMs: 2000, showsDuration: false });
  assert.equal(el.children[0].className, 'fig contextShare', 'figures that say they have none have none');
  P.figuresInto(el, { text: '3s · ctx 4%', durationMs: 3000 });
  assert.equal(el.children[0].className, 'dur', 'figures from before the field: a second or more');
});

test('agentTower.chat.turnFigures hides the line over a reply on every page, Codex included, and on every page the figures have their hover', () => {
  assert.ok(CSS.includes('body[data-off~="turnFigures"] .figures,'), 'its time with the rest');
  assert.ok(!CSS.includes('cx-own-dur'), 'no exception for a Codex turn');
  assert.ok(CSS.includes('body[data-off~="replyDuration"] .figures .dur,'), 'which replyDuration still hides');
  assert.match(PAGE, /entry\.el\.title = parts\.join\('\\n'\);/);
  /* A reply's text row shows its figures as words in its hover. */
  assert.match(PAGE, /const says = !!item && \(item\.kind === 'text' \|\| narrationSaid\(item\)\);[\s\S]{0,800}const tip = says \? \[\.\.\.entry\.callFigures\.children\]\.map\(\(c\) => c\.textContent\)\.join\(''\) : '';/);
});

test('on every page, in a narrow log, the time line under a reply keeps its time, duration and context share whole and leaves out the cost and the model with the "·" before each; a reply\'s row with neither the duration nor the context share leaves its figures out', () => {
  const at = CSS.indexOf('@container (max-width: 600px) {\n  body .msg.reply.tl:not(.remark) > .meta :is(.figures, .call-figures) > :is(.fig.cost, .fig.modelName),');
  assert.ok(at > 0, 'a rule for a narrow log');
  const block = CSS.slice(at, CSS.indexOf('\n}\n', at));
  assert.match(block, /> :is\(\.fig-sep, \.dur-sep\):has\(\+ :is\(\.fig\.cost, \.fig\.modelName\)\),/, 'the "·" before each');
  assert.match(block, /\.call-figures:not\(:has\(> \.fig\.contextShare\)\) \{\n\s*display: none;/);
  assert.ok(!/data-agent/.test(block), 'on every agent\'s page');
  assert.ok(at > CSS.indexOf('body .msg.reply.tl:not(.remark) > .meta {'), 'after the rules of the one time line');
});

test('the chimes follow agentTower.chat.chime where it is set, and the note button sets it', () => {
  assert.match(INDEX, /const chimeSet = \(\) => \{[\s\S]{0,400}cfg\.inspect\('chime'\)/);
  assert.match(INDEX, /on: \(\) => \{ const set = chimeSet\(\); return set !== undefined \? set : soundOn; \}/);
  assert.match(INDEX, /update\('chime', soundOn, vscode\.ConfigurationTarget\.Global\)/);
  assert.match(INDEX, /affectsConfiguration\(`\$\{brand\.prefix\}\.chime`\)\) for \(const c of chats\) c\.postSound\(\)/);
});

test("the work plan's offer and quiet pattern: their settings, and the values every agent's plugin is given", () => {
  for (const [k, type, d] of [['workPlanOfferMinTurns', 'integer', 3], ['workPlanOfferMinToolCalls', 'integer', 25], ['workPlanQuietWhenReplyMatches', 'string', '']]) {
    const p = PROPS[`agentTower.chat.${k}`];
    assert.deepEqual([p && p.type, p && p.default], [type, d], k);
  }
  assert.deepEqual([PROPS['agentTower.chat.workPlanOfferMinTurns'].minimum, PROPS['agentTower.chat.workPlanOfferMinToolCalls'].minimum], [1, 1], 'at least 1, as the plugin takes them');
  const config = {};
  const vscode = { workspace: { getConfiguration: (section) => ({ get: (k, d) => (`${section}.${k}` in config ? config[`${section}.${k}`] : d) }) } };
  assert.deepEqual(planOffer.offerValues(vscode), { offerMinTurns: 3, offerMinToolCalls: 25, quietWhenReplyMatches: '' });
  Object.assign(config, { 'agentTower.chat.workPlanOfferMinTurns': 0, 'agentTower.chat.workPlanOfferMinToolCalls': 2.5, 'agentTower.chat.workPlanQuietWhenReplyMatches': 7 });
  assert.deepEqual(planOffer.offerValues(vscode), { offerMinTurns: 3, offerMinToolCalls: 25, quietWhenReplyMatches: '' }, 'a value of the wrong type, or under 1, which the plugin does not take, keeps the default');
  assert.equal(planOffer.affectsOffer({ affectsConfiguration: (k) => k === 'agentTower.chat.workPlanQuietWhenReplyMatches' }), true);
  for (const f of ['claude-work-plan.js', 'work-plan.js', 'codex-work-plan.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'host', f), 'utf8');
    assert.ok(src.includes('...planOffer.offerValues(vscode)') && src.includes('planOffer.affectsOffer(e)'), `${f} writes them and rewrites them as they change`);
  }
});

test("on every page a reply's time line lets the pointer through to the Copy and Bookmark buttons drawn up onto its row, while its own parts keep the pointer for their hover", () => {
  assert.match(CSS, /\nbody \.msg\.reply\.tl > \.meta \{\n\s*pointer-events: none;\n\}\nbody \.msg\.reply\.tl > \.meta \* \{\n\s*pointer-events: auto;\n\}/);
  /* The line fades, which makes it a layer over the buttons, and it starts after the space the buttons take. */
  assert.match(CSS, /body \.msg\.reply\.tl:not\(\.remark\) > \.meta \{[^}]*opacity: var\(--at-stamp-opacity\);/);
});
