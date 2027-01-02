// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The one line a supervisor's page folds Agent Tower's notice to, and the line each conversation gets once the card is
 * opened, for the notices whose words come after the conversation's name with nothing to join them once the page has
 * taken the key off: a turn that ended with an error, background work that ended with no turn since, and a question
 * taken back. Each is Agent Tower's own words (src/supervisors/table.js noticeText) run through the page's noticeCard,
 * so the two cannot drift apart.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const NA = require('../../src/notices.js');
const table = require('../../../src/supervisors/table.js');

const T = 1700000000000;
const KEY = 'opencode:ses_0FakeFoldLines01';
const card = (entry) => P.noticeCard(NA.withEnd(table.noticeText([Object.assign({ id: KEY, title: 'Nightly port' }, entry)], {})));

test('a turn that ended with an error folds to the name and what happened, as a sentence', () => {
  const c = card({ what: 'failed', failedAt: T - 180000, now: T, error: 'Request timed out', rows: [{ num: '2', title: 'Port the parser' }] });
  const at = new Date(T - 180000).toISOString().slice(11, 16);
  assert.equal(c.summary, `"Nightly port" ended its last turn with an error at ${at} UTC`);
  assert.match(c.rows[0].status, new RegExp(`^ended its last turn with an error at ${at} UTC, 3 minutes ago, and no turn has started since: "Request timed out"`),
    'and the opened card\'s line after the title reads on from it');
});

test('background work that ended with no turn since folds to a sentence too', () => {
  const c = card({ what: 'unwoken', whys: ['command `make test` exited'] });
  assert.equal(c.summary, '"Nightly port" has run no turn since its background work ended');
  assert.match(c.rows[0].status, /^has run no turn since its background work ended, so it has not seen how that work ended\. Of that work, its command `make test` exited$/);
});

test('a question taken back folds to saying it is the one the supervisor was told of', () => {
  const one = card({ what: 'answered', questions: ['Ship the guide today?'] });
  const two = card({ what: 'answered', questions: ['Ship it?', 'Which date?'] });
  assert.deepEqual([one.summary, two.summary],
    ['"Nightly port" no longer asks the user the question you were told of', '"Nightly port" no longer asks the user the 2 questions you were told of']);
  assert.match(one.rows[0].status, /^no longer asks the user the question you were told of: "Ship the guide today\?"\. The user may have answered in the conversation, or the conversation took it back; do not pass it on again$/,
    'the opened line still quotes the question, for the supervisor and the reader alike');
});
