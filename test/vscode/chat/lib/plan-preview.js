// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A plan request's plan in a tab of its own, as the Claude Code panel's new look opens it (chat/src/host/plan-preview.js):
 * beside the conversation without taking the focus, titled with the plan's heading, "Ready for review" over the plan,
 * and its text taking comments that the conversation's plan card shows too, numbered in both; No, keep planning leaves the
 * tab with its banner's room and no more comments, the next plan takes it over, and an accepted plan closes it. The fake
 * backend makes no plan request, so the step gives the conversation's page one (api.test.dispatchTo) as Claude Code's
 * engine would.
 */
const PLAN = '# Add CSV export\n\nStep one: read the exporter and note what it writes.\n\nStep two: write the rows.\n';
const NEXT = '# Second plan\n\nOne step only.\n';
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'acceptManual', label: 'Yes, and manually approve edits' },
  { id: 'deny', label: 'No, keep planning' }];

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const previewTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType)).map((x) => x.label);');
  const activeChat = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  /* The plan's tab's page, and the chat page whose log holds the plan request. */
  const previewPage = async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate(() => document.body.classList.contains('plan-preview') && !!document.getElementById('content').textContent.trim())) return f; } catch (_) { /* detached */ }
    }
    return null;
  };
  const chatPage = async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate(() => !!document.querySelector('#log .permission .ask-plan'))) return f; } catch (_) { /* detached */ }
    }
    return null;
  };
  /* Selects `words` in the plan of frame `f`'s `root`, as a drag would, and lets go. */
  const select = (f, root, words) => f.evaluate(({ root, words }) => {
    const body = document.querySelector(root);
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const at = n.nodeValue.indexOf(words);
      if (at < 0) continue;
      const r = document.createRange();
      r.setStart(n, at);
      r.setEnd(n, at + words.length);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      return true;
    }
    return false;
  }, { root, words });
  const marks = (f, root) => f.evaluate((root) => [...document.querySelectorAll(`${root} sup.plan-note-mark`)].map((s) => s.textContent), root);

  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
  const id = await until(async () => { const a = await activeChat(); return a && /^ses_/.test(a) ? a : null; }, 30000);
  check(!!id, 'a new conversation for the plan request', id);
  if (!id) return;
  await sleep(1500);
  const request = (requestId, plan) => ({ type: 'permission', requestId, request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan, choices: CHOICES } });
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnStart', turnId: 'plan-preview', at: Date.now() } });
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: request('plan-1', PLAN) });

  // P1. The plan's tab opens beside the conversation, which keeps the focus.
  const tabs = await until(async () => { const l = await previewTabs(); return l && l.length ? l : null; }, 15000);
  check(!!tabs && tabs.length === 1 && tabs[0] === 'Add CSV export', "the plan request opens one tab titled with the plan's heading", tabs);
  check((await activeChat()) === id, 'the conversation keeps the focus');
  const f = await until(previewPage, 15000);
  const shown = f ? await f.evaluate(() => ({ banner: document.getElementById('banner').innerText.replace(/\s+/g, ' ').trim(),
    shown: !document.getElementById('banner').hidden, heading: (document.querySelector('#content h1') || {}).textContent || '' })) : null;
  check(!!shown && shown.shown && shown.banner === 'Ready for review Select text to add comments on the plan' && shown.heading === 'Add CSV export',
    'the tab says Ready for review over the plan, drawn as the chat page draws it', shown);
  const c = await chatPage();
  check(!!c, 'the conversation shows the plan request with its plan');
  if (!f || !c) return;

  // P2. A comment added in the tab: numbered there, and in the card's list and plan.
  check(await select(f, '#content', 'read the exporter'), 'words of the plan are selected in the tab');
  const button = await until(() => f.evaluate(() => { const b = document.querySelector('.plan-note-btn'); return b && !b.hidden ? b.textContent : null; }), 5000);
  check(button === 'Add Comment', 'an Add Comment button shows by the selection', button);
  await f.click('.plan-note-btn');
  await f.fill('textarea.plan-note-input', 'Do it after step two');
  await f.click('.plan-note-add');
  const inTab = await until(async () => { const m = await marks(f, '#content'); return m.length === 1 ? m : null; }, 5000);
  check(!!inTab && inTab[0] === '①', 'the tab marks the comment ① after its words', await marks(f, '#content'));
  const onCard = await until(() => c.evaluate(() => {
    const list = document.querySelector('#log .plan-notes:not([hidden])');
    const sup = [...document.querySelectorAll('#log .ask-plan sup.plan-note-mark')].map((s) => s.textContent);
    return list ? { title: list.querySelector('.plan-notes-title').textContent, quote: list.querySelector('.plan-note-quote').textContent, sup } : null;
  }), 5000);
  check(!!onCard && onCard.title === 'Comments (1)' && onCard.quote === '"read the exporter"' && onCard.sup.join('') === '①',
    "the card lists the tab's comment and marks it ① in its plan", onCard);
  await shot('plan-preview-01-comment', { features: ['plan preview'], part: '#workbench\\.parts\\.editor',
    expect: 'Two editor groups. Left: the conversation, with a plan request card at the bottom; its plan has "read the exporter" lit with a small ① after it, and under the plan "Comments (1)" lists ① with "read the exporter" and "Do it after step two". Right: a tab titled "Add CSV export" with a framed "Ready for review" banner and the hint "Select text to add comments on the plan" over the plan, its heading "Add CSV export", the same words lit and marked ①.' });

  // P3. Removed on the card, gone from the tab.
  await c.click('#log .plan-note-remove');
  check(!!await until(async () => ((await marks(f, '#content')).length === 0 ? true : null), 5000), 'a comment removed on the card is gone from the tab');
  await select(f, '#content', 'write the rows');
  await until(() => f.evaluate(() => { const b = document.querySelector('.plan-note-btn'); return b && !b.hidden ? true : null; }), 5000);
  await f.click('.plan-note-btn');
  await f.fill('textarea.plan-note-input', 'Sorted by date');
  await f.press('textarea.plan-note-input', 'Enter');
  check(!!await until(async () => ((await marks(f, '#content')).join('') === '①' ? true : null), 5000), 'Enter adds a comment in the tab');

  // P4. No, keep planning: the tab stays, its banner's room kept, and takes no more comments.
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permissionSettled', requestId: 'plan-1', decision: 'deny' } });
  const kept = await until(() => f.evaluate(() => {
    const b = document.getElementById('banner');
    return b.classList.contains('kept') && getComputedStyle(b).visibility === 'hidden' ? { height: b.getBoundingClientRect().height, marks: document.querySelectorAll('#content sup.plan-note-mark').length } : null;
  }), 5000);
  check(!!kept && kept.height > 0 && kept.marks === 1, 'answered No, the tab stays with its banner gone but its room kept, the comment still marked', kept);
  await select(f, '#content', 'Step one');
  await sleep(300);
  check(await f.evaluate(() => document.querySelector('.plan-note-btn').hidden), 'and a selection there brings no button');
  check((await previewTabs()).length === 1, 'the tab is still open');
  await shot('plan-preview-02-kept', { features: ['plan preview'], part: '#workbench\\.parts\\.editor',
    expect: 'The right group still has the "Add CSV export" tab, with empty room where the banner was above the plan and "write the rows" still lit and marked ①; no comment button or box. On the left the plan request is answered and its card shows no comments.' });

  // P5. The next plan takes the tab over; an accepted plan closes it.
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: request('plan-2', NEXT) });
  const over = await until(async () => { const l = await previewTabs(); return l && l.length === 1 && l[0] === 'Second plan' ? l : null; }, 10000);
  check(!!over, 'the next plan request takes the same tab over, under its own title', await previewTabs());
  const again = await until(() => f.evaluate(() => (!document.getElementById('banner').hidden && !document.getElementById('banner').classList.contains('kept')
    && /One step only/.test(document.getElementById('content').textContent) ? true : null)).catch(() => null), 5000);
  check(!!again, 'with its new plan and the banner back');
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permissionSettled', requestId: 'plan-2', decision: 'allowOnce' } });
  check(!!await until(async () => ((await previewTabs()).length === 0 ? true : null), 10000), 'an accepted plan closes the tab', await previewTabs());
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnEnd', turnId: 'plan-preview', reason: 'endTurn', at: Date.now() } });
  await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id);
}

module.exports = { run };
