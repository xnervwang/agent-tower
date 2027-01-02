// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The number of the box for other words on a Claude Code plan request's card, as the Claude Code panel numbers it: one
 * more than the answers shown. For test/vscode/chat/run.js on the stand-in claude program (lib/t6-asks-claude.js); the
 * step gives the page a plan request as the plan preview step does (api.test.dispatchTo). With the plan's three answers
 * the box is 4, and 4 typed in the empty message box goes into it, typing nothing in the message box; once a comment
 * is added in the plan's tab the card offers Send feedback and keep planning alone, numbered 1, and the box is 2, which
 * 2 typed in the empty message box goes into. With the focus in the box the answer Esc gives says so: No says "Esc to
 * cancel", and Send feedback and keep planning "Esc to send comments", as Esc then sends the comment. The plan's tab and
 * the conversation are closed at the end.
 */
const { open } = require('./t6-asks-claude');

const EDITOR = '#workbench\\.parts\\.editor';
const PLAN = '# Add a hello function\n\nStep one: add a simple hello() function to the module.\n\nStep two: call it from main.\n';
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'acceptManual', label: 'Yes, and manually approve edits' },
  { id: 'deny', label: 'No, keep planning' }];

/* In the conversation's page: the plan card's answers shown with their keys, the number of its box for other words, and
   where the focus is. */
function readCard() {
  const card = document.querySelector('#log .permission:not(.settled)');
  if (!card) return null;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const box = card.querySelector('.perm-deny');
  const row = card.querySelector('.perm-deny-row');
  const input = document.getElementById('input');
  const no = card.querySelector('.perm-actions button[data-decision="deny"]');
  return {
    esc: no ? getComputedStyle(no, '::after').content : '',
    head: (card.querySelector('.perm-label') || {}).textContent || '',
    answers: [...card.querySelectorAll('.perm-actions button[data-decision]')].filter(shown).map((b) => `${b.dataset.key} ${b.textContent.trim()}`),
    key: row && shown(row) ? (row.querySelector('.perm-key') || {}).textContent || '' : null,
    onBox: !!box && document.activeElement === box, onInput: document.activeElement === input, value: input ? input.value : null,
  };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until } = t;
  const conv = await open(t, 'claude-plan-deny-key');
  if (!conv) return;
  const { id } = conv;
  const c = conv.page;
  const read = () => c.evaluate(readCard);
  const previewPage = async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate(() => document.body.classList.contains('plan-preview') && !!document.getElementById('content').textContent.trim())) return f; } catch (_) { /* detached */ }
    }
    return null;
  };
  try {
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnStart', turnId: 'plan-deny-key', at: Date.now() } });
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permission', requestId: 'plan-deny-key-1',
      request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN, choices: CHOICES } } });
    const first = await until(async () => { const r = await read(); return r && r.answers.length === 3 && r.key ? r : null; }, 15000);
    if (!check(!!first, 'the conversation shows the plan request with its three answers', first || await read())) return;
    check(JSON.stringify(first.answers) === JSON.stringify(['1 Yes, and auto-accept edits', '2 Yes, and manually approve edits', '3 No, keep planning']) && first.key === '4',
      'with the plan\'s three answers the box for other words is 4', first);
    /* 4 in the empty message box goes into the box for other words. */
    await c.click('#input');
    await c.fill('#input', '');
    await page.keyboard.press('4');
    const four = await until(async () => { const r = await read(); return r && (r.onBox || r.value) ? r : null; }, 5000) || await read();
    check(four.onBox && four.value === '', '4 typed in the empty message box goes into the box for other words, typing nothing in the message box', four);
    check(four.esc === '"Esc to cancel"', 'with no comment, No says "Esc to cancel" while the focus is in the box', four);

    /* A comment added in the plan's tab: Send feedback and keep planning alone, and the box 2. */
    const f = await until(previewPage, 15000);
    if (!check(!!f, 'the plan opens in a tab of its own', !!f)) return;
    const picked = await f.evaluate((words) => {
      const body = document.querySelector('#content');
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
    }, 'a simple hello() function');
    check(picked, 'words of the plan are selected in its tab');
    await until(() => f.evaluate(() => { const b = document.querySelector('.plan-note-btn'); return b && !b.hidden ? true : null; }), 5000);
    await f.click('.plan-note-btn');
    await f.fill('textarea.plan-note-input', 'Name it greet');
    await f.click('.plan-note-add');
    const noted = await until(async () => { const r = await read(); return r && r.head === 'Send 1 comment?' ? r : null; }, 10000);
    if (!check(!!noted, 'the card asks to send the comment', noted || await read())) return;
    check(JSON.stringify(noted.answers) === JSON.stringify(['1 Send feedback and keep planning']) && noted.key === '2',
      'with one answer shown, Send feedback and keep planning, the box for other words is 2, as the panel numbers it', noted);
    await c.click('#input');
    await c.fill('#input', '');
    await page.keyboard.press('2');
    const two = await until(async () => { const r = await read(); return r && (r.onBox || r.value) ? r : null; }, 5000) || await read();
    check(two.onBox && two.value === '', '2 typed in the empty message box goes into the box for other words', two);
    /* Esc from the box then sends the comment, as Send feedback and keep planning does, and that answer says so, as the
       panel's new look words it. */
    check(two.esc === '"Esc to send comments"', 'with the comment, Send feedback and keep planning says "Esc to send comments" while the focus is in the box, not "Esc to cancel"', two);
    await shot('claude-plan-deny-key-01-comment', { features: ['claude-plan-deny-key'], part: EDITOR,
      expect: 'Left, a Claude Code chat tab whose card "Send 1 comment?" over the message box lists the comment "Name it greet", then the one answer "1 Send feedback and keep planning" and under it the box "2 Tell Claude what to do instead" with the focus in it. Right, the plan\'s tab "Add a hello function". Not: "4" before that box, or a 2 typed in the message box.' });
  } finally {
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnEnd', turnId: 'plan-deny-key', reason: 'endTurn', at: Date.now() } }).catch(() => {});
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType))); return true;').catch(() => false);
    await conv.close();
  }
}

module.exports = { run, readCard };
