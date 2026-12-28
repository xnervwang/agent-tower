// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* ── the Global Conversations tab ── */
module.exports = {
  order: 988,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* Seven conversations of the stand-in agent in this window's folder: a supervisor leading two, one at a permission
       prompt, one idle whose status was written before it ran again, one with no status and a row doing, one not running,
       and one only the background process runs with a reply not read. Another window, on another project, reports two. */
    const at = Date.now();
    const K = (id) => `codex:${id}`;
    const T = { sup: 'Release supervisor', fix: 'Fix the parser', perm: 'Deploy preview', old: 'Tidy the docs', plan: 'Plan the importer', notes: 'Release notes',
      unread: 'Nightly import', ask: 'Pick a branch', run: 'Speed up reports' };
    const status = (doing, ms) => ({ status: { doing, progress: '', next: '' }, statusAt: iso(ms) });
    writePlan('gc-sup', { nodes: [{ title: 'Watch the release', state: 'doing', opened: iso(at - HOUR), since: iso(at - HOUR) }], brief: status('Watching the 2.0 release', at - 60e3) });
    writePlan('gc-fix', { nodes: [{ title: 'Lexer', state: 'doing', opened: iso(at - HOUR), since: iso(at - HOUR) }], brief: status('Writing the lexer tests', at - 30e3) });
    writePlan('gc-old', { nodes: [{ title: 'Docs', state: 'doing', opened: iso(at - HOUR), since: iso(at - HOUR) }], brief: status('Moving the FAQ into the handbook', at - 30 * 60e3) });
    writePlan('gc-plan', { nodes: [{ title: 'Read the importer', state: 'doing', opened: iso(at - HOUR), since: iso(at - HOUR) }] });
    const manages = [K('gc-fix'), K('gc-perm')];
    const stewardsFile = path.join(profile.shared, 'supervisors', 'stewards.json');
    fs.mkdirSync(path.dirname(stewardsFile), { recursive: true });
    fs.writeFileSync(stewardsFile, JSON.stringify({ version: 5, rev: 1,
      stewards: { [K('gc-sup')]: { manages, names: {}, at, title: T.sup, since: Object.fromEntries(manages.map((k) => [k, at - HOUR])) } },
      leads: Object.fromEntries(manages.map((k) => [k, { lead: K('gc-sup'), term: 1, at: at - HOUR, why: 'first' }])) }, null, 2));
    await conversations([conv('gc-sup', T.sup, 'working', 'working', false, { steward: true }), conv('gc-fix', T.fix, 'working', 'working'),
      conv('gc-perm', T.perm, 'prompt', 'waiting', false, { waitingFor: { kind: 'permission', tool: 'Bash', input: 'npm run deploy' } }),
      conv('gc-old', T.old, 'idle', 'stopped', false, { lastActiveAt: at }), conv('gc-plan', T.plan, 'idle', 'stopped', false, { lastActiveAt: at - 60e3 }),
      conv('gc-notes', T.notes, 'idle', 'stopped', false, { running: false, lastActiveAt: at - HOUR }),
      conv('gc-unread', T.unread, 'unread', 'stopped', true, { lastActiveAt: at - 120e3 })]);
    const away = path.join(profile.shared, 'attention', `${Date.now().toString(36)}-0c0c0c0c.json`);
    const otherProject = () => {
      fs.mkdirSync(path.dirname(away), { recursive: true });
      fs.writeFileSync(away, JSON.stringify({ format: 1, at: Date.now(), front: [], settled: [], project: 'proj-b', needs: [], quiet: [],
        items: [{ sourceId: 'codex', sessionId: 'ob-ask', title: T.ask, cwd: '/work/proj-b', state: 'prompt', activity: 'waiting', unseen: false, here: true,
          lastActiveAt: Date.now() - 60e3, waitingFor: { kind: 'planQuestion', text: 'Which branch do we release from?' } },
        { sourceId: 'codex', sessionId: 'ob-run', title: T.run, cwd: '/work/proj-b', state: 'working', activity: 'working', unseen: false, here: true, lastActiveAt: Date.now() }] }));
    };
    otherProject();
    await setting('agentTower.webviewRequestLimit', 'leave');
    await exec('workbench.action.closeAllEditors');
    await exec('workbench.action.closePanel');
    for (const id of ['gc-sup', 'gc-fix', 'gc-perm', 'gc-old', 'gc-plan', 'gc-notes']) await openConv(id);
    const folderName = path.basename(await call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;'));
    await showSessions('agentTower.sessions');
    await sideBarWidth(300);

    const TAB = 'Global Conversations';
    const gcFrame = () => until(async () => {
      for (const f of page.frames()) {
        try { if (await f.evaluate(() => !!document.getElementById('views') && !!document.querySelector('#list .row'))) return f; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 20000, 300);
    /* What the page shows: its counts, the view and filter on, and each group with its rows as they read. */
    const gcState = (f) => f.evaluate(() => ({
      counts: document.getElementById('counts').textContent,
      view: (document.querySelector('#views .chip.on') || {}).textContent || '', filter: (document.querySelector('#filters .chip.on') || {}).textContent || '',
      groups: [...document.querySelectorAll('#list .group')].map((g) => ({ id: g.dataset.id, name: g.querySelector('.gname').textContent, note: g.querySelector('.gnote').textContent,
        top: Math.round(g.getBoundingClientRect().top), flash: g.classList.contains('flash'),
        rows: [...g.querySelectorAll('.row')].map((r) => ({ key: r.dataset.key, title: r.querySelector('.name').textContent, head: r.classList.contains('head'),
          selected: r.classList.contains('selected'), state: r.querySelector('.state').textContent, cls: [...r.classList].find((c) => c.startsWith('s-')) || '',
          tags: [...r.querySelectorAll('.title .tag')].map((x) => x.textContent), where: r.querySelector('.where').textContent,
          now: r.querySelector('.now').childNodes[0] ? r.querySelector('.now').childNodes[0].textContent : '', stale: r.querySelector('.now').classList.contains('stale'),
          note: (r.querySelector('.now .note') || {}).textContent || '', stateCut: (() => { const e = r.querySelector('.state'); return e.scrollWidth > e.clientWidth + 1; })(), stateLeft: Math.round(r.querySelector('.state').getBoundingClientRect().left),
          nowLeft: Math.round(r.querySelector('.now').getBoundingClientRect().left),
          icon: (() => { const i = r.querySelector('.icon'); return !i ? '' : i.src || `letter${i.classList.contains('off') ? ' off' : ''}`; })() })) })),
    }));
    const rowsOf = (s) => (s ? s.groups.flatMap((g) => g.rows) : []);
    const rowBy = (s, key) => rowsOf(s).find((r) => r.key === key) || null;

    /* The button in the session list's title bar opens the tab; asked again, the same tab comes to the front. */
    const button = page.locator('[id="workbench.parts.sidebar"] .composite.title .title-actions .action-label[aria-label^="Agent Tower: Show Global Conversations"]').first();
    await viaUi('agentTower.openGlobalConversations', () => button.click());
    check(!!(await frontIs(TAB)), 'the button in the session list\'s title bar opens the Global Conversations tab', await frontTab());
    await exec('agentTower.openGlobalConversations');
    await frontIs(TAB);
    check((await tabs()).filter((t) => t.label === TAB).length === 1, 'opened again, the same tab comes to the front: one in the window', await tabs());
    await exec('workbench.action.closeSidebar');
    let f = await gcFrame();
    check(!!f, 'and the tab lists the conversations', null);
    if (!f) return;
    const want = [K('gc-sup'), K('gc-fix'), K('gc-perm'), K('gc-old'), K('gc-plan'), K('gc-notes'), K('gc-unread'), K('ob-ask'), K('ob-run')];
    let s = await until(async () => { otherProject(); const x = await gcState(f); return want.every((k) => rowBy(x, k)) && x.view === 'By project' && rowBy(x, K('gc-fix')).now && x; }, 30000, 500)
      || await gcState(f);
    check(want.every((k) => rowBy(s, k)), 'every conversation a window shows or the background runs is listed, this window\'s and the other window\'s', rowsOf(s).map((r) => r.title));
    const pb0 = s.groups.find((g) => g.name === 'proj-b');
    check(s.groups[0].name === folderName && /this window/.test(s.groups[0].note) && !!pb0 && [K('ob-ask'), K('ob-run')].every((k) => pb0.rows.some((x) => x.key === k)),
      'By project: a group for this window\'s folder first, and one for the other window\'s project with its two conversations', s.groups.map((g) => [g.name, g.note]));
    const listedNow = rowsOf(s), needNow = listedNow.filter((x) => x.cls === 's-prompt' || x.cls === 's-needs').length;
    const cm = /^(\d+) windows · (\d+) conversations · (\d+) needs? you$/.exec(s.counts);
    check(!!cm && +cm[1] >= 2 && +cm[2] === listedNow.length && +cm[3] === needNow && needNow >= 2, 'the header counts the windows, the conversations listed and those that need you', [s.counts, listedNow.length, needNow]);
    check(!rowsOf(s).some((x) => x.stateCut), 'no state is cut in a wide tab', rowsOf(s).filter((x) => x.stateCut).map((x) => x.state));
    const r = (id) => rowBy(s, K(id)) || {};
    check([['gc-perm', 'at a permission prompt'], ['gc-fix', 'working'], ['gc-old', 'idle'], ['gc-notes', 'not running'], ['gc-unread', 'replied, not read'], ['ob-ask', 'needs you']]
      .every(([id, st]) => r(id).state === st), 'each row names its state in the Conversations view\'s words', want.map((k) => [rowBy(s, k) && rowBy(s, k).title, rowBy(s, k) && rowBy(s, k).state]));
    check(s.groups[0].rows[0].key === K('gc-perm'), 'in a group what needs the user comes first', s.groups[0].rows.map((x) => x.title));
    check(r('gc-perm').now === 'Approve: Bash npm run deploy' && r('ob-ask').now === 'Asks: Which branch do we release from?' && r('gc-fix').now === 'Writing the lexer tests',
      'what each does now: the call to approve, the question to answer, else the status its plan\'s brief says', [r('gc-perm').now, r('ob-ask').now, r('gc-fix').now]);
    check(r('gc-old').stale && /^written 30 min ago, ran since$/.test(r('gc-old').note) && r('gc-plan').now === 'No status written · doing: 1. Read the importer',
      'a status written before the conversation ran again is greyed and says so; with none written, its rows doing', [r('gc-old'), r('gc-plan').now]);
    check(r('gc-fix').tags.includes(`Supervisor: ${T.sup}`) && r('gc-sup').tags.includes('Supervisor · Leads 2') && !r('gc-plan').tags.length,
      'a conversation names its supervisor after its title, a supervisor how many it leads, one with neither nothing', [r('gc-fix').tags, r('gc-sup').tags, r('gc-plan').tags]);
    check(r('gc-fix').where === 'this window' && r('ob-run').where === 'window proj-b' && r('gc-unread').where === 'no window',
      'where each is: this window, the other window by its project, no window for one only the background runs', [r('gc-fix').where, r('ob-run').where, r('gc-unread').where]);
    check(!!r('gc-notes').icon && !!r('gc-old').icon && r('gc-notes').icon !== r('gc-old').icon, 'one whose program does not run draws its tab\'s frame icon, not the filled one', [r('gc-notes').icon.slice(0, 40), r('gc-old').icon.slice(0, 40)]);
    await look('global-conversations-project', { expect: `The Global Conversations tab in a dark theme. A header: Global Conversations, then 2 windows · 9 conversations · 2 need you, and on the right two segments By project (lit) and By supervisor, then chips All (lit), Needs you, Working, Hide idle. A group ${folderName} · this window · 7 conversations, then a group proj-b · 2 conversations. Each row: a small square letter icon (filled; a frame for Release notes, not running), the title, then a small tag (Supervisor: Release supervisor on Fix the parser and Deploy preview; Supervisor · Leads 2 on Release supervisor), the state in colour (at a permission prompt and needs you in red, working in blue, replied, not read in yellow, idle and not running in grey), where it is (this window, window proj-b, no window), what it does now (Approve: Bash npm run deploy and Asks: … in a warning colour; Moving the FAQ into the handbook greyed with written 30 min ago, ran since after it), and two small buttons Agent map and Dependencies at the right. No words overlap; long ones end with an ellipsis.` },
      page.locator('#workbench\\.parts\\.editor'));

    /* A click selects a row and opens nothing; a double click, or Enter on the selected row, opens it in its window. */
    const rowLoc = (key) => f.locator(`.row[data-key="${key}"]`).first();
    await rowLoc(K('gc-old')).click();
    await sleep(800);
    s = await gcState(f);
    check(rowBy(s, K('gc-old')).selected && (await frontTab() || {}).label === TAB, 'a click selects the row and leaves the tab in front', [rowBy(s, K('gc-old')).selected, await frontTab()]);
    await rowLoc(K('gc-old')).dblclick();
    check(!!(await frontIs(T.old)), 'a double click opens the conversation', await frontTab());
    await exec('agentTower.openGlobalConversations');
    await frontIs(TAB);
    f = await gcFrame();
    await rowLoc(K('gc-plan')).click();
    await page.keyboard.press('Enter');
    check(!!(await frontIs(T.plan)), 'Enter opens the selected row\'s conversation', await frontTab());
    await exec('agentTower.openGlobalConversations');
    await frontIs(TAB);
    f = await gcFrame();
    await f.locator(`.row[data-key="${K('gc-fix')}"] .tag.lead`).first().click();
    check(!!(await frontIs(T.sup)), 'the supervisor tag opens the supervisor\'s conversation', await frontTab());
    await exec('agentTower.openGlobalConversations');
    await frontIs(TAB);
    f = await gcFrame();
    await f.locator(`.row[data-key="${K('gc-fix')}"] .btn`).nth(1).click();
    check(!!(await frontIs('Conversation dependencies')), 'Dependencies opens the dependency graph', await frontTab());
    await exec('agentTower.openGlobalConversations');
    await frontIs(TAB);
    f = await gcFrame();

    /* By supervisor: the supervisor's own row heads its group, the conversations it leads under it, the rest last; a
       row's project tag goes back to By project at that project's group. */
    await f.locator('#views .chip[data-id="supervisor"]').click();
    s = await until(async () => { otherProject(); const x = await gcState(f); return x.view === 'By supervisor' && x.groups.length >= 2 && x; }, 10000, 300) || await gcState(f);
    const g0 = s.groups[0] || { rows: [] }, last = s.groups[s.groups.length - 1] || { rows: [] };
    check(g0.rows[0] && g0.rows[0].head && g0.rows[0].key === K('gc-sup') && g0.rows.slice(1).map((x) => x.key).sort().join() === [K('gc-fix'), K('gc-perm')].sort().join()
      && last.name === 'No lead supervisor' && last.rows.some((x) => x.key === K('ob-ask')),
    'By supervisor: the supervisor\'s row heads its group with the two it leads, the rest under No lead supervisor', s.groups.map((g) => [g.name, g.rows.map((x) => x.title)]));
    check(rowBy(s, K('ob-ask')).where === 'proj-b' && rowBy(s, K('gc-fix')).where === folderName, 'each row names its project there', [rowBy(s, K('ob-ask')).where, rowBy(s, K('gc-fix')).where]);
    check(g0.rows.every((x) => x.stateLeft === g0.rows[0].stateLeft && x.nowLeft === g0.rows[0].nowLeft), 'the rows a supervisor leads are indented by their title, every column in line with its own row\'s',
      g0.rows.map((x) => [x.title, x.stateLeft, x.nowLeft]));
    await look('global-conversations-supervisor', { expect: `The same tab with By supervisor lit. A group Release supervisor · 2 conversations headed by the supervisor's own row in bold (working, Watching the 2.0 release), with Fix the parser and Deploy preview under it, indented. Then No lead supervisor with the rest. Where the window was, each row has a small tag with its project (${folderName} or proj-b). No words overlap.` },
      page.locator('#workbench\\.parts\\.editor'));
    await f.locator(`.row[data-key="${K('ob-ask')}"] .tag.project`).first().click();
    s = await until(async () => { const x = await gcState(f); return x.view === 'By project' && x; }, 5000, 200) || await gcState(f);
    const pb = s.groups.find((g) => g.name === 'proj-b');
    check(s.view === 'By project' && !!pb && pb.flash, 'the project tag switches to By project at that project\'s group', [s.view, pb]);

    /* The filter holds in both views; the view chosen last is kept for the tab opened again. */
    await f.locator('#filters .chip[data-id="needs"]').click();
    s = await gcState(f);
    check(rowsOf(s).map((x) => x.key).sort().join() === [K('gc-perm'), K('ob-ask')].sort().join(), 'Needs you keeps those at a prompt or waiting for an answer', rowsOf(s).map((x) => x.title));
    await f.locator('#views .chip[data-id="supervisor"]').click();
    s = await gcState(f);
    check(rowsOf(s).filter((x) => !x.head).map((x) => x.key).sort().join() === [K('gc-perm'), K('ob-ask')].sort().join(), 'and in By supervisor too', rowsOf(s).map((x) => x.title));
    await f.locator('#filters .chip[data-id="all"]').click();
    await call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (t.label === arg) await vscode.window.tabGroups.close(t); return true;', TAB);
    await exec('agentTower.openGlobalConversations');
    await frontIs(TAB);
    f = await gcFrame();
    s = await until(async () => { const x = await gcState(f); return x.view && x; }, 10000, 300) || await gcState(f);
    check(s.view === 'By supervisor', 'closed and opened again, the tab shows the view chosen last', s.view);
    await f.locator('#views .chip[data-id="project"]').click();

    /* A light theme, and a narrow tab. */
    await theme(THEMES.light);
    await sleep(1200);
    await look('global-conversations-light', { expect: 'The By project view in a light theme: dark text on a light background, the states in their colours, the lit chips in the button colour with light text, the tags and buttons with thin borders. Nothing is hard to read.' },
      page.locator('#workbench\\.parts\\.editor'));
    await theme(THEMES.dark);
    await showSessions('agentTower.sessions');
    await sideBarWidth(1000);
    await sleep(1200);
    f = await gcFrame();
    const narrow = await gcState(f);
    check(!rowsOf(narrow).some((x) => x.stateCut), 'in a narrow tab no state is cut: below 520 pixels it keeps its dot, its words in its hover', rowsOf(narrow).filter((x) => x.stateCut).map((x) => x.state));
    await look('global-conversations-narrow', { expect: 'The tab beside a wide side bar, the editor narrow: each row keeps its icon, its title, its state (below 520 pixels its coloured dot alone) and what it does now; the column of where it is is left out, and below 520 pixels the buttons and tags too. No words overlap; long ones end with an ellipsis.' },
      page.locator('#workbench\\.parts\\.editor'));
    await sideBarWidth(300);
    await exec('workbench.action.closeAllEditors');
    try { fs.unlinkSync(away); } catch (_) { /* gone */ }
  })(); },
};
