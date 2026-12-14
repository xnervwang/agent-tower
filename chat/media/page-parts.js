// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the chat page the user can turn off ('show' { parts } from the host, src/host/page-parts.js): each part
 * that is off puts a class on <body>, and chat.css leaves that part out under it. A turn's figures are text, so the
 * page writes them without the duration or without the rest (figuresText). Logic only, no DOM: the tests require it,
 * and the page loads it as window.ChatParts before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatParts = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The class each part puts on <body> while it is off. */
  const HIDE = Object.freeze({
    timestamps: 'hide-times',
    conversationNavigation: 'hide-nav',
    userMessageEdge: 'hide-own-edge',
    infoButton: 'hide-info',
    contextMeter: 'hide-meter',
    lowContextOutline: 'hide-low-outline',
  });
  const SEP = ' · ';

  /* `parts` as the host sends it: a part is off only when it says false. */
  const isOff = (parts, name) => !!parts && parts[name] === false;

  /* [class, on] for each class of HIDE: on while its part is off. */
  function bodyClasses(parts) {
    return Object.entries(HIDE).map(([name, cls]) => [cls, isOff(parts, name)]);
  }

  /* A turn's figures as the page writes them. The view model's text (src/ui/view-model.js figuresText) starts with the
     duration when the turn took a second or more; the duration goes with replyDuration and the rest with turnFigures. */
  function figuresText(item, parts) {
    const all = String((item && item.text) || '').split(SEP).filter((s) => s);
    const duration = item && item.durationMs >= 1000 && all.length ? all.shift() : '';
    return [isOff(parts, 'replyDuration') ? '' : duration, ...(isOff(parts, 'turnFigures') ? [] : all)].filter(Boolean).join(SEP);
  }

  return { HIDE, bodyClasses, figuresText, isOff };
}));
