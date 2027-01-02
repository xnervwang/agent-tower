// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's fonts on a Codex and a Claude Code page, for test/vscode/chat/run.js: with an editor beside the chat and
 * the chat's group as wide as the Claude Code panel's was measured at, each page is drawn a reply with a code block. A
 * Claude Code page's text is in VS Code's chat font and size, as the Claude Code panel's: chat.fontFamily, at its
 * default the panel's own list of fonts, and chat.fontSize; its code is in the editor's font. A Codex page's text is in
 * the workbench's font and size and its code in the editor's font, as Codex's own page. Each page is pictured in a
 * dark, a light and a high contrast theme. Then, the page still open, chat.fontFamily, chat.fontSize,
 * chat.editor.fontFamily and chat.editor.fontSize are set: a Claude Code page takes them at once, the code the
 * editor's two, and a Codex page keeps its own; with them unset again the pages are as before.
 *
 * An OpenCode page takes its fonts as a Claude Code page does: the host writes the same fonts into every page
 * (src/ui/chat-fonts.js), and the rules that put them on the text and the code are those of a page in the panel's look
 * (body[data-look="panel"] in media/claude-chat.css, chat-fonts.js's own for the code), with no rule of an OpenCode or
 * a Claude Code page's own on the text, the box or the code read here.
 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const t3 = require('./t3-replies-common');
const { laidOut } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
/* The chat's group this wide, as the Claude Code panel's was measured at. */
const GROUP = 393;
const THEMES = { dark: 'Default Dark Modern', light: 'Default Light Modern', hc: 'Default High Contrast' };
const WORKBENCH = { dark: 'vs-dark', light: 'vs', hc: 'hc-black' };
const BODY = { dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast' };
/* The Claude Code panel's fonts while chat.fontFamily is "default", as its host writes them into its page. */
const PANEL_FAMILY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif";
/* The settings the pages are given, and what a Claude Code or OpenCode page then shows. */
const SET = { 'chat.fontFamily': 'Georgia, serif', 'chat.fontSize': 16, 'chat.editor.fontFamily': '"Courier New", monospace', 'chat.editor.fontSize': 15 };
const REPLY = 'The build runs from one script.';
/* The dialog the stand-in app-server's conversation brings up, put away with Cancel before a picture. */
const HOOKS_DIALOG = 'Trust the work plan hooks in Codex?';

/* A font-family list as its names, without quotes or spaces around them. */
const names = (list) => String(list || '').split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
const same = (a, b) => JSON.stringify(names(a)) === JSON.stringify(names(b));

/* The turn each page is drawn, as the view model gives it for `engine`. */
function viewFor(engine) {
  const t0 = Date.now() - 20000;
  const events = [
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Show me how the build starts.', at: t0 },
    { type: 'turnStart', turnId: 'pf1', at: t0 },
    { type: 'text', delta: `${REPLY} It installs, then builds:\n\n\`\`\`bash\nnpm ci\nnpm run build\n\`\`\`\n\nBoth stop at the first error.`, at: t0 + 4000 },
    { type: 'turnEnd', turnId: 'pf1', reason: 'endTurn', at: t0 + 5000 },
  ];
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 6000));
}

/* In the page: the computed font of its body, its message box, the reply's words, its code and the code's language,
   and the font variables of its root, the values VS Code put in the root's style attribute apart. `drawn` has each of
   the lists in `lists`, and the workbench's and the editor's, as this page computes it: Chromium on macOS computes
   BlinkMacSystemFont, a name for the system's own font, as "system-ui", so a list is compared with the page's fonts as
   the page computes the one and the other. */
function fontsOf({ reply, lists }) {
  const of = (e) => { if (!e) return null; const s = getComputedStyle(e); return { family: s.fontFamily, size: s.fontSize }; };
  const computed = (list) => { const d = document.createElement('div'); d.style.fontFamily = list; document.body.appendChild(d); const f = getComputedStyle(d).fontFamily; d.remove(); return f; };
  const root = getComputedStyle(document.documentElement);
  const v = (n) => root.getPropertyValue(n).trim();
  const inl = (n) => document.documentElement.style.getPropertyValue(n).trim();
  const words = [...document.querySelectorAll('#log p')].find((p) => p.textContent.includes(reply));
  return { agent: document.body.dataset.agent || '', theme: document.body.className, width: document.documentElement.clientWidth,
    body: of(document.body), input: of(document.getElementById('input')), reply: of(words), stamp: of(document.querySelector('#log .msg .meta .time')),
    code: of(document.querySelector('#log .code pre code') || document.querySelector('#log .code pre')), lang: of(document.querySelector('#log .code > .code-lang')),
    vars: { chatFamily: v('--vscode-chat-font-family'), chatSize: v('--vscode-chat-font-size'), editorFamily: v('--vscode-editor-font-family'),
      editorSize: v('--vscode-editor-font-size'), mono: getComputedStyle(document.body).getPropertyValue('--mono').trim() },
    vscode: { family: inl('--vscode-font-family'), size: inl('--vscode-font-size'), editorFamily: inl('--vscode-editor-font-family'), editorSize: inl('--vscode-editor-font-size') },
    drawn: Object.fromEntries([...lists, inl('--vscode-font-family'), inl('--vscode-editor-font-family')].filter(Boolean).map((l) => [l, computed(l)])) };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const file = path.join(folder, 'page-font-notes.txt');
  fs.writeFileSync(file, 'A file beside the chat, so that the chat is as wide as the panel was measured at.\n');
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;').catch(() => undefined);
  const theme = async (which) => {
    await setting('workbench.colorTheme', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const share = (px) => page.evaluate(({ w, sel }) => { const e = document.querySelector(sel); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.8, Math.max(0.15, w / all)) : 0.3; }, { w: px, sel: EDITOR });
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const besideFile = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: false }); return true;`, file);
  const closeFile = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => false);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false);
  const unset = async () => { for (const k of Object.keys(SET)) await setting(k, undefined).catch(() => {}); };
  /* VS Code's notifications and the Codex hooks' dialog out of the picture, and the pointer off the page. */
  const putAway = async () => {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const box = page.locator('.monaco-dialog-box', { hasText: HOOKS_DIALOG }).first();
    if (await box.isVisible().catch(() => false)) {
      await box.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
      await until(async () => !(await box.isVisible().catch(() => false)), 5000);
    }
    await page.mouse.move(2, 450);
  };

  const pages = [
    { engine: 'codex', agent: 'Codex',
      shots: { dark: (o) => shot('page-font-01a-codex-dark', o), light: (o) => shot('page-font-01b-codex-light', o), hc: (o) => shot('page-font-01c-codex-hc', o),
        set: (o) => shot('page-font-01d-codex-chat-settings', o) },
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        const got = await cx.codexPage(t);
        const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
        return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
      } },
    { engine: 'claude', agent: 'Claude Code',
      shots: { dark: (o) => shot('page-font-02a-claude-dark', o), light: (o) => shot('page-font-02b-claude-light', o), hc: (o) => shot('page-font-02c-claude-hc', o),
        set: (o) => shot('page-font-02d-claude-chat-settings', o) },
      open: async () => {
        const c = await t3.open(t, 'page-font');
        return c ? { id: c.id, done: () => c.close() } : null;
      } },
  ];
  const seen = {};
  try {
    await unset();
    for (const p of pages) {
      await theme('dark');
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `page font: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      await besideFile();
      /* The page read once the layout under it is done (lib/editor-room.js). */
      const find = () => frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
      await laidOut(t, find, async () => layout(await share(GROUP)));
      const chat = await find();
      if (!check(!!chat, `page font: the ${p.agent} page is found beside the editor`)) { await closeFile(); await opened.done(); continue; }
      await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
      const read = () => chat.evaluate(fontsOf, { reply: REPLY, lists: [PANEL_FAMILY, SET['chat.fontFamily'], SET['chat.editor.fontFamily']] }).catch(() => null);
      /* A list of fonts as the page computes it (fontsOf). */
      const as = (f, list) => (f && f.drawn && f.drawn[list]) || list;
      const own = p.engine !== 'codex';
      /* What the page's text, box, reply and code are in: on a Claude Code or OpenCode page `text` and `size` are what
         the chat settings make of them and `code` the code's font; on a Codex page they are the workbench's and the
         editor's, which VS Code put on the root. */
      const want = (f, text, size, code) => !!f && !!f.body && !!f.input && !!f.reply && !!f.code && !!f.lang
        && same(f.body.family, as(f, text)) && f.body.size === size && same(f.input.family, as(f, text)) && same(f.reply.family, as(f, text))
        && same(f.lang.family, as(f, text)) && same(f.code.family, as(f, code));
      for (const [i, which] of ['dark', 'light', 'hc'].entries()) {
        await theme(which);
        const f = await until(async () => { const x = await read(); return x && x.reply && x.code && x.theme.includes(BODY[which]) ? x : null; }, 15000, 300) || await read();
        seen[`${p.engine}-${which}`] = f;
        if (i === 0) check(!!f && f.width >= 380 && f.width <= 400, `page font: the ${p.agent} page is about as wide as the Claude Code panel was measured at`, f && { width: f.width });
        if (own) {
          check(want(f, PANEL_FAMILY, '13px', f && f.vscode.editorFamily) && f.vars.chatSize === '13px' && same(f.vars.chatFamily, PANEL_FAMILY),
            `page font, ${which} theme: the ${p.agent} page's text, box and reply are in the Claude Code panel's own fonts at 13px, as chat.fontFamily and chat.fontSize at their defaults give it, and its code in the editor's font`, f);
        } else {
          check(want(f, f && f.vscode.family, f && f.vscode.size, f && f.vscode.editorFamily),
            `page font, ${which} theme: the Codex page's text, box and reply are in the workbench's font and size, and its code in the editor's font, as Codex's own page`, f);
        }
        const expect = own
          ? `The editor area: on the left a ${p.agent} conversation about 390 pixels wide in the ${which === 'hc' ? 'high contrast' : which} theme, on the right page-font-notes.txt. In the conversation: your message "Show me how the build starts.", then the reply "${REPLY} It installs, then builds:" over a code block headed "bash" with the two lines npm ci and npm run build in a fixed-width font, then "Both stop at the first error." The message, the reply, the code block's "bash" and the message box's placeholder are in one plain sans-serif font at the size of the chat's text; only the two lines of code are fixed-width.`
          : `The editor area: on the left a Codex conversation about 390 pixels wide in the ${which === 'hc' ? 'high contrast' : which} theme, on the right page-font-notes.txt. In the conversation: your message "Show me how the build starts.", then the reply "${REPLY} It installs, then builds:" over a code block with the two lines npm ci and npm run build in a fixed-width font, then "Both stop at the first error." The message, the reply and the message box's placeholder are in the workbench's own sans-serif font; only the two lines of code are fixed-width.`;
        await putAway();
        await p.shots[which]({ features: ['page font'], part: EDITOR, expect });
      }
      // Then VS Code's chat fonts are set while the page is open.
      await theme('dark');
      for (const [k, v] of Object.entries(SET)) await setting(k, v);
      /* Each setting is sent to the page as it is written; the last one written is chat.editor.fontSize. */
      const changed = await until(async () => { const x = await read(); return x && (!own || (x.body && x.body.size === '16px' && same(x.code && x.code.family, as(x, SET['chat.editor.fontFamily']))
        && x.vars.editorSize === `${SET['chat.editor.fontSize']}px`)) ? x : null; }, 15000, 300) || await read();
      seen[`${p.engine}-set`] = changed;
      if (own) {
        check(want(changed, SET['chat.fontFamily'], '16px', SET['chat.editor.fontFamily']) && changed.vars.editorSize === '15px',
          `page font: once chat.fontFamily, chat.fontSize, chat.editor.fontFamily and chat.editor.fontSize are set, the open ${p.agent} page takes them at once, the text in Georgia at 16px and the code in Courier New, with the code's size 15px`, changed);
      } else {
        await sleep(1500);
        const f = await read();
        seen[`${p.engine}-set`] = f;
        check(want(f, f && f.vscode.family, f && f.vscode.size, f && f.vscode.editorFamily) && f.vars.editorSize === f.vscode.editorSize,
          'page font: the open Codex page keeps the workbench\'s font and size and the editor\'s, whatever VS Code\'s chat fonts are', f);
        /* Fails for a Codex page given VS Code's chat size, whose times, sized at .8 of it, then grow while its words do
           not. */
        const before = seen['codex-dark'];
        check(!!f && !!f.stamp && !!before && !!before.stamp && f.stamp.size === before.stamp.size
          && f.vars.chatSize !== `${SET['chat.fontSize']}px` && !same(f.vars.chatFamily, SET['chat.fontFamily']),
          'page font: and its times keep their size, the page being given neither the chat\'s font nor its size', { before: before && before.stamp, after: f && f.stamp, vars: f && f.vars });
      }
      await putAway();
      await p.shots.set({ features: ['page font'], part: EDITOR,
        expect: own
          ? `The same ${p.agent} conversation in the dark theme with VS Code's chat font set to Georgia at 16 px and its code font to Courier New: the message, the reply, "bash" over the code block and the box's placeholder are now in a serif font and larger than before, and the two lines of code in Courier New; the page is not drawn again or emptied.`
          : 'The same Codex conversation in the dark theme with VS Code\'s chat fonts set: nothing has changed, its words still in the workbench\'s sans-serif font at the same size, its code in the editor\'s font.' });
      await unset();
      const back = await until(async () => { const x = await read(); return x && x.body && (own ? same(x.body.family, as(x, PANEL_FAMILY)) && x.body.size === '13px' : true) ? x : null; }, 15000, 300) || await read();
      check(own ? want(back, PANEL_FAMILY, '13px', back && back.vscode.editorFamily) : !!back && same(back.body.family, as(back, back.vscode.family)),
        `page font: with those settings unset again the ${p.agent} page is in its fonts of before`, back);
      await closeFile();
      await opened.done();
    }
  } finally {
    await unset();
    await setting('workbench.colorTheme', themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    try { fs.writeFileSync(path.join(t.out || t.root, 'page-font-readings.json'), JSON.stringify(seen, null, 2)); } catch (_) { /* not kept */ }
  }
}

module.exports = { run, fontsOf, names, PANEL_FAMILY };
