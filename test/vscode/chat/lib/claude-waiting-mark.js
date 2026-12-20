// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The one waiting mark of a Claude Code and an OpenCode page, for test/vscode/chat/run.js: the panel's blue for what
 * waits for an answer and the mark drawn in it are declared once among the page's style rules, on the body of every
 * page but a Codex one (chat/media/claude-look.css), and both dots drawn in it take it from there.
 *
 * On the stand-in claude program (helper/stand-in-turns/claude-wait-dot.js) a Bash call's permission request waits and
 * its card is folded: in Dark 2026, Light 2026 and both high contrast themes the call's row has its ringed dot and the
 * folded card's title its dot, both in the colour the body's mark resolves to, which is the panel's formula for the
 * theme (its blue at a lightness of .7 and a chroma of .16 in a dark and the dark high contrast theme, at a lightness of
 * .55 in a light and the light high contrast one). The call is then allowed, the question answered and the turn ends.
 *
 * On an OpenCode page with a made-up edit whose request waits (lib/claude-card-groups.js openCodeView), in Dark 2026
 * and Light 2026: the body has the same mark, and the folded card's dot and the edit's row's ringed dot are in it, as on
 * a Claude Code page. The theme is put back as it was.
 */
const common = require('./t3-replies-common');
const { WAIT } = require('../helper/stand-in-turns/claude-wait-dot');
const { openCodeView } = require('./claude-card-groups');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
const CARD = '#log .permission:not(.settled)';
/* The rules that declare the two variables on a page, listed by the part of their selector that applies to pages
   other than Codex's (ownSelector). The same rules may also set them on a Codex page's shell calls and request
   cards. */
const DECLARED = Object.freeze({
  '--cc-status-pending': ['body:not([data-agent="Codex"])'],
  '--cc-waiting-mark': ['body:not([data-agent="Codex"])', 'body.vscode-light:not([data-agent="Codex"])', 'body.vscode-high-contrast-light:not([data-agent="Codex"])'],
});
/* What the body's mark holds, the blue put in: in a dark and in a light theme. */
const HELD = { dark: 'oklch(from #3b82f6 .7 .16 h)', light: 'oklab(from #3b82f6 .55 a b)' };

/* The page's theme; the selectors of the page's style rules that declare each of the two; what the body holds for them;
   the colours the body's mark, the page's grey and the panel's two formulas resolve to; the waiting call's row and its
   dot; the open request's card, whether it is folded, and its title's dot. */
function readMark() {
  const colour = (value) => { const p = document.createElement('span'); p.style.backgroundColor = value; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
  const declared = { '--cc-status-pending': [], '--cc-waiting-mark': [] };
  /* A rule's selector without the parts that name a Codex page, that is, a [data-agent="Codex"] outside :not(). */
  const ownSelector = (text) => text.replace(/\s+/g, ' ').split(/\s*,\s*/).filter((p) => !/\[data-agent="Codex"\](?!\))/.test(p)).join(', ');
  const walk = (list) => {
    for (const r of list || []) {
      for (const k of Object.keys(declared)) {
        const own = r.style && r.style.getPropertyValue(k).trim() ? ownSelector(r.selectorText || '') : '';
        if (own) declared[k].push(own);
      }
      if (r.cssRules) walk(r.cssRules);
    }
  };
  for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (_) { /* a sheet of another origin */ } }
  const body = getComputedStyle(document.body);
  const dotOf = (e) => { const s = getComputedStyle(e, '::before'); return { content: s.content, width: parseFloat(s.width), height: parseFloat(s.height), radius: s.borderTopLeftRadius, bg: s.backgroundColor, shadow: s.boxShadow }; };
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => !r.hidden && r.getClientRects().length);
  const row = rows.find((r) => r.classList.contains('waiting')) || null;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => c.getClientRects().length) || null;
  const title = card && card.querySelector('.perm-title');
  const cls = document.body.classList;
  return {
    agent: document.body.dataset.agent || '',
    theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    declared,
    held: { pending: body.getPropertyValue('--cc-status-pending').trim().replace(/\s+/g, ' '), mark: body.getPropertyValue('--cc-waiting-mark').trim().replace(/\s+/g, ' ') },
    ink: { mark: colour('var(--cc-waiting-mark)'), muted: colour('var(--muted)'), panelDark: colour('oklch(from #3b82f6 .7 .16 h)'), panelLight: colour('oklab(from #3b82f6 .55 a b)') },
    row: row && { tool: row.dataset.tool || '', classes: [...row.classList], dot: dotOf(row) },
    card: card && { folded: card.classList.contains('folded'), words: title ? title.textContent.replace(/\s+/g, ' ').trim() : '', dot: title ? dotOf(title) : null,
      size: title ? parseFloat(getComputedStyle(title).fontSize) : 0 },
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  try {
    await claudeCode(t, theme);
    await theme(themeWas === undefined ? null : themeWas);
    await openCode(t, theme);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

/* The checks of what readMark read in one theme that hold on both pages: the mark declared once, what the body holds
   for it, the colour it resolves to and that of the folded card's dot. */
function oneMark(check, name, tag, x, page) {
  check(JSON.stringify(x.declared) === JSON.stringify(DECLARED), `${page}, ${name}: the page's style rules declare the blue once and the mark once with its light value for a light and the light high contrast theme, on the body of any page but a Codex one`, x.declared);
  const kind = tag.endsWith('light') ? 'light' : 'dark';
  check(x.held.pending === '#3b82f6' && x.held.mark === HELD[kind], `${page}, ${name}: the body holds the panel's blue and the mark ${HELD[kind]}`, x.held);
  const panel = kind === 'light' ? x.ink.panelLight : x.ink.panelDark;
  check(x.ink.mark === panel && x.ink.panelDark !== x.ink.panelLight, `${page}, ${name}: the mark resolves to the panel's ${kind === 'light' ? 'darker' : 'lighter'} blue`, x.ink);
  const d = x.card && x.card.dot;
  check(!!x.card && x.card.folded && !!d && d.content === '""' && d.bg === x.ink.mark && Math.abs(d.width - d.height) <= tol(0.5) && d.width >= x.card.size * 0.3 && d.width <= x.card.size * 0.7 && d.radius === '50%',
    `${page}, ${name}: the folded card's title has its round dot in the mark, smaller than its letters`, { card: x.card, mark: x.ink.mark });
}

async function claudeCode(t, theme) {
  const { check, shot, until } = t;
  const c = await common.open(t, 'waiting-mark');
  if (!c) return;
  const read = () => c.f.evaluate(readMark);
  /* The page in theme `tag` once `ready` holds for what it reads. */
  const inTheme = async (name, tag, ready) => {
    await theme(name);
    await c.again();
    return await until(async () => { const v = await read(); return v.theme === tag && ready(v) ? v : null; }, 20000, 200) || await read();
  };
  try {
    await c.send('[turn:claude-wait-dot] Run it, then ask.');
    const asked = await until(async () => { const v = await read(); return v.card && v.row && v.row.tool === 'Bash' ? v : null; }, 30000, 200);
    if (!check(!!asked, 'the Bash call waits on its permission request, its row in the log and its card open', asked || await read())) return;
    await c.f.click(`${CARD} .perm-fold`, { timeout: 10000 });

    // WM1. Both dots in each theme: the row's and the folded card's, in the one mark.
    for (const [name, tag] of THEMES) {
      const x = await inTheme(name, tag, (v) => !!v.card && v.card.folded && !!v.row);
      check(x.theme === tag && x.agent === 'Claude Code', `Claude Code, ${name}: the page is in the theme`, { theme: x.theme, agent: x.agent });
      oneMark(check, name, tag, x, 'Claude Code');
      const d = x.row && x.row.dot;
      check(!!x.row && x.row.tool === 'Bash' && x.row.classes.includes('waiting') && !!d && d.bg === x.ink.mark && d.shadow.includes(x.ink.mark),
        `Claude Code, ${name}: the waiting Bash call's row has its dot and the dot's ring in the same mark`, { row: x.row, mark: x.ink.mark });
      const blue = tag.endsWith('light') ? 'mid blue' : 'bright light blue';
      const opts = { features: ['claude-waiting-mark'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. In the log the row "Bash ${WAIT.description}" with a small filled ${blue} dot inside a thin ring of the same blue at its left; right above the message box the request card folded to its one-line title asking to run the command, with a small round dot of the same ${blue} before the words. Not: the two dots in different blues, a grey, orange or dark teal dot on either, the card open with its answers.` };
      if (tag === 'dark') await shot('claude-waiting-mark-01-dark', opts);
      else if (tag === 'light') await shot('claude-waiting-mark-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-waiting-mark-03-high-contrast', opts);
      else await shot('claude-waiting-mark-04-high-contrast-light', opts);
    }

    // WM2. Unfolded, allowed and answered: the turn ends and the page logs no error.
    await theme(null);
    await c.again();
    await c.f.click(`${CARD} .perm-fold`, { timeout: 10000 });
    await c.f.click(`${CARD} button[data-decision="allowOnce"]`, { timeout: 10000 });
    const q = await until(async () => (await c.f.evaluate(() => !!document.querySelector('.question.cc-ask:not(.settled) label.q-option'))) || null, 30000, 200);
    check(!!q, 'allowed, the call runs and the question asks with its card');
    await c.f.locator('.question.cc-ask:not(.settled) label.q-option', { hasText: WAIT.question.options[0].label }).first().click({ timeout: 10000 });
    const submit = c.f.locator('.question.cc-ask:not(.settled) button.q-submit').first();
    if (await submit.count()) await submit.click({ timeout: 5000 });
    const ended = await c.ended(WAIT.done);
    check(!!ended, `the turn ends with "${WAIT.done}" once both are answered`, ended || await c.state().catch(() => null));
    common.drewCleanly(check, ended, 'the waiting row and the folded card');
  } finally {
    await c.close();
  }
}

async function openCode(t, theme) {
  const { page, call, check, shot, until, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => (await activeId()) || null, 30000);
  if (!check(!!id, 'a new OpenCode conversation opens in a tab')) return;
  let f = await frameWith(page, '#input', 30000, id);
  if (!check(!!f, 'its page loads')) return;
  try {
    // WM3. A made-up edit whose request waits, its card folded.
    await f.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), openCodeView(Date.now(), false));
    const drawn = await until(async () => { const v = await f.evaluate(readMark); return v.card && v.row ? v : null; }, 15000, 200);
    if (!check(!!drawn && drawn.agent === 'OpenCode', "the OpenCode page draws the edit's row and the card of its request", drawn || await f.evaluate(readMark))) return;
    await f.click(`${CARD} .perm-fold`, { timeout: 10000 });
    for (const [name, tag] of THEMES.slice(0, 2)) {
      await theme(name);
      f = await frameWith(page, '#input', 30000, id) || f;
      const x = await until(async () => { const v = await f.evaluate(readMark); return v.theme === tag && v.card && v.card.folded && v.row ? v : null; }, 20000, 200) || await f.evaluate(readMark);
      check(x.theme === tag && x.agent === 'OpenCode', `OpenCode, ${name}: the page is in the theme`, { theme: x.theme, agent: x.agent });
      oneMark(check, name, tag, x, 'OpenCode');
      const d = x.row && x.row.dot;
      check(!!x.row && x.row.classes.includes('waiting') && !!d && d.bg === x.ink.mark && d.shadow.includes(x.ink.mark),
        `OpenCode, ${name}: the waiting edit's row has its dot and the dot's ring in the same mark, as on a Claude Code page`, { row: x.row, muted: x.ink.muted, mark: x.ink.mark });
      await pointerAway(page, f, until);
      const opts = { features: ['claude-waiting-mark'], part: common.EDITOR,
        expect: `An OpenCode conversation in ${name}. In the log the row of the edit of limits.js with a small filled ${tag === 'light' ? 'mid' : 'bright light'} blue dot inside a thin ring of the same blue at its left; right above the message box the request card folded to its one-line title, with a small round dot of the same blue before the words. Not: a grey dot or a dot without its ring on the row, a grey or missing dot on the folded card, the card open with its change and answers.` };
      if (tag === 'dark') await shot('claude-waiting-mark-05-opencode-dark', opts);
      else await shot('claude-waiting-mark-06-opencode-light', opts);
    }
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  }
}

module.exports = { run, readMark, DECLARED, HELD };
