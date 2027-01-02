// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window steps on Agent Tower's session list (its activity bar container agentTowerSessions, view agentTower.sessions)
 * that check the rows the chat's source (chat/src/host/session-source.js) gives it and the actions it carries out, on the
 * fake backend:
 *
 *   rows       the conversations of the window's folder: the one open here with the solid blue stripe, those closed here
 *              in Recently closed and placed as closed in Ungrouped, one without a message left out.
 *   dots       each of the five, from what another VS Code window reports of its conversations (the window states
 *              chat/src/host/window-states.js reads) and from the plans' questions; one open in that window is dimmed,
 *              and its hover names the window.
 *   actions    rename, the source's own Fork, archive and unarchive, and delete, carried out by OpenCode; Delete on the one
 *              open here says it cannot delete it yet.
 *   reopening  a row of Recently closed, and Find Conversation by part of the id.
 *   New        the New bar's agent of the chat's source, in a tab.
 *   usage      the chat's part of Account & usage.
 *   look       the list in the dark and light themes, a narrow side bar, search and the filter menu, a group and Archived.
 *
 * The conversations these steps make are deleted at the end, so the steps after them find the window as it was.
 */
const fs = require('fs');
const path = require('path');

/* The extension registers its conversations as 'opencode'; those recorded earlier carry 'opencode-plus', OpenCode's
   earlier id (chat/src/host/source-id.js). */
const SOURCES = ['opencode', 'opencode-plus'];
const ours = (r) => SOURCES.includes(r.source);
const OTHER = 'proj-b [SSH: host-b]';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const T = { green: 'A turn is running', ring: 'Background work only', permission: 'Waits for a permission', red: 'Asked which branch to release',
  askRun: 'Asked a question, still working' };

/* The helpers that read and drive the list's page. */
function create({ page, call, until, sleep }) {
  const h = { sl: null };
  h.frame = () => until(async () => {
    for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not that frame */ } }
    return null;
  }, 30000);
  h.show = async () => {
    await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
    await sleep(500);
    h.sl = await h.frame();
    return h.sl;
  };
  h.rows = () => h.sl.evaluate(() => [...document.querySelectorAll('.sl-row')].map((r) => {
    let key = [];
    try { key = JSON.parse(r.dataset.key || '[]'); } catch (_) { /* none */ }
    const sec = r.closest('.sl-section');
    return { source: key[0] || '', id: key[1] || '', title: r.querySelector('.sl-title').textContent, section: sec ? sec.dataset.key : '',
      dot: r.dataset.dot, stripe: r.dataset.stripe, dim: r.classList.contains('sl-elsewhere'), shown: !!r.offsetParent && !r.closest('.sl-hidden'),
      marks: r.querySelector('.sl-marks').textContent, time: (r.querySelector('.sl-time') || {}).textContent || '',
      pinned: !!r.querySelector('.sl-pinned') && !r.querySelector('.sl-pinned').classList.contains('sl-hidden'),
      /* The alarm clock before the title of a conversation a scheduled task will send to (src/page/session-row.js). */
      alarm: !!r.querySelector('.sl-alarm') && !r.querySelector('.sl-alarm').hidden && !!r.querySelector('.sl-alarm svg'),
      alarmTip: (r.querySelector('.sl-alarm') || {}).title || '' };
  }));
  /* Each alarm clock shown before a row's title: its size, the fill of its body, and whether the page is in a light
     theme. */
  h.clocks = () => h.sl.evaluate(() => [...document.querySelectorAll('.sl-row .sl-alarm:not([hidden]) svg.sl-clock')].map((s) => {
    const b = s.getBoundingClientRect(), body = s.querySelector('.sl-al-body');
    return { w: Math.round(b.width), h: Math.round(b.height), body: body ? getComputedStyle(body).fill : '', light: document.body.classList.contains('vscode-light') };
  }));
  h.wait = (fn, ms = 15000) => until(async () => { const r = await h.rows().catch(() => null); return r && fn(r) ? r : null; }, ms);
  h.find = (rs, id, section) => (rs || []).find((r) => r.id === id && (!section || r.section === section));
  h.row = (id, section) => h.sl.locator(SOURCES.map((s) => `${section ? `.sl-section[data-key="${section}"]` : '.sl-section:not([data-key="closed"])'} .sl-row[data-key='${JSON.stringify([s, id])}']`).join(', ')).first();
  h.head = (label) => h.sl.locator('.sl-head').filter({ has: h.sl.locator('.sl-head-label', { hasText: new RegExp(`^${label}$`, 'i') }) }).first();
  h.expand = async (label) => { const x = h.head(label); if (!await x.evaluate((e) => e.parentElement.classList.contains('sl-open'))) await x.click(); };
  h.collapse = async (label) => { const x = h.head(label); if (await x.evaluate((e) => e.parentElement.classList.contains('sl-open'))) await x.click(); };
  h.menu = () => until(() => h.sl.evaluate(() => {
    const b = document.querySelector('.sl-ctx:not(.sl-ctx-sub)');
    return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => x.textContent.replace('›', '').replace('✓', '').trim()) : null;
  }), 5000);
  h.item = (label, sub = false) => h.sl.locator(sub ? '.sl-ctx-sub .sl-ctx-item' : '.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item').filter({ hasText: label }).first();
  /* The filter button's menu: choose() opens it unless it is open and ticks or unticks each choice named ('active',
     'needs', 'working', 'completed', 'open', 'closed', 'pinned', 'scheduled'); count() reads a choice's count while it is
     open, and ticked() whether it is ticked; done() closes it. */
  h.ticked = (k) => h.sl.evaluate((k) => { const b = document.querySelector(`.sl-ctx-filter [data-filter="${k}"]`); return b ? b.getAttribute('aria-checked') === 'true' : null; }, k).catch(() => null);
  h.choose = async (...ks) => {
    if (!await h.sl.evaluate(() => !!document.querySelector('.sl-ctx-filter'))) await h.sl.locator('.sl-tools .sl-tool').click();
    for (const k of ks) await h.sl.locator(`.sl-ctx-filter [data-filter="${k}"]`).click();
  };
  h.count = (k) => h.sl.evaluate((k) => Number((document.querySelector(`.sl-ctx-filter [data-filter="${k}"] .sl-ctx-count`) || {}).textContent || 0), k).catch(() => 0);
  h.done = async () => { for (let i = 0; i < 3 && await h.sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await page.keyboard.press('Escape'); };
  h.act = async (id, what, section) => { const r = h.row(id, section); await r.hover(); await r.locator(`.sl-act[data-act="${what}"]`).click(); await h.away(); };
  h.hover = () => h.sl.evaluate(() => { const x = document.querySelector('.sl-hover'); return x && !x.classList.contains('sl-hidden') ? x.textContent : ''; });
  /* The words of the hover of row `id` (outside Recently closed), which name each place it is open in, for the detail
     of a failed check; '' when the row is not there or no hover came. */
  h.hoverOf = async (id) => {
    try {
      await h.row(id).hover({ timeout: 3000 });
      const tip = await until(async () => (await h.hover()) || null, 4000, 200);
      await h.away();
      return tip || '';
    } catch (_) { return ''; }
  };
  h.notice = () => h.sl.evaluate(() => [...document.querySelectorAll('.sl-notice')].filter((n) => n.offsetParent).map((n) => ({ text: n.querySelector('.sl-note-text').textContent,
    buttons: [...n.querySelectorAll('.sl-note-btn')].map((b) => b.textContent), logo: (n.querySelector('.sl-logo-img') || {}).alt || '' })));
  h.box = () => page.locator(SIDEBAR);
  /* A row's hover box stays up until the pointer leaves the row inside the list, so the pointer first goes to an empty
     spot of the list's page, searched from the bottom up since a full list reaches the bottom, then out of the window's
     way. */
  h.away = async () => {
    const frame = h.sl ? await h.sl.frameElement().then((e) => e.boundingBox()).catch(() => null) : null;
    const spot = frame ? await h.sl.evaluate(() => {
      const busy = (e) => !e || !!e.closest('.sl-row, .sl-hover, .sl-head, .sl-tools, .sl-ctx, .sl-new, .sl-notice, button, input, a');
      const x = Math.round(document.documentElement.clientWidth / 2);
      for (let y = document.documentElement.clientHeight - 4; y > 0; y -= 4) if (!busy(document.elementFromPoint(x, y))) return { x, y };
      return null;
    }).catch(() => null) : null;
    if (spot) { await page.mouse.move(frame.x + spot.x, frame.y + spot.y); await sleep(400); }
    await page.mouse.move(5, 5);
    await sleep(200);
  };
  /* Agent Tower tells about a conversation waiting for a permission in a notification, which would cover part of the
     window in the pictures. `waitFor` is the text of a notification to wait for before clearing them all, since it comes
     a moment after the list shows the conversation waiting. */
  h.quiet = async (waitFor) => {
    if (waitFor) await until(() => page.evaluate((w) => [...document.querySelectorAll('.notifications-toasts .notification-toast')].some((t) => t.innerText.includes(w)), waitFor), 15000);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  };
  /* Whether the list's page has been drawn in the light or dark theme. */
  h.themed = (light) => until(() => h.sl.evaluate((l) => document.body.classList.contains(l ? 'vscode-light' : 'vscode-dark'), light), 15000);
  h.frontId = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  h.close = (id) => call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id).catch(() => false);
  /* Waits until the chat page of conversation `id` has loaded: its scripts ran and it shows the conversation's state
     (body[data-status]). VS Code's webview service worker serves at most 32 resource requests of every chat page at
     once (maxActiveHostResourceResponseBodies), and a request of a page closed before its answer came holds its place
     for 30 s, the requests queued behind it with it; a tab closed as soon as it is in front leaves every chat page
     opened after it, in this window and after a reload, without its scripts and styles for minutes. So a tab these
     steps open is closed once its page has loaded, as a user would close it. */
  h.loaded = (id) => until(async () => {
    for (const f of page.frames()) {
      if (await f.evaluate((x) => !!document.body && document.body.dataset.conversation === x && !!document.body.dataset.status, id).catch(() => false)) return true;
    }
    return null;
  }, 30000);
  h.closeLoaded = async (id) => { await h.loaded(id); return h.close(id); };
  /* The agent the New bar starts conversations in now, by the label of its button. */
  h.newAgent = () => h.sl.evaluate(() => {
    const b = document.querySelector('.sl-new-agent');
    const m = /start in (.+?)\. Click/.exec((b && (b.getAttribute('aria-label') || b.title)) || '');
    return m ? m[1] : '';
  }).catch(() => '');
  /* A new conversation of agent `label` (as the New bar's menu names it) from New in tab, the bar's hourglass left as it
     is: the session id of the tab it opens in front, once its page has loaded, or '' when none came. A step can send it
     its first message with api.test.send under that id, as lib/temp-mark.js does; a Codex page opened by New Codex
     Conversation waits for its first message instead, which starts another conversation in its tab (lib/cx-firstsend.js). */
  h.newIn = async (label) => {
    if (!await h.show()) return '';
    if ((await h.newAgent()) !== label) {
      await h.sl.locator('.sl-new-agent').click();
      const agents = await h.menu();
      if (!agents || !agents.includes(label)) { await page.keyboard.press('Escape'); return ''; }
      await h.item(label).click();
      if (!await until(async () => ((await h.newAgent()) === label ? true : null), 5000)) return '';
    }
    const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom).map((t) => t.input.uri.path.split("/")[1]);').catch(() => []);
    const before = await tabs();
    const was = await h.frontId().catch(() => '');
    await h.sl.locator('.sl-new-half[data-where="tab"]').click();
    const id = await until(async () => { const f = await h.frontId().catch(() => ''); return f && f !== was && !before.includes(f) ? f : null; }, 30000);
    if (id) await h.loaded(id).catch(() => null);
    return id || '';
  };
  /* The side bar's width, dragged by its edge. */
  h.width = async (want) => {
    const edge = await page.evaluate(() => {
      const b = document.getElementById('workbench.parts.sidebar').getBoundingClientRect();
      const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
        .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.right) < 4);
      return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
    });
    if (!edge) return 0;
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x + (want - edge.width), edge.y, { steps: 10 });
    await page.mouse.up();
    await sleep(500);
    return page.evaluate(() => Math.round(document.getElementById('workbench.parts.sidebar').getBoundingClientRect().width));
  };
  return h;
}

/* At the start, before any conversation: the list with no OpenCode rows. */
async function empty(ctx) {
  const { check, shot } = ctx;
  const h = create(ctx);
  check(!!await h.show(), "Agent Tower's session list opens in its own container");
  if (!h.sl) return;
  const rows = await h.wait((r) => !r.some(ours), 10000);
  check(!!rows, 'with no conversation yet, it has no OpenCode rows', rows);
  await h.away();
  await shot('01-sessions-empty', { features: ['session list', 'empty list'],
    expect: 'The side bar shows Agent Tower\'s session list with nothing in it yet: at the top a New bar (an agent logo with a caret, then New in tab and New in sidebar, and at its right end an hourglass button for a temporary conversation), and no filter button under it. No conversation rows, no error and no notice.',
    part: SIDEBAR });
}

/*
 * The steps with conversations, at a point where `sessionId` is open in this window's tab in front and some
 * conversations of the folder were closed here. `plans` is the plans folder, `home` the extension's own folder.
 */
async function run(ctx, { sessionId, folder, plans, home, setTheme }) {
  const { page, call, ext, check, shot, until, sleep } = ctx;
  const h = create(ctx);
  const made = [];
  const winState = path.join(home, 'windows', `${process.pid}.json`);
  const winEntry = path.join(plans, 'windows', `${process.pid}.json`);
  const planOf = (id) => path.join(plans, `${id}.json`);
  const changed = () => ext('return api.test.sessionsChanged();');
  const opencode = async () => ((await ext('return api.test.sessions();')) || []);
  try {
    /* Five conversations of the folder, each with a message, closed again. */
    for (const title of Object.values(T)) {
      const before = await h.frontId();
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
      const id = await until(async () => { const f = await h.frontId(); return f && f !== before ? f : null; }, 30000);
      if (!id) break;
      made.push(id);
      await ext('return api.test.send(arg[0], arg[1]);', [id, `Say: ${title}`]);
      await until(async () => { const s = await ext('return api.test.snapshot(arg);', id); return s && s.activity === 'stopped' && s.lastReplyAt; }, 20000);
      await ext('return api.test.source.runSessionAction("rename", [arg[0]], { title: arg[1] });', [id, title]);
      await h.closeLoaded(id);
      await until(async () => !(await ext('return !!api.test.snapshot(arg);', id)), 10000);
    }
    check(made.length === 5, 'five more conversations are made and closed', made);
    if (made.length < 5) return;
    /* A new conversation with no message yet, open here, is listed as New conversation; once its tab closes before its
       first message, it leaves the list. */
    {
      const before = await h.frontId();
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
      const fresh = await until(async () => { const f = await h.frontId(); return f && f !== before ? f : null; }, 30000);
      await h.show();
      const listedNew = !!fresh && !!h.sl && await h.wait((r) => { const x = h.find(r, fresh, 'ungrouped'); return !!x && x.title === 'New conversation' && x.stripe === 'here'; }, 15000);
      check(!!listedNew, 'an open new conversation with no message yet is listed in Ungrouped as New conversation, with the solid stripe',
        fresh && h.sl ? (await h.rows()).filter((r) => r.id === fresh) : { fresh });
      if (fresh) {
        await h.closeLoaded(fresh);
        check(!!await h.wait((r) => !h.find(r, fresh), 15000), 'and once its tab closes before its first message, it is not listed any more');
      }
    }
    const [green, ring, permission, red, askRun] = made;
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', sessionId);
    await until(async () => ((await h.frontId()) === sessionId) || null, 15000);

    // The rows.
    await h.show();
    if (!h.sl) { check(false, "Agent Tower's session list opens"); return; }
    const rows = await h.wait((r) => (h.find(r, sessionId, 'ungrouped') || {}).stripe === 'here' && made.every((id) => h.find(r, id, 'ungrouped')), 25000);
    check(!!rows, "the list has this window's OpenCode conversations in Ungrouped, the one open here with the solid stripe", rows || await h.rows());
    if (!rows) return;
    const closed = rows.filter((r) => ours(r) && r.section === 'closed').map((r) => r.id);
    check(made.every((id) => closed.includes(id)) && made.every((id) => (h.find(rows, id, 'ungrouped') || {}).stripe === 'closed'),
      'those closed here are in Recently closed too, and are placed as closed in Ungrouped', rows.filter((r) => made.includes(r.id)).map((r) => [r.title, r.section, r.stripe]));
    const listed = (await ext('return api.test.source.listSessions({ folders: [arg] });', folder)) || { sessions: [] };
    const blank = listed.sessions.filter((s) => s.kind === 'empty').map((s) => s.sessionId);
    check(!blank.length || !rows.some((r) => blank.includes(r.id)), 'a conversation without a message is left out while background conversations are hidden', { blank });

    // The five rows' dots: another VS Code window reports four of them, two have a question waiting in their plan, asked
    // after their last message.
    const now = Date.now();
    const iso = (t) => new Date(t).toISOString();
    const ask = { title: 'Release', nodes: [{ title: 'Pick the branch', state: 'waiting', waitingOn: 'user', question: 'Main or the hotfix branch?',
      opened: iso(now - 3600e3), since: iso(now), asked: iso(now) }] };
    for (const id of [red, askRun]) fs.writeFileSync(planOf(id), JSON.stringify(ask));
    fs.mkdirSync(path.dirname(winState), { recursive: true });
    fs.writeFileSync(winState, JSON.stringify({ format: 1, pid: process.pid, at: now, conversations: [
      { sessionId: green, title: T.green, activity: 'working', running: true },
      { sessionId: ring, title: T.ring, activity: 'background', running: true, background: [{ kind: 'command', title: 'sleep 600', pid: 4242 }] },
      { sessionId: permission, title: T.permission, activity: 'waiting', running: true, waitingFor: { kind: 'permission', tool: 'bash' } },
      { sessionId: askRun, title: T.askRun, activity: 'working', running: true }] }));
    fs.mkdirSync(path.dirname(winEntry), { recursive: true });
    fs.writeFileSync(winEntry, JSON.stringify({ at: now, pid: process.pid, name: OTHER, sessions: [green, ring, permission, askRun] }));
    await changed();
    const dots = await h.wait((r) => [['green', green], ['greenRing', ring], ['red', permission], ['red', red], ['green', askRun]].every(([d, id]) => (h.find(r, id, 'ungrouped') || {}).dot === d)
      && [green, ring, permission, askRun].every((id) => (h.find(r, id, 'ungrouped') || {}).dim), 20000);
    check(!!dots, 'the dot on each of the five OpenCode rows: green for a running turn and, as the tab draws it, for a plan question during a turn; a green ring for background work only; red for a waiting permission and for a plan question after the turn stopped',
      (dots || await h.rows()).filter((r) => made.includes(r.id)).map((r) => [r.title, r.dot, r.stripe, r.dim]));
    check(!!dots && [green, ring, permission, askRun].every((id) => h.find(dots, id, 'ungrouped').stripe === 'elsewhere') && !h.find(dots, red, 'ungrouped').dim,
      'the four open in the other VS Code window are dimmed with the outlined stripe, their dots kept; the one not open anywhere is not dimmed');
    await h.collapse('Recently closed').catch(() => {});
    await h.quiet(`"${T.permission}" is waiting for you`);
    await h.away();
    await shot('06-sessions-dark', { features: ['session list', 'state dots', 'row stripes'],
      expect: `Agent Tower's session list in the dark theme with OpenCode conversations in UNGROUPED, each row starting with the OpenCode mark (an upright rectangular frame with the lower two thirds of its inside filled faintly): "${T.green}" with a filled green dot at the logo's top right, "${T.ring}" with a hollow green ring, "${T.permission}" with a filled red dot, "${T.red}" with a filled red dot, "${T.askRun}" with a filled green dot; no dot is a hollow red ring. The conversation open here has a solid dark blue stripe at its start and a blue tint behind it; the four open in another window have an outlined stripe and greyed title and logo, their dots not greyed.`,
      part: SIDEBAR });
    await shot('06a-sessions-elsewhere', { features: ['open elsewhere'],
      expect: `The same list as in the picture before. The rows "${T.green}", "${T.ring}", "${T.permission}" and "${T.askRun}" stand out as open somewhere else at a glance: an outlined stripe at the row's start and a greyed title and logo, while "${T.red}" and the conversation open here are not greyed. Judge whether that mark is noticeable without being told to look for it.`,
      part: SIDEBAR });
    await h.quiet();
    await h.row(green).hover();
    const tip = await until(async () => { const t = await h.hover(); return t.includes(OTHER) && t; }, 6000);
    check(!!tip && tip.includes(green), 'the hover of one open in another window names that window and the session id', tip || await h.hover());
    await shot('06b-sessions-hover', { features: ['row hover'],
      expect: `A hover box under the row "${T.green}": OpenCode · Ungrouped, its session id ${green}, when it started and was last active, and that it is open in the VS Code window "${OTHER}".`,
      part: SIDEBAR });
    await h.away();

    // Themes and width.
    if (setTheme) {
      check(await setTheme('Default Light Modern', 'vs') && !!await h.themed(true), 'the window and the list switch to the light theme');
      await h.wait((r) => (h.find(r, green, 'ungrouped') || {}).dot === 'green', 10000);
      await h.quiet();
      await h.away();
      await shot('06c-sessions-light', { features: ['session list', 'light theme'],
        expect: 'The same list in the light theme: dark text on a light background, the OpenCode marks drawn dark on the light rows, the five dots in the same colours as in the dark theme, the stripes visible and the four rows open elsewhere still greyed.',
        unchanged: 'The rows and their order.', part: SIDEBAR });
      check(await setTheme('Default Dark Modern', 'vs-dark') && !!await h.themed(false), 'and back to the dark theme');
    }
    const wide = await page.evaluate(() => Math.round(document.getElementById('workbench.parts.sidebar').getBoundingClientRect().width));
    const narrow = await h.width(230);
    const fits = await h.sl.evaluate(() => [...document.querySelectorAll('.sl-row')].filter((r) => r.offsetParent).every((r) => r.scrollWidth <= r.clientWidth + 1));
    check(narrow > 0 && narrow <= 260 && fits, 'in a narrow side bar the rows still fit their width', { wide, narrow, fits });
    await h.quiet();
    await h.away();
    await shot('06d-sessions-narrow', { features: ['narrow side bar'],
      expect: 'The list in a narrow side bar of about 230 pixels: long titles end in an ellipsis, the relative time stays at the right, the logos and dots are whole, nothing overlaps.',
      part: SIDEBAR });
    await h.width(wide);

    // Back to quiet.
    for (const f of [winState, winEntry, planOf(red), planOf(askRun)]) { try { fs.unlinkSync(f); } catch (_) { /* not there */ } }
    await changed();
    check(!!await h.wait((r) => made.every((id) => { const x = h.find(r, id, 'ungrouped'); return x && x.dot === 'none' && !x.dim; }), 20000),
      'once that window goes and the questions are answered, the rows have no dot and are not dimmed');

    // Actions, carried out by OpenCode.
    await h.act(green, 'rename');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Renamed from the list');
    await page.keyboard.press('Enter');
    const renamed = await until(async () => (await opencode()).some((s) => s.id === green && s.title === 'Renamed from the list'), 10000);
    check(!!renamed && !!await h.wait((r) => (h.find(r, green, 'ungrouped') || {}).title === 'Renamed from the list'), 'Rename on a row changes the title in OpenCode');
    await h.row(green).click({ button: 'right' });
    const items = await h.menu();
    check(!!items && items.includes('Fork Conversation') && items.includes('Rename') && items.includes('Archive') && items.includes('Delete...'),
      'an OpenCode row\'s menu has its own Fork Conversation, Rename and Archive, and Delete though it is not archived', items);
    const before = await h.frontId();
    await h.item('Fork Conversation').click();
    const fork = await until(async () => { const f = await h.frontId(); return f && f !== before && !made.includes(f) ? f : null; }, 20000);
    check(!!fork && (await opencode()).some((s) => s.id === fork), 'Fork Conversation makes a copy in OpenCode and opens it in a tab', fork);
    if (fork) { made.push(fork); await h.closeLoaded(fork); }
    await h.show();
    await h.act(ring, 'archive');
    check(!!await h.wait((r) => h.find(r, ring, 'archived') && !h.find(r, ring, 'ungrouped')), 'Archive moves it to Archived');
    await h.expand('Archived sessions');
    await h.row(ring, 'archived').click({ button: 'right' });
    const archivedItems = await h.menu();
    check(!!archivedItems && archivedItems.includes('Delete...'), 'an archived OpenCode conversation\'s menu offers Delete', archivedItems);
    await h.item('Delete...').click();
    const confirm = await until(() => page.evaluate(() => { const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return d ? d.innerText : null; }), 8000);
    check(!!confirm && confirm.includes(T.ring) && /OpenCode/.test(confirm), 'deleting asks first, naming the conversation and saying what goes with it', confirm);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
    const gone = await until(async () => !(await opencode()).some((s) => s.id === ring), 10000);
    check(!!gone && !!await h.wait((r) => !h.find(r, ring)), 'Delete removes it from OpenCode and from the list');
    if (gone) made.splice(made.indexOf(ring), 1);
    await h.act(sessionId, 'archive');
    await h.wait((r) => h.find(r, sessionId, 'archived'));
    await h.row(sessionId, 'archived').click({ button: 'right' });
    const hereItems = await h.menu();
    check(!!hereItems && hereItems.includes('Delete...'), 'the menu of a conversation open in this window has Delete too', hereItems);
    await h.item('Delete...').click();
    const held = await until(() => page.evaluate(() => { const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return d ? d.innerText : null; }), 8000);
    check(!!held && /Can’t delete “.*” yet/.test(held) && held.includes('A chat has it open. Close that chat, or start a new session there.'),
      'which says it cannot delete it yet, since a chat has it open, as the Claude Code panel does', held);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^OK$/ }).first().click().catch(() => {});
    check(!!await h.wait((r) => h.find(r, sessionId, 'archived')), 'and it stays');
    await h.act(red, 'archive');
    await h.wait((r) => h.find(r, red, 'archived'));
    await h.away();
    await shot('06e-sessions-archived', { features: ['archived'],
      expect: `The ARCHIVED SESSIONS section expanded under Ungrouped, listing the conversation open here (with its solid stripe) and "${T.red}", each with the OpenCode mark.`,
      part: SIDEBAR });
    await h.act(sessionId, 'unarchive', 'archived');
    await h.act(red, 'unarchive', 'archived');
    check(!!await h.wait((r) => h.find(r, sessionId, 'ungrouped') && h.find(r, red, 'ungrouped')), 'Unarchive puts them back in Ungrouped');
    await h.collapse('Archived sessions').catch(() => {});

    // A group.
    await call('await vscode.commands.executeCommand("agentTower.newSessionGroup"); return true;');
    if (await until(() => h.sl.evaluate(() => !!document.querySelector('.sl-head-label.sl-editing')), 8000)) {
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('OpenCode work');
      await page.keyboard.press('Enter');
    }
    /* The page writes the typed name into the header at once; the menus take group names from the model, so wait for
       the model that carries the new name before opening one. */
    const group = await until(() => h.sl.evaluate(() => { const s = [...document.querySelectorAll('.sl-section[data-kind="group"]')].find((x) => x.querySelector('.sl-head-label').textContent === 'OpenCode work' && x._s && x._s.label === 'OpenCode work'); return s && s.dataset.key; }), 8000);
    if (group) {
      await h.row(permission).click({ button: 'right' });
      /* A click opens the submenu, beside the menu or, in a narrow side bar, in its place. */
      await h.item('Add to Group').click();
      await h.item('OpenCode work', true).click();
      check(!!await h.wait((r) => h.find(r, permission, group)), 'an OpenCode conversation can be added to a group');
      await h.away();
      await shot('06f-sessions-group', { features: ['groups'],
        expect: `Sections in this order: OPENCODE WORK (a folder icon, count 1) holding "${T.permission}", then UNGROUPED with the other OpenCode conversations, among them the two just unarchived, and no ARCHIVED SESSIONS section, since it is now empty. Each section header is a band with a line above and below.`,
        part: SIDEBAR });
      await h.head('OpenCode work').click({ button: 'right' });
      await h.item('Delete Group').click();
      /* A group that holds conversations goes only once VS Code's modal box is answered (src/session-list.js). */
      const asked = await until(() => page.evaluate(() => { const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return d ? d.innerText : null; }), 8000);
      check(!!asked && asked.includes('OpenCode work') && /moves to Ungrouped/.test(asked), 'Delete Group asks first, naming the group and saying its conversation moves to Ungrouped', asked);
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
      check(!!await h.wait((r) => h.find(r, permission, 'ungrouped')), 'and once it is answered, the group goes and its conversation is back in Ungrouped');
    } else check(false, 'New Group makes a group named as typed');

    // Recently closed and Find Conversation.
    await h.expand('Recently closed');
    await h.away();
    await shot('06k-sessions-closed', { features: ['recently closed'],
      expect: 'A RECENTLY CLOSED section with a clock icon near the top of the list, expanded, listing OpenCode conversations whose tabs closed in this window, the latest first, each with "closed now" or "closed Nm" at the right and no stripe at its start; their rows in Ungrouped have no stripe either.',
      part: SIDEBAR });
    await h.row(permission, 'closed').click();
    await h.away();
    check(!!await until(async () => ((await h.frontId()) === permission) || null, 15000), 'a row of Recently closed opens that conversation again in a tab');
    await h.closeLoaded(permission);
    await sleep(500);
    await call('vscode.commands.executeCommand("agentTower.findConversation"); return true;');
    await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 15000 }).catch(() => {});
    await page.keyboard.type(red.slice(4, 14));
    const picks = await until(async () => {
      const r = await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].filter((x) => x.offsetParent).map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
      return r.length === 1 && r[0].includes(T.red) ? r : null;
    }, 10000);
    await shot('06g-find-conversation', { features: ['find by session id'],
      expect: `Agent Tower's Find Conversation box at the top, holding part of an OpenCode session id, with one match below: "${T.red}" with OpenCode beside it.`,
      part: '.quick-input-widget' });
    await page.keyboard.press('Enter');
    check(!!picks && !!await until(async () => ((await h.frontId()) === red) || null, 15000), "Agent Tower's Find Conversation matches part of an OpenCode session id and opens the conversation", picks);
    await h.closeLoaded(red);
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', sessionId);
    await until(async () => ((await h.frontId()) === sessionId) || null, 15000);

    // Search and Open in the filter menu.
    await h.show();
    await call('await vscode.commands.executeCommand("agentTower.searchSessions"); return true;');
    await until(() => h.sl.evaluate(() => document.activeElement && document.activeElement.tagName === 'INPUT'), 5000);
    await page.keyboard.type('permission');
    const searched = await h.wait((r) => { const s = r.filter((x) => x.shown && x.section !== 'closed'); return s.length === 1 && s[0].id === permission; }, 10000);
    check(!!searched, 'Search keeps only the OpenCode conversation whose title matches', (searched || await h.rows()).filter((x) => x.shown).map((x) => x.title));
    await h.away();
    await shot('06h-sessions-search', { features: ['search'],
      expect: `A search box under the filter button holding "permission", and only "${T.permission}" left among the conversations, with "permission" highlighted in its title; it may show once more in RECENTLY CLOSED, since its tab was closed in this window.`,
      part: SIDEBAR });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await h.choose('open');
    const onlyOpen = await h.wait((r) => { const s = r.filter((x) => x.shown && x.section !== 'closed'); return s.length === 1 && s[0].id === sessionId; }, 10000);
    check(!!onlyOpen, 'Open in the filter menu keeps only the conversation open here', (onlyOpen || await h.rows()).filter((x) => x.shown).map((x) => x.title));
    await h.choose('open');
    await h.done();

    // Account & usage.
    const acct = await until(() => h.sl.evaluate(() => {
      const a = document.querySelector('.sl-section[data-key="account"]');
      return a && !a.classList.contains('sl-hidden') && /Provider/.test(a.innerText) && a.innerText;
    }), 15000);
    if (acct === null || acct === false) await h.expand('Account & usage').catch(() => {});
    const acctText = acct || await until(() => h.sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return a && /Provider/.test(a.innerText) && a.innerText; }), 10000);
    check(!!acctText && /Provider/.test(acctText) && /Model/.test(acctText) && /This conversation/i.test(acctText) && /Cost/.test(acctText) && /Tokens/.test(acctText),
      'Account & usage has an OpenCode part: the provider and model, and the cost and tokens of the conversation in front', acctText);
    await h.away();
    await shot('06i-sessions-account-open', { features: ['Account & usage'],
      expect: 'An ACCOUNT & USAGE section at the top of the list, expanded, with an OpenCode block headed by its mark: Provider and Model rows, "Today, all conversations" with a cost, and "This conversation" with its title, a Cost and a Tokens row.',
      part: SIDEBAR });
    await h.collapse('Account & usage').catch(() => {});
    await h.away();
    await shot('06j-sessions-account-closed', { features: ['Account & usage'],
      expect: 'The ACCOUNT & USAGE header collapsed to one band with its chevron pointing right, and the sections below it moved up.', part: SIDEBAR });

    // The New bar.
    await h.sl.locator('.sl-new-agent').click();
    const agents = await h.menu();
    const agentTip = await h.sl.evaluate(() => ((b) => (b ? b.getAttribute('aria-label') || b.title : ''))(document.querySelector('.sl-new-agent')));
    /* The chat's source names itself after the extension (chat/src/brand.js displayName). */
    const label = (await ext('return api.test.source.label;').catch(() => '')) || 'Agent Tower';
    check(!!agents && agents.includes(label), `the New bar's logo lists the chat's source, ${label}, among the agents`, { agents, agentTip, label });
    if (agents) await h.item(label).click().catch(() => {});
    else await page.keyboard.press('Escape');
    await until(() => h.sl.evaluate((l) => ((b) => (b.getAttribute('aria-label') || b.title).includes(`start in ${l}.`))(document.querySelector('.sl-new-agent')), label), 5000);
    const was = await h.frontId();
    await h.sl.locator('.sl-new-half[data-where="tab"]').click();
    const fresh = await until(async () => { const f = await h.frontId(); return f && f !== was && /^ses_/.test(f) ? f : null; }, 20000);
    check(!!fresh, "New in tab, with the chat's source picked, opens a new conversation in an editor tab", fresh);
    if (fresh) { made.push(fresh); await h.closeLoaded(fresh); }
  } finally {
    for (const f of [winState, winEntry]) { try { fs.unlinkSync(f); } catch (_) { /* not there */ } }
    for (const id of made) {
      await h.close(id);
      await ext('return api.test.source.runSessionAction("delete", [arg], {});', id).catch(() => {});
    }
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', sessionId).catch(() => {});
    await sleep(500);
  }
}

/* In Restricted Mode: Agent Tower's note, and no OpenCode rows since this extension has not started. */
async function restricted(ctx) {
  const { check, shot } = ctx;
  const h = create(ctx);
  await h.show();
  if (!h.sl) { check(false, "in Restricted Mode Agent Tower's session list opens"); return null; }
  const note = await ctx.until(async () => { const n = await h.notice(); return n.find((x) => /Restricted Mode/.test(x.text)) || null; }, 20000);
  const rows = await h.rows();
  check(!!note && note.buttons.includes('Manage Workspace Trust') && !rows.some(ours),
    'in Restricted Mode the session list says so, with a Manage Workspace Trust button, and has no OpenCode rows', { note, rows });
  await h.away();
  await shot('R2-sessions-restricted', { features: ['Restricted Mode', 'session list'],
    expect: 'Agent Tower\'s session list in Restricted Mode: a note above it saying the list shows conversations and changes nothing, that some agents start only in a trusted workspace, with a Manage Workspace Trust button; no OpenCode rows.',
    part: SIDEBAR });
  return h;
}

module.exports = { create, empty, run, restricted, SOURCES };
