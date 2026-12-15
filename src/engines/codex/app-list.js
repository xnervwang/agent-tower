// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The apps (Codex's connectors) a conversation can use, for the `$` list of the message box after its skills, as
 * Codex's composer lists them: app/list for the conversation's thread, page by page as Codex's page reads it (100 at a
 * time, without forcing a refetch), keeping those the account can reach and has turned on (isAccessible and
 * isEnabled). A picked app goes with the message as { kind: 'app', name, path: 'app://<id>' }, which the message sends
 * as a mention (conversation.js inputOf).
 *
 * Engine method:
 *   appList(o)   o = { sessionId?, cwd?, channel? }: Promise of { apps: [{ id, name, description, developer, mention }] },
 *                in Codex's order; description and developer are '' when Codex gives none, developer being the app's
 *                metadata's, else its branding's
 */
const PAGES = 20;
const LIMIT = 100;

const text = (v) => (typeof v === 'string' ? v : '');

/* An app of app/list as the `$` list shows it, or null for one it does not offer. */
function appOf(a) {
  if (!a || typeof a !== 'object' || !a.id || !a.name || a.isAccessible !== true || a.isEnabled !== true) return null;
  const meta = a.appMetadata && typeof a.appMetadata === 'object' ? a.appMetadata : {};
  const brand = a.branding && typeof a.branding === 'object' ? a.branding : {};
  const id = String(a.id);
  const name = String(a.name);
  return { id, name, description: text(a.description), developer: text(meta.developer) || text(brand.developer), mention: { kind: 'app', name, path: `app://${id}` } };
}

function create(api) {
  async function where(o = {}) {
    const conv = o && o.sessionId ? api.open.get(String(o.sessionId)) : null;
    if (conv) return { s: conv._server, threadId: conv.id };
    const ch = api.pick(o && o.channel);
    return { s: await api.server(ch.name), threadId: '' };
  }
  return {
    engine: {
      async appList(o = {}) {
        const { s, threadId } = await where(o);
        const apps = [];
        let cursor = null;
        for (let i = 0; i < PAGES; i++) {
          const r = await s.request('app/list', { cursor, limit: LIMIT, forceRefetch: false, ...(threadId ? { threadId } : {}) });
          for (const a of (r && Array.isArray(r.data) ? r.data : [])) { const app = appOf(a); if (app) apps.push(app); }
          cursor = (r && r.nextCursor) || null;
          if (!cursor) break;
        }
        return { apps };
      },
    },
  };
}

module.exports = { create, appOf };
