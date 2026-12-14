// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Gaps the second side-by-side check against Codex's own panel found in the Codex engine: a folder that becomes a git
 * repository while the engine runs gets /review, as Codex's panel offers it once the folder is one; and a conversation
 * that began with /review, which Codex names by nothing but its first message, is titled with the review's request, as
 * Codex's panel names it, not with the first line of the review guidelines sent with it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const review = require(path.join(dir, 'review-init.js'));

  /* ── a folder made a repository after it was first asked about ── */
  {
    const folder = tmp('codex-recheck-repo');
    const t0 = Date.parse('2026-12-01T10:00:00Z');
    eq(review.inRepository(folder, t0), false, 'a folder with no .git is not in a repository');
    fs.mkdirSync(path.join(folder, '.git'));
    fs.writeFileSync(path.join(folder, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    eq(review.inRepository(folder, t0 + 1000), false, 'the answer is kept for a moment, as the page asks for the commands often');
    eq(review.inRepository(folder, t0 + 60000), true, 'a minute later the folder git init made a repository is in one, so /review is offered');
    fs.renameSync(path.join(folder, '.git'), path.join(folder, 'old-git'));
    eq(review.inRepository(folder, t0 + 120000), false, 'and once its .git is gone it is no longer in one');
  }

  /* ── the title of a conversation that began with /review ── */
  {
    const mapper = require(path.join(dir, 'mapper.js'));
    const prompt = `${review.REVIEW_HEAD}\n\n# Review Guidelines\n\nReview the change.\n\n${review.REQUEST_HEAD}\n${review.UNCOMMITTED_ASK}`;
    const row = mapper.sessionInfoOf({ id: '01a2f000-0000-7000-8000-000000000001', preview: prompt, cwd: '/w', createdAt: 1, updatedAt: 2 });
    eq(row.title, 'Please review my uncommitted changes', 'the list titles a conversation begun with /review by its request');
    const named = mapper.sessionInfoOf({ id: '01a2f000-0000-7000-8000-000000000002', name: 'My review', preview: prompt, cwd: '/w', createdAt: 1, updatedAt: 2 });
    eq(named.title, 'My review', 'a name of its own still comes first');
    const plain = mapper.sessionInfoOf({ id: '01a2f000-0000-7000-8000-000000000003', preview: 'Add a budget check\nwith tests', cwd: '/w', createdAt: 1, updatedAt: 2 });
    eq(plain.title, 'Add a budget check', 'any other conversation is titled by the first line of its first message');
    const { createConversation } = require(path.join(dir, 'conversation.js'));
    const conv = createConversation({ server: { request: async () => ({}), pid: 1 }, thread: { id: '01a2f000-0000-7000-8000-000000000004', preview: prompt, cwd: '/w' }, channel: 'Test', channels: () => ['Test'] });
    eq(conv.title, 'Please review my uncommitted changes', 'and so does the conversation itself when it is opened');
  }
};
