// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The day's Agent Tower tip (chat/media/tower-tips.js) on the stand-ins, with agentTower.chat.dailyTip turned on (the
 * run turns it off for every other step, test/vscode/chat/run.js writeSettings):
 *   TT1  an OpenCode conversation answered, so that a message has been sent and the folder lists a conversation
 *   TT2  a new Claude Code conversation's page: under the wordmark the day's tip, its link to this version's handbook in
 *        the link colour, Recent sessions 16px under it, at most two lines; the tip with Ctrl F drawn as two key caps in
 *        the line's colour; the same tip in Chinese in Light Modern
 *   TT3  agentTower.chat.dailyTip off and on again: the page takes back its own line, then the tip, without a reload
 *   TT4  a new Codex, OpenCode and Antigravity conversation's page: the same tip under the wordmark
 *   TT5  the chat sidebar's home page (New Conversation starts OpenCode): the same tip right over the message box; every
 *        tip in each language drawn there in turn, each on two lines at most in a side bar as wide as this test's
 * The link is not clicked: it opens the browser. Settings, channels, the theme and the tabs opened are put back, and
 * the secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');
const { capsFramed } = require('./claude-empty-tips');
const SP = require('./screen-px');
const { sideLeftAsFound } = require('./editor-room');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CLAUDE_STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const AGY_STAND_IN = path.join(REPO, 'test', 'fake-agy.js');
const VIEW = 'agentTower.chat.chat';
const EDITOR = '#workbench\\.parts\\.editor';
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const ASK = 'Reply with only the word towertip.';
/* A line of the chat sidebar's home page this wide or wider, as in the side bar of a Linux or a Windows window of this
   test (about 268px), takes a tip and its link on two lines at most; a narrower one, as in a macOS window zoomed out,
   on three, as the Claude Code panel's own tips take there. */
const WIDE = 260;
const HANDBOOK = /^https:\/\/github\.com\/xnervwang\/agent-tower\/blob\/v\d+\.\d+\.\d+\/docs\/[a-z-]+\.md#[a-z0-9-]+$/;
const TT = require(path.join(REPO, 'chat', 'media', 'tower-tips.js'));

/* The ids of the tips days `from` to `to` pick (TT.dayOf numbers), each once: a page drew the tip of the day it drew it
   on, which is one of these when it drew it after day `from` began and was read on day `to`. Past midnight a page
   opened later draws the next day's tip, so a check of a tip against the day's takes the days the step has run on. */
function dayTips(from, to, skip = []) {
  const out = [];
  for (let d = from; d <= to; d++) {
    const t = TT.pick(d, skip);
    if (t && !out.includes(t.id)) out.push(t.id);
  }
  return out;
}

/* In a page: the line the tip is drawn in (`sel`), what it shows, and where it is beside the list under it. `force` is
   { id, lang } to draw that tip in that language first, as the day it comes on would; `back` draws the day's tip again. */
function readLine({ sel, force, back }) {
  const TT = window.TowerTips;
  const p = document.querySelector(sel);
  if (!TT || !p) return { missing: !TT ? 'TowerTips' : sel };
  const info = TT.infoOf(document.body.dataset.towerTip);
  const open = () => {};
  if (force) {
    const today = TT.dayOf(new Date());
    let day = today;
    while (day < today + 400 && TT.pick(day, info.skip).id !== force.id) day++;
    const u = new Date(day * 86400000);
    TT.paint({ p, doc: document, info: { ...info, lang: force.lang || info.lang, sent: true }, now: new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), 12), mac: /^Mac/.test(navigator.platform || ''), open });
  }
  if (back) TT.paint({ p, doc: document, info: { ...info, sent: true }, now: new Date(), mac: /^Mac/.test(navigator.platform || ''), open });
  const want = TT.pick(TT.dayOf(new Date()), info.skip);
  const r = p.getBoundingClientRect();
  const ps = getComputedStyle(p);
  const a = p.querySelector('a.tower-tip-link');
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-textLink-foreground)';
  document.body.append(probe);
  const linkInk = getComputedStyle(probe).color;
  probe.remove();
  const recent = document.getElementById('recent');
  const rr = recent && !recent.hidden ? recent.getBoundingClientRect() : null;
  const mark = document.querySelector('#welcome .wordmark');
  const mr = mark ? mark.getBoundingClientRect() : null;
  const form = document.getElementById('home');
  const fr = form ? form.getBoundingClientRect() : null;
  const caps = [...p.querySelectorAll('.tower-tip-key')].map((k) => {
    const s = getComputedStyle(k), b = getComputedStyle(k, '::before'), kr = k.getBoundingClientRect();
    const rg = document.createRange(); rg.selectNodeContents(k);
    return { text: k.textContent, left: kr.left, right: kr.right, width: kr.width, textWidth: rg.getBoundingClientRect().width, colour: s.color, edge: b.borderTopColor,
      top: parseFloat(b.borderTopWidth), bottom: parseFloat(b.borderBottomWidth) };
  });
  const lineHeight = parseFloat(ps.lineHeight) || parseFloat(ps.fontSize) * 1.6;
  const inner = r.height - (parseFloat(ps.paddingTop) || 0) - (parseFloat(ps.paddingBottom) || 0);
  return {
    agent: document.body.dataset.agent || '', on: info.on, sent: info.sent, tip: p.classList.contains('tower-tip') ? p.dataset.towerTipId || '' : '', want: want ? want.id : '',
    day: TT.dayOf(new Date()), skip: info.skip || [],
    text: p.textContent.replace(/\s+/g, ' ').trim(), shown: !p.hidden && r.width > 0 && r.height > 0 && ps.visibility !== 'hidden' && ps.display !== 'none',
    top: r.top, bottom: r.bottom, width: r.width - (parseFloat(ps.paddingLeft) || 0) - (parseFloat(ps.paddingRight) || 0), lines: Math.round(inner / lineHeight), colour: ps.color,
    href: a ? a.getAttribute('href') : '', link: a ? a.textContent : '', linkColour: a ? getComputedStyle(a).color : '', linkInk,
    recentTop: rr ? rr.top : null, markBottom: mr ? mr.bottom : null, formTop: fr ? fr.top : null, caps,
    /* data-tip is a tooltip's words on these pages (chat/media/claude-page-tip.js): neither the page nor the line has one. */
    tooltip: document.body.hasAttribute('data-tip') || p.hasAttribute('data-tip'),
  };
}

/* In a page: every tip drawn in turn in the line `sel` holds, in each language, with the lines it takes and the line's
   width; then the line gets back the very nodes it had, the day's tip with the page's own link. */
function readEvery({ sel }) {
  const TT = window.TowerTips;
  const p = document.querySelector(sel);
  if (!TT || !p) return null;
  const info = TT.infoOf(document.body.dataset.towerTip);
  const mac = /^Mac/.test(navigator.platform || '');
  const kept = [...p.childNodes];
  const out = [];
  try {
    for (const t of TT.TIPS) {
      for (const lang of TT.LANGS) {
        TT.draw(p, t, { doc: document, lang, mac, docs: info.docs, open: () => {} });
        const r = p.getBoundingClientRect();
        const ps = getComputedStyle(p);
        const lineHeight = parseFloat(ps.lineHeight) || parseFloat(ps.fontSize) * 1.6;
        out.push({ id: t.id, lang, width: Math.round(r.width - (parseFloat(ps.paddingLeft) || 0) - (parseFloat(ps.paddingRight) || 0)),
          lines: Math.round((r.height - (parseFloat(ps.paddingTop) || 0) - (parseFloat(ps.paddingBottom) || 0)) / lineHeight) });
      }
    }
  } finally {
    p.replaceChildren(...kept);
  }
  return out;
}

/* In the chat sidebar's home page: what its message box says, and each row of Chats with its agent (the row's
   data-agent) and the mark it starts with: the mark's agent, its width, whether it is before the title and centred on
   it; `mixed`, that a row is another agent's than OpenCode's, whose home page the step shows. */
function readWho() {
  const box = document.getElementById('homeInput');
  const rows = [...document.querySelectorAll('#rows .home-row')].map((b) => {
    const m = b.firstElementChild && b.firstElementChild.classList.contains('recent-mark') ? b.firstElementChild : null;
    const t = b.querySelector('.home-title');
    const mr = m ? m.getBoundingClientRect() : null, tr = t ? t.getBoundingClientRect() : null;
    return { title: t ? t.textContent : '', agent: b.getAttribute('data-agent') || '', mark: m ? m.getAttribute('data-agent') : null,
      size: mr ? Math.round(mr.width) : 0, before: !!mr && !!tr && mr.right <= tr.left + 0.5,
      centred: !!mr && !!tr && Math.abs((mr.top + mr.bottom) / 2 - (tr.top + tr.bottom) / 2) <= 2 };
  });
  return { listed: rows.length > 0, placeholder: box ? box.placeholder : '', label: box ? box.getAttribute('aria-label') : '', mixed: rows.some((r) => r.agent !== 'OpenCode'), rows };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder } = t;
  const PX = await SP.screenPx(page);
  const k = kit(t);
  const inspect = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const was = {};
  for (const key of ['agentTower.chat.dailyTip', 'agentTower.chat.claude.channels', 'agentTower.chat.codex.channels', 'agentTower.chat.antigravity.channels', 'agentTower.chat.engine', 'workbench.colorTheme']) was[key] = await inspect(key);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ raw: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const made = [];
  /* `open` runs the agent's New Conversation command. */
  const openNew = async (open) => {
    const known = ((await tabs()) || []).map((x) => x.raw);
    await open().catch(() => {});
    const raw = await until(async () => { const x = ((await tabs()) || []).find((y) => !known.includes(y.raw)); return x ? x.raw : null; }, 30000) || '';
    if (raw) made.push(raw);
    const f = raw ? await until(() => pageOf(raw), 30000) : null;
    return { raw, f };
  };
  const closeRaw = (raw) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', raw).catch(() => false);
  /* Reads the line until the page has drawn the tip of the day in it (or `until` gives up), then once more. */
  const lineOf = async (f, sel, o = {}) => (await until(async () => { const r = await f.evaluate(readLine, { sel }).catch(() => null); return r && r.tip ? r : null; }, o.ms || 15000))
    || f.evaluate(readLine, { sel, ...o }).catch(() => null);
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-tips-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  /* The day the step opens its first page with a tip on: a tip it reads is that of a day from then to the day it is read
     on (dayTips). */
  let since = TT.dayOf(new Date());
  try {
    await k.setting('agentTower.chat.dailyTip', true);
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in tip', program: process.execPath, args: [CLAUDE_STAND_IN], env: { CLAUDE_STAND_IN_LOG: path.join(standDir, 'claude.jsonl') } }]);
    await k.setting('agentTower.chat.codex.channels', [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    await k.setting('agentTower.chat.antigravity.channels', [{ name: 'Stand-in', program: process.execPath, args: [AGY_STAND_IN], env: { FAKE_AGY_CWD: folder, FAKE_AGY_LOG: path.join(standDir, 'agy.jsonl') } }]);
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", "Default Dark Modern", vscode.ConfigurationTarget.Global); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'tower tips: the workspace folder is trusted for Claude Code', trust);

    // TT1. A message sent, and a conversation the folder lists.
    const first = await openNew(() => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'));
    if (!check(!!first.f, 'tower tips: an OpenCode conversation opens', await tabs())) return;
    await first.f.fill('#input', ASK);
    await first.f.press('#input', 'Enter');
    const answered = await until(async () => { const s = await ext('return api.test.snapshot(arg);', first.raw).catch(() => null); return s && s.activity === 'stopped' && s.lastReplyAt ? s : null; }, 60000);
    if (!check(!!answered, 'tower tips: it is answered', await ext('return api.test.snapshot(arg);', first.raw).catch(() => null))) return;
    await closeRaw(first.raw);

    // TT2. A new Claude Code conversation's page.
    since = TT.dayOf(new Date());
    const claude = await openNew(() => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'));
    if (!check(!!claude.f, 'tower tips: a new Claude Code conversation opens in a tab', await tabs())) return;
    await until(async () => (await claude.f.evaluate(() => { const r = document.getElementById('recent'); return !!r && !r.hidden; }).catch(() => false)) || null, 20000);
    const a = await lineOf(claude.f, '#welcome .welcome-words > p');
    check(!!a && a.on && a.shown && !!a.tip && dayTips(since, a.day, a.skip).includes(a.tip), 'tower tips TT2: under the Claude Code wordmark the line is the day\'s tip, the one its date picks', a);
    check(!!a && HANDBOOK.test(a.href) && a.link === 'Learn more' && a.text.endsWith(' Learn more'),
      'tower tips TT2: it ends with Learn more, which links to its heading in the handbook at this version\'s tag', a && { href: a.href, link: a.link, text: a.text });
    check(!!a && !!a.linkColour && a.linkColour === a.linkInk, 'tower tips TT2: Learn more is in the theme\'s link colour', a && { link: a.linkColour, ink: a.linkInk });
    check(!!a && a.recentTop !== null && Math.abs(a.recentTop - a.bottom - 16) <= 2 && a.markBottom !== null && a.markBottom <= a.top + 1,
      'tower tips TT2: with Recent sessions listed the tip stays under the wordmark, the list 16px under it', a && { top: a.top, bottom: a.bottom, recent: a.recentTop, mark: a.markBottom });
    check(!!a && a.lines >= 1 && a.lines <= 2, 'tower tips TT2: the tip takes one or two lines', a && { lines: a.lines, text: a.text });
    check(!!a && !a.tooltip, 'tower tips TT2: neither the page nor the tip\'s line carries data-tip, whose words the page shows as a tooltip', a && { tooltip: a.tooltip });
    await shot('tower-tips-01-claude-dark', { features: ['tower-tips'], part: EDITOR,
      expect: `A new Claude Code chat tab in Dark Modern with no messages. Under the "Claude Code" wordmark with its orange starburst, a centred grey line of one or two lines, "${a ? a.text.replace(/ Learn more$/, '') : ''}", ending in a blue "Learn more". Below it, with a clear gap, "Recent sessions" and at least one conversation row. Not: the line hidden, "What to do first?", the line overlapping the wordmark or the list, "Learn more" in grey or underlined.` });
    const keys = await claude.f.evaluate(readLine, { sel: '#welcome .welcome-words > p', force: { id: 'find' } });
    check(!!keys && keys.tip === 'find' && keys.caps.length === 2 && ['Ctrl', 'Cmd'].includes(keys.caps[0].text) && keys.caps[1].text === 'F',
      'tower tips TT2: the tip "Press Ctrl F in a chat tab ..." draws its two keys as key caps, Cmd on a Mac', keys && { text: keys.text, caps: keys.caps.map((c) => c.text) });
    if (keys && keys.caps.length === 2) {
      check(keys.caps.every((x) => x.colour === keys.colour && x.edge === keys.colour) && capsFramed(keys.caps, PX),
        'tower tips TT2: the caps are in the line\'s colour, framed, thicker at the foot where the screen can draw it, each as wide as its words', keys.caps);
      check(keys.caps[1].left - keys.caps[0].right > 0.5, 'tower tips TT2: the two caps stand apart', keys.caps);
    }
    await shot('tower-tips-02-claude-keys-dark', { features: ['tower-tips'], part: EDITOR,
      expect: 'A new Claude Code chat tab in Dark Modern. Under the "Claude Code" wordmark a centred grey line "Press Ctrl F in a chat tab to find words in the conversation." (Cmd on macOS), where Ctrl and F are each in a small box framed in the line\'s grey, a little thicker at the foot, followed by a blue "Learn more"; "Recent sessions" below it. Not: the keys as plain words, boxes touching each other, the line cut off.' });
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", "Default Light Modern", vscode.ConfigurationTarget.Global); return true;').catch(() => {});
    await sleep(800);
    const zh = await claude.f.evaluate(readLine, { sel: '#welcome .welcome-words > p', force: { id: 'temporary', lang: 'zh' } });
    check(!!zh && zh.tip === 'temporary' && zh.link === '了解更多' && zh.lines <= 2, 'tower tips TT2: in Chinese the tip ends with 了解更多 and takes at most two lines', zh && { text: zh.text, lines: zh.lines });
    await shot('tower-tips-03-claude-zh-light', { features: ['tower-tips'], part: EDITOR,
      expect: 'A new Claude Code chat tab in Light Modern. Under the "Claude Code" wordmark a centred grey line in Simplified Chinese, "打开 New 旁边的沙漏，下一个对话就是临时的，关掉后自动删除。", on one or two balanced lines, ending in a blue "了解更多"; "Recent sessions" below it. Not: boxes or question marks in place of the Chinese characters, a line broken inside "New", text over the wordmark.' });
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", "Default Dark Modern", vscode.ConfigurationTarget.Global); return true;').catch(() => {});
    await claude.f.evaluate(readLine, { sel: '#welcome .welcome-words > p', back: true }).catch(() => null);

    // TT3. The setting off and on again, on the open page.
    await k.setting('agentTower.chat.dailyTip', false);
    const off = await until(async () => { const r = await claude.f.evaluate(readLine, { sel: '#welcome .welcome-words > p' }).catch(() => null); return r && !r.tip ? r : null; }, 10000);
    check(!!off && !off.tip && !off.href && !/Learn more/.test(off.text), 'tower tips TT3: with agentTower.chat.dailyTip off the open page takes back its own line, with no tip and no link', off);
    await k.setting('agentTower.chat.dailyTip', true);
    const on = await until(async () => { const r = await claude.f.evaluate(readLine, { sel: '#welcome .welcome-words > p' }).catch(() => null); return r && r.tip ? r : null; }, 10000);
    check(!!on && dayTips(since, on.day, on.skip).includes(on.tip), 'tower tips TT3: turned on again, the page shows the day\'s tip again without a reload', on);
    await closeRaw(claude.raw);

    // TT4. The other agents' pages.
    const NAMES = { codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity' };
    const OPEN = {
      codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
      opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
      antigravity: () => call('return vscode.commands.executeCommand("agentTower.chat.newAntigravityConversation");'),
    };
    for (const agent of ['codex', 'opencode', 'antigravity']) {
      const o = await openNew(OPEN[agent]);
      if (!check(!!o.f, `tower tips TT4: a new ${NAMES[agent]} conversation opens in a tab`, await tabs())) continue;
      const r = await lineOf(o.f, '#welcome .welcome-words > p', { ms: 20000 });
      check(!!r && r.agent === NAMES[agent] && r.shown && dayTips(since, r.day, r.skip).includes(r.tip) && HANDBOOK.test(r.href) && r.lines <= 2,
        `tower tips TT4: under the ${NAMES[agent]} wordmark the same tip of the day, with its link`, r);
      const opts = { features: ['tower-tips'], part: EDITOR,
        expect: `A new ${NAMES[agent]} chat tab in Dark Modern with no messages. Under the ${NAMES[agent]} mark and name, a centred line of one or two lines, "${r ? r.text.replace(/ Learn more$/, '') : ''}", ending in a blue "Learn more", and Recent sessions under it when the page lists them. Not: the line hidden, the agent's own words in its place, the line overlapping the wordmark.` };
      if (agent === 'codex') await shot('tower-tips-04-codex-dark', opts);
      else if (agent === 'opencode') await shot('tower-tips-05-opencode-dark', opts);
      else await shot('tower-tips-06-antigravity-dark', opts);
      await closeRaw(o.raw);
    }

    // TT5. The chat sidebar's home page.
    await k.setting('agentTower.chat.engine', 'opencode');
    const where = await ext('return api.test.sidebar();').catch(() => null);
    const part = where && PARTS[where.viewId];
    if (check(!!part, 'tower tips TT5: the chat pages have a sidebar view', where)) {
      await call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return vscode.commands.executeCommand(arg + ".focus");', where.viewId).catch(() => {});
      const home = await until(async () => {
        const area = await page.locator(part).first().boundingBox().catch(() => null);
        if (!area) return null;
        for (const fr of page.frames()) {
          try {
            if (!(await fr.$('#homeInput'))) continue;
            let top = fr;
            while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
            const el = top.parentFrame() ? await top.frameElement() : null;
            const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
            if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
          } catch (_) { /* detached */ }
        }
        return null;
      }, 20000);
      if (check(!!home, 'tower tips TT5: the sidebar shows its home page', await ext('return api.test.sidebar();').catch(() => null))) {
        const h = await lineOf(home, '#homeTip', { ms: 20000 });
        check(!!h && !h.tooltip && h.shown && dayTips(since, h.day, h.skip).includes(h.tip) && HANDBOOK.test(h.href) && h.lines <= (h.width >= WIDE ? 2 : 3) && h.formTop !== null && h.bottom <= h.formTop + 1 && h.formTop - h.bottom <= 24,
          `tower tips TT5: right over the home page's message box the same tip of the day, with its link, on two lines at most where the line is ${WIDE}px wide or more (three in a narrower side bar)`, h);
        /* The home page says whom it asks: its box names OpenCode, and once another agent's conversation is among the
           rows of Chats, each row starts with its agent's mark, as a new conversation's Recent sessions does. */
        const who = await until(() => home.evaluate(readWho).catch(() => null).then((x) => (x && x.listed ? x : null)), 10000);
        check(!!who && who.placeholder === 'Ask OpenCode' && who.label === 'Ask OpenCode',
          'tower tips TT5: the home page\'s box says Ask OpenCode, as an OpenCode page\'s does', who);
        check(!!who && who.rows.length > 0 && who.rows.every((r) => (who.mixed ? r.mark === r.agent && r.size === 14 && r.before && r.centred : r.mark === null)),
          'tower tips TT5: with another agent\'s conversation among the rows of Chats, each row starts with its agent\'s 14px mark, centred on its title; with none, no row has one', who);
        await shot('tower-tips-07-sidebar-home-dark', { features: ['tower-tips'], part,
          expect: `The Agent Tower Chat view in the side bar, in Dark Modern, showing its home page: "Chats" with conversation rows at the top, and right over the message box at the bottom a centred grey line, "${h ? h.text.replace(/ Learn more$/, '') : ''}", ending in a blue "Learn more". Not: the line inside or under the message box, the line cut off at the view's sides.` });
        /* Every tip, not only the day's: the day picks a different one tomorrow. */
        const every = await home.evaluate(readEvery, { sel: '#homeTip' }).catch(() => null);
        const long = (every || []).filter((x) => x.lines > (x.width >= WIDE ? 2 : 3));
        if (every) console.log(`  note  tower tips TT5: lines each tip takes on the home page (en/zh/zh-tw), line ${every[0] && every[0].width}px wide: `
          + [...new Set(every.map((x) => x.id))].map((id) => `${id} ${every.filter((x) => x.id === id).map((x) => x.lines).join('/')}`).join(', '));
        check(!!every && every.length > 0 && !long.length,
          `tower tips TT5: every tip, in English and in Chinese, takes two lines at most on the home page where its line is ${WIDE}px wide or more (three in a narrower side bar)`, every ? long : null);
      }
    }
  } finally {
    for (const raw of made) await closeRaw(raw);
    for (const [key, value] of Object.entries(was)) await k.setting(key, value).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readLine, readEvery, dayTips };
