// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's model list as Codex's page reads it: model/list with the hidden models, page after page, as one read that
 * every part of the engine asking for the models of the same app-server at the same time shares, as the page's one
 * query is shared by all that show it (openai.chatgpt 26.1209). One asked for while another is under way gets that
 * one's answer, or its failure; once it has settled, the next one asks Codex again.
 *
 *   catalog(s)   Promise of the entries of model/list on app-server handle `s`, the hidden ones among them (hidden
 *                true), each caller with an array of its own
 *   shown(list)  the entries Codex's model popup lists: those not hidden, which are the ones model/list gives without
 *                includeHidden
 *
 * The parts read it through this file alone (index.js modelList, page-info.js, settings.js serviceTiers,
 * model-offers.js), so that a window asking for its models from several places at once sends one model/list.
 */

/* As many pages as a catalog of a thousand models takes; Codex's has one. */
const PAGES = 10;
const LIMIT = 100;
const reading = new WeakMap();

function catalog(s) {
  if (!s || typeof s.request !== 'function') return Promise.reject(new Error('no Codex app-server to list the models of'));
  let p = reading.get(s);
  if (!p) {
    p = (async () => {
      const out = [];
      let cursor = null;
      for (let i = 0; i < PAGES; i++) {
        const r = await s.request('model/list', { includeHidden: true, cursor, limit: LIMIT });
        out.push(...((r && Array.isArray(r.data)) ? r.data.filter((m) => m && typeof m === 'object') : []));
        cursor = (r && r.nextCursor) || null;
        if (!cursor) break;
      }
      return out;
    })();
    reading.set(s, p);
    const settled = () => { if (reading.get(s) === p) reading.delete(s); };
    p.then(settled, settled);
  }
  return p.then((list) => list.slice());
}

const shown = (list) => (Array.isArray(list) ? list : []).filter((m) => m && m.hidden !== true);

module.exports = { catalog, shown, PAGES, LIMIT };
