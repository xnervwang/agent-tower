// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's prompt suggestions on a third-party provider, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js) with the profile stand-in-profiles/claude-suggestion-provider.js, whose answer to initialize
 * says it runs on Amazon Bedrock, and the turn stand-in-turns/claude-suggestion-provider.js, which sends a suggestion
 * whatever the program was started with. As on the Claude Code panel, whose program makes none there:
 *   the channel choosing Amazon Bedrock         the program is started with prompt suggestions off and not told to pause
 *                                               them; after the turn the empty, idle message box says Ask Claude, and the
 *                                               suggestion is nowhere on the page, in Dark Modern and Light Modern
 *   with CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION   the program is started with them on, and the idle box shows the
 *   on as well                                  suggestion as its placeholder
 * The theme and the channel setting are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { PROVIDER } = require('../helper/stand-in-turns/claude-suggestion-provider');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-suggestion-provider';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const TAG = '[turn:claude-suggestion-provider]';
const IDLE = 'Ask Claude';

/* In the page: the message box, the placeholder the page draws in it, the theme, and whether `words` show anywhere. */
function readBox(words) {
  const input = document.getElementById('input');
  const hint = document.querySelector('#composer .input-hint');
  /* The layer's words, without the Tab key drawn after a suggestion. */
  const said = (h) => [...h.childNodes].filter((n) => !(n.classList && n.classList.contains('input-hint-tab'))).map((n) => n.textContent).join('');
  const texts = [document.body.innerText, ...[...document.querySelectorAll('input, textarea')].map((x) => `${x.value} ${x.placeholder || ''}`)];
  return {
    status: document.body.dataset.status || '', theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    placeholder: input ? input.placeholder : '', value: input ? input.value : '',
    hint: hint ? { text: said(hint), shown: getComputedStyle(hint).display !== 'none' } : null,
    says: texts.some((s) => s.includes(words)),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const logOf = (name) => path.join(t.root, `claude-suggestion-provider-${name}.jsonl`);
  const logged = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  /* Opens a conversation on a channel with `env` added and has it play the turn: the conversation and the page's box once
     the turn has ended, or null. */
  const conversation = async (name, env) => {
    const c = await common.open(t, name, { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_SUGGESTION_PROVIDER_LOG: logOf(name), CLAUDE_CODE_USE_BEDROCK: '1', ...env });
    if (!c) return null;
    await c.send(`${TAG} go`);
    const ended = await c.ended(PROVIDER.reply);
    check(!!ended, `${name}: the turn ends with its reply`, ended && ended.log.slice(-300));
    return c;
  };
  await theme(DARK);
  try {
    // SP1. The channel chooses Amazon Bedrock: no suggestion.
    const c = await conversation('bedrock', {});
    if (!c) return;
    try {
      const read = () => c.f.evaluate(readBox, PROVIDER.suggestion);
      const start = logged(logOf('bedrock'));
      check(start.filter((l) => l.subtype === 'initialize').map((l) => l.promptSuggestions).join() === 'false' && !start.some((l) => l.subtype === 'set_prompt_suggestions_paused'),
        'with its channel choosing Amazon Bedrock, the program is started with prompt suggestions off and is not told to pause them', start);
      for (const which of [DARK, LIGHT]) {
        const tag = which === DARK ? 'dark' : 'light';
        if (which === LIGHT) await theme(LIGHT);
        const v = await until(async () => { const r = await read(); return r.theme === tag && r.status === 'idle' ? r : null; }, 10000, 200) || await read();
        check(v.placeholder === IDLE && v.value === '' && !!v.hint && v.hint.shown && v.hint.text === IDLE,
          `${tag}: after the turn the empty, idle message box says ${IDLE}, not the suggestion the program sent`, v);
        check(!v.says, `${tag}: the suggestion is nowhere on the page`, v);
        await pointerAway(page, c.f, until);
        const opts = { features: ['claude-suggestion-provider'], part: common.EDITOR,
          expect: `A Claude Code conversation in a ${tag} theme: the message "${TAG} go" and the reply "${PROVIDER.reply}"; at the foot of the page the empty message box shows only the grey placeholder "${IDLE}". The words "${PROVIDER.suggestion}" are nowhere on the page, in the box or above it.` };
        if (which === DARK) await shot('suggestion-provider-01-dark', opts);
        else await shot('suggestion-provider-02-light', opts);
      }
      common.drewCleanly(check, await c.state(), 'the conversation on Amazon Bedrock');
    } finally { await c.close(); }

    // SP2. CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION on as well: the suggestion shows.
    await theme(DARK);
    const f = await conversation('forced', { CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION: 'true' });
    if (!f) return;
    try {
      const start = logged(logOf('forced'));
      check(start.filter((l) => l.subtype === 'initialize').map((l) => l.promptSuggestions).join() === 'true',
        'with CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION on as well, the program is started with prompt suggestions on', start);
      const v = await until(async () => { const r = await f.f.evaluate(readBox, PROVIDER.suggestion); return r.theme === 'dark' && r.status === 'idle' ? r : null; }, 10000, 200)
        || await f.f.evaluate(readBox, PROVIDER.suggestion);
      check(v.placeholder === PROVIDER.suggestion && !!v.hint && v.hint.text === PROVIDER.suggestion,
        'and after the turn the empty, idle message box takes the suggestion as its placeholder', v);
      await pointerAway(page, f.f, until);
      await shot('suggestion-provider-03-forced', { features: ['claude-suggestion-provider'], part: common.EDITOR,
        expect: `A Claude Code conversation in a dark theme: the message "${TAG} go" and the reply "${PROVIDER.reply}"; at the foot of the page the empty message box shows, in grey placeholder letters, "${PROVIDER.suggestion}" in place of "${IDLE}".` });
    } finally { await f.close(); }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readBox };
