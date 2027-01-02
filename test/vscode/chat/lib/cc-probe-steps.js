// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps the probes of lib/cc-probe.js are cut into, so that a run spread over machines takes them side by side:
 * each step takes its share of PROBES, in PROBES' order, on the preparation of lib/cc-compare.js prepare(). A probe is
 * in one step only.
 *
 * The probes that open the conversations prepare() writes with history (the made-up one of every entry, the corpus's
 * plain and long ones, the made-up one of every tool) after one of them has left something in them are all in
 * cc-probe-history, in their order: a reply sent into the long one, a bookmark, Focus view, a draft or a scroll position
 * set in them, /clear. So each of those probes finds the conversations as it did when every probe ran in one step. The
 * probes in other steps that open one of them (chips, thinking, folds, boxheight) run, in PROBES' order, before any of
 * those and leave nothing in them, and the steps run in their order when a run takes several.
 */
const STEPS = Object.freeze({
  'cc-probe-box': Object.freeze(['longmsg', 'image', 'attach', 'selection', 'chips', 'slashes', 'boxheight', 'menus', 'slashfind', 'slashpick', 'at', 'suggest']),
  'cc-probe-calls': Object.freeze(['thinking', 'folds', 'stream', 'subagent', 'subcalls', 'heads', 'substeps', 'bgbutton', 'subrows', 'todo', 'replies', 'replywidth',
    'fired', 'midnotices', 'bgreopen']),
  'cc-probe-history': Object.freeze(['flicker', 'bookmark', 'openlong', 'width', 'window', 'memory', 'memory-reload', 'keep', 'keys', 'focusview', 'find', 'ring',
    'fork', 'ctxmenu', 'pin', 'up', 'diff', 'clear', 'bottomstack', 'queuedstatus', 'queuedstatus-side', 'queuededit']),
  'cc-probe-controls': Object.freeze(['rename', 'modes', 'models', 'arnmodels', 'moremodels', 'ownrow', 'tabwalk', 'keys-side', 'signin', 'ownmark', 'drop', 'drop-side']),
  'cc-probe-ends': Object.freeze(['stop', 'compact', 'ends', 'stops', 'btw']),
  'cc-probe-askrows': Object.freeze(['escask', 'askrows', 'askrows-side']),
  'cc-probe-askwait': Object.freeze(['askwait']),
  'cc-probe-askback': Object.freeze(['askwait-close', 'askwait-reload']),
});

/** The step that takes probe `name`, or ''. */
const stepOf = (name) => Object.keys(STEPS).find((s) => STEPS[s].includes(name)) || '';

module.exports = { STEPS, stepOf };
