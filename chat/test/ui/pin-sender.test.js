// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pinned copy of a message says who sent it as the message's row does, on every agent's page (media/chat.js
 * pinSenderParts, pinSender, fillSender, fillRelay): over the words of a message someone other than you sent, the
 * line its row has over them, the sender's round mark, its name, what it is to this conversation and the time; under
 * the words of one a supervisor passed on for you, the words its row has under its box. Each kind of message that
 * keeps its box and is pinned is filled here as the page fills it, and a click on the name in the pin, run through the
 * page's own listeners, opens what the row's name opens and does not go to the message. Your own message's copy has
 * neither.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const P = require('../../media/chat.js');
const LM = require('../../media/line-msg.js');
const { el, fire } = require('./codex-fake-page');

const chatText = require('./page-text');
const PAGE = chatText.script();
const CSS = chatText.style();
/* The sheet that draws your message and its pinned copy on every agent's page, loaded last (claude-own-message.test.js). */
const OWN = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-own-message.css'), 'utf8');

/* The conversation that supervises this one, and the titles Agent Tower's list has for senders now. */
const LEAD = { sourceId: 'claude-code', sessionId: 'lead-0001' };
const TITLES = new Map([['codex:cx-0001', 'Docs pass (renamed)']]);
/* The page's view of a sender (chat.js pinSpeaker): a session among this conversation's `claude --bg` sessions on the
   agent map as that session (speakerOf), its title as the page names it (senderTitle) and whether it supervises this
   conversation (supervises). */
const JOBS = new Map([['bg-0001', { id: 'a1', title: 'Nightly soak' }]]);
function speaker(sender) {
  const job = sender.sourceId === 'claude-code' && !sender.kind && JOBS.get(sender.sessionId);
  const s = job ? { kind: 'job', sourceId: '', sessionId: '', title: job.title, job: job.id } : sender;
  const sup = !!s.sessionId && `${s.sourceId}:${s.sessionId}` === `${LEAD.sourceId}:${LEAD.sessionId}`;
  return { s, title: P.senderName(s, TITLES) || (!s.sessionId ? 'another Claude Code session' : ''), sup };
}
const opts = (lang = 'en') => ({ speaker, relayName: (sup) => P.senderName(sup, TITLES) || sup.title, time: '10:29:23', lang, langTag: lang === 'en' ? 'en' : 'zh-CN', look: 'panel' });

/* The pin's parts and the page's listeners on them, run as the page runs them: what a click posts to the panel and
   what it shows on the page. */
function pinPage() {
  const block = /\n {2}const pinWho = P\.pinSenderParts\(el\);\n[\s\S]*?\n {2}for \(const name of \[pinWho\.sender\.name, pinWho\.supervisor\.name\]\)[^\n]*\n/.exec(PAGE);
  const openSender = /\n {2}function openSender\(name\) \{[\s\S]*?\n {2}\}\n/.exec(PAGE);
  const openRelay = /\n {2}function openRelay\(name\) \{[\s\S]*?\n {2}\}\n/.exec(PAGE);
  assert.ok(block && openSender && openRelay, "the page makes the pin's parts and opens a name with openSender() and openRelay()");
  const posted = [], shown = [];
  const ctx = {
    P, el, pinEl: el('div', 'pinned'), pinTime: el('span', 'time'), pinText: el('span', 'pinned-text'), pinMore: el('button', 'pin-more'),
    updatePin() {}, api: { postMessage: (m) => posted.push(m) },
    showSubagent: (name) => shown.push(['subagent', name.textContent, name.dataset.tool || '']), showJob: (job) => shown.push(['job', job]),
  };
  vmod.runInNewContext(`${openSender[0]}${openRelay[0]}${block[0]}\nthis.pinWho = pinWho;`, ctx);
  return { parts: ctx.pinWho, pin: ctx.pinEl, posted, shown };
}
const visible = (node) => !node.hidden;

/* Each kind of message that keeps its box and so is pinned (pin-own-messages.test.js), with what its pin's line says
   and what a click on its name opens. */
const PINNED = [
  { what: "another conversation's message Agent Tower passed on, from Claude Code",
    item: { id: 'p1', kind: 'user', sender: { sourceId: 'claude-code', sessionId: 'cc-0001', title: 'Release desk' }, text: 'Ship it once the soak is green.' },
    name: 'Release desk', tag: '', mark: 'R', label: 'Message from Release desk',
    opens: { post: { type: 'openConversation', sourceId: 'claude-code', sessionId: 'cc-0001' } } },
  { what: 'one from Codex, named by the title the list has for it now',
    item: { id: 'p2', kind: 'user', sender: { sourceId: 'codex', sessionId: 'cx-0001', title: 'Docs pass' }, text: 'The docs build passes.' },
    name: 'Docs pass (renamed)', tag: '', mark: 'D', label: 'Message from Docs pass (renamed)',
    opens: { post: { type: 'openConversation', sourceId: 'codex', sessionId: 'cx-0001' } } },
  { what: 'one from OpenCode', item: { id: 'p3', kind: 'user', sender: { sourceId: 'opencode', sessionId: 'oc-0001', title: 'Parser fix' }, text: 'Rebase onto main.' },
    name: 'Parser fix', tag: '', mark: 'P', label: 'Message from Parser fix',
    opens: { post: { type: 'openConversation', sourceId: 'opencode', sessionId: 'oc-0001' } } },
  { what: 'one from Antigravity', item: { id: 'p4', kind: 'user', sender: { sourceId: 'antigravity', sessionId: 'ag-0001', title: 'Map check' }, text: 'The map is right.' },
    name: 'Map check', tag: '', mark: 'M', label: 'Message from Map check',
    opens: { post: { type: 'openConversation', sourceId: 'antigravity', sessionId: 'ag-0001' } } },
  { what: "this conversation's supervisor writing as a member", item: { id: 'p5', kind: 'user', sender: { ...LEAD, title: 'Fleet lead' }, text: 'Hold the merge.' },
    name: 'Fleet lead', tag: 'supervisor · not from you', mark: 'F', label: 'Message from supervisor Fleet lead · not from you', sup: true,
    opens: { post: { type: 'openConversation', sourceId: 'claude-code', sessionId: 'lead-0001' } } },
  { what: 'a hand-off', item: { id: 'p6', kind: 'user', sender: { sourceId: 'opencode', sessionId: 'oc-0002', title: 'Night desk', handoff: true }, text: 'Sign off before 6 pm.' },
    name: 'Night desk', tag: 'handoff', mark: 'N', label: 'Message from Night desk',
    opens: { post: { type: 'openConversation', sourceId: 'opencode', sessionId: 'oc-0002' } } },
  { what: "a `claude --bg` session's result", item: { id: 'p7', kind: 'user', sender: { sourceId: 'claude-code', sessionId: 'bg-0001', title: 'soak job' }, text: 'All 40 runs passed.' },
    name: 'Nightly soak', tag: 'background job', mark: 'N', label: 'Message from Nightly soak', shows: ['job', 'a1'], opensTo: { show: 'job', job: 'a1' } },
  { what: "a subagent's answer a background task's end brought, which keeps its box on an OpenCode, a Codex or an Antigravity page",
    item: { id: 'p8', kind: 'user', origin: 'task-notification', sender: { kind: 'subagent', sourceId: '', sessionId: '', title: 'Count files', toolId: 'toolu_9' }, text: '17 files.' },
    name: 'Count files', tag: 'subagent', mark: 'C', label: 'Message from Count files', shows: ['subagent', 'Count files', 'toolu_9'], opensTo: { show: 'subagent' } },
];

test('each kind of message from someone other than you that keeps its box is pinned', () => {
  for (const k of PINNED) assert.equal(LM.lineOf(k.item, false, k.item.origin !== 'task-notification'), null, `${k.what}: not folded to a line, so the pin takes it`);
  assert.equal(LM.lineOf({ id: 'r', kind: 'user', supervisor: { ...LEAD, title: 'Fleet lead' }, text: 'x' }, false, true), null, "a supervisor's relayed message too");
});

test("the pinned copy of each of them has its row's line: the round mark, the sender's name, what it is to this conversation and the time", () => {
  const { parts } = pinPage();
  for (const k of PINNED) {
    const s = P.pinSender(parts, k.item, opts());
    assert.ok(s, k.what);
    assert.ok(visible(parts.from), `${k.what}: the line shows`);
    assert.equal(parts.sender.name.textContent, k.name, `${k.what}: the name`);
    assert.equal(parts.sender.tag.textContent, k.tag, `${k.what}: what the sender is`);
    assert.equal(parts.sender.tag.hidden, !k.tag, `${k.what}: an empty tag takes no room`);
    assert.equal(parts.sender.mark.textContent, k.mark, `${k.what}: the mark's letter`);
    assert.equal(parts.sender.box.title, k.label, `${k.what}: the label's hover`);
    assert.equal(parts.sender.box.lang, 'en');
    assert.equal(parts.time.textContent, '10:29:23', `${k.what}: the time is on the line`);
    assert.equal(parts.sender.name.getAttribute('href'), '#', `${k.what}: the name is a link`);
    assert.ok(parts.relay.hidden, `${k.what}: no supervisor's words under it`);
    assert.equal(parts.sender.mark.getAttribute('aria-hidden'), 'true');
  }
  /* In the badges' language, as on the row. */
  P.pinSender(parts, PINNED[4].item, opts('zh'));
  assert.equal(parts.sender.tag.textContent, '主管 · 不是你的话');
  assert.equal(parts.sender.box.lang, 'zh-CN');
  P.pinSender(parts, PINNED[6].item, opts('zh'));
  assert.equal(parts.sender.tag.textContent, '后台作业');
});

test('the line says what the row says: the row and the pin are filled by the same fillSender()', () => {
  const { parts } = pinPage();
  for (const k of PINNED) {
    /* The parts as the row has them (chat.js paintSender): the name and the tag in the label. */
    const row = { box: el('span', 'peer-from'), name: el('a', 'peer-name'), tag: el('span', 'peer-tag'), mark: el('span', 'peer-mark') };
    row.box.append(row.name, row.tag);
    const who = speaker(k.item.sender);
    P.fillSender(row, who.s, { title: who.title, sup: who.sup, lang: 'en', langTag: 'en', look: 'panel' });
    P.pinSender(parts, k.item, opts());
    for (const part of ['box', 'name', 'tag', 'mark']) {
      assert.equal(parts.sender[part].textContent, row[part].textContent, `${k.what}: ${part}`);
      assert.equal(parts.sender[part].title, row[part].title, `${k.what}: ${part}'s hover`);
      assert.deepEqual({ ...parts.sender[part].dataset }, { ...row[part].dataset }, `${k.what}: ${part}'s data`);
    }
  }
  assert.match(PAGE, /function paintSender\(entry\) \{[\s\S]*?P\.fillSender\(entry\.peer, s, \{ title: senderTitle\(s\), sup: supervises\(s\), lang, langTag: LANG_TAGS\[lang\], look: LOOK \}\);\n\s*markSender\(entry\.el, s\);/,
    "the row's line is filled by it");
  assert.match(PAGE, /function pinSpeaker\(sender\) \{\n\s*const s = speakerOf\(sender\);\n\s*return s \? \{ s, title: senderTitle\(s\), sup: supervises\(s\) \} : null;/,
    'the pin names a sender as the row does');
});

test("a click on the name in the pin opens what the row's name opens, and does not go to the message", () => {
  for (const k of PINNED) {
    const { parts, posted, shown } = pinPage();
    P.pinSender(parts, k.item, opts());
    const ev = fire(parts.sender.name, 'click');
    assert.ok(ev.stopped && ev.prevented, `${k.what}: the click stops at the name`);
    if (k.opens) assert.deepEqual([posted, shown], [[k.opens.post], []], `${k.what}: the sender's conversation is opened`);
    else assert.deepEqual([posted, shown], [[], [k.shows]], `${k.what}: its row on the agent map, or its card, is shown`);
    assert.deepEqual(P.senderOpens(parts.sender.name.dataset), k.opens || k.opensTo);
    assert.ok(fire(parts.sender.name, 'keydown', { key: 'Enter' }).stopped, `${k.what}: Enter on the name opens the name, not the message`);
  }
  const { posted, shown } = pinPage();
  assert.deepEqual(P.senderOpens({ kind: 'subagent', tool: 'toolu_1' }), { show: 'subagent' }, "a subagent's name shows its card");
  assert.equal(P.senderOpens({ source: 'claude-code', session: '' }), null, 'a sender with no session to open');
  assert.deepEqual([posted, shown], [[], []]);
  assert.match(PAGE, /const peer = target\.closest\('a\.peer-name'\);\n\s*if \(peer\) \{\n\s*e\.preventDefault\(\);\n\s*openSender\(peer\);/, "the row's name opens through openSender() too");
  assert.match(PAGE, /const relay = target\.closest\('a\.relay-name'\);\n\s*if \(relay\) \{\n\s*e\.preventDefault\(\);\n\s*openRelay\(relay\);/, "and a supervisor's name beside its message through openRelay()");
});

test("a name that opens nothing, as Claude Code's SendMessage names a sender, is no link, and a click on it goes to the message", () => {
  const { parts, posted } = pinPage();
  P.pinSender(parts, { id: 'x', kind: 'user', sender: { sourceId: 'claude-code', sessionId: '', title: 'desk' }, text: 'x' }, opts());
  assert.equal(parts.sender.name.getAttribute('href'), null);
  assert.equal(parts.sender.name.textContent, '@desk');
  const ev = fire(parts.sender.name, 'click');
  assert.ok(!ev.stopped, 'the click goes on to the pin');
  assert.deepEqual(posted, []);
});

test("the pinned copy of a message a supervisor passed on for you has the supervisor's words its row has under its box, whose name opens the supervisor", () => {
  const { parts, posted } = pinPage();
  const item = { id: 'r1', kind: 'user', supervisor: { ...LEAD, title: 'Fleet lead' }, text: 'Run the nightly suite again.' };
  assert.equal(P.pinSender(parts, item, opts()), null, 'no sender: the copy keeps your message\'s colours');
  assert.ok(parts.from.hidden, 'no sender line over it');
  assert.ok(visible(parts.relay));
  assert.equal(parts.relay.textContent, 'Sent by Fleet lead');
  assert.equal(parts.supervisor.name.textContent, 'Fleet lead');
  assert.equal(parts.supervisor.name.title, "Click to open the supervisor's conversation.");
  const row = { box: el('div', 'relay-by'), pre: el('span', 'relay-pre'), name: el('a', 'relay-name'), post: el('span', 'relay-post') };
  P.fillRelay(row, item.supervisor, { name: 'Fleet lead', lang: 'en', langTag: 'en', look: 'panel' });
  assert.deepEqual({ ...parts.supervisor.name.dataset }, { ...row.name.dataset }, "the name's data is the row's");
  const ev = fire(parts.supervisor.name, 'click');
  assert.ok(ev.stopped && ev.prevented);
  assert.deepEqual(posted, [{ type: 'openSupervisor', sourceId: 'claude-code', sessionId: 'lead-0001', title: 'Fleet lead' }]);
  assert.ok(fire(parts.supervisor.name, 'keydown', { key: 'Enter' }).stopped);
  P.pinSender(parts, item, opts('zh'));
  assert.equal(parts.relay.textContent, '由 Fleet lead 发来');
  assert.match(PAGE, /function paintSupervisor\(entry\) \{[\s\S]*?P\.fillRelay\(entry\.sup, sup, \{ name: relayTitle\(sup\), lang, langTag: LANG_TAGS\[lang\], look: LOOK \}\);/,
    "the row's words are filled by the same fillRelay()");
});

test('your own message pinned has neither, and a pin that showed someone else\'s drops them', () => {
  const { parts } = pinPage();
  const own = { id: 'u1', kind: 'user', text: 'Count the files.' };
  assert.equal(P.pinSender(parts, own, opts()), null);
  assert.ok(parts.from.hidden && parts.relay.hidden, 'nothing over or under your words');
  P.pinSender(parts, PINNED[0].item, opts());
  assert.ok(visible(parts.from));
  P.pinSender(parts, own, opts());
  assert.ok(parts.from.hidden && parts.relay.hidden, 'scrolled on to your message, the line goes');
  P.pinSender(parts, { id: 'r1', kind: 'user', supervisor: { ...LEAD, title: 'Fleet lead' }, text: 'x' }, opts());
  P.pinSender(parts, own, opts());
  assert.ok(parts.relay.hidden);
});

test('filled again with the same message, as at each step of a scroll, the pin writes nothing', () => {
  const { parts } = pinPage();
  P.pinSender(parts, PINNED[5].item, opts());
  let writes = 0;
  const watch = (node) => {
    const own = Object.getOwnPropertyDescriptor(node, 'textContent');
    let hidden = node.hidden, title = node.title, lang = node.lang;
    Object.defineProperty(node, 'textContent', { get: own.get, set(v) { writes++; own.set.call(node, v); } });
    Object.defineProperty(node, 'hidden', { get: () => hidden, set(v) { writes++; hidden = v; } });
    Object.defineProperty(node, 'title', { get: () => title, set(v) { writes++; title = v; } });
    Object.defineProperty(node, 'lang', { get: () => lang, set(v) { writes++; lang = v; } });
    node.dataset = new Proxy(node.dataset, { set(o, k, v) { writes++; o[k] = v; return true; }, deleteProperty(o, k) { writes++; delete o[k]; return true; } });
    const set = node.setAttribute.bind(node);
    node.setAttribute = (k, v) => { writes++; set(k, v); };
  };
  for (const n of [parts.from, parts.time, parts.relay, ...Object.values(parts.sender), parts.supervisor.pre, parts.supervisor.name, parts.supervisor.post]) watch(n);
  P.pinSender(parts, PINNED[5].item, opts());
  assert.equal(writes, 0);
});

test('the page fills the pin through these, with the sender its row names, and keeps the pin clear of the next message by its height with them', () => {
  assert.match(PAGE, /const pinWho = P\.pinSenderParts\(el\);\n\s*pinEl\.append\(pinWho\.from, pinTime, pinText, pinMore, pinWho\.relay\);/);
  const pin = /function updatePin\(\) \{([\s\S]*?)\n {2}\}\n {2}log\.addEventListener\('scroll', schedulePin/.exec(PAGE)[1];
  const fill = /const fill = \(e\) => \{([\s\S]*?)\n {4}\};/.exec(pin)[1];
  assert.match(fill, /const s = P\.pinSender\(pinWho, e\.item, \{ speaker: pinSpeaker, relayName: relayTitle, time: at, lang, langTag: LANG_TAGS\[lang\], look: LOOK \}\);\n\s*if \(s\) markSender\(pinEl, s\);/,
    "the copy takes the colours of the sender as the row names it, as the row's mark does");
  assert.match(fill, /pinEl\.classList\.toggle\('relay', !!e\.item\.supervisor\);/);
  assert.match(pin, /const height = \(k\) => \{\n\s*fill\(users\[k\]\);/, "the pin is measured with the line in it, on every page (pinPlace, PIN_TURN_ROOM)");
});

test('the line is laid out as the row\'s, over the words, the mark at its left; the time on it, and none before the words', () => {
  const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('}', at) + 1); };
  assert.match(rule('#pinned.peer, #pinned.relay'), /flex-wrap: wrap;/, 'the line and the words take lines of their own');
  assert.match(rule('#pinned > .pin-from'), /flex: 1 0 100%;[\s\S]*line-height: 18px;/);
  assert.match(rule('#pinned.peer > .pin-from, #pinned.peer > .pinned-text'), /margin-left: 30px;/, 'the line and the words in from the mark, as on the row');
  const mark = rule('#pinned > .pin-from > .peer-mark');
  assert.match(mark, /width: 22px;[\s\S]*height: 22px;[\s\S]*background: var\(--peer-bar, var\(--vscode-descriptionForeground\)\);[\s\S]*border-radius: 50%;/, "the row's mark, in the sender's colour");
  assert.match(rule('#pinned[data-peer-slot] > .pin-from > .peer-mark'), /color: #fff;/);
  assert.match(rule('#pinned.peer > .time'), /display: none;/);
  assert.match(rule('#pinned > .pin-from[hidden], #pinned > .relay-by[hidden]'), /display: none;/);
  assert.match(CSS, /body\[data-off~="timestamps"\] #pinned > \.pin-from > \.time,/, 'the time goes with the other times');
  assert.match(OWN, /body\[data-agent\] #pinned\.relay > \.pin-more \{\n {2}bottom: calc\(var\(--vscode-chat-font-size, 13px\) \* 0\.75 \+ 14px\);/, 'the arrow beside the words, over the supervisor\'s line');
});
