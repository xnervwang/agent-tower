// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Keeps what is pressed in a chat page's message box before the page's scripts run.
 *
 * The page's HTML has the message box in it (src/ui/chat-panel.js html()), and the page's scripts, which make Enter
 * send, come at the end of its body. In a tab that has only just opened, Enter in the box can come before they have
 * run: the box would only start a new line in the words, and a click on the send button would submit the box's form.
 * earlyKeys runs before those scripts, in the page's one inline script (page-rebuild.js watchScript), and takes the
 * first such Enter or click instead, so that the box keeps its words with no line added. media/chat.js, once it runs,
 * takes what was pressed with window.ChatEarlyKeys.take(), which also stops this, and does it then
 * (media/early-send.js). Shift+Enter, and an Enter an input method takes, are the box's.
 */

/*
 * Runs in the page as `(${earlyKeys})(window)`, so it uses nothing from this module. What was pressed is
 * { key: 'Enter', ctrlKey, metaKey, altKey, text, at } for a key (`text` the box's words then, `at` its caret) and
 * { button: true, text } for the send button; take() gives it, or null for nothing pressed.
 */
function earlyKeys(win) {
  if (!win || typeof win.addEventListener !== 'function') return;
  let pressed = null;
  const onKey = (e) => {
    const box = e && e.target;
    if (!box || box.id !== 'input' || e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (!pressed) {
      pressed = { key: 'Enter', ctrlKey: e.ctrlKey === true, metaKey: e.metaKey === true, altKey: e.altKey === true,
        text: String(box.value || ''), at: typeof box.selectionStart === 'number' ? box.selectionStart : -1 };
    }
  };
  const onSubmit = (e) => {
    const form = e && e.target;
    if (!form || form.id !== 'composer') return;
    e.preventDefault();
    const box = win.document && typeof win.document.getElementById === 'function' ? win.document.getElementById('input') : null;
    if (!pressed) pressed = { button: true, text: box ? String(box.value || '') : '' };
  };
  win.addEventListener('keydown', onKey, true);
  win.addEventListener('submit', onSubmit, true);
  win.ChatEarlyKeys = {
    take() {
      win.removeEventListener('keydown', onKey, true);
      win.removeEventListener('submit', onSubmit, true);
      const was = pressed;
      pressed = null;
      return was;
    },
  };
}

/* Its source for the page's inline script. */
const inline = () => `(${earlyKeys})(window);`;

module.exports = { earlyKeys, inline };
