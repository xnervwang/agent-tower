// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 800,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* The bar shows the agent picked in its menu or, before one is, the agent agentTower.chat.engine gives, and setting
       the engine to an agent also picks it (chat/index.js). At auto that is the first agent whose program is on this
       machine, which differs from one machine to another, so the step names the agent: Codex, which the agents' order
       does not put first, then Claude Code, with which the rest of the step goes on. */
    const barSays = () => sl.evaluate(() => document.querySelector('.sl-new-agent').getAttribute('aria-label'));
    await setting('agentTower.chat.engine', 'codex');
    const asCodex = await until(async () => { const l = await barSays(); return /starts? in Codex\b/.test(l || '') && l; }, 10000, 200) || await barSays();
    check(/starts? in Codex\b/.test(asCodex || ''), 'with agentTower.chat.engine set to codex, the New bar starts with Codex, though Claude Code comes before it in the agents\' order', asCodex);
    await setting('agentTower.chat.engine', 'claude');
    const first = await until(async () => { const l = await barSays(); return /starts? in Claude Code\b/.test(l || '') && l; }, 10000, 200) || await barSays();
    check(/starts? in Claude Code\b/.test(first || ''), 'set to claude, the New bar starts with Claude Code, though Codex registered earlier', first);
    /* A hover of VS Code's own, such as an editor tab's left up by a pick in the step before, goes away only when the
       pointer moves in the workbench; while it is up it can lie over the New bar. */
    for (const sel of ['.sl-new-agent', '.sl-new-half[data-where="tab"]', '.sl-new-half[data-where="sidebar"]', '.sl-new-temp']) {
      await unhover();
      await slAway();
      await sl.locator(sel).first().hover();
      const said = await until(() => sl.evaluate((s) => {
        const b = document.querySelector(s), box = document.querySelector('.sl-hover');
        return b && box && !box.classList.contains('sl-hidden') && box.textContent === b.getAttribute('aria-label') && { text: box.textContent, title: b.getAttribute('title') };
      }, sel), 5000, 200);
      check(!!said && !!said.text && said.title === null, `hovering the New bar's ${sel} shows its name in the list's own hover box, and it has no native tooltip`, said);
    }
    await slAway();
    const half = sl.locator('.sl-new-half.sl-primary');
    /* The page sometimes misses the first pointer move into the button, so the pointer is moved again, a pixel
       further each time, until the button itself reports :hover; then the colour is read after the next frame. */
    const isHovered = () => half.evaluate((e) => e.matches(':hover')).catch(() => false);
    const hovered = async () => {
      await slAway();
      const off = await pixelOf(half, 3, 3);
      let hover = false;
      for (let i = 0; i < 5 && !hover; i++) {
        await half.hover({ position: { x: 3 + i, y: 3 } });
        hover = !!await until(isHovered, 600, 100);
      }
      await half.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
      const on = await pixelOf(half, 3, 3);
      return { off, on, hover, contrast: off && on ? contrast(off, on) : 0 };
    };
    /* The button's hover box would cover the bar in the pictures. The page puts the box away when its window loses
       focus; the pointer stays on the button, so the button keeps its hover colour. */
    const tipAway = async () => {
      await sl.evaluate(() => window.dispatchEvent(new Event('blur')));
      await until(() => sl.evaluate(() => document.querySelector('.sl-hover').classList.contains('sl-hidden')), 3000, 100);
    };
    let h = await hovered();
    check(h.contrast >= 1.25, 'dark: New in tab plainly changes colour under the pointer', h);
    await tipAway();
    await look('sessions-new-hover-dark', { pointer: true, expect: 'The New bar in a dark theme with the pointer on New in tab: its blue is a shade darker than the button blue VS Code draws elsewhere; the white text on it is still easy to read.' },
      sl.locator('.sl-top'));
    /* The theme's button colour and button hover colour both set to one purple, not the default blue, so that the
       picture shows the customization took effect. */
    const hex = '#7b3fbf';
    await setting('workbench.colorCustomizations', { 'button.background': hex, 'button.hoverBackground': hex });
    await sleep(1000);
    h = await hovered();
    check(h.contrast >= 1.25, 'and also in a theme whose button hover colour is the button colour itself', Object.assign({ hoverBackground: hex }, h));
    await tipAway();
    await look('sessions-new-hover-same', { pointer: true, expect: 'The New bar in a dark theme with purple buttons that keep the same purple under the pointer. New in tab, with the pointer on it, is a dark purple, its text white and readable.' },
      sl.locator('.sl-top'));
    await setting('workbench.colorCustomizations', null);
    await slTheme(THEMES.light);
    h = await hovered();
    check(h.contrast >= 1.25, 'light: New in tab plainly changes colour under the pointer', h);
    await tipAway();
    await look('sessions-new-hover-light', { pointer: true, expect: 'The same in a light theme: New in tab, under the pointer, is a shade darker than the button blue VS Code draws elsewhere, and its white text is still readable.' },
      sl.locator('.sl-top'));
    await slTheme(THEMES.dark);
    await page.mouse.move(5, 5);
    await sl.locator('.sl-new-agent').click();
    const m = await slMenu();
    check(!!m && sameList(m, ['Claude Code', 'Codex', 'OpenCode']), 'the New bar\'s logo opens a list of the agents', m);
    const onTick = await sl.evaluate(() => { const f = document.activeElement; return f && f.classList.contains('sl-ctx-item') ? [f.textContent.trim(), !!f.querySelector('.sl-checked')] : null; });
    check(!!onTick && onTick[0] === 'Claude Code' && onTick[1], 'it opens with the ticked agent focused', onTick);
    await look('sessions-new-menu', { pointer: true, expect: 'Under the New bar\'s logo, a small menu listing Claude Code, Codex and OpenCode, each with its logo, with a tick in a column before Claude Code\'s logo only, as the agents filter marks its choices. The highlighted item is Claude Code.' }, sidebarBox());
    await slItem('Claude Code').click();
    await until(() => sl.evaluate(() => /Claude Code/.test(document.querySelector('.sl-new-agent').getAttribute('aria-label'))), 5000, 200);
    await sl.locator('.sl-new-half[data-where="sidebar"]').click();
    check(!!await until(async () => (await calls('claude-code')).some((c) => c[0] === 'create' && c[2].where === 'sidebar'), 8000, 300),
      'picking Claude Code, then New in sidebar, starts a Claude Code conversation in the sidebar');
    await sl.locator('.sl-new-agent').click();
    await slItem('Codex').click();
    await until(() => sl.evaluate(() => /Codex/.test(document.querySelector('.sl-new-agent').getAttribute('aria-label'))), 5000, 200);
    await sl.locator('.sl-new-half[data-where="tab"]').click();
    check(!!await frontIs('New conversation 1'), 'and Codex, then New in tab, a Codex conversation in a tab');
    await sleep(1500);
    const kept = await sl.evaluate(() => document.querySelector('.sl-new-agent').getAttribute('aria-label'));
    check(/Codex/.test(kept), 'after the Codex conversation starts, the New bar still shows Codex', kept);
    /* The view's title bar ends with New Session and New Group, as the Claude Code panel's Sessions view has them. */
    const titleButton = (name) => page.locator(`#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="${name}"]`).first();
    const icons = await until(async () => {
      const got = await Promise.all(['New Session', 'New Group'].map((n) => titleButton(n).getAttribute('class', { timeout: 1000 }).catch(() => '')));
      return got.every(Boolean) && got;
    }, 8000, 300);
    check(!!icons && /\bcodicon-add\b/.test(icons[0]) && /\bcodicon-new-folder\b/.test(icons[1]),
      'the title bar has New Session with the plus icon and New Group with the folder icon, named so when hovered', icons);
    await look('sessions-title-bar', { expect: 'The top of the Conversations sidebar: after the view\'s name, the search and filter icons, then a plus icon, a folder icon with a small plus and three small circles joined by lines, then the "..." icon; the New bar below.' },
      sidebarBox());
    const made = (await calls('codex')).filter((c) => c[0] === 'create').length;
    await viaUi('agentTower.newSession', () => titleButton('New Session').click({ timeout: 10000 }));
    check(!!await until(async () => (await calls('codex')).filter((c) => c[0] === 'create' && c[2].where === 'tab').length > made, 8000, 300),
      'New Session in the title bar starts a conversation in the agent and half of the New bar in the button colour, Codex in a tab');
    /* agentTower.sessions.newConversationAgents: an agent turned off is left out of the bar's menu; turning off the bar's
       own agent moves the bar to the next agent still on, and turning it on again brings it back; with every agent off,
       the bar keeps the agent it shows. agentTower.chat.engine is still claude here, so the next agent is Claude Code. */
    const menuNow = async () => {
      await page.mouse.move(5, 5);
      await sl.locator('.sl-new-agent').click();
      const got = await slMenu();
      await slClose();
      return got;
    };
    const barIs = (name) => until(async () => { const l = await barSays(); return new RegExp(`starts? in ${name}\\b`).test(l || '') && l; }, 10000, 200);
    const menuIs = (want) => until(async () => { const got = await menuNow(); return !!got && sameList(got, want) && got; }, 12000, 1000);
    await setting('agentTower.sessions.newConversationAgents', { opencode: false });
    const noOpenCode = await menuIs(['Claude Code', 'Codex']) || await menuNow();
    const stillCodex = await barSays();
    check(!!noOpenCode && sameList(noOpenCode, ['Claude Code', 'Codex']) && /starts? in Codex\b/.test(stillCodex || ''),
      'with OpenCode turned off in agentTower.sessions.newConversationAgents, the New bar\'s menu leaves it out, and the bar keeps Codex', { menu: noOpenCode, bar: stillCodex });
    await setting('agentTower.sessions.newConversationAgents', { opencode: false, codex: false });
    const moved = await barIs('Claude Code') || await barSays();
    const one = await menuIs(['Claude Code']) || await menuNow();
    check(/starts? in Claude Code\b/.test(moved || '') && sameList(one || [], ['Claude Code']),
      'turning off Codex too, the bar\'s agent, moves the bar to Claude Code, the agent still on, and the menu lists only it', { bar: moved, menu: one });
    await setting('agentTower.sessions.newConversationAgents', undefined);
    const back = await barIs('Codex') || await barSays();
    const every = await menuIs(['Claude Code', 'Codex', 'OpenCode']) || await menuNow();
    check(/starts? in Codex\b/.test(back || '') && sameList(every || [], ['Claude Code', 'Codex', 'OpenCode']),
      'with the setting removed, Codex, the agent picked, is back on the bar and every agent is in the menu again', { bar: back, menu: every });
    await setting('agentTower.sessions.newConversationAgents', { claude: false, codex: false, antigravity: false, opencode: false });
    const only = await menuIs(['Codex']) || await menuNow();
    const keptAll = await barSays();
    check(/starts? in Codex\b/.test(keptAll || '') && sameList(only || [], ['Codex']),
      'with every agent turned off, the bar keeps Codex, the agent it showed, and its menu lists only Codex', { bar: keptAll, menu: only });
    await setting('agentTower.sessions.newConversationAgents', undefined);
    await barIs('Codex');
    /* An agent whose program is not installed here, as its source says by giving the New bar's grey icon (docs/protocol.md
       rowIcons `missing`), is left out of the bar's menu whatever the setting says, and the bar moves off it. Opening the
       menu has the agents' programs looked for again; once the look finds Codex's, the menu, still open, lists it again
       and the bar is back on it. */
    await src('return src.configure({ notInstalled: true });');
    const gone = await barIs('Claude Code') || await barSays();
    const without = await menuIs(['Claude Code', 'OpenCode']) || await menuNow();
    check(/starts? in Claude Code\b/.test(gone || '') && sameList(without || [], ['Claude Code', 'OpenCode']),
      'with Codex\'s program not installed, the New bar\'s menu leaves Codex out though the setting leaves it on, and the bar moves to Claude Code', { bar: gone, menu: without });
    const looksBefore = await src('return src.state.looks;');
    await src('return src.configure({ foundOnLook: true });');
    await page.mouse.move(5, 5);
    await sl.locator('.sl-new-agent').click();
    const found = await until(async () => { const got = await slMenu(); return !!got && sameList(got, ['Claude Code', 'Codex', 'OpenCode']) && got; }, 10000, 200) || await slMenu();
    const looksAfter = await src('return src.state.looks;');
    await slClose();
    check(!!found && sameList(found, ['Claude Code', 'Codex', 'OpenCode']) && looksAfter > looksBefore,
      'opening the menu has the agents\' programs looked for again, and once the look finds Codex\'s the menu, still open, lists Codex again', { menu: found, looks: [looksBefore, looksAfter] });
    const home = await barIs('Codex') || await barSays();
    check(/starts? in Codex\b/.test(home || ''), 'and the bar is back on Codex, the agent picked', home);
    await src('return src.configure({ notInstalled: false, foundOnLook: false });');
    /* Back at auto, the agent picked in the bar stays. */
    await setting('agentTower.chat.engine', undefined);
  })(); },
};
