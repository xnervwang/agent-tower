// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page in a Traditional Chinese VS Code (media/chat.js): the label over a message another conversation sent,
 * its hover, the line Install puts under an error once the program is found, and the queued rows' sender names are in
 * Traditional words, as the plan bar and the supervisor's words already are; Simplified Chinese keeps its Simplified
 * words and any other language English.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const chatText = require('./page-text');
const { fakeEl } = require('./codex-fake-page');

const PAGE = chatText.script();

test("a message's sender label and its hover follow the language as the supervisor's words do", () => {
  const lang = (ui) => P.relayLanguage('auto', ui);
  assert.deepEqual([P.senderWords(lang('zh-tw'), 'Release work', false).full, P.senderWords(lang('zh-hk'), 'Fleet lead', true).full],
    ['來自 Release work 的訊息', '主管 Fleet lead 發來的訊息 · 不是你的話']);
  assert.deepEqual([P.senderWords('zh-tw', 'x', false).tip, P.senderWords('zh-tw', 'x', true).tip], ['點擊打開傳送方的對話', '點擊打開主管的對話']);
  assert.deepEqual([P.senderWords(lang('zh-cn'), 'Release work', false).full, P.senderWords(lang('ja'), 'Release work', false).full],
    ['来自 Release work 的消息', 'Message from Release work'], 'Simplified stays Simplified, any other language English');
  const peer = { sourceId: 'codex', sessionId: 'c0ffee00-0000-4000-8000-000000000071' };
  assert.deepEqual(['zh-tw', 'zh', 'en'].map((l) => P.speakerTip(l, peer, false, 'panel')),
    ['點擊打開傳送方的對話', '点击打开发送方的对话', "Click to open the sender's conversation."], 'the hover of the name on a panel page');
  const parts = { box: fakeEl('div'), name: fakeEl('a'), tag: fakeEl('span'), mark: fakeEl('span') };
  P.fillSender(parts, peer, { title: 'Release work', sup: false, lang: 'zh-tw', langTag: 'zh-TW', look: 'panel' });
  assert.deepEqual([parts.box.title, parts.box.lang], ['來自 Release work 的訊息', 'zh-TW'], "the label's hover on a message's row");
  P.fillSender(parts, peer, { title: 'Release work', sup: false, lang: 'zh', langTag: 'zh-CN', look: 'panel' });
  assert.equal(parts.box.title, '来自 Release work 的消息');
});

test("the queued rows name their sender in the same language as the message's row", () => {
  assert.doesNotMatch(PAGE, /P\.senderWords\(supLang\(\)/, 'no queued row takes the badge\'s Chinese without its Traditional');
  assert.equal((PAGE.match(/P\.senderWords\(relayLang\(\), title, supervises\(/g) || []).length, 2);
});

test("the line under an error once Install found the program and sent the message again", () => {
  assert.deepEqual(['zh-tw', 'zh-hk', 'zh-cn', 'ja', ''].map(P.installResentWords),
    ['已安裝，重新傳送了剛才的訊息。', '已安裝，重新傳送了剛才的訊息。', '已安装，重新发送了刚才的消息。', 'Installed. Sent your last message again.', 'Installed. Sent your last message again.']);
});
