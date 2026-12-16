// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's code block on a Claude Code page and on an OpenCode page, as the Claude Code panel's new look draws it, for
 * test/vscode/chat/run.js: its plain text in the editor's text colour rather than the page's, and its code in the kinds
 * and colours of a change's lines (span.cc-code-<kind>, none of highlight.js's own classes), at 0.9 of the reply's
 * size. The Claude Code conversation runs on the stand-in claude program (helper/stand-in-turns/code-block-ink.js),
 * the OpenCode one on the fake backend's page-code turn (chat/test/vscode/fake-backend.js). Each is read in the Dark
 * 2026, Light 2026 and both high contrast themes; Dark 2026 gives the editor's text a colour of its own beside the
 * page's, so there the two differ. The theme the window had is put back at the end.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:code-block-ink] Show the total.';
const THEMES = ['Dark 2026', 'Light 2026', 'Default High Contrast', 'Default High Contrast Light'];
/* The theme in which the editor's text colour is not the page's. */
const OWN_INK = 'Dark 2026';

/* What the page shows of its reply's code blocks: each one's language, the colour of its plain text, its size and the
   reply's, how many of highlight.js's classes it has, and its coloured pieces with the colour each is drawn in and the
   colour its kind's variable gives; the editor's and the page's text colours; the theme; whether the extension's
   colours for the theme are set on the page (the body holds --cc-code-declaration once its answer is taken). */
function readInk() {
  const probe = (v) => { const s = document.createElement('span'); s.style.color = v; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const blocks = [...document.querySelectorAll('#log .msg.reply pre code')].map((b) => {
    const md = b.closest('.md');
    return {
      lang: (/(?:^|\s)language-(\S+)/.exec(b.className) || [])[1] || '', text: b.textContent, plain: getComputedStyle(b).color,
      size: parseFloat(getComputedStyle(b).fontSize), replySize: md ? parseFloat(getComputedStyle(md).fontSize) : 0,
      hljs: b.querySelectorAll('[class*="hljs-"]').length,
      kinds: [...b.querySelectorAll('[class^="cc-code-"]')].map((s) => {
        const kind = s.className.replace(/^cc-code-/, '');
        return { kind, text: s.textContent, color: getComputedStyle(s).color, want: probe(`var(--cc-code-${kind})`) };
      }),
    };
  });
  return { blocks, editor: probe('var(--vscode-editor-foreground)'), page: probe('var(--vscode-foreground)'), agent: document.body.dataset.agent || '',
    theme: document.body.dataset.vscodeThemeId || '', given: !!document.body.style.getPropertyValue('--cc-code-declaration').trim(), status: document.body.dataset.status || '' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const { CODE, PLAIN } = C.turnOf('code-block-ink');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  /* Picks theme `id` and resolves what page `f` shows once the page is drawn in it and has taken the extension's colours
     for it. */
  const inTheme = async (f, id) => {
    await setTheme(id);
    return until(async () => { const x = await f.evaluate(readInk); return x.theme === id && x.given ? x : null; }, 20000, 200) || f.evaluate(readInk);
  };
  /* The checks of page `f` (`who` names it) in theme `id`. */
  const checkTheme = (who, id, x) => {
    const js = x.blocks.find((b) => b.lang === 'js');
    const bare = x.blocks.find((b) => !b.lang);
    check(!!js && !!bare && x.theme === id && x.given, `${who}, ${id}: the reply's two code blocks are drawn in the theme, with its colours of code`, { theme: x.theme, given: x.given, blocks: x.blocks.map((b) => b.lang) });
    if (!js || !bare) return;
    check(js.plain === x.editor && bare.plain === x.editor, `${who}, ${id}: a code block's plain text is the editor's text colour`, { js: js.plain, bare: bare.plain, editor: x.editor, page: x.page });
    if (id === OWN_INK) check(x.editor !== x.page && js.plain !== x.page, `${who}, ${id}: which here is not the page's text colour`, { editor: x.editor, page: x.page });
    const kind = (k, text) => js.kinds.find((p) => p.kind === k && p.text === text);
    check(js.hljs === 0 && !!kind('declaration', 'function') && !!kind('declaration', 'const') && !!kind('control', 'return') && js.kinds.some((p) => p.kind === 'comment')
      && js.kinds.some((p) => p.kind === 'string') && js.kinds.some((p) => p.kind === 'number'),
    `${who}, ${id}: the JavaScript block's code is in the kinds of a change's lines, none of highlight.js's classes`, { hljs: js.hljs, kinds: js.kinds.map((p) => `${p.kind}:${p.text}`) });
    check(js.kinds.length > 0 && js.kinds.every((p) => p.color === p.want), `${who}, ${id}: each piece in its kind's colour`, js.kinds.filter((p) => p.color !== p.want));
    check(bare.kinds.length === 0 && bare.hljs === 0, `${who}, ${id}: the block without a language is plain`, bare);
    check(Math.abs(js.size - js.replySize * 0.9) <= 0.5 && Math.abs(bare.size - bare.replySize * 0.9) <= 0.5, `${who}, ${id}: a code block's text is 0.9 of the reply's size`,
      { js: [js.size, js.replySize], bare: [bare.size, bare.replySize] });
  };
  let changedTheme = false;
  try {
    // CB1. A Claude Code reply's code blocks, in each theme.
    const conv = await C.open(t, { channel: 'Stand-in code block' });
    if (conv) {
      const { f } = conv;
      try {
        await C.send(f, MESSAGE);
        const done = await until(async () => { const x = await f.evaluate(readInk); return x.status === 'idle' && x.blocks.length >= 2 && x.blocks.some((b) => b.kinds.length) ? x : null; }, 30000, 300);
        check(!!done && done.blocks.some((b) => b.lang === 'js' && b.text.trim() === CODE) && done.blocks.some((b) => !b.lang && b.text.trim() === PLAIN),
          'the Claude Code reply holds the JavaScript block and the block without a language', done || await f.evaluate(readInk));
        await f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')][0]; if (b) b.scrollIntoView({ block: 'center' }); });
        for (const id of THEMES) {
          changedTheme = true;
          const x = await inTheme(f, id);
          checkTheme('Claude Code', id, x);
          const look = { features: ['code-block-ink'], part: C.EDITOR };
          if (id === 'Dark 2026') {
            await shot('code-ink-01-claude-dark', { ...look,
              expect: 'The Dark 2026 theme. A Claude Code reply "The total, and what it prints:" with a JavaScript code block under it: the comment grey, function and const salmon red, return purple, the strings light blue, the numbers pale green, the function names lavender, and the rest of the code (items, sum, the brackets) a light grey a touch cooler than the reply\'s words; then "Its output:" and a block "total 0" in that same light grey. Not: comments in italics, the plain code the colour of the reply\'s words, or a block without a language in colour.' });
          }
          if (id === 'Light 2026') {
            await shot('code-ink-02-claude-light', { ...look,
              expect: 'The Light 2026 theme. The same reply: in the JavaScript block the comment grey, function and const red, return magenta, the strings dark navy, the numbers dark green, the function names purple, the rest near black; "total 0" near black too, all readable on the block\'s light grey. Not: the dark theme\'s pale colours on the light page.' });
          }
          if (id === 'Default High Contrast') {
            await shot('code-ink-03-claude-hc', { ...look,
              expect: 'The dark high contrast theme. The same reply on black: in the JavaScript block the plain code white, the comment green, function and const blue, return pink-purple, the strings orange, the numbers pale green, the function names pale yellow; "total 0" white. Not: grey plain code.' });
          }
        }
      } finally {
        await conv.close();
      }
    }

    // CB2. An OpenCode reply's code blocks, on the fake backend, in each theme.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const o = await frameWith(page, '#input', 30000);
    const agent = o ? await o.evaluate(() => document.body.dataset.agent || '') : '';
    if (check(!!o && agent === 'OpenCode', 'New Conversation opens an OpenCode chat page for the code blocks', { agent })) {
      await o.fill('#input', 'Demo: page-code');
      await o.press('#input', 'Enter');
      const done = await until(async () => { const x = await o.evaluate(readInk); return x.status === 'idle' && x.blocks.length >= 3 && x.blocks.some((b) => b.kinds.length) ? x : null; }, 30000, 300);
      check(!!done && done.blocks.filter((b) => b.lang).length === 2 && done.blocks.some((b) => !b.lang), 'the OpenCode reply holds its JavaScript and Python blocks and one without a language', done || await o.evaluate(readInk));
      await o.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')][0]; if (b) b.scrollIntoView({ block: 'start' }); });
      for (const id of THEMES) {
        changedTheme = true;
        const x = await inTheme(o, id);
        checkTheme('OpenCode', id, x);
        const py = x.blocks.find((b) => b.lang === 'python');
        check(!!py && py.hljs === 0 && py.kinds.some((p) => p.kind === 'declaration' && p.text === 'def') && py.kinds.every((p) => p.color === p.want) && py.plain === x.editor,
          `OpenCode, ${id}: the Python block too`, py && { kinds: py.kinds.map((p) => `${p.kind}:${p.text}`), plain: py.plain, editor: x.editor });
        const look = { features: ['code-block-ink'], part: C.EDITOR };
        if (id === 'Dark 2026') {
          await shot('code-ink-04-opencode-dark', { ...look,
            expect: 'The Dark 2026 theme, an OpenCode conversation: "Here is the helper in JavaScript and in Python:" and a JavaScript block in the same colours as a Claude Code reply\'s: the comment grey, function and const salmon red, return purple, the strings light blue, the numbers pale green, the function names lavender, the rest a cool light grey; the Python block under it with def salmon red, return purple and the docstring light blue. Not: comments in italics, or the plain code the colour of the reply\'s words.' });
        }
        if (id === 'Light 2026') {
          await shot('code-ink-05-opencode-light', { ...look,
            expect: 'The Light 2026 theme, the same OpenCode reply: function, const and def red, return magenta, strings dark navy, numbers dark green, the rest near black. Not: the dark theme\'s pale colours.' });
        }
      }
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  }
}

module.exports = { run, readInk, THEMES };
