// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a change of the contextWindow setting (codex-config.js) does to the conversations already open.
 *
 * Codex takes model_context_window from the request that loads a conversation and keeps it while the conversation stays
 * loaded: a thread/resume with another value changes nothing until the conversation has been let go
 * (thread/unsubscribe), which closing it here does. So a new value applies to conversations started, or opened again
 * after they were closed, from then on, and each open one keeps the window it was loaded with.
 *
 * The engine method contextWindowsKept(contextWindow?) lists those that keep another window than the setting gives
 * now, for a window to tell the user after a change: each { sessionId, title, model, window, next, reported }, where
 * `window` is the model_context_window Codex was given when it loaded the conversation and `next` the one it would be
 * given now (0 for none, Codex's own window for the model), and `reported` the window Codex last reported for it (the
 * part of the window it counts as usable, 95% by default; 0 when it has not said). `contextWindow` is the setting's value as the
 * window has it; without it the engine's own settings are read, which in the conversation host are those of the latest
 * configure.
 */
const { windowFor, tidy } = require('./codex-config');

function create(api) {
  const settingsNow = () => {
    try { return tidy(typeof api.ctx.codexSettings === 'function' ? api.ctx.codexSettings() : {}); } catch (_) { return tidy({}); }
  };
  const windows = () => ((api.features || []).find((f) => f && f.windows) || {}).windows || null;

  return {
    engine: {
      async contextWindowsKept(contextWindow) {
        const map = contextWindow && typeof contextWindow === 'object' ? contextWindow : settingsNow().contextWindow;
        const w = windows();
        const out = [];
        for (const conv of api.open.values()) {
          const model = String((typeof conv.getModel === 'function' && conv.getModel()) || '').replace(/^codex\//, '');
          const window = typeof conv._windowSent === 'number' ? conv._windowSent : 0;
          const next = windowFor(map, model);
          if (window === next) continue;
          out.push({ sessionId: String(conv.id), title: String(conv.title || ''), model, window, next, reported: (w && w.now(conv)) || 0 });
        }
        return out;
      },
    },
  };
}

module.exports = { create };
