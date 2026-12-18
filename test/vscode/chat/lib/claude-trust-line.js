// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's question about a folder it does not trust, on the side bar's empty Claude Code page, for
 * test/vscode/chat/run.js on the stand-in claude program. The window is reloaded first, so that it holds no answer of an
 * earlier step's, and the folder's record is made untrusted:
 *   asked    the side bar's page asks as soon as it is up, as the Claude Code panel asks once its page has loaded: VS
 *            Code's modal box "Trust this folder in Claude Code?" over the empty page, its mark and line of words shown,
 *            nothing in the log and nothing in the message box, the program not started
 *   the line Cancel docks the page's line on top of the message box, in the panel's new look, in Dark Modern, Light
 *            Modern and Default High Contrast: one box with it, the line's sides and corners the box's at its top and
 *            no edge at its bottom, where the box keeps the strong hairline and square corners; the line's edge at
 *            rest the box's own, the page's mark (a Claude Code page's orange of the extension's icon, #ff8a5b, the
 *            deeper #c35422 in a light theme) 30% into the box's ground as chat.css works out #composer's
 *            --box-at-rest and the line's --cc-trust-at-rest, and not the theme's input border; the amber tray worked
 *            out from the page as the panel does, the warning mark, the sentence at 12/13 of the chat's text on lines
 *            1.65 high in the strong ink, Review trust a 22px button with a hairline edge and 4px corners, Hide 24x20
 *            in the quiet ink 7px from the line's end; the empty page keeping its mark with its line of words unseen;
 *            with the focus in the box, the line's edge the box's
 *   again    Review trust asks again; Cancel keeps the line
 * Colours are compared with what the page makes of the theme's tokens, lengths within half a pixel. The theme, the
 * engine for new conversations, the channel setting and the folder's record are put back as they were.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const path = require('path');
const { kit, startsIn } = require('./t1-menu');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
const { DRAWN, svgOf } = require('./claude-panel-icons');
const { sideLeftAsFound } = require('./editor-room');
const { rgba } = require('./claude-diff-sides');

const PART = '#workbench\\.parts\\.auxiliarybar';
const TRUST = 'Trust this folder in Claude Code?';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the empty page, the trust line's parts and the message box, with the colours the theme's tokens give. */
function readLine() {
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const ink = (expr) => { probe.style.color = ''; probe.style.color = expr; return getComputedStyle(probe).color; };
  const fill = (expr) => { probe.style.backgroundColor = ''; probe.style.backgroundColor = expr; return getComputedStyle(probe).backgroundColor; };
  const welcome = document.getElementById('welcome');
  const words = welcome && welcome.querySelector(':scope > .welcome-words > p');
  const mark = welcome && welcome.querySelector('.wordmark');
  const line = document.querySelector('#dock > .trust-line');
  const form = document.getElementById('composer');
  const out = {
    welcome: { shown: shown(welcome) && getComputedStyle(welcome).display !== 'none', mark: shown(mark) && getComputedStyle(mark).visibility === 'visible',
      words: words ? { text: words.textContent, visibility: getComputedStyle(words).visibility } : null },
    rows: !!welcome && welcome.classList.contains('log-has-rows'), input: (document.getElementById('input') || {}).value || '',
    inLog: !!document.querySelector('#log .trust-line'),
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    line: null,
  };
  if (shown(line)) {
    const c = getComputedStyle(line), f = getComputedStyle(form);
    const icon = line.querySelector(':scope > .codicon'), text = line.querySelector('.hook-line'), review = line.querySelector('.trust-review'), hide = line.querySelector('.trust-hide');
    const ci = getComputedStyle(icon), ct = getComputedStyle(text), cr = getComputedStyle(review), ch = getComputedStyle(hide);
    const dark = document.body.classList.contains('vscode-dark'), light = document.body.classList.contains('vscode-light');
    const hc = document.body.classList.contains('vscode-high-contrast');
    const hcLight = document.body.classList.contains('vscode-high-contrast-light');
    out.line = {
      box: box(line), form: box(form), icon: box(icon), review: box(review), hide: box(hide),
      font: parseFloat(c.fontSize), lh: parseFloat(c.lineHeight), color: c.color, bg: c.backgroundColor,
      edge: { top: c.borderTopColor, left: c.borderLeftColor, right: c.borderRightColor, bottom: parseFloat(c.borderBottomWidth), width: parseFloat(c.borderTopWidth) },
      radius: [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomRightRadius, c.borderBottomLeftRadius],
      formEdge: { top: f.borderTopColor, left: f.borderLeftColor }, formRadius: [f.borderTopLeftRadius, f.borderTopRightRadius, f.borderBottomRightRadius, f.borderBottomLeftRadius],
      iconColor: ci.color, iconFill: ci.backgroundColor, iconMask: ci.maskImage || ci.webkitMaskImage || '', iconGlyph: getComputedStyle(icon, '::before').content,
      text: { color: ct.color, weight: ct.fontWeight, words: text.textContent },
      reviewLook: { color: cr.color, bg: cr.backgroundColor, edge: cr.borderTopColor, edgeWidth: parseFloat(cr.borderTopWidth), radius: cr.borderTopLeftRadius, weight: cr.fontWeight, lh: parseFloat(cr.lineHeight), words: review.textContent },
      hideLook: { color: ch.color, radius: ch.borderTopLeftRadius },
      want: {
        bg: fill(hc ? 'rgb(from var(--at-bg) r g b / 1)' : light ? 'oklch(from var(--at-raised) calc(l - .03) .03 80)' : 'oklch(from rgb(from var(--at-bg) r g b / 1) calc(l + .07) .028 80)'),
        mark: ink(hcLight ? '#8a6408' : light ? '#a87a00' : '#e1c08d'),
        read: ink('var(--cc-ink-read)'), strong: ink('var(--cc-ink-strong)'), quiet: ink('var(--cc-quiet)'), hairline: ink('var(--at-hairline-strong)'),
        /* The box's edge at rest: the page's mark 30% into the box's ground. */
        rest: ink(`color-mix(in srgb, ${light ? '#c35422' : '#ff8a5b'} 30%, ${f.backgroundColor})`),
        control: fill(hc ? 'transparent' : light ? 'var(--at-raised)' : 'var(--at-fill-control)'),
      },
      dark, light, hc,
    };
  }
  probe.remove();
  return out;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* Two colours the same within a 255th of each channel, however the page writes them. */
const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 0.004); };
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, ext, check, shot, until, sleep, reload, folder, root } = t;
  const k = kit(t);
  const log = path.join(root, 'claude-trust-line.jsonl');
  const was = await k.channels();
  const engineWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const trustWas = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).folderTrust(arg).trusted === true;`, folder);
  const setEngine = (v) => k.setting('agentTower.chat.engine', v);
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
  const boxUp = (ms) => until(async () => ((await trustBox.count()) > 0) || null, ms);
  const answer = async (label) => {
    await trustBox.locator('.monaco-button', { hasText: label }).first().click();
    return !!await until(async () => ((await trustBox.count()) === 0) || null, 5000);
  };
  /* The side bar's page, once found: where the pointer goes before a picture. */
  let view = null;
  const picture = async (name, opts) => { await pointerAway(page, view, until); await shot(name, { part: PART, features: ['claude-trust-line'], ...opts }); };
  /* The frame of the side bar's own Claude Code page. */
  const inView = (ms) => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== 'Claude Code') continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  try {
    await k.standIn('Stand-in trust line', '', log);
    await setEngine('claude');
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
    /* A window that holds no answer about the folder, whose record says it is not trusted. */
    await reload();
    await until(() => ext('return !!(api && api.test);').catch(() => false), 60000);
    /* Not trusted already when no step has written Claude Code's record yet. */
    const untrusted = trustWas ? await k.untrust(folder) : { trusted: false };
    check(!!untrusted && untrusted.trusted === false, "the workspace folder is not trusted in Claude Code's record", untrusted);

    // TL1. The side bar's empty page asks once it is up.
    await call('await vscode.commands.executeCommand("agentTower.chat.openSidebar"); return true;').catch(() => {});
    const asked = await boxUp(30000);
    const f = await inView(30000);
    view = f;
    if (!check(!!asked && !!f, "opening the side bar's Claude Code page brings VS Code's box \"Trust this folder in Claude Code?\" before any message", { asked: !!asked, page: !!f })) return;
    const box = await page.evaluate(() => { const d = document.querySelector('.monaco-dialog-box'); return d ? d.innerText : ''; });
    check(/Trust folder/.test(box) && /Cancel/.test(box) && /Don’t trust/.test(box) && /Claude Code doesn’t start a session in this folder/.test(box),
      'the box has the panel\'s words and its Trust folder, Cancel and Don’t trust', box);
    const under = await f.evaluate(readLine);
    check(under.welcome.shown && under.welcome.mark && !!under.welcome.words && under.welcome.words.visibility === 'visible' && /\S/.test(under.welcome.words.text),
      'under the box the page is the empty page, showing its mark and its line of text ("What to do first?" or, once a message has been sent, one of the panel\'s tips), as the panel\'s is then', under.welcome);
    check(!under.rows && !under.input && !under.line && !under.inLog, 'nothing in the log, nothing in the message box and no trust line yet', under);
    check(startsIn(log).length === 0, 'the program has not started', startsIn(log).length);
    await pointerAway(page, f, until);
    await shot('claude-trust-line-01-asked', { features: ['claude-trust-line'],
      expect: 'VS Code\'s modal box "Trust this folder in Claude Code?" in the middle of the window, with the folder\'s path, two paragraphs about what Claude Code reads and what happens if you do not trust it, and the buttons Trust folder, Cancel and Don’t trust. Behind it, in the secondary side bar, the Claude Code page\'s empty view: the Claude Code mark and name, under it a grey line of words ("What to do first? Ask about this codebase or we can start writing code." or one of Claude Code\'s tips), and the empty message box "Ask Claude" at the bottom. No message, no reply and no line about the folder not being trusted.' });

    // TL2. Cancel docks the line on top of the message box.
    check(await answer('Cancel'), 'Cancel puts the box away');
    const docked = await until(async () => { const x = await f.evaluate(readLine); return x.line ? x : null; }, 10000, 200);
    if (!check(!!docked && !docked.inLog, 'the page\'s line about the folder shows, on top of the message box and not in the log', docked)) return;
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
      /* The message box's edge eases into the theme's colours; the line's takes them at once. */
      const settled = (y) => y.line && y.line.formEdge.top === y.line.want.hairline && (y.line.hc || y.line.edge.left === y.line.formEdge.left);
      const x = await until(async () => { const y = await f.evaluate(readLine); return settled(y) ? y : null; }, 3000, 100) || await f.evaluate(readLine);
      const l = x.line;
      if (!check(!!l, `the line shows (${name})`, x)) continue;
      check(near(l.box.bottom, l.form.top) && near(l.box.left, l.form.left) && near(l.box.right, l.form.right),
        `the line and the message box are one box (${name}): the line as wide as the box and right on top of it`, { line: l.box, box: l.form });
      check(l.edge.bottom === 0 && l.radius[0] === '12px' && l.radius[1] === '12px' && l.radius[2] === '0px' && l.radius[3] === '0px'
        && l.formRadius[0] === '0px' && l.formRadius[1] === '0px' && l.formEdge.top === l.want.hairline,
        `the line has the box's top corners and no bottom edge, the box square corners and the strong hairline at its top (${name})`, { edge: l.edge, radius: l.radius, formRadius: l.formRadius, formEdge: l.formEdge, hairline: l.want.hairline });
      check(l.hc ? (l.edge.top === l.want.mark && l.edge.left === l.want.mark)
        : (l.edge.top === l.formEdge.left && l.edge.left === l.formEdge.left && l.edge.right === l.formEdge.left && sameInk(l.edge.top, l.want.rest)),
        `the line's edge (${name}): ${l.hc ? 'the warning mark, as the panel draws it in a high contrast theme' : 'the message box\'s at rest, the page\'s orange 30% into the box\'s ground, as the panel\'s docked lines take the box\'s, not the theme\'s input border'}`,
        { edge: l.edge, box: l.formEdge, mark: l.want.mark, rest: l.want.rest });
      check(l.bg === l.want.bg, `the line's fill (${name}): the panel's amber tray worked out from the page`, { bg: l.bg, want: l.want.bg });
      check(l.iconColor === l.want.mark && near(l.icon.width, 16) && near(l.icon.top - l.box.top, 9 + (l.lh - 16) / 2) && near(l.icon.left - l.box.left, 12),
        `the warning mark (${name}): 16px in the panel's warning colour, 12px in and centred on the first line`, { color: l.iconColor, want: l.want.mark, icon: l.icon, line: l.box, lh: l.lh });
      check(svgOf(l.iconMask) === DRAWN.warning && l.iconFill === l.want.mark && l.iconGlyph === 'none',
        `the warning mark (${name}): the panel's own warning drawn through a mask in the warning colour, not the icon font's glyph`, { mask: svgOf(l.iconMask), fill: l.iconFill, glyph: l.iconGlyph });
      check(near(l.font, x.chat * 12 / 13, 0.05) && near(l.lh, l.font * 1.65, 0.05) && l.color === l.want.read && l.text.color === l.want.strong && l.text.weight === '500'
        && /This folder isn’t trusted, so Claude Code doesn’t start a session here\./.test(l.text.words),
        `the sentence (${name}): 12/13 of the chat's text on lines 1.65 high, medium weight in the strong ink`, { font: l.font, lh: l.lh, chat: x.chat, color: l.color, text: l.text, want: l.want });
      const firstLine = l.review.top - l.box.top < l.lh + 9;
      check(near(l.review.height, 22) && SP.isEdge(l.reviewLook.edgeWidth, 1, PX) && l.reviewLook.edge === l.want.hairline && l.reviewLook.radius === '4px' && l.reviewLook.bg === l.want.control
        && l.reviewLook.color === l.want.strong && l.reviewLook.weight === '500' && near(l.reviewLook.lh, l.font * 1.45, 0.05) && l.reviewLook.words === 'Review trust'
        && near(l.box.right - l.review.right, firstLine ? 36 : 12),
        `Review trust (${name}): a 22px button with a 1px hairline edge, 4px corners and the control's fill, ${firstLine ? '36px from the line\'s end on its first line' : '12px from the line\'s end at the end of the sentence'}`,
        { review: l.review, look: l.reviewLook, want: l.want, line: l.box });
      check(near(l.hide.width, 24) && near(l.hide.height, 20) && near(l.box.right - l.hide.right, 7) && near(l.hide.top - l.box.top, 9 + l.lh / 2 - 10)
        && l.hideLook.color === l.want.quiet && l.hideLook.radius === '4px',
        `Hide (${name}): 24 by 20 in the quiet ink, 7px from the line's end on its first line`, { hide: l.hide, look: l.hideLook, quiet: l.want.quiet, line: l.box });
      check(x.welcome.shown && x.welcome.mark && !!x.welcome.words && x.welcome.words.visibility === 'hidden',
        `the empty page keeps its mark, its line of words unseen (${name})`, x.welcome);
      await f.locator('#input').focus();
      const lit = await until(async () => { const y = await f.evaluate(readLine); return y.line && y.line.formEdge.left !== l.formEdge.left && settled(y) ? y : null; }, 3000, 100) || await f.evaluate(readLine);
      if (!l.hc) {
        check(!!lit.line && lit.line.edge.top === lit.line.formEdge.left && lit.line.edge.left === lit.line.formEdge.left && lit.line.formEdge.top === l.want.hairline,
          `with the focus in the message box the line's edge is the box's (${name}), the box's top still the hairline`, lit.line && { edge: lit.line.edge, box: lit.line.formEdge });
      }
      const look = {
        expect: `The secondary side bar with the Claude Code page in ${name === 'dark' ? 'Dark Modern' : name === 'light' ? 'Light Modern' : 'Default High Contrast'}, the message box focused. Joined to the top of the message box, as one box with rounded top corners, a line on ${l.hc ? 'black with a pale amber edge' : 'an amber-tinted fill'}: a warning triangle, then "This folder isn’t trusted, so Claude Code doesn’t start a session here." over three lines, a small "Review trust" button with a thin edge at the end of the sentence, and a close × at the right end of the first line. A thin line separates it from the message box "Ask Claude" under it. Higher up, the Claude Code mark and name alone, without the line "What to do first?". No yellow box at the top of the page.` };
      if (name === 'dark') await picture('claude-trust-line-02-dark', look);
      else if (name === 'light') await picture('claude-trust-line-03-light', look);
      else await picture('claude-trust-line-04-high-contrast', look);
    }
    await theme('Default Dark Modern');

    // TL3. Review trust asks again; Cancel keeps the line.
    await f.locator('#dock > .trust-line .trust-review').click();
    check(!!await boxUp(10000), 'Review trust asks again');
    check(await answer('Cancel'), 'Cancel puts the box away');
    const kept = await until(async () => { const x = await f.evaluate(readLine); return x.line && x.line.reviewLook.words === 'Review trust' ? x : null; }, 10000, 200);
    check(!!kept, 'after Cancel the line stays, its Review trust ready again', kept);
    check(startsIn(log).length === 0, 'the program never started', startsIn(log).length);
  } finally {
    if (await trustBox.count().catch(() => 0)) await answer('Cancel').catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (trustWas) await k.trust(folder).catch(() => {});
    await setEngine(engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run: sideLeftAsFound(run), readLine };
