// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's walkthrough, Get started with Agent Tower, for test/vscode/chat/run.js. Agent Tower: Open Walkthrough
 * opens it on its first step, Your AI coding partners, as the Claude Code panel's walkthrough opens on Your AI coding
 * partner: expanded and ticked at once, with no button, the picture of the New bar's agent menu beside it
 * (images/walkthrough/welcome.md) and under the picture a line on how to pick the agent. The three steps that follow
 * keep their buttons and, as Claude Code's, each shows a picture of the window with Claude Code's words under it made
 * Agent Tower's (images/walkthrough/start.md, chat.md, conversations.md). Closed and opened again, the walkthrough
 * still has its first step ticked. The chat tabs' group is locked, so VS Code opens the walkthrough in a new group
 * beside it, as Claude Code's Open Walkthrough does, and Open Walkthrough leaves both groups as they are: the chat tab
 * stays on the screen beside the walkthrough. At half the editor area VS Code leaves out the step's picture (it needs
 * more than 950 pixels), so to read the pictures the test then maximizes the walkthrough's group itself, as a double
 * click on its tab does, and VS Code puts the chat tabs' group back once it is the active group again. The step starts
 * from the window's layout with the secondary side bar closed, as a step before it may leave it open: in the test's
 * window, 1440 pixels wide, the editor area is narrower than the 950 pixels the picture needs with both side bars
 * open, which no group size changes. If the secondary side bar was open, it is opened again at the end. Steps before
 * this one may close every chat tab and leave the chat tabs' group empty and still locked; when no chat tab is left,
 * the step first opens a new OpenCode conversation in a tab, so that the walkthrough is opened from a chat tab as a
 * user opens it, and closes that tab at the end.
 */
const EDITOR = '#workbench\\.parts\\.editor';
const TITLES = ['Your AI coding partners', 'Start a conversation', 'Chat with the agent', 'Find your conversations'];
const UNDER_PICTURE = 'click the logo at the left end of the New bar to choose the agent for a new conversation';
/* The steps after the first: the picture each shows (by its alt text), the words under it, and what its look shows. */
const LATER = [
  { title: TITLES[1], alt: 'Start a conversation', words: [],
    expect: 'The walkthrough "Get started with Agent Tower" with its second step, "Start a conversation", open on the left: its line "Click the Agent Tower button in the top right corner of the editor, or press Ctrl+Esc (Cmd+Esc on macOS, Alt+Y on Windows) in an editor, to start a conversation or go back to your last one." and a "Start a conversation" button. On the right a picture of an editor showing a Python file, report.py, whose tab bar ends in a few buttons; the first of them, a list icon, has a dashed blue ring, and a blue box under it hanging from a blue line says "Click here to open Agent Tower". No words under the picture; nothing cut off, no broken image.' },
  { title: TITLES[2], alt: 'Chat with the agent', words: ['Claude Code, Codex, Antigravity and OpenCode can help you:', 'Explain what code does', 'Run terminal commands'],
    expect: 'The walkthrough with its third step, "Chat with the agent", open on the left. On the right a picture of the foot of a chat page: the end of a reply, a Plan bar, and a message box holding "@expenses/report.py#17-26" and a question, with "10 lines selected" below it. Under the picture "Claude Code, Codex, Antigravity and OpenCode can help you:" and a list of five: Explain what code does, Fix bugs and errors, Write new features, Refactor existing code, Run terminal commands. No dialog over the picture; nothing cut off, no broken image.' },
  { title: TITLES[3], alt: 'Find your conversations', words: ['Your conversations are saved automatically', 'agentTower.chat.enableNewConversationShortcut'],
    expect: 'The walkthrough with its fourth step, "Find your conversations", open on the left with a "Show the Conversations sidebar" button. On the right a picture of the Conversations side bar: the New bar, and rows of conversations with the logos of Claude Code, OpenCode and Codex, two of them with a red dot. Under the picture "Your conversations are saved automatically, so you can pick up where you left off." and a line on enabling the Ctrl+N / Cmd+N shortcut in settings, naming agentTower.chat.enableNewConversationShortcut. Nothing cut off, no broken image.' },
];

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const open = () => call('await vscode.commands.executeCommand("agentTower.chat.openWalkthrough"); return true;');
  /* The walkthrough's steps on screen: title, whether expanded, whether ticked, and the buttons it shows. */
  const steps = () => page.evaluate(() => [...document.querySelectorAll('.getting-started-step')].filter((e) => e.offsetParent).map((e) => {
    const icon = e.querySelector('.codicon');
    return { title: (e.innerText || '').split('\n')[0].trim(), expanded: e.classList.contains('expanded'),
      ticked: !!icon && /getting-started-step-checked/.test(icon.className),
      buttons: [...e.querySelectorAll('.button-link, .monaco-button')].map((b) => (b.innerText || '').trim()).filter(Boolean) };
  })).catch(() => []);
  /* The picture beside the expanded step, drawn in a page of its own, and the words around it. */
  const picture = async (alt = 'Welcome to Agent Tower') => {
    for (const f of page.frames()) {
      try {
        const m = await f.evaluate((alt) => {
          const img = [...document.querySelectorAll('img')].find((e) => e.alt === alt);
          const r = img ? img.getBoundingClientRect() : null;
          return img ? { loaded: img.complete && img.naturalWidth > 0, natural: [img.naturalWidth, img.naturalHeight], shown: Math.round(r.width), text: document.body.innerText } : null;
        }, alt);
        if (m) return m;
      } catch (_) { /* a frame going away */ }
    }
    return null;
  };
  /* The walkthrough's tab, which VS Code names Welcome. */
  const closeIt = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === "Welcome" && !(x.input instanceof vscode.TabInputCustom));
    await vscode.window.tabGroups.close(tabs); return tabs.length;`).catch(() => 0);

  /* The session ids of the chat tabs in the window, read from their resources. */
  const chatTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
  let ownChat = '';
  if (!(await chatTabs()).length) {
    await call('await vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation"); return true;').catch(() => {});
    ownChat = await until(async () => { const ids = await chatTabs(); return ids.length ? ids[0] : null; }, 30000) || '';
    console.log(`  note  walkthrough: no chat tab was open; the step opened ${ownChat ? 'a new OpenCode conversation' : 'none, as New OpenCode Conversation gave no tab'}`);
  }
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const auxOpen = await page.evaluate(() => { const a = document.getElementById('workbench.parts.auxiliarybar'); return !!a && !!a.offsetParent; }).catch(() => false);
  if (auxOpen) await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
  await open();
  await until(async () => ((await steps()).length ? true : null), 30000);
  /* The editor groups on the screen, their widths and which one holds the walkthrough or a chat tab. */
  const groups = () => page.evaluate(() => [...document.querySelectorAll('.part.editor .editor-group-container')].filter((e) => e.offsetParent)
    .map((e) => ({ width: Math.round(e.getBoundingClientRect().width), welcome: !!e.querySelector('.tab[aria-label^="Welcome"]'),
      tabs: [...e.querySelectorAll('.tab')].map((t) => t.getAttribute('aria-label') || '') }))).catch(() => []);
  const shown = await until(async () => { const s = await steps(); return s.length === TITLES.length ? s : null; }, 30000) || await steps();
  /* Opened beside the chat tabs' locked group, as Claude Code's: two groups on the screen, neither maximized. */
  await sleep(1500);
  const beside = await groups();
  check(beside.length === 2 && beside.every((g) => g.width > 100) && beside.some((g) => g.welcome) && beside.some((g) => !g.welcome && g.tabs.length > 0),
    'opened beside the locked chat tabs\' group, the walkthrough is in a group of its own and the chat tabs\' group stays on the screen beside it, no group maximized', beside);
  await page.mouse.move(2, 450);
  await shot('walkthrough-00-beside', { part: EDITOR, features: ['walkthrough-room'],
    expect: 'The editor area split into two groups side by side, each with a visible width: on one side a chat tab (a conversation page of Agent Tower) still on the screen, on the other a Welcome tab with the walkthrough "Get started with Agent Tower" and its four steps, the first one, "Your AI coding partners", open. Neither group fills the whole editor area. A step\'s picture may be left out in the walkthrough\'s group, as VS Code leaves it out in a group this narrow.' });
  /* The test widens the walkthrough's group to read its pictures, as a double click on its tab does: a click on its tab
     makes it the active group, then Toggle Maximize Editor Group. VS Code puts the groups back when the chat tabs' group
     becomes active again, and the Welcome page may then show its overview, so before each picture is read or taken
     show(i) has the group maximized again, the walkthrough opened again in it when it is not on the screen, and its
     step i expanded. */
  const maximized = async () => { const g = await groups(); return g.length === 1 && g[0].welcome && g[0].width > 950 ? g : null; };
  /* Whether the walkthrough's steps are on the screen, not slid out of it behind the Welcome page's overview. */
  const onWalkthrough = () => page.evaluate(() => [...document.querySelectorAll('.getting-started-step')].some((e) => {
    const r = e.getBoundingClientRect();
    return !!e.offsetParent && r.width > 0 && r.left >= 0 && r.right <= window.innerWidth + 1;
  })).catch(() => false);
  /* The walkthrough's group made the active one by its column and maximized in the same call, so that nothing can
     make another group active between the two; what each try found is kept for a failed check. */
  const tries = [];
  const maximize = () => call(`const g = vscode.window.tabGroups.all.find((x) => x.tabs.some((t) => t.label === "Welcome" && !(t.input instanceof vscode.TabInputCustom)));
    if (!g) return { group: null };
    const ord = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth"][g.viewColumn - 1];
    if (ord) await vscode.commands.executeCommand("workbench.action.focus" + ord + "EditorGroup");
    const active = vscode.window.tabGroups.activeTabGroup.viewColumn;
    await vscode.commands.executeCommand("workbench.action.toggleMaximizeEditorGroup");
    return { group: g.viewColumn, active };`).catch((e) => ({ error: String(e && e.message || e) }));
  const show = async (i) => {
    for (let n = 0; n < 4; n++) {
      if (!(await maximized())) {
        const did = await maximize();
        const after = await until(maximized, 3000);
        if (tries.length < 12) tries.push({ step: i, did, after: after || await groups() });
      }
      if ((await maximized()) && !(await onWalkthrough())) {
        await open();
        await until(async () => ((await onWalkthrough()) ? true : null), 5000);
      }
      const at = (await steps())[i];
      if (at && !at.expanded) {
        await page.locator('.getting-started-step', { hasText: TITLES[i] }).first().click({ timeout: 5000 }).catch(() => {});
        await until(async () => { const x = (await steps())[i]; return x && x.expanded ? x : null; }, 5000);
      }
      if ((await maximized()) && (await onWalkthrough()) && ((await steps())[i] || {}).expanded) return true;
    }
    return false;
  };
  await show(0);
  check(shown.map((s) => s.title).join(' | ') === TITLES.join(' | '),
    'Open Walkthrough shows the four steps of Get started with Agent Tower, the first one introducing the agents', shown.map((s) => s.title));
  const first = shown[0] || {};
  check(first.expanded && first.ticked && !first.buttons.length && shown.slice(1).every((s) => !s.ticked && !s.expanded),
    'the first step, Your AI coding partners, opens expanded and ticked, with no button, and the others are not ticked', shown);
  const pic = await until(async () => { await show(0); const m = await picture(); return m && m.loaded && m.shown > 300 ? m : null; }, 20000) || await picture();
  check(!!pic && pic.loaded && pic.natural[0] === 696 && pic.natural[1] === 446 && pic.shown > 300 && pic.text.includes(UNDER_PICTURE),
    'beside it the picture of the New bar\'s agent menu is drawn, with the line on choosing the agent under it', { pic: pic && { ...pic, text: pic.text.slice(0, 300) }, tries });
  const laid = await groups();
  const welcomeGroup = laid.find((g) => g.welcome);
  check(laid.length === 1 && !!welcomeGroup && welcomeGroup.width > 950,
    'maximized by the test, the walkthrough\'s group is wider than the 950 pixels at which VS Code leaves out the picture', { laid, tries });
  await show(0);
  await page.mouse.move(2, 450);
  await shot('walkthrough-01-first-step', { part: EDITOR, features: ['walkthrough', 'walkthrough first step'],
    expect: 'A Welcome tab across the whole editor area, the only tab shown, its group maximized by the test (the tab bar\'s restore button at its right end is lit) so that no chat tab is on the screen, with the walkthrough "Get started with Agent Tower". On the left four steps: "Your AI coding partners" open, a ticked circle before it and under it the line "Agent Tower runs conversations with Claude Code, Codex and OpenCode in its own chat pages, where each agent can read and edit files and run terminal commands." and no button; under it the closed steps "Start a conversation", "Chat with the agent" and "Find your conversations", each with an empty circle. On the right a picture of a side bar: the New bar at the top and an open menu listing OpenCode, Claude Code with a tick and Codex, each with its logo, and "No conversations yet" below; under the picture a sentence saying to click the logo at the left end of the New bar to choose the agent. The walkthrough\'s description under its title may end in an ellipsis after three lines, as VS Code cuts every walkthrough\'s description there; nothing else cut off, no broken image.' });

  /* Each later step, opened: its picture of the window drawn, the words under it, and the second step's button, which
     starts a conversation (not clicked here). */
  const openLater = async (i) => {
    const later = LATER[i];
    await show(i + 1);
    const opened = await until(async () => { const s = (await steps())[i + 1]; return s && s.expanded ? s : null; }, 10000) || (await steps())[i + 1] || {};
    if (i === 0) check(opened.expanded && opened.buttons.includes('Start a conversation'), 'the second step, Start a conversation, keeps its button', opened);
    const m = await until(async () => { await show(i + 1); const x = await picture(later.alt); return x && x.loaded && x.shown > 300 ? x : null; }, 20000) || await picture(later.alt);
    check(opened.expanded && !!m && m.loaded && m.natural[0] >= 1000 && m.shown > 300 && later.words.every((w) => m.text.includes(w)),
      `${later.title}: beside it a picture of the window, ${later.alt}, is drawn${later.words.length ? ', with the words under it' : ''}`, m && { ...m, text: m.text.slice(0, 300) });
    await page.mouse.move(2, 450);
  };
  await openLater(0);
  await show(1);
  await page.mouse.move(2, 450);
  await shot('walkthrough-02-start', { part: EDITOR, features: ['walkthrough'], expect: LATER[0].expect });
  await openLater(1);
  await show(2);
  await page.mouse.move(2, 450);
  await shot('walkthrough-03-chat', { part: EDITOR, features: ['walkthrough'], expect: LATER[1].expect });
  await openLater(2);
  await show(3);
  await page.mouse.move(2, 450);
  await shot('walkthrough-04-conversations', { part: EDITOR, features: ['walkthrough'], expect: LATER[2].expect });
  /* The chat tabs' group the active one again, as when the user goes back to a conversation: VS Code shows both groups. */
  await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;').catch(() => {});
  const back = await until(async () => { const g = await groups(); return g.length >= 2 && g.every((x) => x.width > 0) ? g : null; }, 10000) || await groups();
  check(back.length >= 2 && back.some((g) => g.welcome) && back.some((g) => !g.welcome),
    'going back to the chat tabs\' group shows it again beside the walkthrough, the group the test maximized put back by VS Code', back);

  /* Closed and opened again: the first step is still ticked. */
  const closed = await closeIt();
  await until(async () => ((await steps()).length ? null : true), 10000);
  await open();
  const again = await until(async () => { const s = await steps(); return s.length === TITLES.length ? s : null; }, 30000) || await steps();
  check(closed > 0 && !!again[0] && again[0].title === TITLES[0] && again[0].ticked, 'closed and opened again, the walkthrough still has its first step ticked', { closed, again });
  await closeIt();
  await sleep(500);
  if (ownChat) {
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', ownChat).catch(() => {});
  }
  if (auxOpen) await call('await vscode.commands.executeCommand("workbench.action.toggleAuxiliaryBar"); return true;').catch(() => {});
}

module.exports = { run };
