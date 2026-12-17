// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A plan request's plan in a tab of its own, as the Claude Code panel's new look opens it (chat/src/host/plan-preview.js):
 * beside the conversation without taking the focus, titled with the plan's heading, "Ready for review" over the plan,
 * and its text taking comments that the conversation's request card lists, numbered; the conversation shows the plan
 * only as one line naming it, which opens the tab again once it is closed, the comments still on it. No, keep planning
 * leaves the tab with its banner's room and no more comments, the next plan takes it over, and an accepted plan closes
 * it. Ctrl+F (Cmd+F on macOS) in the tab opens Find in plan, which counts and lights the matches and goes from one to the
 * next; a link to a file in the plan opens the file in the editor at its line on a plain click and with Ctrl (Cmd on a
 * Mac), and a drag over its words selects none of them. The fake backend makes no plan request,
 * so the step gives the conversation's page one (api.test.dispatchTo) as Claude Code's engine would, with no call before
 * it, so that the request keeps the plan's line itself.
 */
const LINKED = 'plan-link.txt';
const PLAN = `# Add CSV export\n\nStep one: read the exporter and note what it writes.\n\nStep two: write the rows, as [the notes](${LINKED}:3) say.\n`;
/* The next plan, taller than the 360px a plan card in the conversation holds a plan to (chat.css .plan-md): the tab
   shows it whole, the page scrolling down to its last paragraph (chat/media/plan-preview.css). */
const NEXT_STEPS = 24;
const NEXT_LAST = 'Last words of the plan: run the whole suite once more before the change is sent.';
const NEXT = ['# Second plan', '', 'One step at a time, each checked before the next.', '',
  ...Array.from({ length: NEXT_STEPS }, (_, i) => [`## Step ${i + 1}`, '', `Do part ${i + 1} of the work, then check it before going on.`, '']).flat(),
  NEXT_LAST, ''].join('\n');
/* VS Code's Find key, which the plan tab takes: Cmd+F on macOS, Ctrl+F elsewhere (chat/media/plan-preview.js). */
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';
const FIND_NAME = process.platform === 'darwin' ? 'Cmd+F' : 'Ctrl+F';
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
      try { if (await f.evaluate(() => !!document.querySelector('#log .permission .ask-plan-line .plan-link'))) return f; } catch (_) { /* detached */ }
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
  let f = await until(previewPage, 15000);
  const shown = f ? await f.evaluate(() => ({ banner: document.getElementById('banner').innerText.replace(/\s+/g, ' ').trim(),
    shown: !document.getElementById('banner').hidden, heading: (document.querySelector('#content h1') || {}).textContent || '' })) : null;
  check(!!shown && shown.shown && shown.banner === 'Ready for review Select text to add comments on the plan' && shown.heading === 'Add CSV export',
    'the tab says Ready for review over the plan, drawn as the chat page draws it', shown);
  const c = await chatPage();
  check(!!c, 'the conversation shows the plan request');
  if (!f || !c) return;
  const line = await c.evaluate(() => {
    const ask = document.querySelector('#log .permission:not(.settled)');
    const l = ask && ask.querySelector('.ask-plan-line');
    return l ? { text: l.innerText.replace(/\s+/g, ' ').trim(), plan: !!ask.querySelector('.plan-md, .ask-plan'), head: ask.querySelector('.perm-label').textContent } : null;
  });
  check(!!line && line.text === 'Claude’s plan Add CSV export' && !line.plan && line.head === 'Accept this plan?',
    'it shows the plan as one line naming it, "Claude’s plan" and its title, and not the plan itself', line);

  // P2. A comment added in the tab: numbered there, and in the card's list and plan.
  check(await select(f, '#content', 'read the exporter'), 'words of the plan are selected in the tab');
  const button = await until(() => f.evaluate(() => { const b = document.querySelector('.plan-note-btn'); return b && !b.hidden ? b.textContent : null; }), 5000);
  check(button === 'Add comment', 'an Add comment button shows by the selection', button);
  await f.click('.plan-note-btn');
  await f.fill('textarea.plan-note-input', 'Do it after step two');
  await f.click('.plan-note-add');
  const inTab = await until(async () => { const m = await marks(f, '#content'); return m.length === 1 ? m : null; }, 5000);
  check(!!inTab && inTab[0] === '①', 'the tab marks the comment ① after its words', await marks(f, '#content'));
  const onCard = await until(() => c.evaluate(() => {
    const list = document.querySelector('#log .plan-notes:not([hidden])');
    return list ? { title: list.querySelector('.plan-notes-title').textContent, quote: list.querySelector('.plan-note-quote').textContent,
      head: document.querySelector('#log .permission:not(.settled) .perm-label').textContent } : null;
  }), 5000);
  check(!!onCard && onCard.title === 'Comments (1)' && onCard.quote === '"read the exporter"' && onCard.head === 'Send 1 comment?',
    "the card lists the tab's comment and asks to send it", onCard);
  await shot('plan-preview-01-comment', { features: ['plan preview'], part: '#workbench\\.parts\\.editor',
    expect: 'Two editor groups. Left: the conversation, with a plan request card at the bottom: "Send 1 comment?", a line "Claude’s plan Add CSV export" with the title in the colour of a link, and "Comments (1)" listing ① with "read the exporter" and "Do it after step two"; no plan text on the left. Right: a tab titled "Add CSV export" with "Ready for review" and the hint "Select text to add comments on the plan" on one line at its top, only a thin line under them and no framed box, its heading "Add CSV export", "read the exporter" lit and marked ①.' });

  // P3. Removed on the card, gone from the tab.
  await c.click('#log .plan-note-remove');
  check(!!await until(async () => ((await marks(f, '#content')).length === 0 ? true : null), 5000), 'a comment removed on the card is gone from the tab');
  await select(f, '#content', 'write the rows');
  await until(() => f.evaluate(() => { const b = document.querySelector('.plan-note-btn'); return b && !b.hidden ? true : null; }), 5000);
  await f.click('.plan-note-btn');
  await f.fill('textarea.plan-note-input', 'Sorted by date');
  await f.press('textarea.plan-note-input', 'Enter');
  check(!!await until(async () => ((await marks(f, '#content')).join('') === '①' ? true : null), 5000), 'Enter adds a comment in the tab');

  // P3b. Find in plan: VS Code's Find key in the tab, the matches counted and lit, Enter and Shift+Enter, Esc.
  const findState = () => f.evaluate(() => {
    const bar = document.getElementById('find');
    const lit = (name) => (window.CSS.highlights.get(name) ? window.CSS.highlights.get(name).size : 0);
    return { open: !bar.hidden && getComputedStyle(bar).display !== 'none', focused: document.activeElement === bar.querySelector('input'),
      count: bar.querySelector('.find-count').textContent, found: lit('plan-found'), now: lit('plan-found-now'),
      selected: window.getSelection().toString(), arrows: [...bar.querySelectorAll('button')].slice(0, 2).map((b) => b.getAttribute('aria-disabled')) };
  });
  await f.evaluate(() => window.getSelection().removeAllRanges());
  await f.click('#content h1');
  await page.keyboard.press(FIND_KEY);
  const opened = await until(async () => { const s = await findState(); return s.open && s.focused ? s : null; }, 5000);
  check(!!opened && opened.count === '', `${FIND_NAME} in the tab opens Find in plan with its field focused and nothing counted yet`, opened || await findState());
  await page.keyboard.type('step');
  const two = await until(async () => { const s = await findState(); return s.count === '1 of 2' ? s : null; }, 5000);
  check(!!two && two.found === 2 && two.now === 1 && two.arrows.join() === 'false,false', 'typing "step" finds both steps whatever their case, lights them and the first one most', two || await findState());
  await shot('plan-preview-03-find', { features: ['plan preview'], part: '#workbench\\.parts\\.editor',
    expect: 'In the right group\'s "Add CSV export" tab a small rounded box floats at the top right over the plan: a magnifier, the field with "step", "1 of 2", an up arrow, a down arrow and a close cross. In the plan "Step" of "Step one" is lit in the button colour and "Step" of "Step two" in the softer find colour.' });
  await page.keyboard.press('Enter');
  check(!!await until(async () => ((await findState()).count === '2 of 2' ? true : null), 3000), 'Enter goes to the next match', await findState());
  await page.keyboard.press('Shift+Enter');
  check(!!await until(async () => ((await findState()).count === '1 of 2' ? true : null), 3000), 'Shift+Enter to the one before', await findState());
  await page.keyboard.press('Escape');
  const closed = await until(async () => { const s = await findState(); return !s.open ? s : null; }, 3000);
  check(!!closed && closed.found === 0 && closed.now === 0 && closed.selected === 'Step', 'Esc closes it, the matches no longer lit and the current one selected', closed || await findState());
  await page.keyboard.press(FIND_KEY);
  await until(async () => ((await findState()).open ? true : null), 3000);
  await page.keyboard.type('nothing like this');
  check(!!await until(async () => { const s = await findState(); return s.count === 'No results' && s.arrows.join() === 'true,true' ? true : null; }, 3000), 'words that are not in the plan: No results, the arrows dimmed', await findState());
  await f.click('#find button[title="Close"]');
  check(!!await until(async () => (!(await findState()).open ? true : null), 3000), 'Close closes it too');

  // P3c. A link to a file in the plan: a plain click opens the file in the editor, at its line, as Ctrl+click (Cmd+click
  // on a Mac) does, and a drag over its words selects none of them, as on the Claude Code panel's preview.
  const folder = await call('return vscode.workspace.workspaceFolders[0].uri.fsPath;');
  await call(`await vscode.workspace.fs.writeFile(vscode.Uri.file(arg), Buffer.from("one\\ntwo\\nthree\\nfour\\n")); return true;`, `${folder}/${LINKED}`);
  const linked = `#content a[data-href="${LINKED}:3"]`;
  /* Closes the tab of the linked file, where one is open, and keeps the plan's tab. */
  const closeLinked = () => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input && x.input.uri && x.input.uri.path.endsWith(arg)); if (t.length) await vscode.window.tabGroups.close(t); return t.length;', `/${LINKED}`).catch(() => 0);
  /* The editor can be in front a moment before the cursor is put on the line: the line is read until it is there. */
  const cursor = () => call('const e = vscode.window.activeTextEditor; return e && e.document.uri.path.endsWith(arg) ? { line: e.selection.active.line, text: e.document.lineAt(e.selection.active.line).text } : null;', `/${LINKED}`);
  const atLine = async () => (await until(async () => { const c = await cursor(); return c && c.line === 2 ? c : null; }, 10000)) || await cursor();
  await f.evaluate(() => window.getSelection().removeAllRanges());
  await f.click(linked);
  const plain = await atLine();
  check(!!plain && plain.line === 2 && plain.text === 'three', `a plain click on the link to ${LINKED}:3 opens it in the editor at line 3`, plain);
  await closeLinked();
  await sleep(800);
  f = (await until(previewPage, 10000)) || f;
  const box = await (await f.$(linked)).boundingBox();
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const dragState = () => f.evaluate(() => {
    const b = document.querySelector('.plan-note-btn');
    return { sel: window.getSelection().toString(), button: b ? b.textContent : null, shown: !!b && !b.hidden };
  });
  await sleep(800);
  const dragged = await dragState();
  check(!dragged.sel.trim() && !dragged.shown, "a drag over the link's words selects none of them and brings no Add comment", { ...dragged, box });
  /* Pressed and let go on the link, the drag is a click too, which can open the file. */
  if (await closeLinked()) await sleep(800);
  f = (await until(previewPage, 10000)) || f;
  await f.evaluate(() => window.getSelection().removeAllRanges());
  await f.click('#content h1');
  await sleep(300);
  await f.click(linked, { modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
  const at = await atLine();
  check(!!at && at.line === 2 && at.text === 'three', `Ctrl+click on the link to ${LINKED}:3 opens it in the editor at line 3`, at);
  /* By its document rather than the active editor, which need not be the file the link opened. */
  await closeLinked();
  await sleep(800);

  // P3d. The tab closed, the plan's line pressed: the tab again, with the focus, the comment still on it.
  await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType)); await vscode.window.tabGroups.close(t); return true;');
  check(!!await until(async () => ((await previewTabs()).length === 0 ? true : null), 5000), 'the tab closes', await previewTabs());
  await c.click('#log .ask-plan-line .plan-link');
  const back = await until(async () => { const l = await previewTabs(); return l && l.length === 1 ? l : null; }, 10000);
  f = back ? await until(previewPage, 10000) : null;
  const backState = f ? await until(async () => { const m = await marks(f, '#content'); return m.length === 1 ? { marks: m, active: await call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x ? x.label : "";') } : null; }, 5000) : null;
  check(!!back && back[0] === 'Add CSV export' && !!backState && backState.marks[0] === '①' && backState.active === 'Add CSV export',
    "pressing the plan's line opens the tab again, in front with the focus, the comment still marked ①", { back, backState });
  if (!f) return;
  await shot('plan-preview-04-reopened', { features: ['plan preview'], part: '#workbench\\.parts\\.editor',
    expect: 'Two editor groups again. Right: the "Add CSV export" tab, opened again and in front, with the "Ready for review" banner and "write the rows" lit and marked ①. Left: the plan request card still asking "Send 1 comment?" with its line "Claude’s plan Add CSV export".' });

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
    && /One step at a time/.test(document.getElementById('content').textContent) ? true : null)).catch(() => null), 5000);
  check(!!again, 'with its new plan and the banner back');
  // P5b. A plan taller than 360px is shown whole in the tab, as the Claude Code panel's preview shows it: nothing of it
  // cut off at its box's foot, and the page scrolls down to its last paragraph.
  const whole = await f.evaluate(({ last, steps }) => {
    const content = document.getElementById('content');
    const para = [...content.querySelectorAll('p')].find((p) => p.textContent.trim() === last) || null;
    const se = document.scrollingElement;
    se.scrollTop = se.scrollHeight;
    const r = para ? para.getBoundingClientRect() : null;
    const c = content.getBoundingClientRect();
    const hit = r ? document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2) : null;
    return { steps: content.querySelectorAll('h2').length === steps, maxHeight: getComputedStyle(content).maxHeight, height: c.height,
      clientHeight: content.clientHeight, scrollHeight: content.scrollHeight, view: innerHeight, scrollTop: se.scrollTop,
      para: r ? { top: r.top, bottom: r.bottom } : null, contentBottom: c.bottom, seen: !!hit && !!para && para.contains(hit) };
  }, { last: NEXT_LAST, steps: NEXT_STEPS }).catch((e) => ({ error: String(e) }));
  check(!whole.error && whole.steps && whole.height > 2 * 360 && whole.scrollHeight <= whole.clientHeight + 0.5,
    `a plan of ${NEXT_STEPS} steps, taller than 360px, is drawn whole in the tab, nothing of it cut off at its box's foot`, whole);
  check(!whole.error && whole.scrollTop > 0 && !!whole.para && whole.para.top >= -0.5 && whole.para.bottom <= whole.view + 0.5
    && whole.para.bottom <= whole.contentBottom + 0.5 && whole.seen, "scrolled to the end, the tab shows the plan's last paragraph inside the plan's box", whole);
  await shot('plan-preview-05-long', { features: ['plan preview'], part: '#workbench\\.parts\\.editor',
    expect: 'The right group\'s "Second plan" tab scrolled to its end: "Step 23" and "Step 24" with their lines, then the paragraph "Last words of the plan: run the whole suite once more before the change is sent." whole above the tab\'s foot. No line cut off half way and no Show more button.' });
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permissionSettled', requestId: 'plan-2', decision: 'allowOnce' } });
  check(!!await until(async () => ((await previewTabs()).length === 0 ? true : null), 10000), 'an accepted plan closes the tab', await previewTabs());
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnEnd', turnId: 'plan-preview', reason: 'endTurn', at: Date.now() } });
  await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id);
}

module.exports = { run };
