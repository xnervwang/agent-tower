// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of a Codex conversation that did not open, as Codex's own page has it (the host's side is
 * src/host/resume-failed.js, whose banner is the one with `error`): its red block floats at the top of the page, in the
 * middle and as wide as its words (resume-failed.css), with a close button after Retry, which puts the block away and
 * nothing more; the header names the page "New chat", and the message box's placeholder is the one of a conversation
 * under way, "Ask for follow-up changes". The box takes words as on any page, a message sent from it goes nowhere and
 * stays in the box, and the model pill says "Model unavailable" and is out of use. A banner of another kind (a
 * conversation open elsewhere) has no close button and changes none of this.
 *
 * The page loads this file as window.ResumeFailed before chat.js, which calls decorate(bar, failed, icon) each time it
 * draws the banner, composer(form) once it has put the box out of use for it, head(h) for what the header names,
 * active() for the placeholder, refuse() before it sends a message, and paintModel(btn) each time it names the model.
 * TITLE is the header's word, MODEL the pill's.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ResumeFailed = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TITLE = 'New chat';
  const MODEL = 'Model unavailable';
  let failed = false;

  /* The banner `bar` as chat.js has just drawn it; `on` says whether it is the row of a conversation that did not
     open; `icon(name)` makes a codicon. A banner drawn again shows again. */
  function decorate(bar, on, icon) {
    failed = on === true;
    if (!bar) return;
    bar.hidden = false;
    let shut = bar.querySelector('.held-close');
    if (!shut && failed) {
      shut = document.createElement('button');
      shut.type = 'button';
      shut.className = 'held-close';
      shut.title = 'Close';
      shut.setAttribute('aria-label', 'Close');
      shut.append(icon('close'));
      shut.addEventListener('click', () => { bar.hidden = true; });
      bar.append(shut);
    }
    if (shut) shut.hidden = !failed;
  }

  /* The model pill `btn` (chat.js's #model, its words in .model-name and the effort in .model-effort) on such a page. */
  function paintModel(btn) {
    if (!failed || !btn) return;
    const name = btn.querySelector('.model-name');
    if (name) name.textContent = MODEL;
    else btn.textContent = MODEL;
    for (const e of btn.querySelectorAll('.model-effort')) e.remove();
    btn.disabled = true;
    btn.title = MODEL;
    btn.setAttribute('aria-label', MODEL);
  }

  /* The message box `form`, which chat.js has just put out of use for the banner: on such a page it takes words again,
     the page marked cx-failed for resume-failed.css, and the model pill named as Codex's page names it there. */
  function composer(form) {
    const doc = typeof document !== 'undefined' ? document : null;
    if (doc && doc.body) doc.body.classList.toggle('cx-failed', failed);
    if (!failed || !form) return;
    form.inert = false;
    form.removeAttribute('aria-disabled');
    form.removeAttribute('title');
    if (doc) paintModel(doc.getElementById('model'));
  }

  /* What the header names: `h`, the page's head, with the title "New chat" on such a page (idle before any head came). */
  const head = (h) => (failed ? { status: 'idle', ...(h || {}), title: TITLE } : h);
  const active = () => failed;
  /* Whether a message sent now goes nowhere and stays in the box, as on Codex's page: on such a page. */
  const refuse = () => failed;

  return { decorate, composer, head, active, refuse, paintModel, TITLE, MODEL };
}));
