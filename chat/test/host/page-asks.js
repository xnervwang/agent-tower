// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Answers the questions the host asks on a fake panel's page (ChatPanel ask, 'ask' out and 'askAnswer' back) as the
 * fake VS Code answers a modal (fake-vscode.js): with the button of the first of `state.answers` whose words are in the
 * title, else Cancel; a question with a list answers with the choice named, or the one picked when a button is named.
 * Each question asked is kept in `state.said` in a modal's shape, { kind: 'warning', message,
 * buttons }, with `options.detail` and the page's own message (`ask`) kept out of the entry's fields. `state.atAsk`,
 * when set, is called with the page's message before it is answered, for a check of what holds while the question is
 * open. Returns a function that stops answering.
 */
function answerPageAsks(panel, state) {
  const seen = new Set();
  const timer = setInterval(() => {
    for (const m of panel.webview.posted) {
      if (!m || m.type !== 'ask' || seen.has(m.id)) continue;
      seen.add(m.id);
      const entry = { kind: 'warning', message: m.title, buttons: m.buttons.map((b) => b.label), stamp: '' };
      Object.defineProperty(entry, 'options', { value: { detail: m.detail }, enumerable: false });
      Object.defineProperty(entry, 'ask', { value: m, enumerable: false });
      state.said.push(entry);
      if (typeof state.atAsk === 'function') state.atAsk(m);
      const hit = state.answers.find(([match]) => String(m.title).includes(match));
      /* With a list to pick from, the page's Rewind answers with the choice picked, as the page does. */
      const choices = Array.isArray(m.choices) ? m.choices : [];
      let pick = hit ? hit[1] : '';
      if (pick && choices.length && !choices.some((c) => c.label === pick)) pick = (choices.find((c) => c.picked) || choices[0]).label;
      panel.fromPage({ type: 'askAnswer', id: m.id, pick });
    }
  }, 10);
  return () => clearInterval(timer);
}

module.exports = { answerPageAsks };
