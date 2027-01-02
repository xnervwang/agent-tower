// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title in the header of a Claude Code or OpenCode conversation in a tab (src/ui/claude-page-head.js), as the
 * Claude Code panel's new look has it: a button with the conversation's title, "Untitled" before it has one (drawn only
 * under the pointer and with the keyboard's focus, claude-page-head.css). A click puts a box with the title in its
 * place, the whole title selected and the box as wide as the button was: Enter or leaving the box renames the
 * conversation with what it holds, unless that is empty or the title it had; Escape leaves it as it was.
 *
 * window.ClaudePageHead.create({ head, rename }): null unless `head` is that header. rename(title) asks for the rename
 * (chat.js sends it to the host as the page's /rename with the title). Returns { paint(title), editing() }: paint shows
 * the conversation's title ('' for none); editing() says whether the box is open.
 */
(function () {
  const UNTITLED = 'Untitled';
  /* The box's editing keys and right-click menu, as every box of the page has them (media/edit-keys.js, which the page
     loads after this file). */
  const edit = () => window.EditKeys || null;
  const MAC = /Mac/.test(navigator.platform || '');

  function create({ head, rename }) {
    if (!head || !head.classList || !head.classList.contains('cc-head')) return null;
    const group = head.querySelector('.title-group');
    const button = group && group.querySelector('.title-text');
    const inner = button && button.querySelector('.title-inner');
    if (!button || !inner) return null;
    let title = '';
    let box = null;

    function paint(t) {
      title = typeof t === 'string' ? t.trim() : '';
      const shown = title || UNTITLED;
      if (inner.textContent !== shown) inner.textContent = shown;
      button.title = shown;
      if (title) button.setAttribute('data-named', '');
      else button.removeAttribute('data-named');
    }

    function close(keep) {
      if (!box) return;
      const b = box;
      box = null;
      const v = b.value.trim();
      group.classList.remove('editing');
      group.style.width = '';
      b.replaceWith(button);
      if (keep && v && v !== (title || UNTITLED)) {
        paint(v);
        rename(v);
      }
    }

    function open() {
      if (box || button.disabled) return;
      const width = group.offsetWidth;
      box = document.createElement('input');
      box.className = 'title-input';
      box.type = 'text';
      box.setAttribute('aria-label', 'Session name');
      box.value = title || UNTITLED;
      let keep = true;
      box.addEventListener('keydown', (e) => {
        /* A key that ends an input method's word is the method's. */
        if (e.isComposing || e.keyCode === 229) return;
        /* The page's keys are not the box's; the editing keys go on, to EditKeys and to VS Code. */
        if (!(edit() && edit().goesOn(e, MAC))) e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); box.blur(); } else if (e.key === 'Escape') { e.preventDefault(); keep = false; box.blur(); }
      });
      /* The box stays open while its own right-click menu has the keyboard (EditKeys.menuHolds). */
      box.addEventListener('blur', () => { if (!(edit() && edit().menuHolds(box))) close(keep); });
      group.classList.add('editing');
      if (width) group.style.width = `${width}px`;
      button.replaceWith(box);
      box.focus();
      box.select();
    }

    button.addEventListener('click', open);
    paint('');
    return { paint, editing: () => !!box };
  }

  window.ClaudePageHead = { create };
})();
