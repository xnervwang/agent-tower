// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 540,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const e = await until(() => entry('tokenMode'), 10000, 300);
    check(!!e && e.text === 'Token mode: All', 'the token mode entry in the status bar shows Token mode: and the mode\'s short name', e);
    const want = tipFor('All features', [...ALL_FEATURES, ...PLUGIN_NOTES, SEARCH_AUTO], []);
    const t = await tip();
    check(t.replace(/\r/g, '') === want, 'its hover says what the mode adds to the agent\'s context', { got: t, want });
    await look('token-mode-hover', { pointer: true, toasts: true, expect: `A hover box over the token mode entry, Token mode: All, at the bottom right: Token mode: All features, then Adds to the agent's context: ${[...ALL_FEATURES, ...PLUGIN_NOTES, SEARCH_AUTO].join(', ')}, then Text shown only in VS Code costs no tokens. and Click to choose another mode.` },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
  })(); },
};
