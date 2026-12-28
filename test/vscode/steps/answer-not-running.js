// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 190,
  window: 'main',
  needs: ['question-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('question-rows');
    writePlan('asks-stopped', { nodes: [{ title: 'Decide on the importer', state: 'waiting', waitingOn: 'user', question: Q3,
      asked: iso(Date.now() - 60e3), since: iso(Date.now() - 60e3) }] });
    await conversations(QCONVS().concat([conv('asks-stopped', 'Stopped with a question', 'idle', 'stopped', false, { running: false })]));
    await src('return src.close("asks-stopped");');
    await src('return src.configure({ canDeliver: "tabs", outcome: { outcome: "submitted" } });');
    await viaUi('agentTower.answerQuestionOf', () => exec('agentTower.answerQuestionOf', { sourceId: 'codex', sessionId: 'asks-stopped' }));
    const f = await answerFrame({ title: 'Stopped with a question' });
    check(!!f, 'the question of a conversation that is not running shows in the Answer view');
    if (!f) return;
    const idle = await answerSays(f);
    check(idle.question === Q3 && idle.box && !idle.send && idle.status === 'Not running. Send opens the conversation first, then sends the answer.',
      'its box takes an answer, Send waits for text, and the view says that Send opens the conversation first', idle);
    const typing = await until(() => f.evaluate(() => document.hasFocus() && !!document.activeElement && document.activeElement.id === 'text'), 5000, 200);
    check(!!typing, 'and the focus ends in its box, after the tree beside it has moved to the question',
      await f.evaluate(() => ({ focus: document.hasFocus(), on: document.activeElement ? document.activeElement.id || document.activeElement.tagName : '' })));
    await showConversations();
    const chosen = await until(async () => { const r = (await convRows() || []).filter((x) => x.selected || x.focused); return r.length === 1 && r[0].title === `1. ${Q3}` && r[0].selected && r[0].focused && r; }, 10000, 300);
    check(!!chosen, 'opened from the plan bar\'s command, the question\'s row is the one selected in the Conversations tree beside the Answer view, and the tree\'s focus is on it too',
      (await convRows() || []).filter((x) => x.selected || x.focused));
    await look('answer-not-running', { expect: 'The Answer view: Stopped with a question in bold, Row 1: Decide on the importer, the question Keep the old importer for one more release?, an empty box with its placeholder, Not running. Send opens the conversation first, then sends the answer. in grey beside or above the buttons, and Send greyed out.' },
      pane('agentTower.answer'));
    /* The session list reads the new conversation within a second of the change. */
    await sleep(1500);
    const before = (await answers()).length;
    await f.locator('#text').fill('Keep it one more release.');
    await f.locator('#send').click();
    const got = await until(async () => { const a = await answers(); return a.length > before && a[a.length - 1]; }, 30000, 300);
    check(!!got && got.sessionId === 'asks-stopped' && got.text === `My answer to row 1 ("${Q3}"):\nKeep it one more release.`,
      'Send opens the conversation and then hands it the answer, with the text as it was in the box', got);
    const opened = ((await src('return src.state.calls;')) || []).filter((c) => c[0] === 'open' && c[1].includes('asks-stopped'));
    check(opened.length === 1 && opened[0][2].where === 'tab' && (await src('return src.tabs();')).includes('asks-stopped'),
      'it is opened once, in a tab of this window, as a click on its row in the session list opens it', opened);
    const sent = await until(async () => { const s = await answerSays(f); return /^Sent at \d\d:\d\d\.$/.test(s.status) && s; }, 15000, 300);
    check(!!sent && sent.text === '', 'and the view says when it was sent and empties the box', sent || await answerSays(f));
    const listed = await answerLog(f);
    const shared = path.join(profile.shared, 'answer-log');
    const recorded = (fs.existsSync(shared) ? fs.readdirSync(shared) : []).filter((n) => n.endsWith('.json'))
      .map((n) => { try { return JSON.parse(fs.readFileSync(path.join(shared, n), 'utf8')); } catch (_) { return null; } })
      .filter((e) => e && e.sessionId === 'asks-stopped');
    check(listed.items.length === 1 && /^\d\d:\d\d · Sent$/.test(listed.items[0].when) && listed.items[0].text === 'Keep it one more release.'
      && recorded.length === 1 && recorded[0].kind === 'submitted' && recorded[0].text === 'Keep it one more release.',
    'the list has it as sent, and so does the shared record, after the conversation was opened for it', { listed, recorded });
    await showConversations();
    await look('answer-not-running-sent', { expect: 'The Answer view with the same question, an empty box, and Sent at HH:MM. in grey beside the buttons, or on a line of its own above them. No error text.' },
      pane('agentTower.answer'));
    await src('return src.configure({ canDeliver: true });');
    await src('return src.close("asks-stopped");');
    await conversations(QCONVS());
    await openNotes();
  })(); },
};
