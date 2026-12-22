// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 910,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const core = (name, arg) => call(`${API} return api.${name}(arg);`, arg);
    const T = { busy: 'Busy conversation', idle: 'Idle conversation', stored: 'Stored conversation', old: 'Old conversation' };
    const WORDS = 'Carry on with the parser, then run the tests again.';
    await src('return src.closeAll();');
    await src('return src.configure({ canDeliver: "tabs", outcome: { outcome: "submitted" }, answers: [] });');
    await conversations([conv('act-busy', T.busy, 'working', 'working'), conv('act-idle', T.idle, 'idle', 'stopped'),
      conv('act-stored', T.stored, 'idle', 'stopped', false, { running: false }), conv('act-old', T.old, 'idle', 'stopped', false, { running: false })]);
    await openConv('act-busy');
    await openConv('act-idle');
    await showSessions('agentTower.sessions');
    check(!!await slWait((r) => Object.values(T).every((t) => !!slFind(r, t))), 'the session list shows all four conversations', await slRows().catch(() => null));
    const tabsOpen = async () => (await src('return src.tabs();')).sort();
    const idle = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-idle' });
    const afterIdle = await tabsOpen();
    check(!!idle && idle.outcome === 'closed' && idle.reason === '' && !afterIdle.includes('act-idle') && afterIdle.includes('act-busy'),
      'closeConversation() closes the tab of an idle conversation and no other', { idle, afterIdle });
    const busy = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-busy' });
    check(!!busy && busy.outcome === 'busy' && busy.reason === 'it is working' && (await tabsOpen()).includes('act-busy'),
      'without confirmed, a working conversation keeps its tab', busy);
    const forced = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-busy', confirmed: true });
    check(!!forced && forced.outcome === 'closed' && !(await tabsOpen()).includes('act-busy'), 'with confirmed it is closed', forced);
    const again = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-busy' });
    check(!!again && again.outcome === 'notShown', 'closing it again comes back notShown', again);
    const resumed = await core('resumeConversation', { sourceId: 'codex', sessionId: 'act-stored', text: WORDS, title: T.stored });
    const typed = await src('return src.state.answers;');
    check(!!resumed && resumed.outcome === 'submitted' && resumed.opened === true && (await tabsOpen()).includes('act-stored')
      && typed.some((a) => a.sessionId === 'act-stored' && a.text === WORDS),
    'resumeConversation() opens a tab here for a conversation no window shows, and sends the text', { resumed, typed });
    const twice = await core('resumeConversation', { sourceId: 'codex', sessionId: 'act-stored', text: WORDS });
    check(!!twice && twice.outcome === 'alreadyOpen' && twice.opened === false && (await src('return src.state.answers;')).length === typed.length,
      'resuming it again finds it open and sends nothing', twice);
    await look('conversation-actions-resumed', { expect: `The editor area, with the stand-in conversation tab "${T.stored}" in front and its page headed "${T.stored}". `
      + `No tab is titled "${T.busy}" or "${T.idle}". Tabs left from earlier steps may be beside it.` }, page.locator('#workbench\\.parts\\.editor'));
    const archived = await core('archive', { sourceId: 'codex', sessionIds: ['act-old'] });
    check(Array.isArray(archived) && archived.length === 1 && archived[0].sessionId === 'act-old' && archived[0].outcome === 'archived',
      'archive() returns archived for the Codex conversation', archived);
    check(!!await slWait((r) => !!slFind(r, T.old, 'archived')), 'the session list shows it under Archived', await slRows().catch(() => null));
    await slOpen('Archived sessions');
    /* Recently closed starts collapsed, and an earlier step may have opened it: it is folded for the picture and opened
       again after. The pointer goes to the New bar, so that no row is drawn hovered here or in the next step. */
    const recent = slHead('Recently closed');
    const recentOpen = await recent.evaluate((e) => e.parentElement.classList.contains('sl-open'));
    if (recentOpen) await recent.click();
    await slAway();
    await look('conversation-actions-archived', { expect: `The session list in the side bar, its ARCHIVED SESSIONS section open with "${T.old}" among its rows, `
      + 'along with any rows earlier steps archived. '
      + `"${T.stored}", "${T.busy}" and "${T.idle}" are in a section above it, "${T.stored}" with the solid stripe of a conversation shown in this window, `
      + `"${T.busy}" (with a green dot) and "${T.idle}" with no stripe at its start, as one closed in this window. The collapsed RECENTLY CLOSED section counts them.` }, sidebarBox());
    if (recentOpen) await recent.click();
    await src('return src.closeAll();');
    await slAway();
  })(); },
};
