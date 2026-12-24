// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* ── the conversation dependency graph tab ── */
module.exports = {
  order: 985,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* Four conversations of the stand-in agent that wait on one another, a supervisor over two of them, and four more
       with rows under way that wait on nobody here. The supervisor and the CSV export are open in this window, the review
       in another. */
    const at = Date.now();
    const DGK = (id) => `codex:${id}`;
    const row = (title, state, more = {}) => Object.assign({ title, state, opened: iso(at - HOUR), since: iso(at - 20 * 60e3) }, more);
    const waitOn = (title, id, name) => row(title, 'waiting', { waitingOn: 'session', awaits: { session: DGK(id), title: name } });
    const askYou = (title, question) => row(title, 'waiting', { waitingOn: 'user', question, asked: iso(at - 10 * 60e3) });
    const T = { sup: 'Release supervisor', csv: 'Add CSV export', review: 'Review: currency rounding', flaky: 'Fix flaky date test' };
    const FOLDED = [['dg-f1', 'Docs site refresh'], ['dg-f2', 'Budget alerts'], ['dg-f3', 'Import from OFX'], ['dg-f4', 'Speed up reports']];
    writePlan('dg-sup', { nodes: [askYou('Release 0.4.0', 'Tag 0.4.0 today, or wait for the export review?'), askYou('Changelog wording', 'One line per fix?'),
      waitOn('CSV export lands', 'dg-csv', T.csv), row('Watch the importer fix', 'doing')] });
    writePlan('dg-csv', { nodes: [row('Write the CSV exporter', 'doing'), waitOn('Rounding sign-off', 'dg-review', T.review),
      waitOn('Negative refunds', 'dg-review', T.review), askYou('Column order', 'Date column first?'), row('Which importer branch', 'waiting', { waitingOn: 'session' })] });
    writePlan('dg-review', { nodes: [waitOn('Amounts written as strings', 'dg-csv', T.csv), row('Read the rounding tests', 'doing')] });
    writePlan('dg-flaky', { nodes: [row('Pin the clock in the date test', 'doing')] });
    for (const [id] of FOLDED) writePlan(id, { nodes: [row('Keep going', 'doing')] });
    const manages = [DGK('dg-csv'), DGK('dg-flaky')];
    const stewardsFile = path.join(profile.shared, 'supervisors', 'stewards.json');
    fs.mkdirSync(path.dirname(stewardsFile), { recursive: true });
    fs.writeFileSync(stewardsFile, JSON.stringify({ version: 5, rev: 1,
      stewards: { [DGK('dg-sup')]: { manages, names: {}, at, title: T.sup, since: Object.fromEntries(manages.map((k) => [k, at - HOUR])) } },
      leads: Object.fromEntries(manages.map((k) => [k, { lead: DGK('dg-sup'), term: 1, at: at - HOUR, why: 'first' }])) }, null, 2));
    const listed = [conv('dg-sup', T.sup, 'working', 'working'), conv('dg-csv', T.csv, 'working', 'working'),
      conv('dg-review', T.review, 'idle', 'stopped', false, { running: false }), conv('dg-flaky', T.flaky, 'idle', 'stopped', false, { running: false }),
      ...FOLDED.map(([id, title]) => conv(id, title, 'idle', 'stopped', false, { running: false, lastActiveAt: at - 2 * HOUR }))];
    await conversations(listed);
    otherWindow(['dg-review']);
    /* Run without the first steps, this window would still ask about the request limit, and the question would cover
       the graph: the setting says to leave it while these steps run, and a question already shown is answered. */
    await setting('agentTower.webviewRequestLimit', 'leave');
    if ((await toasts()).some((x) => x.text.includes(ASK_LIMIT))) await press(ASK_LIMIT, 'Leave it');
    await exec('workbench.action.closeAllEditors');
    /* The bottom panel an earlier step left open would take half the editor's height. */
    await exec('workbench.action.closePanel');
    await openConv('dg-sup');
    await openConv('dg-csv');
    await showSessions('agentTower.sessions');
    await sideBarWidth(300);

    /* The button in the session list's title bar opens the tab; asked again, it brings the same tab to the front. */
    const button = page.locator('[id="workbench.parts.sidebar"] .composite.title .title-actions .action-label[aria-label^="Agent Tower: Show Conversation Dependencies"]').first();
    await viaUi('agentTower.openDependencyGraph', () => button.click());
    const front = await frontIs(DG_TAB);
    check(!!front, 'the button in the session list\'s title bar opens the Conversation dependencies tab', await frontTab());
    let f = await dgFrame();
    check(!!f, 'and the tab draws the graph', null);
    if (!f) return;
    await openConv('dg-flaky');
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    const graphTabs = (await tabs()).filter((t) => t.label === DG_TAB);
    check(graphTabs.length === 1, 'opened again, the same tab comes to the front: one graph tab in the window', await tabs());
    /* The side bar is folded away while the graph is looked at, so the graph has the window's width. */
    await exec('workbench.action.closeSidebar');
    /* The flaky test's tab is closed again so that the centre is the two conversations above. */
    await call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (t.label === arg) await vscode.window.tabGroups.close(t); return true;', T.flaky);
    f = await dgFrame();
    const drawn = await until(async () => { const s = await dgState(f); return [DGK('dg-sup'), DGK('dg-csv'), DGK('dg-review')].every((k) => s.cards[k]) && s.cards.others
      && (s.cards[DGK('dg-flaky')] || {}).place === 'none' && s; }, 20000, 400);
    check(!!drawn, 'the window\'s two conversations are drawn with the review they wait on, the conversation the supervisor leads, its tab closed, as not open, and the rest folded into one box',
      drawn && Object.values(drawn.cards).map((c) => [c.title, c.place]));
    if (!drawn) return;
    check(dgClean(drawn), 'no two cards overlap, no words run out of their card, no line passes under a card, no count sits on a card, and the legend fits its bar', dgProblems(drawn));
    const filled = (x) => !!x.fill && x.fill.inView && (x.fill.w >= 0.6 || x.fill.h >= 0.6 || x.k >= 1.59);
    check(filled(drawn), 'the graph is fitted to the view: every card in it, filling most of its width or height, or zoomed as far as Fit goes', [drawn.fill, drawn.k]);
    check((drawn.edges['gc-mutual'] || 0) === 2 && (drawn.edges['gc-wait'] || 0) >= 1, 'the two conversations that wait on each other are joined by a pair of red lines, the supervisor by a line to what it waits on', drawn.edges);
    check((drawn.edges['gc-manage'] || 0) >= 1, 'with Supervisor links on, the supervisor\'s line to a conversation it leads is drawn', drawn.edges);
    /* Conversations whose changes overlap now (test/vscode/lib/overlap-marks-file.js, as src/supervisors/overlap-marks.js
       reads it): the CSV export with the review on another branch and with the flaky test in its working tree. */
    const marksFile = require(path.join(__dirname, 'lib', 'overlap-marks-file.js'));
    const writeMarks = () => marksFile.write(profile.shared, [
      { kind: 'branch', a: DGK('dg-csv'), b: DGK('dg-review'), files: ['src/export/csv.js', 'src/money/round.js'],
        trees: { [DGK('dg-csv')]: { root: '/work/ledger', branch: 'csv-export' }, [DGK('dg-review')]: { root: '/work/ledger-review', branch: 'rounding' } } },
      { kind: 'tree', a: DGK('dg-csv'), b: DGK('dg-flaky'), touched: { [DGK('dg-csv')]: ['src/export/csv.js', 'test/date.test.js'], [DGK('dg-flaky')]: ['test/date.test.js'] },
        trees: { [DGK('dg-csv')]: { root: '/work/ledger', branch: 'csv-export' }, [DGK('dg-flaky')]: { root: '/work/ledger', branch: 'csv-export' } } },
    ], { [DGK('dg-csv')]: 'Add CSV export', [DGK('dg-review')]: 'Review: currency rounding', [DGK('dg-flaky')]: 'Fix flaky date test' });
    const ovFile = writeMarks();
    /* Each card whose conversation overlaps others gets, last at its bottom right, a badge of two sheets and how many,
       in the plain grey of the ?: badge, not the yellow of waits on you; its own hover names them. */
    const badgesOf = () => f.evaluate((keys) => Object.fromEntries(keys.map((k) => {
      const card = document.querySelector(`#graph .gc-card[data-key="${k}"]`), g = card && card.querySelector('.gc-badge-g-overlap');
      if (!g) return [k, null];
      const rect = g.querySelector('rect'), r = rect.getBoundingClientRect(), c = card.querySelector('.gc-frame').getBoundingClientRect();
      const all = [...card.querySelectorAll('rect.gc-badge')].map((x) => x.getBoundingClientRect().right);
      const fillOf = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).fill : ''; };
      return [k, { text: g.querySelector('text').textContent, icon: !!g.querySelector('path.gc-badge-icon'), last: Math.max(...all) === r.right,
        corner: [+card.querySelector('.gc-frame').getAttribute('width') - (+rect.getAttribute('x') + +rect.getAttribute('width')),
          +card.querySelector('.gc-frame').getAttribute('height') - (+rect.getAttribute('y') + +rect.getAttribute('height'))], fill: getComputedStyle(rect).fill, you: fillOf('rect.gc-badge-you'), plain: fillOf('rect.gc-badge-unknown'),
        tip: g.getAttribute('title') || (g.querySelector('title') || {}).textContent || '' }];
    })), [DGK('dg-csv'), DGK('dg-review'), DGK('dg-flaky'), DGK('dg-sup')]);
    const marked = await until(async () => { const b = await badgesOf(); return b[DGK('dg-csv')] && b[DGK('dg-review')] && b[DGK('dg-flaky')] && b; }, 20000, 400);
    const csvBadge = (marked || {})[DGK('dg-csv')] || {};
    check(!!marked && csvBadge.text === '2' && marked[DGK('dg-review')].text === '1' && marked[DGK('dg-flaky')].text === '1' && !marked[DGK('dg-sup')]
      && csvBadge.icon && csvBadge.last && Array.isArray(csvBadge.corner) && csvBadge.corner[0] >= 0 && csvBadge.corner[0] <= 8.5 && csvBadge.corner[1] >= 0 && csvBadge.corner[1] <= 4.5 && csvBadge.fill === csvBadge.plain && csvBadge.fill !== csvBadge.you,
    'a card whose conversation\'s changes overlap others has, last at its bottom right, two sheets and how many conversations, in the plain badge colour, not the yellow of waits on you; one that overlaps none has none', marked);
    check(/^Its changes overlap with 2 other conversations\n\nFix flaky date test\nSame working tree, \/work\/ledger: .*\nBoth changed:\n  test\/date\.test\.js\n\nReview: currency rounding\nBranch rounding in \/work\/ledger-review: these files meet when the two branches are merged\nBoth changed:\n  src\/export\/csv\.js\n  src\/money\/round\.js$/.test(csvBadge.tip || ''),
      'its hover says what the count counts, then each conversation, its working tree or branch and the files', csvBadge.tip);
    check(dgClean(await dgState(f)), 'with the badges the cards still hold all their words, and nothing overlaps', dgProblems(await dgState(f)));
    await look('dep-graph-dark', { expect: 'The Conversation dependencies tab in a dark theme. Small cards with a thin border: Release supervisor with a small crown and a yellow badge waits on you 2, Add CSV export with a yellow badge waits on you 1, a ?: 1 badge and, last at its bottom right, a grey badge of two small stacked sheets and 2, Review: currency rounding with a grey border, its window\'s name and the same grey badge with 1, Fix flaky date test with it too, and a dashed box saying 4 more or more. The sheets badges are grey like the ?: badge, not yellow or red. Thin lines with small arrows between them: two parallel red lines between Add CSV export and the review, a grey line with a count from the supervisor to Add CSV export, a thin dashed line from the supervisor to what it leads. No line runs under a card, no two cards overlap, no words are cut off at a card\'s edge. A legend along the bottom names each kind of box and line drawn.' },
      page.locator('#workbench\\.parts\\.editor'));

    /* Fit, after the graph was panned away. */
    const stageBox = await f.locator('#stage').boundingBox();
    await page.mouse.move(stageBox.x + 12, stageBox.y + stageBox.height - 12);
    await page.mouse.down();
    await page.mouse.move(stageBox.x + 260, stageBox.y + stageBox.height - 200, { steps: 6 });
    await page.mouse.up();
    const panned = await dgState(f);
    const supAt = (s) => s.cards[DGK('dg-sup')].box;
    check(Math.abs(supAt(panned).x - supAt(drawn).x) > 100, 'a drag on the background moves the whole graph', [supAt(drawn), supAt(panned)]);
    await f.locator('#fit').click();
    await sleep(300);
    const fitted = await dgState(f);
    check(filled(fitted), 'Fit brings every card back into the view, filling most of it or zoomed as far as it goes', [fitted.fill, fitted.k]);

    /* Show all draws the folded conversations; Supervisor links off takes the supervisor's lines away. */
    await f.locator('#all').click();
    const every = await until(async () => { const s = await dgState(f); return s.all && FOLDED.every(([id]) => s.cards[DGK(id)]) && !s.cards.others && s; }, 10000, 300);
    check(!!every, 'Show all draws each folded conversation as a card of its own, and no folded box', every && Object.values(every.cards).map((c) => c.title));
    check(dgClean(every), 'and still no overlap, no words cut out of a card, no line under a card', dgProblems(every));
    check(!!every && every.fill.inView, 'every card is in the view', every && every.fill);
    await look('dep-graph-all', { expect: 'The same tab with Show all ticked: the conversations that were folded, as many as the dashed box counted (the window lists those of earlier steps too), are cards of their own, in a grid of columns on the right of the others, none overlapping another, no line running under a card, the whole graph in the view with its cards near their size in the previous picture, their words as readable.' },
      page.locator('#workbench\\.parts\\.editor'));
    await f.locator('#all').click();
    await until(async () => { const s = await dgState(f); return !s.all && s.cards.others; }, 10000, 300);
    await f.locator('#manage').click();
    const noManage = await until(async () => { const s = await dgState(f); return !s.manage && !(s.edges['gc-manage'] || s.edges['gc-observe']) && s; }, 10000, 300);
    check(!!noManage, 'with Supervisor links off, no supervisor\'s line is drawn; the waits stay', noManage && noManage.edges);
    await f.locator('#manage').click();
    await until(async () => { const s = await dgState(f); return s.manage && s.edges['gc-manage']; }, 10000, 300);

    /* A click on a card opens its popover beside it, over no other card. */
    await f.locator(`#graph .gc-card[data-key="${DGK('dg-csv')}"]`).click();
    const popped = await until(async () => { const s = await dgState(f); return s.pop && s; }, 5000, 200);
    check(!!popped && popped.pop.title === T.csv && sameList(popped.pop.buttons, ['Open conversation', 'Show agent map']),
      'a click on a card opens a popover with the conversation\'s title, Open conversation and Show agent map', popped && popped.pop);
    check(!!popped && (!popped.pop.covers.length || !popped.pop.room) && popped.pop.inView && !popped.pop.cut.length,
      'the popover covers no other card where the view has room for that, stays in the view and cuts none of its words', popped && popped.pop);
    await look('dep-graph-popover', { expect: 'The graph with Add CSV export selected and a popover beside it: its title, where it is, its latest line (— when it has not replied yet), what it waits on with counts (you, Review: currency rounding, a conversation not named), its sub-agents, the rows under way, and two buttons, Open conversation and Show agent map, side by side and not cut. Where the view has free room the popover covers no other card; in a view too small for that it may cover the least of them.' },
      page.locator('#workbench\\.parts\\.editor'));

    /* Open conversation brings the conversation's tab to the front. */
    await f.locator('#pop button', { hasText: 'Open conversation' }).click();
    check(!!await frontIs(T.csv), 'Open conversation brings that conversation\'s tab to the front', await frontTab());
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    f = await dgFrame();
    /* Show agent map opens the conversation and leaves a note that it is to show its map, for the chat page to take. */
    const wantFile = path.join(profile.shared, 'depgraph', 'want-map.json');
    try { fs.rmSync(wantFile, { force: true }); } catch (_) { /* none */ }
    await f.locator(`#graph .gc-card[data-key="${DGK('dg-sup')}"]`).click();
    await until(async () => (await dgState(f)).pop, 5000, 200);
    await f.locator('#pop button', { hasText: 'Show agent map' }).click();
    const wanted = await until(() => { try { return JSON.parse(fs.readFileSync(wantFile, 'utf8')); } catch (_) { return null; } }, 5000, 200);
    check(!!await frontIs(T.sup) && !!wanted && wanted.key === DGK('dg-sup'), 'Show agent map opens the conversation and asks for its agent map', { front: await frontTab(), wanted });

    /* Asked for a conversation, as a chat page's agent map view asks with its Dependencies: the tab, closed, opens with
       that conversation's card alone selected, its popover beside it, and the card in the middle of the view; asked
       again while it is open, for one folded into the more box, it shows all and selects that one. */
    const focusOf = (fr, key) => fr.evaluate((k) => {
      const s = document.getElementById('stage').getBoundingClientRect();
      const g = [...document.querySelectorAll('#graph .gc-card')].find((x) => x.dataset.key === k);
      const pop = document.getElementById('pop');
      const out = { selected: [...document.querySelectorAll('#graph .gc-card.gc-selected')].map((x) => x.dataset.key), all: document.getElementById('all').checked,
        pop: pop && !pop.hidden ? ((pop.querySelector('.pop-title') || {}).textContent || '') : '' };
      if (!g) return out;
      const r = (g.querySelector('rect.gc-frame') || g).getBoundingClientRect();
      return Object.assign(out, { dx: Math.round(r.left + r.width / 2 - (s.left + s.width / 2)), dy: Math.round(r.top + r.height / 2 - (s.top + s.height / 2)) });
    }, key).catch(() => null);
    const centredOn = (x, key) => !!x && x.selected.length === 1 && x.selected[0] === key && Math.abs(x.dx) <= 2 && Math.abs(x.dy) <= 2;
    await call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (t.label === arg) await vscode.window.tabGroups.close(t); return true;', DG_TAB);
    await exec('agentTower.openDependencyGraph', { sourceId: 'codex', sessionId: 'dg-review' });
    check(!!await frontIs(DG_TAB), 'asked for a conversation, the command opens the graph tab', await frontTab());
    f = await dgFrame();
    const onReview = f ? await until(async () => { const x = await focusOf(f, DGK('dg-review')); return centredOn(x, DGK('dg-review')) ? x : null; }, 15000, 300) : null;
    check(!!onReview && onReview.pop === T.review, 'the tab opens with that conversation\'s card alone selected, its popover beside it, and the card in the middle of the view',
      onReview || (f && await focusOf(f, DGK('dg-review'))));
    const [foldedId, foldedTitle] = FOLDED[0];
    await exec('agentTower.openDependencyGraph', { sourceId: 'codex', sessionId: foldedId });
    const onFolded = f ? await until(async () => { const x = await focusOf(f, DGK(foldedId)); return x && x.all && centredOn(x, DGK(foldedId)) ? x : null; }, 15000, 300) : null;
    check(!!onFolded && onFolded.pop === foldedTitle, 'asked again for a conversation folded into the more box, the open tab shows all and selects that one, in the middle of the view',
      onFolded || (f && await focusOf(f, DGK(foldedId))));
    /* As before: no card selected (a second click on the selected one) and Show all off. */
    if (f) {
      if (onFolded) await f.locator(`#graph .gc-card[data-key="${DGK(foldedId)}"]`).click();
      if (await f.locator('#all').isChecked()) await f.locator('#all').click();
      await until(async () => { const s = await dgState(f); return !s.all && s.cards.others && !s.pop; }, 10000, 300);
    }

    /* A light theme and a narrow editor. */
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    await theme(THEMES.light);
    await sleep(1200);
    f = await dgFrame();
    const light = await dgState(f);
    check(dgClean(light), 'in a light theme the graph is drawn the same, with no overlap, no words cut and no line under a card', dgProblems(light));
    await look('dep-graph-light', { expect: 'The same graph in a light theme: light cards with darker borders, dark words, the lines and badges in colours that read on a light background, the grey badges of two stacked sheets and a number at the bottom right of Add CSV export (2), the review (1) and the flaky test (1), nothing cut off, the legend along the bottom.' },
      page.locator('#workbench\\.parts\\.editor'));
    marksFile.remove(ovFile);
    await theme(THEMES.dark);
    await sleep(800);
    await showSessions('agentTower.sessions');
    /* The session list's rows carry the same counts: waiting on you, on other conversations (→), waited on by them (←). */
    const depsOf = () => sl.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sl-row')].map((r) => [r.querySelector('.sl-title').textContent,
      [...r.querySelectorAll('.sl-dep')].filter((x) => x.offsetParent).map((x) => x.textContent)])));
    const rowDeps = await until(async () => { const d = await depsOf(); return sameList(d[T.csv], ['1', '\u21923', '\u21902']) && d; }, 15000, 300);
    check(!!rowDeps && sameList(rowDeps[T.sup], ['2', '\u21921']) && sameList(rowDeps[T.review], ['\u21921', '\u21902']) && sameList(rowDeps[T.flaky] || [], []),
      'the session list\'s rows show the counts: Add CSV export 1 →3 ←2, the supervisor 2 →1, the review →1 ←2, the flaky test none', rowDeps || await depsOf());
    await look('dep-graph-list', { expect: 'The Conversations list with this window\'s conversations. After the titles: Release supervisor with a yellow 2 and →1, Add CSV export with a yellow 1, →3 and ←2, Review: currency rounding with →1 and ←2, each count a small badge on the row\'s line, not over the title or the other marks; Fix flaky date test with none.' },
      sidebarBox());
    /* Hovered, a row's box says what each count it shows counts, in the words of the count's own tooltip. */
    await slRowLoc(T.csv).hover();
    const csvLines = ['1: 1 row of its plan waits on you, including any asked before you last wrote in it and not yet closed','\u21923: 3 rows of its plan wait on other conversations', '\u21902: 2 rows of other conversations\' plans wait on it'];
    const csvHover = await until(async () => { const t = await slHover(); return csvLines.every((l) => t.split('\n').includes(l)) && t; }, 5000, 200);
    check(!!csvHover, 'hovered, Add CSV export\'s row has a line in its hover box for each of its counts, 1, →3 and ←2', csvHover || await slHover());
    await page.mouse.move(5, 5);
    await sideBarWidth(Math.max(300, Math.round((await page.evaluate(() => innerWidth)) - 560)));
    await sleep(600);
    f = await dgFrame();
    await f.locator('#fit').click();
    await sleep(400);
    const narrow = await dgState(f);
    check(dgClean(narrow) && narrow.fill.inView, 'in a narrow editor the graph fits again: every card in view, no overlap, no words cut, no line under a card', { problems: dgProblems(narrow), fill: narrow.fill });
    await look('dep-graph-narrow', { expect: 'The graph tab in a narrow editor beside a wide side bar: the whole graph fitted into the view, smaller, cards not overlapping, the title bar\'s words and buttons not overlapping one another (they may wrap or be cut short with an ellipsis), the legend wrapped onto more lines if it needs to.' },
      page.locator('#workbench\\.parts\\.editor'));
    await sideBarWidth(300);

    /* A supervisor of forty conversations, alone in this window, as a supervisor of many is: what it manages goes in
       columns on its right, the two of them half a row apart, and Fit draws the cards at a size to read, where cards
       round it on a ring were drawn at the smallest zoom Fit takes. */
    const MANY = Array.from({ length: 40 }, (_, i) => [`dg-m${String(i).padStart(2, '0')}`, `Managed task ${String(i + 1).padStart(2, '0')}`]);
    const BIG = 'dg-big', bigTitle = 'Supervisor of forty';
    writePlan(BIG, { nodes: [row('Keep the forty moving', 'doing')] });
    for (const [id] of MANY) writePlan(id, { nodes: [row('Keep going', 'doing')] });
    const table = fs.readFileSync(stewardsFile, 'utf8');
    const forty = MANY.map(([id]) => DGK(id));
    fs.writeFileSync(stewardsFile, JSON.stringify({ version: 5, rev: 2,
      stewards: { [DGK(BIG)]: { manages: forty, names: {}, at, title: bigTitle, since: Object.fromEntries(forty.map((k) => [k, at - HOUR])) } },
      leads: Object.fromEntries(forty.map((k) => [k, { lead: DGK(BIG), term: 1, at: at - HOUR, why: 'first' }])) }, null, 2));
    await conversations([...listed, conv(BIG, bigTitle, 'working', 'working'),
      ...MANY.map(([id, title]) => conv(id, title, 'idle', 'stopped', false, { running: false, lastActiveAt: at - 3 * HOUR }))]);
    const closeTab = (label) => call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (t.label === arg) await vscode.window.tabGroups.close(t); return true;', label).catch(() => {});
    try {
      /* The supervisor alone in this window: the two conversations open here so far are closed for now. */
      await closeTab(T.sup);
      await closeTab(T.csv);
      await openConv(BIG);
      await exec('agentTower.openDependencyGraph');
      await frontIs(DG_TAB);
      await exec('workbench.action.closeSidebar');
      await sleep(600);
      f = await dgFrame();
      const crowd = f ? await until(async () => { const s = await dgState(f); return s && s.cards[DGK(BIG)] && forty.every((k) => s.cards[k]) && s; }, 20000, 400) : null;
      check(!!crowd, 'a supervisor alone in this window is drawn with the forty conversations it manages', crowd && Object.keys(crowd.cards).length);
      if (crowd) {
        /* The forty came while the tab was open, some after others, and the cards already drawn stayed where they
           were: Reset layout draws them all in the automatic layout, as a tab opened on them draws them. */
        await f.locator('#reset').click();
        await sleep(500);
        await f.locator('#fit').click();
        await sleep(400);
        const s = await dgState(f);
        const sup = s.cards[DGK(BIG)].box;
        /* A column's cards share their left edge, to within the rounding of the zoom. */
        const xs = forty.map((k) => s.cards[k].box.x).sort((a, b) => a - b).reduce((cols, x) => (cols.length && x - cols[cols.length - 1] <= 2 ? cols : [...cols, x]), []).map(Math.round);
        check(dgClean(s) && s.fill.inView, 'fitted, no two of them overlap, no words run out of a card, no line passes under a card, and every card is in the view', { problems: dgProblems(s), fill: s.fill });
        /* Two columns of twenty are some 1300 of the graph's pixels high, so half their size takes a view some 650 px
           high. A view as short as a small window's draws them as large as its height lets: the columns fill it from
           top to bottom, still above the smallest zoom. */
        const stageH = (await f.locator('#stage').boundingBox()).height;
        check(xs.length === 2 && xs[0] > sup.x + sup.w && s.k > 0.35 && (s.k >= 0.5 || s.fill.h >= 0.9),
          'the forty take two columns on its right, and Fit draws them at half their size or more, or as large as a short view lets them be, above the smallest zoom Fit takes', { columns: xs, supervisor: sup, k: s.k, fill: s.fill, view: Math.round(stageH) });
        await look('dep-graph-many', { expect: 'The Conversation dependencies tab with Supervisor of forty, a card with a small crown, in the middle at the left, and on its right the forty conversations it manages, Managed task 01 to Managed task 40, in two columns, the second half a row lower than the first, each card\'s title readable. A thin dashed line from the supervisor to each card: to the first column straight into its card, to the second across the gap and then level between two cards of the first column into its own card. No line runs under a card, no two cards overlap. A dashed box saying how many more there are may sit under the columns.' },
          page.locator('#workbench\\.parts\\.editor'));
        /* The automatic layout is still only where cards start: a card dragged elsewhere stays there. */
        const one = f.locator(`#graph .gc-card[data-key="${DGK(MANY[0][0])}"]`);
        const b0 = await one.boundingBox();
        await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
        await page.mouse.down();
        await page.mouse.move(b0.x + b0.width / 2 + 160, b0.y + b0.height / 2 + 90, { steps: 6 });
        await page.mouse.up();
        const moved = await dgState(f);
        const b1 = moved.cards[DGK(MANY[0][0])].box;
        check(Math.abs(b1.x - b0.x) > 60 && !moved.overlap.length, 'a card of the columns dragged away stays where it is put, on no other card', { from: b0, to: b1, overlap: moved.overlap });
        await f.locator('#reset').click();
        await sleep(500);
        await f.locator('#fit').click();
        await sleep(400);
        const reset = await dgState(f);
        check(Math.abs(reset.cards[DGK(MANY[0][0])].box.x - s.cards[DGK(MANY[0][0])].box.x) <= 2 && Math.abs(reset.cards[DGK(MANY[0][0])].box.y - s.cards[DGK(MANY[0][0])].box.y) <= 2, 'and Reset layout puts it back in its place in its column', { reset: reset.cards[DGK(MANY[0][0])].box, before: s.cards[DGK(MANY[0][0])].box });
      }
    } finally {
      fs.writeFileSync(stewardsFile, table);
      await conversations(listed);
      /* As before: the two conversations open here, the graph tab in front of them, for the next step. */
      await closeTab(bigTitle);
      await openConv('dg-sup');
      await openConv('dg-csv');
      await exec('agentTower.openDependencyGraph');
      await frontIs(DG_TAB);
      await showSessions('agentTower.sessions');
      await sideBarWidth(300);
    }
  })(); },
};
