// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A few parts of a Claude Code page, as in the Claude Code panel's new look, for test/vscode/chat/run.js, on the
 * stand-in claude program (helper/claude-stand-in.js) of a channel of agentTower.chat.claude.channels:
 *   /reset does not list Clear session, which the panel matches only by its own name; when reset finds /clear, that
 *       /clear comes from the program; /copy is described "Copy the last response to clipboard (/copy 2 for the one
 *       before)";
 *   a table of long snake_case words, once the page's word breaks are in it, is no wider than the reply (media/
 *       claude-word-breaks.js);
 *   Needs input in the empty page's list of recent conversations is a pill: weight 500, its ends round (1em), half its
 *       size wide each side, the reading ink on 17% of itself;
 *   /clear hello there, in a conversation with a reply, opens a new conversation in its tab, sends none of the words and
 *       shows the /clear as your message, then the note "The text after /clear wasn’t sent. It’s now the name of the
 *       earlier session in Session history." under it;
 *   the + in the chat sidebar's title bar reads New Session; Ctrl+Esc (Cmd+Esc on macOS, Alt+Y on Windows) in the
 *       sidebar's message box puts the focus in the file editor.
 * The channel setting, the engine setting and the tabs are put back.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const fs = require('fs');
const path = require('path');
const { kit, readMenu, sentIn, EDITOR } = require('./t1-menu');
const { helpers } = require('./window');
const { sideLeftAsFound } = require('./editor-room');

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';
const COPY = 'Copy the last response to clipboard (/copy 2 for the one before)';
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const rows = (m) => (m ? m.sections.flatMap((s) => s.rows) : []);

/* In the page: a table of eight columns of long snake_case words in a reply-like box `width` wide, measured without and
   with the page's word breaks; then taken away. */
function tableWidths(width) {
  const box = document.createElement('div');
  box.className = 'md';
  box.style.cssText = `position:absolute;left:0;top:0;width:${width}px;visibility:hidden`;
  const words = Array.from({ length: 8 }, (_, i) => `quarterly_revenue_region_${i}_total_amount`);
  box.innerHTML = `<table><tr>${words.map((w) => `<th>${w}</th>`).join('')}</tr><tr>${words.map((w) => `<td>${w}</td>`).join('')}</tr></table>`;
  document.body.append(box);
  const table = box.querySelector('table');
  const before = Math.max(table.getBoundingClientRect().width, box.scrollWidth, table.scrollWidth);
  const added = window.ClaudeWordBreaks ? window.ClaudeWordBreaks.apply(box) : -1;
  const after = Math.max(table.getBoundingClientRect().width, box.scrollWidth, table.scrollWidth);
  const wbr = box.querySelectorAll('wbr[aria-hidden="true"]').length;
  const text = table.textContent;
  box.remove();
  return { before, after, added, wbr, same: text === words.join('').repeat(2) };
}

/* In the page: the computed style of a Needs input mark in the list of recent conversations, and the reading ink. */
function needsStyle() {
  let list = document.getElementById('recent');
  const made = !list;
  if (made) { list = document.createElement('div'); list.id = 'recent'; document.body.append(list); }
  const b = document.createElement('b');
  b.className = 'recent-needs';
  b.textContent = 'Needs input';
  list.append(b);
  const ink = document.createElement('span');
  ink.style.color = 'var(--cc-ink-read, var(--at-ink-read))';
  document.body.append(ink);
  const cs = getComputedStyle(b);
  const out = { font: parseFloat(cs.fontSize), weight: cs.fontWeight, padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight),
    radius: parseFloat(cs.borderTopLeftRadius), color: cs.color, background: cs.backgroundColor, ink: getComputedStyle(ink).color };
  b.remove();
  ink.remove();
  if (made) list.remove();
  return out;
}

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, folder, root } = t;
  const k = kit(t);
  const { viaUi } = helpers(call);
  const was = await k.channels();
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v);
  const log = path.join(root, 'claude-y6-misc.jsonl');
  const ids = [];
  try {
    await k.standIn('Stand-in y6', 't1-menu-picks', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const a = await k.open();
    if (a.id) ids.push(a.id);
    if (!check(!!a.f, 'New Claude Code Conversation opens a chat page in a tab of its own', a.id)) return;
    const f = a.f;

    // Y1. /reset does not find Clear session, and /copy has the panel's description.
    /* The panel's own actions have no aliases. Typing reset finds /clear only when the program lists /clear with that
       alias (unit checks, chat/test/ui/claude-command-menu2.test.js), and this program does not. The menu that "/"
       opens does hold Clear session, so its absence here comes from the filter. */
    const reset = await k.menuFor(f, '/reset', (x) => x.open && x.kind === 'slash' && !rows(x).some((r) => r.name === 'Clear session'), 15000);
    check(!!reset, '/reset lists no Clear session: the Claude Code panel matches that action only by its own name', rows(reset || await f.evaluate(readMenu)).map((r) => [r.name, r.active]));
    if (reset) {
      await shot('claude-y6-misc-01-reset', { features: ['claude-y6-misc'], part: EDITOR,
        expect: 'A Claude Code chat tab whose message box holds "/reset", with the command menu open over it showing "No matching commands" or rows other than "Clear session".',
        avoid: 'No "Clear session" row, lit or not.' });
    }
    const copy = await k.menuFor(f, '/copy', (x) => x.open && rows(x).some((r) => r.name === '/copy'), 15000);
    const copyRow = rows(copy).find((r) => r.name === '/copy');
    check(!!copyRow && copyRow.note === COPY, `/copy is described "${COPY}", as on the Claude Code panel`, copyRow || rows(copy));
    await f.fill('#input', '');

    // Y2. Long words in a table break where the panel lets them.
    const widths = await f.evaluate(tableWidths, 700);
    check(widths.added > 0 && widths.wbr === widths.added && widths.same, 'the page puts a <wbr> the screen reader skips at each break of the long words, the text unchanged', widths);
    check(widths.after <= 700 + 0.5 && widths.after < widths.before, 'with the breaks the table of eight long snake_case words is no wider than its 700px box, narrower than without', widths);

    // Y3. Needs input is the panel's pill.
    const pill = await f.evaluate(needsStyle);
    check(pill.weight === '500' && near(pill.padL, pill.font / 2) && near(pill.padR, pill.font / 2) && near(pill.radius, pill.font) && pill.color === pill.ink
      && /(?:\/ 0\.1[57]\)|, 0\.1[57]\))$/.test(pill.background),
    'Needs input in the list of recent conversations is a pill: weight 500, half its size of room at each side, its ends round, in the reading ink on a fill of it', pill);

    // Y5. /clear with words, in a conversation with a reply: a new conversation, the words not sent, the line about them.
    const NOTE = 'The text after /clear wasn\u2019t sent. It\u2019s now the name of the earlier session in Session history.';
    check(await k.send(f, log, '[turn:echo] Ready.'), 'a first message goes to the stand-in program', sentIn(log));
    check(!!await until(async () => { const x = await f.evaluate(readMenu); return x.status === 'idle' && x.log.split('Ready.').length > 2 ? x : null; }, 30000, 500),
      'and its reply comes', (await f.evaluate(readMenu)).log.slice(0, 300));
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await f.fill('#input', '/clear hello there');
    await f.press('#input', 'Enter');
    const next = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    const nf = next ? await until(() => k.pageOf(next), 30000) : null;
    if (next) ids.push(next);
    /* The /clear message and its note in the new page's conversation (view-model ui.cleared), in that order. */
    const cleared = () => { const n = document.querySelector('#log .notice.cleared-note'); const u = document.querySelector('#log .msg.user .bubble');
      return { note: n ? (n.querySelector('.notice-text') || n).textContent : '', message: u ? u.textContent : '', over: (document.getElementById('note') || {}).hidden === false ? document.getElementById('note').textContent : '' }; };
    const said = nf ? await until(async () => { const x = await nf.evaluate(cleared); return x.note === NOTE ? x : null; }, 15000) : null;
    check(!!said && said.message === '/clear hello there' && !said.over, `/clear hello there opens a new conversation in the tab's place, and its page shows the /clear as your message and under it "${NOTE}"`, nf ? await nf.evaluate(cleared) : next);
    check(!sentIn(log).some((m) => /hello there/.test(JSON.stringify(m))), 'and the words after /clear are not sent to the program', sentIn(log));
    if (said) {
      await shot('claude-y6-misc-03-clear-words', { features: ['claude-y6-misc'], part: EDITOR,
        expect: `A new Claude Code chat tab: your message "/clear hello there" at the top of its conversation and under it a small grey line with a short dash before it, "${NOTE}".`,
        avoid: 'No earlier "[turn:echo] Ready." message or its reply on this page, no reply to the /clear, and no yellow line over the message box.' });
    }

    // Y4. The sidebar's + reads New Session; Ctrl+Esc in its message box goes to the file editor.
    const file = path.join(folder, 'claude-y6-misc.txt');
    fs.writeFileSync(file, 'one\ntwo\n');
    await call('const d = await vscode.workspace.openTextDocument(arg); await vscode.window.showTextDocument(d); return true;', file);
    await engine('claude');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
    const plus = await until(async () => ((await page.locator(`${SIDE} .action-label[aria-label^="New Session"]`).count()) > 0) || null, 10000);
    check(!!plus, 'the + in the chat sidebar\'s title bar reads New Session, as the Claude Code panel\'s', await page.evaluate((s) => [...document.querySelectorAll(`${s} .action-label`)].map((x) => x.getAttribute('aria-label')), SIDE));
    /* The + shows a Claude Code conversation in the side bar: a new one, or on an empty side bar the page it already
       shows for a new conversation, which the + leaves as it is (lib/side-plus.js). */
    if (plus) await viaUi('agentTower.chat.sidebarNewSession', () => page.locator(`${SIDE} .action-label[aria-label^="New Session"]`).first().click({ timeout: 5000 }));
    else await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");');
    const side = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && (s.current !== before || s.standby === before) ? s.current : null; }, 30000);
    let sf = null;
    if (side) {
      sf = await until(async () => {
        for (const fr of page.frames()) {
          try { if ((await fr.$('#input')) && (await fr.evaluate(() => document.body.dataset.conversation || '')) === side) return fr; } catch (_) { /* detached */ }
        }
        return null;
      }, 30000);
    }
    if (check(!!sf, 'the + (New Session) shows a new conversation\'s page in the side bar', side)) {
      await sf.click('#input');
      const key = process.platform === 'darwin' ? 'Meta+Escape' : process.platform === 'win32' ? 'Alt+y' : 'Control+Escape';
      const inBox = await until(() => sf.evaluate(() => document.activeElement === document.getElementById('input') || null), 5000);
      check(!!inBox, 'the side bar\'s message box has the focus', inBox);
      const back = async () => (await call('const e = vscode.window.activeTextEditor; return !!e && e.document.uri.toString() === vscode.Uri.file(arg).toString();', file))
        && (await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('.part.editor .monaco-editor'))) || null;
      /* VS Code takes a moment to note that the page has the focus; a press before that is pressed once more, as
         gap-host.js does. */
      await viaUi('agentTower.chat.blurInput', () => page.keyboard.press(key));
      let went = await until(back, 3000);
      if (!went) {
        console.log('  note  the first press came before VS Code noted the side bar\'s page had the focus; pressed again');
        await viaUi('agentTower.chat.blurInput', () => page.keyboard.press(key));
        went = await until(back, 10000);
      }
      const where = await page.evaluate(() => (document.activeElement ? `${document.activeElement.tagName}.${document.activeElement.className}` : ''));
      check(!!went, `${key} in the side bar's message box puts the focus in the file editor, as the Claude Code panel's does`, where);
      if (!went) {
        /* Which half failed: the command itself, or the key not reaching it. */
        await sf.click('#input');
        await call('return vscode.commands.executeCommand("agentTower.chat.blurInput");');
        console.log(`  note  run as a command from the side bar's message box, Back to the Editor ${(await until(back, 5000)) ? 'does' : 'does not'} put the focus in the editor`);
      }
      await shot('claude-y6-misc-02-side-esc', { features: ['claude-y6-misc'],
        expect: 'The VS Code window with claude-y6-misc.txt open in an editor, its cursor on line 1 there, and the secondary side bar titled Agent Tower Chat showing a new Claude Code chat page (the wordmark and an empty message box); its title bar has the history button and the +, or the ... menu holding them where the side bar is narrow, and no close button of the view\'s.',
        avoid: 'No focus ring on the side bar\'s message box; the editor is not dimmed as unfocused.' });
    }
  } finally {
    for (const id of ids) await k.close(id).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine(engineWas === undefined ? null : engineWas).catch(() => {});
    await k.putBack(was);
  }
}

module.exports = { run: sideLeftAsFound(run) };
