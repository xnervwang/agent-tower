// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity's letter icon in each of the four places that draw an agent's icon for its conversations, for
 * test/vscode/chat/run.js on the stand-in agy (lib/agy.js) and the fake backend: none may fall back to the grey circle
 * with a letter that a source with no icon of its own gets (src/page/session-row.js letterLogo). In a dark and a light
 * theme, with an Antigravity conversation answered and stopped:
 *   tab           its chat tab's icon is the file Agent Tower draws for Antigravity's stopped tab, a white A on its
 *                 magenta square (chat/src/host/logo.js tabDrawings), read pixel by pixel
 *   session list  its row starts with that same drawing
 *   New bar       with agentTower.chat.engine antigravity, the New bar's agent button draws Antigravity's framed A, the
 *                 icon of a conversation not started, and its agent menu has Antigravity with that framed A
 *   Supervisor    once the supervisors' table makes it the lead of an OpenCode conversation, the Supervisor panel draws
 *                 its icon as the supervisor's gold crown on the magenta square
 * The engine for new conversations, the table, the channel and the tabs are put back.
 */
const path = require('path');
const agy = require('./agy');
const sessionList = require('./session-list');
const { readIcon, wrongIn, iconName, fileOf, DOT_AT } = require('./tab-icons');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { tabDrawings } = require(path.join(ROOT, 'chat', 'src', 'host', 'logo.js'));
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const TAB_ROW = '#workbench\\.parts\\.editor .tabs-and-actions-container';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const WORKBENCH = { light: 'vs', dark: 'vs-dark' };
const TITLE = 'text Antigravity icons';
const MAGENTA = '#E25FCF';
const GOLD = '#FFD84A';
const svgUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
const DRAWN = tabDrawings(path.join(ROOT, 'chat'), 'antigravity');
const ROW = { light: svgUri(DRAWN.stopped.light), dark: svgUri(DRAWN.stopped.dark) };
const FRAME = { light: svgUri(DRAWN.closed.light), dark: svgUri(DRAWN.closed.dark) };
/* What an image's src is, in words: Antigravity's stopped icon, its framed one, the grey letter, or another. */
const said = (src, which) => (src === ROW[which] ? 'stopped A' : src === FRAME[which] ? 'framed A' : /%23808080|#808080/i.test(decodeURIComponent(String(src || ''))) ? 'the grey letter' : src ? 'another image' : 'none');

/* t: { page, call, ext, check, shot, until, sleep, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const setTheme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const made = [];
  let tabled = false;
  try {
    await call(agy.LISTEN);
    await k.channel({ FAKE_AGY_LOG: path.join(root, 'antigravity-icons.jsonl') });
    const o = await k.open();
    if (o.id) made.push(o.id);
    if (!check(!!o.f, 'antigravity icons: New Antigravity Conversation opens a page', o.id)) return;
    const id = o.id;
    await k.send(o.f, TITLE);
    const done = await until(async () => { const s = await ext('return api.test.snapshot(arg);', id).catch(() => null); return s && s.activity === 'stopped' && s.lastReplyAt && s.title === TITLE ? s : null; }, 30000, 300);
    if (!check(!!done, `antigravity icons: agy answers and names the conversation "${TITLE}"`, await ext('return api.test.snapshot(arg);', id).catch(() => null))) return;
    const iconOf = () => page.evaluate((label) => {
      for (const el of document.querySelectorAll('.tabs-container .tab')) {
        const n = el.querySelector('.label-name');
        if (!n || !n.textContent.startsWith(label)) continue;
        const icon = el.querySelector('.monaco-icon-label-iconpath');
        return icon ? icon.style.backgroundImage : 'no icon element';
      }
      return `no tab labelled ${label}`;
    }, TITLE);
    const sl = sessionList.create({ page, call, until, sleep });
    for (const which of ['dark', 'light']) {
      await setTheme(which);
      // AI1. The tab.
      const want = iconName('antigravity', 'stopped', which);
      const file = await until(async () => (fileOf(await iconOf()) === want ? want : null), 15000, 200);
      check(!!file, `antigravity icons, ${which} theme: the tab's icon is Antigravity's stopped icon (${want})`, await iconOf());
      const url = (/url\("?([^")]+)"?\)/.exec(String(await iconOf())) || [])[1];
      const px = url ? await page.evaluate(readIcon, { url, ...DOT_AT }).catch((e) => ({ error: String(e && e.message) })) : { error: 'no icon URL' };
      const wrong = wrongIn(px, 'antigravity', 'stopped', which);
      check(!wrong.length, `antigravity icons, ${which} theme: the tab's icon is drawn as a white A on a magenta square with no dot`, { wrong, px });
      await clear();
      await page.mouse.move(5, 5);
      const tabPic = { on: page, part: TAB_ROW, features: ['antigravity-icons'], settle: 800,
        expect: `The editor's tab row in a ${which} theme; the tab "${TITLE}" has a small rounded magenta square holding a bold white A as its icon, with no dot. Not: a grey circle with a letter, Antigravity's own logo, or no icon.` };
      if (which === 'dark') await shot('antigravity-icons-01-tab-dark', tabPic); else await shot('antigravity-icons-03-tab-light', tabPic);
      // AI2. The session list's row.
      if (!check(!!await sl.show(), `antigravity icons, ${which} theme: Agent Tower's session list shows`)) continue;
      await sl.themed(which === 'light');
      const src = () => sl.sl.evaluate((x) => { const r = document.querySelector(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify(['antigravity', x])}']`); const img = r && r.querySelector('img.sl-logo-img'); return r ? (img ? img.getAttribute('src') || '' : 'no image') : null; }, id).catch(() => null);
      const row = await until(async () => { const s = await src(); return s === ROW[which] ? s : null; }, 20000, 300);
      check(!!row, `antigravity icons, ${which} theme: the session list's row starts with Antigravity's stopped A, not the grey letter`, said(await src(), which));
      // AI3. The New bar, starting conversations in Antigravity.
      await call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", "antigravity", vscode.ConfigurationTarget.Global); return true;');
      const button = () => sl.sl.evaluate(() => { const b = document.querySelector('.sl-new-agent'); const img = b && b.querySelector('img.sl-logo-img');
        return b ? { label: b.getAttribute('aria-label') || '', src: img ? img.getAttribute('src') || '' : '' } : null; }).catch(() => null);
      const b = await until(async () => { const x = await button(); return x && x.src === FRAME[which] ? x : null; }, 15000, 300);
      const bb = b || await button();
      check(!!b && /Antigravity/.test(b.label), `antigravity icons, ${which} theme: the New bar's agent button names Antigravity and draws its framed A`, bb && { label: bb.label, logo: said(bb.src, which) });
      await sl.sl.locator('.sl-new-agent').click();
      const menu = await until(() => sl.sl.evaluate(() => {
        const box = document.querySelector('.sl-ctx:not(.sl-ctx-sub)');
        return box ? [...box.querySelectorAll('.sl-ctx-item')].map((x) => { const img = x.querySelector('img.sl-logo-img'); return { label: x.textContent.trim(), src: img ? img.getAttribute('src') || '' : '' }; }) : null;
      }), 5000);
      const item = (menu || []).find((x) => x.label.startsWith('Antigravity'));
      check(!!item && item.src === ROW[which], `antigravity icons, ${which} theme: the New bar's agent menu has Antigravity with its filled A, as its rows have it`, (menu || []).map((x) => ({ label: x.label, logo: said(x.src, which) })));
      await sl.away();
      await clear();
      const listPic = { on: page, part: SIDEBAR, features: ['antigravity-icons'],
        expect: `Agent Tower's session list in a ${which} theme with the New bar's agent menu open: the agent button starts with a magenta A in a magenta rounded frame, and the menu's Antigravity item with a filled magenta square holding a white A; among the rows, "${TITLE}" starts with a filled magenta square holding a white A. Not: a grey circle with a letter anywhere, or Antigravity missing from the menu.` };
      if (which === 'dark') await shot('antigravity-icons-02-list-dark', listPic); else await shot('antigravity-icons-04-list-light', listPic);
      await sl.done();
      await call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', engineWas === undefined ? null : engineWas);
    }

    // AI4. The Supervisor panel, with it as an OpenCode conversation's lead.
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
    const docsId = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (docsId) made.push(docsId);
    const df = docsId ? await until(() => k.pageOf(docsId), 30000) : null;
    if (!check(!!df, 'antigravity icons: a new OpenCode conversation opens a page', docsId)) return;
    await df.fill('#input', 'Reply with only the word ready.');
    await df.press('#input', 'Enter');
    const docs = await until(async () => { const c = await agy.listed(call, docsId); return c && c.title && c.title !== 'New conversation' ? c : null; }, 30000, 300) || await agy.listed(call, docsId);
    const plans = await ext('return api.test.plan().dir;');
    await agy.lead(call, { key: `antigravity:${id}`, title: TITLE }, [{ key: `${(docs && docs.sourceId) || 'opencode'}:${docsId}`, name: 'Icons docs', plan: path.join(plans, `${docsId}.json`) }]);
    tabled = true;
    await until(async () => { const c = await agy.listed(call, id); return c && c.steward ? c : null; }, 40000, 500);
    await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
    const icons = await until(async () => {
      for (const fr of page.frames()) {
        try { const r = await fr.evaluate(() => [...document.querySelectorAll('.steward')].map((s) => s.innerHTML)); if (r.some((x) => x.includes(MAGENTA))) return r; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 30000, 500);
    const mine = icons ? icons.find((x) => x.includes(MAGENTA)) : '';
    check(!!mine && mine.includes(GOLD) && !/#808080/i.test(mine), 'antigravity icons: the Supervisor panel draws the Antigravity lead\'s icon as the gold crown on magenta, not the grey letter', icons || 'no Supervisor panel page with a magenta icon');
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
  } finally {
    if (tabled) await agy.unlead(call).catch(() => {});
    for (const x of made) await k.close(x);
    await call(agy.UNLISTEN).catch(() => {});
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', engineWas === undefined ? null : engineWas).catch(() => {});
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
