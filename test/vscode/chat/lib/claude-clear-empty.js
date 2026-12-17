// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /clear with words in a Claude Code conversation that has had no reply, for test/vscode/chat/run.js, on the stand-in
 * claude program (helper/claude-stand-in.js) of a channel of agentTower.chat.claude.channels, in Dark Modern and in
 * Light Modern: a new conversation takes the tab's place, none of the words is sent, and its page says only "The text
 * after /clear wasn’t sent.", as the Claude Code panel does when there is no earlier session to tell of
 * (src/host/claude-clear.js). The line's size, weight and ink are logged beside the theme's. The channel setting, the
 * theme and the tabs are put back.
 */
const path = require('path');
const { kit, readMenu, sentIn, EDITOR } = require('./t1-menu');

const NOTE_EMPTY = 'The text after /clear wasn’t sent.';
const THEMES = [['Dark Modern', 'dark', 'hello there'], ['Light Modern', 'light', 'good morning']];

/* In the page: the line over the message box, its computed style, and the theme's warning and description inks. */
function noteLook() {
  const n = document.getElementById('note');
  const probe = (v) => { const s = document.createElement('span'); s.style.color = `var(${v})`; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const cs = n ? getComputedStyle(n) : null;
  return { text: n && !n.hidden ? n.textContent : '', font: cs ? parseFloat(cs.fontSize) : 0, weight: cs ? cs.fontWeight : '', color: cs ? cs.color : '',
    warning: probe('--vscode-editorWarning-foreground'), description: probe('--vscode-descriptionForeground'),
    theme: document.body.classList.contains('vscode-light') ? 'light' : document.body.classList.contains('vscode-dark') ? 'dark' : '' };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const conf = () => call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const put = (v) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v === undefined ? null : v);
  const themeWas = await conf();
  const log = path.join(root, 'claude-clear-empty.jsonl');
  const ids = [];
  try {
    await k.standIn('Stand-in clear empty', 't1-menu-picks', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    for (const [theme, kind, words] of THEMES) {
      await put(theme);
      const a = await k.open();
      if (a.id) ids.push(a.id);
      if (!check(!!a.f, `${theme}: New Claude Code Conversation opens a chat page in a tab of its own`, a.id)) continue;
      const inTheme = await until(async () => ((await a.f.evaluate(noteLook)).theme === kind) || null, 20000, 200);
      check(!!inTheme, `${theme}: the page is in the ${kind} theme`, await a.f.evaluate(noteLook));
      const known = ((await k.tabs()) || []).map((x) => x.id);
      await a.f.fill('#input', `/clear ${words}`);
      await a.f.press('#input', 'Enter');
      const next = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      const nf = next ? await until(() => k.pageOf(next), 30000) : null;
      if (next) ids.push(next);
      if (!check(!!nf, `${theme}: /clear ${words}, with no reply in the conversation, opens a new conversation in the tab's place`, next)) continue;
      /* The line hides itself a few seconds after it shows: it is read as soon as it is there. */
      const look = await until(async () => { const x = await nf.evaluate(noteLook); return x.text ? x : null; }, 15000, 50);
      check(!!look && look.text === NOTE_EMPTY, `${theme}: the new page says "${NOTE_EMPTY}", and not that the earlier session is named after the words, as the Claude Code panel does with no reply`, look);
      if (look) console.log(`  note  ${theme}: the line is ${look.font}px, weight ${look.weight}, ink ${look.color} (warning ink ${look.warning}, description ink ${look.description})`);
      check(!sentIn(log).some((m) => JSON.stringify(m).includes(words)), `${theme}: the words after /clear are not sent to the program`, sentIn(log));
      const menu = await nf.evaluate(readMenu);
      check(!menu.log.includes('/clear') && !menu.log.includes(words) && menu.input === '', `${theme}: the new page holds no message and its box is empty`, { log: menu.log.slice(0, 200), input: menu.input });
      if (look) {
        const o = { features: ['claude-clear-empty'], part: EDITOR,
          expect: `A new, empty Claude Code chat tab in ${theme} with the line "${NOTE_EMPTY}" over its message box.`,
          avoid: 'No "It’s now the name of the earlier session in Session history." after that line, no "/clear" message in the page, and no reply.' };
        if (kind === 'dark') await shot('claude-clear-empty-01-dark', o);
        else await shot('claude-clear-empty-02-light', o);
      }
    }
  } finally {
    for (const id of ids) await k.close(id).catch(() => {});
    await put(themeWas).catch(() => {});
    await k.putBack(was);
  }
}

module.exports = { run };
