// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's walkthrough, Get started with Agent Tower, for test/vscode/chat/run.js. Agent Tower: Open Walkthrough
 * opens it on its first step, Your AI coding partners, as the Claude Code panel's walkthrough opens on Your AI coding
 * partner: expanded and ticked at once, with no button, the picture of the New bar's agent menu beside it
 * (images/walkthrough/welcome.md) and under the picture a line on how to pick the agent. The three steps that follow
 * keep their buttons. Closed and opened again, the walkthrough still has its first step ticked. The chat tabs' group is
 * locked, so VS Code opens the walkthrough in a new group beside it, half the editor area, where it would leave out the
 * picture: Open Walkthrough maximizes that group, and VS Code puts the chat tabs' group back once it is the active group
 * again. The step starts from the window's layout with the secondary side bar closed, as a step before it may leave it
 * open: in the test's window, 1440 pixels wide, the editor area is narrower than the 950 pixels the picture needs with
 * both side bars open, which no group size changes. The secondary side bar is opened again at the end if it was open.
 */
const EDITOR = '#workbench\\.parts\\.editor';
const TITLES = ['Your AI coding partners', 'Start a conversation', 'Chat with the agent', 'Find your conversations'];
const UNDER_PICTURE = 'click the logo at the left end of the New bar to choose the agent for a new conversation';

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
  const picture = async () => {
    for (const f of page.frames()) {
      try {
        const m = await f.evaluate(() => {
          const img = document.querySelector('img[alt="Welcome to Agent Tower"]');
          const r = img ? img.getBoundingClientRect() : null;
          return img ? { loaded: img.complete && img.naturalWidth > 0, natural: [img.naturalWidth, img.naturalHeight], shown: Math.round(r.width), text: document.body.innerText } : null;
        });
        if (m) return m;
      } catch (_) { /* a frame going away */ }
    }
    return null;
  };
  /* The walkthrough's tab, which VS Code names Welcome. */
  const closeIt = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === "Welcome" && !(x.input instanceof vscode.TabInputCustom));
    await vscode.window.tabGroups.close(tabs); return tabs.length;`).catch(() => 0);

  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const auxOpen = await page.evaluate(() => { const a = document.getElementById('workbench.parts.auxiliarybar'); return !!a && !!a.offsetParent; }).catch(() => false);
  if (auxOpen) await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
  await open();
  await until(async () => ((await steps()).length ? true : null), 30000);
  /* The editor groups on the screen, their widths and which one holds the walkthrough; the test neither maximizes nor
     widens any. */
  const groups = () => page.evaluate(() => [...document.querySelectorAll('.part.editor .editor-group-container')].filter((e) => e.offsetParent)
    .map((e) => ({ width: Math.round(e.getBoundingClientRect().width), welcome: !!e.querySelector('.tab[aria-label^="Welcome"]') }))).catch(() => []);
  const shown = await until(async () => { const s = await steps(); return s.length === TITLES.length ? s : null; }, 30000) || await steps();
  check(shown.map((s) => s.title).join(' | ') === TITLES.join(' | '),
    'Open Walkthrough shows the four steps of Get started with Agent Tower, the first one introducing the agents', shown.map((s) => s.title));
  const first = shown[0] || {};
  check(first.expanded && first.ticked && !first.buttons.length && shown.slice(1).every((s) => !s.ticked && !s.expanded),
    'the first step, Your AI coding partners, opens expanded and ticked, with no button, and the others are not ticked', shown);
  const pic = await until(async () => { const m = await picture(); return m && m.loaded && m.shown > 300 ? m : null; }, 20000) || await picture();
  check(!!pic && pic.loaded && pic.natural[0] === 696 && pic.natural[1] === 446 && pic.shown > 300 && pic.text.includes(UNDER_PICTURE),
    'beside it the picture of the New bar\'s agent menu is drawn, with the line on choosing the agent under it', pic && { ...pic, text: pic.text.slice(0, 300) });
  const laid = await groups();
  const welcomeGroup = laid.find((g) => g.welcome);
  check(laid.length === 1 && !!welcomeGroup && welcomeGroup.width > 950,
    'opened beside the locked chat tabs\' group, the walkthrough\'s group is maximized, wider than the 950 pixels at which VS Code leaves out the picture', laid);
  await page.mouse.move(2, 450);
  await shot('walkthrough-01-first-step', { part: EDITOR, features: ['walkthrough', 'walkthrough first step'],
    expect: 'A Welcome tab across the whole editor area, the only tab shown, its group maximized (the tab bar\'s restore button at its right end is lit) so that no chat tab is on the screen, with the walkthrough "Get started with Agent Tower". On the left four steps: "Your AI coding partners" open, a ticked circle before it and under it the line "Agent Tower runs conversations with Claude Code, Codex and OpenCode in its own chat pages, where each agent can read and edit files and run terminal commands." and no button; under it the closed steps "Start a conversation", "Chat with the agent" and "Find your conversations", each with an empty circle. On the right a picture of a side bar: the New bar at the top and an open menu listing OpenCode, Claude Code with a tick and Codex, each with its logo, and "No conversations yet" below; under the picture a sentence saying to click the logo at the left end of the New bar to choose the agent. The walkthrough\'s description under its title may end in an ellipsis after three lines, as VS Code cuts every walkthrough\'s description there; nothing else cut off, no broken image.' });

  /* The second step still has its button, which starts a conversation (not clicked here). */
  await page.locator('.getting-started-step', { hasText: TITLES[1] }).first().click().catch(() => {});
  const second = await until(async () => { const s = (await steps())[1]; return s && s.expanded ? s : null; }, 10000) || (await steps())[1] || {};
  check(second.expanded && second.buttons.includes('Start a conversation'), 'the second step, Start a conversation, keeps its button', second);
  /* The chat tabs' group the active one again, as when the user goes back to a conversation: VS Code shows both groups. */
  await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;').catch(() => {});
  const back = await until(async () => { const g = await groups(); return g.length >= 2 && g.every((x) => x.width > 0) ? g : null; }, 10000) || await groups();
  check(back.length >= 2 && back.some((g) => g.welcome) && back.some((g) => !g.welcome),
    'going back to the chat tabs\' group shows it again beside the walkthrough, the maximized group put back by VS Code', back);

  /* Closed and opened again: the first step is still ticked. */
  const closed = await closeIt();
  await until(async () => ((await steps()).length ? null : true), 10000);
  await open();
  const again = await until(async () => { const s = await steps(); return s.length === TITLES.length ? s : null; }, 30000) || await steps();
  check(closed > 0 && !!again[0] && again[0].title === TITLES[0] && again[0].ticked, 'closed and opened again, the walkthrough still has its first step ticked', { closed, again });
  await closeIt();
  await sleep(500);
  if (auxOpen) await call('await vscode.commands.executeCommand("workbench.action.toggleAuxiliaryBar"); return true;').catch(() => {});
}

module.exports = { run };
