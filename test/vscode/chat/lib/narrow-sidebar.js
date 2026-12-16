// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box in a narrow side bar, for test/vscode/chat/run.js, on the fake backend. The secondary
 * side bar is dragged by its edge to 289 pixels, as wide as the Claude Code panel's side bar is in a window of common
 * size, and then to 240. A Claude Code page there with its prompt cache warm, and an OpenCode page, with and without
 * lines selected in the editor: two lines in all, as the panel's new look lays out a footer with no room for one row
 * (chat/media/composer-fit.js). On the first line the model's name, the context ring after it and the selection's pill
 * after that, the pill "3 lines" where "3 lines selected" has no room and never cut short with an ellipsis; on the
 * second the other buttons with the mode and the send button at their end. The cache's minutes are left out, as the
 * panel leaves them out of such a footer; the model's tooltip still has them. Then the history list in the side bar
 * with words that match none of its rows, in the panel's words: "Search sessions…", no heading, "No sessions found".
 */
const fs = require('fs');
const path = require('path');

const PART = '#workbench\\.parts\\.auxiliarybar';
const TRUST = 'Trust this folder in Claude Code?';
const SIDE = 289;
const NARROWER = 240;

/* Where the parts of the row under the message box are, and on how many lines its shown parts sit. */
function rowNow() {
  const box = (e) => {
    if (!e || e.hidden || !e.getClientRects().length) return null;
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 ? { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), mid: Math.round(b.top + b.height / 2) } : null;
  };
  const tools = document.getElementById('tools');
  const shown = [...tools.children].filter((e) => !e.classList.contains('spacer') && box(e));
  const mids = shown.map((e) => box(e).mid).sort((a, b) => a - b);
  let lines = 0;
  for (let i = 0; i < mids.length; i++) if (i === 0 || mids[i] - mids[i - 1] > 8) lines++;
  const model = box(tools.querySelector('.model-pill'));
  const btn = document.getElementById('addSelection');
  /* The parts on the line under the model's, left to right. */
  const under = shown.map((e) => ({ e, b: box(e) })).filter((x) => model && x.b.mid > model.bottom).sort((a, b) => a.b.left - b.b.left);
  const send = box(document.getElementById('send'));
  const clock = tools.querySelector('.cl-cache');
  return { composer: document.getElementById('composer').clientWidth, lines, agent: document.body.dataset.agent || '', model,
    pill: box(document.getElementById('ctxPill')), label: btn && !btn.hidden ? btn.innerText.trim() : '', cut: !!btn && !btn.hidden && btn.scrollWidth > btn.clientWidth + 1,
    ring: box(document.getElementById('ring')), clock: box(clock), clockWords: clock ? clock.textContent : '', modelTip: (tools.querySelector('#model') || {}).title || '',
    send, mode: box(tools.querySelector('.send-group .mode-pick')), first: under.length ? under[0].b : null,
    last: under.length ? under[under.length - 1].e.className || under[under.length - 1].e.id : '', under: under.map((x) => x.e.id || x.e.className) };
}

/* t: { page, call, ext, check, shot, until, sleep, folder } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder } = t;
  const state = () => ext('return api.test.sidebar();');
  const where = await state();
  if (!check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'the chat view is in the secondary side bar', where)) return;
  const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: PART, ...opts }); };
  /* The frame of the view's own page that has `selector`, of `agent`'s page when given: the one whose webview lies over
     the side bar. */
  const inView = (selector, ms, agent = '') => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector)) || (agent && (await fr.evaluate(() => document.body.dataset.agent || '')) !== agent)) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* The side bar's width, dragged by its left edge until it is `want` pixels wide. */
  const widthTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate(() => {
        const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
      });
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 1) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    }
    return page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
  };
  const same = (a, b) => !!a && !!b && Math.abs(a.mid - b.mid) <= 4;
  /* Two lines: the model's name, the ring after it and the pill after that on the first; the send button last on the
     second, the mode just before it. */
  const twoLines = (r, withPill) => !!r && r.lines === 2 && !!r.model && !!r.first && !!r.send && same(r.send, r.first) && r.last === 'send-group'
    && (!r.ring || (same(r.ring, r.model) && r.ring.left >= r.model.right)) && (!withPill || (!!r.pill && same(r.pill, r.model) && r.pill.left >= (r.ring || r.model).right))
    && (!withPill || (/^3 lines( selected)?$/.test(r.label) && !r.cut));

  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
  const before = await widthTo(SIDE);
  check(Math.abs(before - SIDE) <= 1, `the secondary side bar is dragged to ${SIDE} pixels`, before);
  const file = path.join(folder, 'narrow-side.txt');
  fs.writeFileSync(file, ['first rule', 'second rule', 'third rule', 'fourth rule', 'fifth rule', 'sixth rule'].join('\n') + '\n');
  const select = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preserveFocus: false, preview: false });
    ed.selection = new vscode.Selection(2, 0, 4, 10); return true;`, file);
  const unselect = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;');

  // NS1. A Claude Code page in the side bar, its prompt cache warm, no lines selected.
  await setEngine('claude');
  const standby = await until(async () => ((await state()) || {}).standby || null, 20000);
  let f = standby ? await inView('#input', 30000, 'Claude Code') : null;
  if (!check(!!f, 'with Claude Code for new conversations, the side bar shows a Claude Code page', { state: await state(),
    agents: await Promise.all(page.frames().map((x) => x.evaluate(() => (document.getElementById('input') ? document.body.dataset.agent || '?' : '')).catch(() => ''))).then((a) => a.filter(Boolean)) })) { await setEngine('opencode'); return; }
  const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
  if (await until(async () => ((await trustBox.count()) > 0) || null, 8000)) await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click().catch(() => {});
  /* Claude Code has no sign-in in this window: Cancel puts its sign-in page away to show the conversation's page. */
  const signIn = f.locator('.signin-root:visible');
  if (await until(async () => ((await signIn.count()) > 0) || null, 5000)) await signIn.getByRole('button', { name: 'Cancel', exact: true }).first().click().catch(() => {});
  check(!!await until(async () => ((await signIn.count()) === 0) || null, 5000), "the page's message box shows, its sign-in page put away", await signIn.count());
  await f.evaluate(() => window.postMessage({ type: 'claudeCache', record: { anchorAt: Date.now(), ttl: '5m' } }, '*'));
  await until(() => f.evaluate(() => { const c = document.querySelector('#tools .cl-cache'); return !!c && c.dataset.cacheWindow === 'warm'; }), 10000);
  const row = (test) => until(async () => { const r = await f.evaluate(rowNow); return test(r) ? r : null; }, 10000);
  const r1 = (await row((r) => twoLines(r, false) && !r.clock)) || await f.evaluate(rowNow);
  check(twoLines(r1, false) && !r1.clock && /Prompt cache expires in about \d+ min\./.test(r1.modelTip),
    `${SIDE} pixels wide, a Claude Code page with no lines selected has two lines: the model's name with the context ring after it, then the buttons with the mode and the send button at their end, and no cache minutes (they are in the model's tooltip)`, r1);
  await picture('ns1-claude-side-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${SIDE} pixels wide, with a Claude Code page and no message yet. The message box at the bottom has two lines under its text field: the model's name with its effort, then the / button and the round context ring after it where the line has room for them; under them +, the information, Focus view and sound buttons, and at the right end the mode, its words whole, and the send button. No watch or minutes of the prompt cache, and no third line.` });

  // NS2. Three lines selected in the editor.
  await select();
  const r2 = (await row((r) => twoLines(r, true) && !r.clock)) || await f.evaluate(rowNow);
  check(twoLines(r2, true) && !r2.clock,
    `with 3 lines selected it still has two lines: the model's name, the ring and the selection's pill "3 lines" (or "3 lines selected" where it has room), never cut short, then the buttons with the mode and the send button at their end`, r2);
  await picture('ns2-claude-side-selection-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${SIDE} pixels wide, with a Claude Code page and narrow-side.txt in the editor, lines 3 to 5 selected. Under the message box's field: on one line the model's name, the round context ring and a pill "3 lines" with its lines icon and a × (the words whole, no ellipsis); on the line under it +, /, the information, Focus view and sound buttons, and the mode (its words maybe cut short) and the send button at the right end. No third line.` });

  // NS3. The same in the light theme.
  await theme('Default Light Modern');
  await until(() => f.evaluate(() => document.body.classList.contains('vscode-light')), 15000);
  const r3 = (await row((r) => twoLines(r, true))) || await f.evaluate(rowNow);
  check(twoLines(r3, true), 'and so in the light theme', r3);
  await picture('ns3-claude-side-selection-light', { features: ['narrow side bar message box'],
    expect: `As the dark picture with lines selected, in the light theme: the model's name, the ring and the pill "3 lines" on one line, the buttons with the mode and the send button under them, two lines in all.` });
  await unselect();
  const r4 = (await row((r) => twoLines(r, false) && !r.pill)) || await f.evaluate(rowNow);
  check(twoLines(r4, false) && !r4.pill, 'with nothing selected in the light theme, two lines', r4);
  await picture('ns4-claude-side-light', { features: ['narrow side bar message box'],
    expect: `As the dark picture with nothing selected, in the light theme: the model's name, the / button and the ring on one line, the buttons with the mode and the send button under them, two lines in all, no cache minutes.` });
  await theme('Default Dark Modern');
  await until(() => f.evaluate(() => document.body.classList.contains('vscode-dark')), 15000);

  // NS5. Narrower still.
  const narrower = await widthTo(NARROWER);
  await select();
  const r5 = (await row((r) => twoLines(r, true))) || await f.evaluate(rowNow);
  check(Math.abs(narrower - NARROWER) <= 1 && twoLines(r5, true), `${NARROWER} pixels wide with the lines selected, still two lines, the send button at the end of the second`, { narrower, r5 });
  await picture('ns5-claude-narrower-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${NARROWER} pixels wide, with the Claude Code page and lines 3 to 5 of narrow-side.txt selected. The message box has two lines under its field: the model's name (maybe cut short), the / button that went up beside it and the pill "3 lines" with its ×, whole; the context ring is left out at this width; under them the rest of the buttons with the mode (maybe only its icon or a letter of it) and the send button at the right end. Nothing on a third line.` });
  await widthTo(SIDE);

  // NS6. An OpenCode page, with the lines selected.
  await setEngine('opencode');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
  f = await inView('#input', 30000, 'OpenCode');
  if (check(!!f, 'an OpenCode conversation in the side bar')) {
    await select();
    const r6 = (await row((r) => twoLines(r, true))) || await f.evaluate(rowNow);
    check(twoLines(r6, true), `an OpenCode page ${SIDE} pixels wide with 3 lines selected has the same two lines`, r6);
    await picture('ns6-opencode-side-selection-dark', { features: ['narrow side bar message box'],
      expect: `The secondary side bar, ${SIDE} pixels wide, with an OpenCode page and lines 3 to 5 of narrow-side.txt selected. Under the message box's field: the model's name (maybe cut short), the / button, the ring and the pill "3 lines" with a × on one line, the pill never cut short with an ellipsis; under them the other buttons and the mode (maybe cut short) and the send button at the right end. Two lines in all.` });
    /* A turn, so that the history list has a row for the words below to match none of. */
    await unselect();
    await f.fill('#input', 'Reply with only the word narrow.');
    await f.press('#input', 'Enter');
    check(!!await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && document.body.innerText.includes('narrow')) || null), 30000), 'a turn runs on that page');
  }

  // NS7. The history list over the side bar's page, with words that match none of its rows.
  await unselect();
  await call('return vscode.commands.executeCommand("agentTower.chat.showHistory");').catch(() => {});
  const hf = await inView('.hl-root:not([hidden])', 10000);
  if (check(!!hf, 'Session History opens the history list over the side bar')) {
    const rows = () => hf.evaluate(() => document.querySelectorAll('.hl-list .sl-row').length);
    await until(async () => ((await rows()) > 0) || null, 10000);
    const before7 = await hf.evaluate(() => ({ placeholder: document.querySelector('.hl-input').placeholder, head: document.querySelector('.hl-head').innerText.trim(),
      rows: document.querySelectorAll('.hl-list .sl-row').length }));
    await picture('ns7-history-open', { features: ['history list words'],
      expect: 'The secondary side bar with the history list open over its top: an empty search field with the placeholder "Search sessions…", under it at the right only a dim count such as "0 in progress" and no heading, and under that the rows of the conversations, among them "Reply with only the word narrow."' });
    await hf.fill('.hl-input', 'zzqx');
    const none = await until(() => hf.evaluate(() => { const e = document.querySelector('.hl-empty'); return e && !e.hidden && e.textContent !== 'Loading sessions…' ? e.textContent : null; }), 5000);
    check(before7.placeholder === 'Search sessions…' && /^\d+ in progress/.test(before7.head) && !/conversations/i.test(before7.head) && before7.rows > 0 && none === 'No sessions found',
      'its field says Search sessions…, no heading is over the rows, and words that match none say No sessions found, as the Claude Code panel\'s session history', { before7, none });
    await picture('ns7-history-none-found', { features: ['history list words'],
      expect: 'The secondary side bar with the history list open over its top: a search field holding "zzqx", under it at the right only a dim count such as "0 in progress" and no heading, and under that, centred and dim, "No sessions found". No rows.' });
    await call('return vscode.commands.executeCommand("agentTower.chat.hideHistory");').catch(() => {});
  }
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
}

module.exports = { run };
