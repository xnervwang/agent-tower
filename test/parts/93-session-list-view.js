// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's view and its place in the window (src/session-list-view.js, src/session-list-host.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const V = require(path.join(root, 'src', 'session-list-view.js'));
  const H = require(path.join(root, 'src', 'session-list-host.js'));

  /* A stand-in for the webview view VS Code passes to the provider. */
  function viewOf(vscode) {
    const sent = [], ev = new fake.EventEmitter(), vis = new fake.EventEmitter();
    let hear = null;
    const view = { visible: true, badge: undefined, sent,
      webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
        postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: (fn) => { hear = fn; return { dispose() {} }; } },
      onDidChangeVisibility: vis.event, onDidDispose: ev.event, show: () => { view.visible = true; vis.fire(); }, hide: () => { view.visible = false; vis.fire(); },
      say: (m) => hear(m), gone: () => ev.fire() };
    return view;
  }

  /* ── The view, with a stand-in list that records its calls ── */
  {
    const { vscode } = fake.create();
    const dir = tmp('logos');
    const svg = path.join(dir, 'logo.svg');
    fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle r="4"/></svg>');
    const asked = [];
    const changes = new fake.EventEmitter();
    let model = { sections: [], counts: { all: 3, open: 1, running: 1, needs: 2 }, sources: [{ id: 'codex', label: 'Codex', logo: { light: svg, dark: svg }, create: ['tab'] }] };
    const rec = (name) => (...a) => { asked.push([name, ...a]); return name === 'act' && a[0] === 'newGroupFrom' ? { renameGroup: 'g1' } : name === 'groupAct' && a[0] === 'newGroup' ? { renameGroup: 'g2' } : 'done'; };
    const list = { model: () => model, counts: () => model.counts, onDidChange: changes.event, schedule: () => asked.push(['schedule']) };
    for (const n of ['open', 'act', 'groupAct', 'rename', 'renameGroup', 'moveTo', 'create', 'chooseNew', 'wantDetail', 'accountLink', 'noticeAction', 'noteNoDelete', 'tempAction', 'armTemp']) list[n] = rec(n);
    const v = new V.SessionListView(vscode, { list, extensionUri: vscode.Uri.file('/ext') });
    const view = viewOf(vscode);
    const set = [];
    for (const k of ['html', 'options']) {
      let value = view.webview[k];
      Object.defineProperty(view.webview, k, { get: () => value, set: (x) => { set.push(k); value = x; }, enumerable: true });
    }
    v.resolveWebviewView(view);
    eq(set, ['html', 'options'], 'the page is set before the options, so VS Code never reloads an empty page that has no content security policy');
    const html = view.webview.html;
    const nonce = (/script-src 'nonce-([0-9a-f]+)'/.exec(html) || [])[1];
    const rowScript = html.indexOf(`<script nonce="${nonce}" src="webview:/ext/src/page/session-row.js">`);
    const pageScript = html.indexOf(`<script nonce="${nonce}" src="webview:/ext/src/page/session-list-page.js">`);
    const pageStyle = html.indexOf('href="webview:/ext/src/page/session-list-page.css"'), rowStyle = html.indexOf('href="webview:/ext/src/page/session-row.css"');
    const palette = html.indexOf('href="webview:/ext/chat/media/palette.css"');
    eq([!!nonce && rowScript > 0 && pageScript > rowScript, palette > 0 && pageStyle > palette && rowStyle > pageStyle, (html.match(/<link /g) || []).length,
      view.webview.options.enableScripts, view.webview.options.localResourceRoots.map((u) => u.path)], [true, true, 3, true, ['/ext/src/page', '/ext/chat/media']],
    'the page loads its script after the one that draws a row, each with a nonce, and its style before the row\'s, from this extension\'s page folder, after each agent\'s colours from the chat pages\' folder, and nothing else');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    eq(/^html \{ scrollbar-color: auto; \}$/m.test(css), true,
      'the list\'s page gets the thin scroll bar of VS Code\'s views');
    eq(/^\.vscode-high-contrast \.sl-new-temp:focus-visible, \.vscode-high-contrast-light \.sl-new-temp:focus-visible \{ outline-offset: 2px; \}$/m.test(css), true,
      'in a high contrast theme the temporary toggle\'s focus ring goes outside its border');
    /* While the hourglass is on, a half of the New bar that starts a temporary conversation (the page's drawTop marks it
       sl-temp) shows a solid hourglass in place of its plus, and before its place's icon where it shows only that. */
    const listPage = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    eq([/^\.sl-new-half \.sl-temp-mark, \.sl-new-half\.sl-temp > \.sl-add \{ display: none; \}$/m.test(css),
      /^\.sl-new-half\.sl-temp > \.sl-temp-mark, \.sl-tight \.sl-new-half\.sl-temp:not\(\.sl-primary\) > \.sl-temp-mark \{ display: inline-flex; \}$/m.test(css),
      ...['New in tab', 'New in sidebar'].map((w) => listPage.includes(`icon('plus', 'sl-icon sl-add'), icon('hourglassSolid', 'sl-icon sl-temp-mark'), el('span', '', '${w}')`)),
      /b\.classList\.toggle\('sl-temp', tempOn && !b\.disabled\);/.test(listPage)], [true, true, true, true, true],
    'while the hourglass is on, each half of the New bar that starts a temporary conversation shows a solid hourglass in place of its plus');
    {
      const again = viewOf(vscode);
      new V.SessionListView(vscode, { list, extensionUri: vscode.Uri.file('/ext') }).resolveWebviewView(again);
      const bootOf = (h) => (/data-boot="([0-9a-f]*)"/.exec(h) || [])[1];
      const file = require.resolve(path.join(root, 'src', 'session-list-view.js'));
      delete require.cache[file];
      const fresh = require(file);
      eq([/^[0-9a-f]{16}$/.test(V.BOOT), bootOf(html) === V.BOOT, bootOf(again.webview.html) === V.BOOT, fresh.BOOT !== V.BOOT && /^[0-9a-f]{16}$/.test(fresh.BOOT)],
        [true, true, true, true],
        'the page\'s root carries the id of this extension host: every page it draws has the same id, and a new host, as after a reload, has a new one');
    }
    {
      const vm = require('vm');
      const page = vm.createContext({ document: { getElementById: () => null } });
      vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
      vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8'), page);
      const back = page.searchToRestore;
      eq([back({ search: 'paper', boot: 'b1' }, 'b1'), back({ search: 'paper', boot: 'b0' }, 'b1'), back({ search: 'paper' }, 'b1'),
        back({ search: 'paper', boot: '' }, ''), back({ search: 7, boot: 'b1' }, 'b1'), back(null, 'b1')],
        ['paper', '', '', '', '', ''],
        'a saved search comes back only on a page of the extension host that saved it, so a reload or a restart starts with no search');
      const uri = 'data:image/svg+xml;base64,' + 'A'.repeat(4000);
      const one = page.logosNow(null, { codex: { light: uri, dark: uri } });
      const same = page.logosNow(one, { codex: { light: uri, dark: uri } });
      const changed = page.logosNow(same, { codex: { light: uri + 'B', dark: uri } });
      const gone = page.logosNow(changed, undefined);
      eq([one.version, same === one, changed.version, gone.version], [1, true, 2, 3],
        'rows carry a logos version number, raised only when the logos change, in place of the data URIs');
      const svgOf = (l) => decodeURIComponent(page.agentTowerSessionRow.letterLogo(l).replace(/^data:image\/svg\+xml,/, ''));
      eq([/^data:image\/svg\+xml,/.test(page.agentTowerSessionRow.letterLogo('Codex')), />C<\/text>/.test(svgOf('Codex')), />C<\/text>/.test(svgOf('  claude code')),
        />\?<\/text>/.test(svgOf('')), />B<\/text>/.test(svgOf('<b>')), /<b>/.test(svgOf('<b>')), />\?<\/text>/.test(svgOf('<>'))], [true, true, true, true, true, false, true],
        'a source without a logo is drawn as a disc with the first letter of its name, never with markup taken from the name');
      const titles = ['Renamed by the window test (fork)', 'ALPHA reply instruction (fork #12)', 'A fork of (fork) the plan', '(fork)', 'Plain title', 'Not a fork (forked)'];
      eq(titles.map((t) => t.slice(page.agentTowerSessionRow.forkEnd(t))), [' (fork)', ' (fork #12)', '', '', '', ''],
        'forkEnd() finds the " (fork)" or " (fork #n)" an agent adds at the end of a fork\'s title, and nothing in other titles');
      {
        const words = page.agentTowerSessionRow.stripeWords;
        eq([words({ stripe: 'closed', runs: true }), words({ stripe: 'closed', runs: false }), words({ stripe: 'closed' }),
          words({ stripe: 'here', runs: true }), words({ stripe: 'elsewhere', runs: true }), words({ stripe: '', runs: true }), words({})],
        ['', '', '', 'Open in this window', 'Open somewhere else', '', ''],
        'only a stripe drawn has a hover: open in this window or somewhere else; a conversation closed here lately has no stripe, whether or not it still runs');
        const rowSrc = fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8');
        eq([/r\._p\.stripe\.title = stripeWords\(row\);/.test(rowSrc), /stripe\.title = STRIPE_WORDS\[/.test(rowSrc)], [true, false],
          'a row\'s stripe takes its hover from stripeWords(), so the side list and the chat pages\' history list both say it');
      }
      {
        /* The agents the New bar's menu and New Conversation in This Group offer: those that can start conversations, of
           the ones the model offers (agentTower.sessions.newConversationAgents), all of them in a model without the list. */
        const of = (m) => (typeof page.newAgentsOf === 'function' ? Array.from(page.newAgentsOf(m), (x) => x.id) : null);
        const srcs = [{ id: 'claude-code', create: ['tab'] }, { id: 'codex', create: ['tab'] }, { id: 'x', create: [] }, { id: 'opencode', create: ['sidebar'] }];
        eq([of({ sources: srcs }), of({ sources: srcs, newSources: ['opencode', 'claude-code'] }), of({ sources: srcs, newSources: ['x'] }), of({})],
          [['claude-code', 'codex', 'opencode'], ['claude-code', 'opencode'], [], []],
          'the menus offer the agents that can start conversations, of those the model offers, in the model\'s order');
        const src = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
        eq([/function openAgentMenu\((?:again = false)?\) \{\s*const srcs = newAgentsOf\(model\);/.test(src), /const agentItems = \(\) => newAgentsOf\(model\)\.map\(/.test(src)], [true, true],
          'the New bar\'s agent menu and the agent submenu of New Conversation in This Group both take their agents from it');
        eq([/function openAgentMenu\(again = false\) \{[\s\S]*?\{ agents: \(\) => openAgentMenu\(true\) \}\);\s*[\s\S]*?if \(!again\) send\(\{ kind: 'agentsWanted' \}\);/.test(src),
          /function openGroupMenu\(head, e, again = false\) \{[\s\S]*?const offers = items\.some\(\(it\) => it\.name === 'newInGroup'\);[\s\S]*?agents: offers \? \(\) => openGroupMenu\(head, e, true\) : null[\s\S]*?if \(offers && !again\) send\(\{ kind: 'agentsWanted' \}\);/.test(src),
          /if \(pendingGroupRename\) startRenameGroup\(pendingGroupRename\);[\s\S]{0,200}?if \(cm && cm\.agents && cm\.agentsKey !== agentsKey\(\)\) cm\.agents\(\);\s*\}/.test(src)], [true, true, true],
          'opening either menu has the window look for the agents\' programs again, and a menu of them that is open is drawn again once the agents it offers change');
      }
      {
        /* The row's drawings are the page's own: the same paths under the same names. */
        const src = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
        const block = src.slice(src.indexOf('const ICONS = {'), src.indexOf('};', src.indexOf('const ICONS = {')));
        const own = vm.runInNewContext(`(${block.slice(block.indexOf('{'))}})`);
        const row = page.agentTowerSessionRow.ICONS;
        eq(Object.keys(row).filter((k) => JSON.stringify(row[k]) !== JSON.stringify(own[k])), [],
          'each drawing a row uses is the session list page\'s drawing of that name');
      }
      {
        /* The filter menu, Claude Code's Sessions view's: a status for each row, Active, the tabs, Pinned, and any of them
           at once. */
        const asIs = (x) => JSON.parse(JSON.stringify(x));
        const listed = [
          { key: 'w', s: 'codex', needs: true, runs: true }, { key: 'r', s: 'claude', runs: true, here: true },
          { key: 'u', s: 'opencode-plus', unread: true }, { key: 'c', s: 'codex', pinned: true },
          { key: 'a', s: 'codex', archived: true, needs: true }, { key: 'r', s: 'claude', runs: true, here: true }];
        eq(listed.map((r) => page.statusOf(r)), ['needs', 'working', 'completed', 'completed', 'needs', 'working'],
          'a conversation waiting on the user is Needs input even while it runs, one running is Working, and every other one Completed');
        eq([asIs(page.filterCounts(listed, () => true)), asIs(page.filterCounts(listed, (r) => r.s !== 'opencode-plus')), asIs(page.filterCounts([], () => true))],
          [{ active: 3, needs: 1, working: 1, completed: 2, open: 1, closed: 3, pinned: 1, scheduled: 0 }, { active: 2, needs: 1, working: 1, completed: 1, open: 1, closed: 2, pinned: 1, scheduled: 0 },
            { active: 0, needs: 0, working: 0, completed: 0, open: 0, closed: 0, pinned: 0, scheduled: 0 }],
          'the menu counts each conversation once, leaves archived ones out, and counts only the agents shown; Active is Needs input, Working and unread together');
        const kept = (f, front = '') => listed.slice(0, 5).filter((r) => page.keeps(r, page.filterOf(f), r.key === front)).map((r) => r.key).join('');
        eq([kept(null), kept({ active: true }), kept({ active: true }, 'c'), kept({ statuses: ['completed'] }), kept({ statuses: ['needs', 'working'] }),
          kept({ tabs: ['closed'] }), kept({ statuses: ['completed'], tabs: ['closed'] }), kept({ active: true, tabs: ['open'] }), kept({ pinned: true }),
          kept({ statuses: ['working'], pinned: true }), kept({ tabs: ['open', 'closed'] })],
        ['wruca', 'wru', 'wruc', 'uc', 'wr', 'wuc', 'uc', 'wru', 'c', '', 'wruc'],
        'with nothing chosen every row stays; Active keeps the active ones and the one in front whatever else is chosen; the statuses, the tabs and Pinned each keep a row with one of their choices, and must all agree; an archived row stays only with nothing chosen');
        const clocks = [{ key: 'p', s: 'codex', alarm: true }, { key: 'q', s: 'codex' }, { key: 'z', s: 'codex', alarm: true, archived: true },
          { key: 's', s: 'codex', alarm: true, pinned: true, runs: true }, { key: 't', s: 'claude', pinned: true }];
        const keptOf = (f) => clocks.filter((r) => page.keeps(r, page.filterOf(f), false)).map((r) => r.key).join('');
        eq([keptOf({ scheduled: true }), keptOf({ scheduled: true, pinned: true }), keptOf({ scheduled: true, statuses: ['completed'] }), page.filterCounts(clocks, () => true).scheduled,
          page.chosenOf(page.filterOf({ scheduled: true, pinned: true }))], ['ps', 's', 'p', 2, 2],
        'Scheduled keeps the rows that draw the alarm clock, archived ones apart, must agree with the other choices as Pinned does, and counts them');
        eq(['all', 'open', 'running', 'needs', 'pinned', 'bogus', undefined, { active: 'yes', statuses: ['working', 'bogus', 'needs', 'working'], tabs: 'open', pinned: 1 }]
          .map((f) => asIs(page.filterOf(f))),
        [{ active: false, statuses: [], tabs: [], pinned: false, scheduled: false }, { active: false, statuses: [], tabs: ['open'], pinned: false, scheduled: false },
          { active: false, statuses: ['working'], tabs: [], pinned: false, scheduled: false }, { active: false, statuses: ['needs'], tabs: [], pinned: false, scheduled: false },
          { active: false, statuses: [], tabs: [], pinned: true, scheduled: false }, { active: false, statuses: [], tabs: [], pinned: false, scheduled: false },
          { active: false, statuses: [], tabs: [], pinned: false, scheduled: false }, { active: false, statuses: ['needs', 'working'], tabs: [], pinned: false, scheduled: false }],
        'a saved filter is read back checked, in the menu\'s order; one saved as a single name is the same choice in the menu');
        eq([page.chosenOf(page.filterOf(null)), page.chosenOf(page.filterOf({ active: true, statuses: ['needs', 'completed'], tabs: ['open'], pinned: true }))], [0, 5],
          'the button counts the choices that are on');
        eq([page.unmatchedWords(page.filterOf({ active: true }), false), page.unmatchedWords(page.filterOf({ active: true }), true),
          page.unmatchedWords(page.filterOf({ active: true, tabs: ['open'] }), false), page.unmatchedWords(page.filterOf({ statuses: ['working'] }), false)],
        ['No active conversations', 'No conversations match the filter', 'No conversations match the filter', 'No conversations match the filter'],
        'when the filter leaves nothing, the list says No active conversations for Active alone with no search, and No conversations match the filter otherwise');
      }
      {
        /* The rows of a section while the pointer holds them: the order they are drawn in, a new row where the model puts
           it, and a row that moved to another layer since it was drawn at its place in that layer, the others left
           where they are. */
        const rowsOf = (spec) => spec.split(' ').map((k) => ({ key: k.replace(/^-/, ''), depth: k.startsWith('-') ? 1 : 0 }));
        const held = (drawn, model, moving) => page.heldOrder(drawn.split(' '), rowsOf(model), moving).map((r) => (r.depth ? '-' : '') + r.key).join(' ');
        eq([held('a b c d', 'b a n c d'), held('o1 o2 c1 c2 c3', 'o1 c2 o2 c1 c3', ['o2']), held('o1 c1 c2 c3', 'c3 o1 c1 c2', ['c3']),
          held('o1 o2 c1 c2 c3', 'o1 c2 o2 c1 c3', []), held('a -a1 b -b1', 'b -b1 a -a1 n'), held('b -b1 a -a1', 'a -a1 b -b1', ['b'])],
        ['a b n c d', 'o1 c1 o2 c2 c3', 'c3 o1 c1 c2', 'o1 o2 c1 c2 c3', 'a -a1 b -b1 n', 'a -a1 b -b1'],
        'with the order held (heldOrder), the rows keep the order they are drawn in and a new one goes where the model puts it; one that moved to another layer goes where the model puts it, while the others stay put, even one the model has moved since (c2); a sub-agent moves with its row');
        const R = require(path.join(root, 'src', 'session-rules.js'));
        eq(['here', 'elsewhere', 'live', 'closed', '', undefined].map((stripe) => page.layerOfRow({ stripe })), [0, 1, 1, 2, 2, 2],
          'the page reads a row\'s layer from its stripe: open here first, then open elsewhere or run in the background, then the rest');
        const combos = [];
        for (const here of [false, true]) for (const elsewhere of [[], [{ label: 'x' }]]) for (const live of [false, true]) for (const closedAt of [0, 5]) combos.push({ key: 'k', here, elsewhere, live, closedAt });
        eq(combos.filter((r) => page.layerOfRow({ stripe: R.stripeOf(r) }) !== R.layerOf(r)), [],
          'for every mix of open here, open elsewhere, run in the background and counted closed, the layer the page reads from the stripe is the one the rules put the row in');
        const drawnAs = new Map([['a', 'here'], ['b', 'elsewhere'], ['c', 'live'], ['d', 'closed'], ['e', ''], ['f', 'elsewhere'], ['g', 'here']].map(([key, stripe]) => [key, { key, stripe }]));
        eq(page.turnedOf((k) => drawnAs.get(k) || null, [['a', 'elsewhere'], ['b', 'live'], ['c', 'closed'], ['d', ''], ['e', 'here'], ['f', 'elsewhere'], ['g', 'live'], ['n', 'here']]
          .map(([key, stripe]) => ({ key, stripe }))), ['a', 'c', 'e', 'g'],
        'the rows that turned while held are those whose layer changed: closed here but open elsewhere, no longer run, opened here, closed here but still run; not one gone from open elsewhere to run in the background, nor one not drawn yet');
        const stripes = { h1: 'here', h2: 'elsewhere', e1: 'elsewhere', e2: 'live', c1: '', c2: '' };
        const model = rowsOf('h1 e2 e1 h2 c2 c1').map((r) => Object.assign(r, { stripe: stripes[r.key] }));
        const drawnRows = new Map(['h1', 'h2', 'e1', 'e2', 'c1', 'c2'].map((k) => [k, { key: k, stripe: { h1: 'here', h2: 'here', e1: 'elsewhere', e2: 'elsewhere', c1: '', c2: '' }[k] }]));
        eq(page.heldOrder('h1 h2 e1 e2 c1 c2'.split(' '), model, page.turnedOf((k) => drawnRows.get(k) || null, model)).map((r) => r.key).join(' '), 'h1 e1 e2 h2 c1 c2',
          'held, a row whose tab closed here while another window has it moves at once to where the model puts it among the second layer, and the others stay put: one gone from open elsewhere to run in the background (e2), and one with a new message (c2)');
      }
      const hex = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      const dimmed = (fg, bg, least) => {
        const p = page.dimShare(hex(fg), hex(bg), least);
        const mix = hex(fg).map((v, i) => Math.round((v * p + hex(bg)[i] * (100 - p)) / 100));
        return [p, Math.round(page.contrastOf(mix, hex(bg)) * 100) / 100];
      };
      eq([dimmed('cccccc', '181818', 45), dimmed('3b3b3b', 'f8f8f8', 60), dimmed('ffffff', '000000', 70), dimmed('292929', 'ffffff', 70), dimmed('8a8a8a', '202020', 45)],
        [[59, 4.62], [72, 4.66], [70, 10.02], [70, 5.49], [99, 4.66]],
      'a dimmed title keeps 4.5:1 against the list');
      eq([Math.round(page.contrastOf([255, 255, 255], [0, 0, 0]) * 100) / 100, page.contrastOf([24, 24, 24], [24, 24, 24])], [21, 1], 'contrastOf() gives 21 for white on black and 1 for a colour on itself');
      const notice = 'OpenCode was not found. Download it with the button here, or set the path of the one you have in agentTower.chat.opencode.path.';
      const parts = typeof page.noteParts === 'function' ? page.noteParts(notice) : [];
      const brokenAt = (ps) => ps.map((x) => (x.wbr ? '|' : x.text)).join('');
      eq([brokenAt(parts), parts.map((x) => x.text || '').join('') === notice, brokenAt(typeof page.noteParts === 'function' ? page.noteParts('Claude Code 2.1.358 is not supported yet.') : [])],
        ['OpenCode was not found. Download it with the button here, or set the path of the one you have in agentTower.|chat.|opencode.|path.', true,
          'Claude Code 2.1.358 is not supported yet.'],
        'a note under the New bar may break a setting\'s name after each of its dots, its words unchanged, and nowhere else: not after a sentence\'s full stop nor inside a version');
    }
    view.say({ kind: 'ready' });
    await wait(0);
    const first = view.sent.pop();
    const logo = first.model.logos.codex.dark;
    const decoded = Buffer.from(logo.replace(/^data:image\/svg\+xml;base64,/, ''), 'base64').toString('utf8');
    eq([first.type, /^data:image\/svg\+xml;base64,/.test(logo), /script/i.test(decoded), /<circle/.test(decoded), first.model.sources, view.badge],
      ['model', true, false, true, [{ id: 'codex', label: 'Codex', create: ['tab'], temporary: false, temporaryAt: [] }], { value: 2, tooltip: '2 conversations need you' }],
      'the page gets the model with each agent\'s logo as a script-free data: URI; the badge counts the conversations that need the user');
    changes.fire();
    eq(view.sent.length, 0, 'an unchanged model is not sent again');
    view.hide();
    model = Object.assign({}, model, { counts: { all: 3, needs: 1 } });
    changes.fire();
    eq([view.sent.length, view.badge.value], [0, 1], 'nothing is sent while the view is hidden, but its badge keeps up');
    {
      const changed = new fake.EventEmitter();
      let asks = 0;
      const counted = { sections: [], counts: { all: 5, needs: 4 }, sources: [] };
      const quiet = { model: () => { asks++; return counted; }, counts: () => counted.counts, onDidChange: changed.event, schedule: () => {} };
      const hidden = viewOf(vscode);
      new V.SessionListView(vscode, { list: quiet, extensionUri: vscode.Uri.file('/ext') }).resolveWebviewView(hidden);
      hidden.hide();
      changed.fire();
      eq([asks, hidden.badge && hidden.badge.value], [0, 4], 'a hidden view takes its badge from the list\'s counts and does not ask for the model');
    }
    {
      /* After a reload with the side bar closed VS Code has not made the list's view: the never-shown tree view of its
         container carries the count until it is made, and again once it is gone; never both, as the bar adds them up. */
      const changed = new fake.EventEmitter();
      const counted = { sections: [], counts: { all: 5, needs: 3 }, sources: [] };
      const quiet = { model: () => counted, counts: () => counted.counts, onDidChange: changed.event, schedule: () => {} };
      const counter = { badge: undefined };
      const lv = new V.SessionListView(vscode, { list: quiet, extensionUri: vscode.Uri.file('/ext'), counter });
      changed.fire();
      const before = counter.badge;
      const shown = viewOf(vscode);
      lv.resolveWebviewView(shown);
      changed.fire();
      const onView = [counter.badge, shown.badge && shown.badge.value];
      shown.gone();
      eq([before, onView, counter.badge && counter.badge.value], [{ value: 3, tooltip: '3 conversations need you' }, [undefined, 3], 3],
        'before the list\'s view is made its count is on the never-shown view, on the list\'s view once it is made, and back when it is gone');
    }
    view.show();
    await wait(0);
    eq([view.sent.length, asked.pop()], [1, ['schedule']], 'and once on screen again, it is sent and the list read again');

    const say = async (m) => { view.say(m); await wait(0); await wait(0); };
    view.sent.length = 0;
    asked.length = 0;
    await say({ kind: 'open', key: 'k1' });
    await say({ kind: 'act', name: 'pin', keys: ['k1', 5, 'k2'] });
    await say({ kind: 'act', name: 'newGroupFrom', keys: ['k1'] });
    await say({ kind: 'groupAct', name: 'newGroup', groupId: '' });
    await say({ kind: 'groupAct', name: 'deleteGroup', groupId: 'g1' });
    await say({ kind: 'rename', key: 'k1', title: 'New' });
    await say({ kind: 'renameGroup', groupId: 'g1', name: 'Named' });
    await say({ kind: 'move', keys: ['k1'], section: 'ungrouped' });
    await say({ kind: 'create', sourceId: 'codex', where: 'sidebar' });
    await say({ kind: 'newSource', sourceId: 'codex', where: 'tab' });
    await say({ kind: 'wantDetail', keys: ['k2'] });
    await say({ kind: 'accountLink', sourceId: 'codex', i: 1 });
    await say({ kind: 'noticeAction', sourceId: 'codex', i: 0 });
    await say({ kind: 'tempAction', key: 'k3', act: 'keep' });
    await say({ kind: 'tempAction', key: 'k3', act: 'remove' });
    await say({ kind: 'tempNext', on: true, seq: 3 });
    await say({ kind: 'tempNext', on: 'yes', seq: 'x' });
    await say({ kind: 'noDelete', rows: [{ key: 'k1', why: 'it is running' }] });
    await say({ kind: 'select', keys: ['k1'] });
    await say({ kind: 'nothing' });
    eq(asked, [['open', 'k1'], ['act', 'pin', ['k1', 'k2'], undefined], ['act', 'newGroupFrom', ['k1'], undefined], ['groupAct', 'newGroup', '', undefined],
      ['groupAct', 'deleteGroup', 'g1', undefined], ['rename', 'k1', 'New'], ['renameGroup', 'g1', 'Named'], ['moveTo', ['k1'], 'ungrouped'],
      ['create', 'codex', 'sidebar', '', { temporary: false }], ['chooseNew', 'codex', 'tab'], ['wantDetail', ['k2']], ['accountLink', 'codex', 1], ['noticeAction', 'codex', 0],
      ['tempAction', 'k3', 'keep'], ['armTemp', true, 3], ['armTemp', false, 0], ['noteNoDelete', [{ key: 'k1', why: 'it is running' }]]],
    'each message of the page goes to the list; keys must be strings, the hourglass is on only for on: true, and a click\'s number is passed only when it is an integer');
    eq([view.sent, v.selection], [[{ type: 'startRenameGroup', groupId: 'g1' }, { type: 'startRenameGroup', groupId: 'g2' }], ['k1']],
      'a new group is put up for naming at once, and the selection is kept');
    {
      /* A menu that offers the agents for a new conversation opening on the page: the list has the window look for their
         programs again. */
      asked.length = 0;
      list.wantAgents = rec('wantAgents');
      await say({ kind: 'agentsWanted' });
      delete list.wantAgents;
      eq(asked, [['wantAgents']], 'a menu of the agents opening on the page has the list look for their programs again');
    }
    /* A create the page numbered is answered once it is done, failed too, so that the page's New bar starts others
       again (session-list-page.js startNew); not before. */
    {
      view.sent.length = 0;
      let done = null;
      list.create = () => new Promise((r) => { done = r; });
      await say({ kind: 'create', id: 7, sourceId: 'codex', where: 'tab' });
      const early = view.sent.slice();
      done('done');
      await wait(0); await wait(0);
      list.create = async () => { throw new Error('no agent'); };
      await say({ kind: 'create', id: 8, sourceId: 'codex', where: 'tab' });
      list.create = rec('create');
      eq([early, view.sent], [[], [{ type: 'created', id: 7 }, { type: 'created', id: 8 }]],
        'a numbered create gets its number back when it finishes or fails, not earlier');
    }
    /* A refused rename sends the unchanged model again, which the page redraws the row from. */
    view.sent.length = 0;
    list.rename = async () => 'refused';
    await say({ kind: 'rename', key: 'k1', title: 'Held' });
    list.rename = async () => 'done';
    await say({ kind: 'rename', key: 'k1', title: 'Fine' });
    const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    eq([view.sent.map((m) => m.type), /r\._row = Object\.assign\(\{\}, r\._row, \{ title \}\); r\._sig = '';/.test(page)], [['model'], true],
      'a refused rename sends the model again at once and a done one does not, and the page drops the row\'s signature as it edits the title');
    /* A name being edited in place when VS Code drops the hidden page: renamed with what the page told last. */
    {
      const renames = () => asked.filter((a) => a[0] === 'rename' || a[0] === 'renameGroup');
      const out = [];
      asked.length = 0;
      list.rename = rec('rename');
      await say({ kind: 'renaming', key: 'k1', title: 'Typ' });
      await say({ kind: 'renaming', key: 'k1', title: 'Typed' });
      view.hide();
      await wait(0);
      out.push(renames());
      view.show();
      asked.length = 0;
      await say({ kind: 'renaming', key: 'k1', title: 'Gone' });
      await say({ kind: 'renaming', key: 'k1', title: '' });
      view.hide();
      await wait(0);
      view.show();
      out.push(renames());
      await say({ kind: 'renaming', key: 'k1', title: 'Entered' });
      await say({ kind: 'rename', key: 'k1', title: 'Entered' });
      view.hide();
      await wait(0);
      view.show();
      out.push(renames());
      asked.length = 0;
      await say({ kind: 'renaming', groupId: 'g1', title: 'Team' });
      view.hide();
      await wait(0);
      view.show();
      await say({ kind: 'renaming', key: 'k2', title: 'Reloaded' });
      await say({ kind: 'ready' });
      await say({ kind: 'renaming', key: 7, title: 'Not a key' });
      view.hide();
      await wait(0);
      view.show();
      out.push(renames());
      eq(out, [[['rename', 'k1', 'Typed']], [], [['rename', 'k1', 'Entered']], [['renameGroup', 'g1', 'Team'], ['rename', 'k2', 'Reloaded']]],
        'a name being edited when the page is hidden is renamed with the words the page told last, once; none once the page said it was over or renamed it itself; a group\'s too, and one a page loaded again leaves');
    }
    /* The rows inside the page's view go to the list, and none once the view is hidden or gone. */
    {
      const got = [];
      list.inView = (k) => { got.push(k); };
      await say({ kind: 'inView', keys: ['k1', 7, 'k2'] });
      view.hide();
      view.show();
      view.gone();
      eq(got, [['k1', 'k2'], [], []], 'the page\'s rows in its view go to the list, string keys only, and the list is told of none once the view is hidden and once it is gone');
    }
  }

  /* ── In the window ── */
  {
    const { vscode, control } = fake.create();
    const folder = tmp('ws');
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
    const plans = new Map();
    const now = Date.now();
    const DAY = 86400e3;
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(tmp('shared'), n),
      planOf: (sourceId, id) => ({ plan: plans.get(id) || null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
    eq(Object.keys(control.state.webviews), [H.VIEW_ID], 'it puts up the session list\'s view');
    Object.assign(control.state.config, { 'agentTower.sessions.archiveAfterDays': -3, 'agentTower.sessions.deleteAfterDays': 99999, 'agentTower.sessions.recentlyClosed': 7.9,
      'agentTower.sessions.deleteArchived': false });
    const ev = new fake.EventEmitter();
    const conv = (id, o) => Object.assign({ sessionId: id, title: id, cwd: folder, running: false, activity: 'stopped', lastActiveAt: now - DAY, lastReplyAt: now - DAY,
      lastUserAt: now - 2 * DAY }, o);
    const src = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], onDidChangeSessions: ev.event,
      listSessions: async () => ({ sessions: [conv('asks'), conv('answered', { lastUserAt: now - 1000 }), conv('old', { lastActiveAt: now - 30 * DAY, lastUserAt: now - 31 * DAY })], cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async () => ({ results: [] }),
      sessionForTab: (t) => (t && t.input && t.input.conv) || null };
    for (const id of ['asks', 'answered', 'old']) plans.set(id, { nodes: [{ title: 'Pick one', state: 'waiting', waitingOn: 'user', question: 'Which?', since: now - 1.5 * DAY }] });
    entries.push({ id: 'codex', source: src });
    await s.list.refresh();
    const m = s.list.model();
    const rows = m.sections.find((x) => x.key === 'ungrouped').rows.map((r) => [r.id, r.dot]).sort();
    eq(rows, [['answered', ''], ['asks', 'red'], ['old', '']],
      'a plan question newer than the user\'s last message counts as asking the user; one answered since does not, nor one in a conversation inactive for weeks');
    const st = s.list.store();
    eq([s.list.deletionDue('codex').asks], [null], 'the settings are read: with agentTower.sessions.deleteArchived off, no deletion is due');
    st.archive([['codex', 'asks']], true);
    st.flush();
    control.state.config['agentTower.sessions.deleteArchived'] = true;
    await s.list.refresh();
    const due = s.list.deletionDue('codex').asks;
    eq(Math.round((due - Math.max(now - DAY, Date.now() - 5000)) / DAY), 3650, 'and held to their limits: at most 3650 days');

    control.setTabs([{ label: 'A', input: { conv: 'asks' } }]);
    control.fireTabs({ closed: [{ label: 'A', input: { conv: 'asks' } }] });
    const after1 = control.state.context[H.CLOSED_KEY];
    control.fireTabs({ closed: [control.fileTab('/x/notes.txt')] });
    eq([after1, control.state.context[H.CLOSED_KEY]], [true, false], 'closing a conversation\'s tab gives Ctrl+Shift+T to the list, closing any other tab gives it back');
    let qp = null;
    control.state.onQuickPick = (x) => { qp = x; };
    s.commands.findConversation();
    await wait(0);
    const first = qp.items.map((i) => i.label);
    const detailAtFirst = qp.matchOnDetail;
    qp.type('ask');
    const detailShort = qp.matchOnDetail;
    qp.type('answ');
    const typed = qp.items.map((i) => [i.label, i.description, i.detail]);
    const detailLong = qp.matchOnDetail;
    qp.accept(qp.items[0]);
    await wait(0);
    eq([first, typed, qp.hidden], [['answered', 'asks', 'old'].sort((a, b) => (a === 'old') - (b === 'old')), [['answered', 'Codex', 'answered']], true],
      'Find Conversation shows the conversations newest first, narrows them to titles or ids holding what is typed, and closes when one is picked');
    eq([detailAtFirst, detailShort, detailLong], [false, false, true],
      'and matchOnDetail stays off until the text is long enough to be looked for in ids');
    const nowhere = await s.commands.newTemporaryConversation();
    const told = control.state.said.find((x) => /can start temporary conversations/.test(x.message));
    eq([nowhere, !!told && told.stamp !== ''], ['nowhere', true],
      'when no agent here can start a temporary conversation, New Temporary Conversation says so in a notification beginning with the time');
    control.state.commands.length = 0;
    await s.commands.reopenClosedConversation();
    eq(control.state.commands.filter((c) => c[0] !== 'setContext'), [['workbench.action.reopenClosedEditor']],
      'with no closed conversation to reopen, Ctrl+Shift+T reopens the editor VS Code would have');
    s.dispose();
  }

  /* ── The window's look for the agents' programs, which the list asks for as a menu of the agents opens ── */
  {
    const { vscode } = fake.create();
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-agents-wanted')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    const shared = tmp('shared-agents-wanted');
    let looked = 0;
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(shared, n),
      planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere', lookForAgents: () => { looked++; return Promise.resolve(); } }, { tickMs: 3600e3 });
    if (typeof s.list.wantAgents === 'function') await s.list.wantAgents();
    eq(looked, 1, 'the window gives the list its look for the agents\' programs');
    s.dispose();
  }

  /* ── agentTower.sessions.newConversationAgents, read by the window and followed as soon as it changes ── */
  {
    const { vscode, control } = fake.create();
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-new-agents')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    const shared = tmp('shared-new-agents');
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(shared, n),
      planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
    const mk = (id) => ({ protocol: 1, id, label: id, features: ['sessions'], onDidChangeSessions: new fake.EventEmitter().event, listSessions: async () => ({ sessions: [], cursor: null }),
      sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: false, own: [] }, runSessionAction: async () => ({ results: [] }), sessionForTab: () => null });
    for (const id of ['claude-code', 'codex']) entries.push({ id, source: mk(id) });
    await s.list.refresh();
    const before = [s.list.model().newSource, s.list.model().newSources];
    let drawn = 0;
    s.list.onDidChange(() => { drawn++; });
    control.state.config['agentTower.sessions.newConversationAgents'] = { claude: false };
    control.changeConfig(['agentTower.sessions.newConversationAgents']);
    await wait(800);
    eq([before, [s.list.model().newSource, s.list.model().newSources], drawn > 0], [['claude-code', ['claude-code', 'codex']], ['codex', ['codex']], true],
      'the window reads the setting, and a change to it draws the New bar and its menus again at once, with the agent turned off left out');
    s.dispose();
  }
};
