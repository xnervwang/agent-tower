// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's backend with the conversation host tells each time the window reaches a host (src/agent-host/remote.js
 * onDidReconnect), the first connection too, once it is ready for requests: a chat tab that could not open its
 * conversation, or is stuck opening it, tries again then (src/host/chat-editor.js hostBack()). A change of the sessions
 * with no id is not that: a failed listing brings one as well. The chat pages' backend (chat/src/host/backend.js)
 * passes it on, to listeners added before its module is loaded too.
 *
 * The host here is a stand-in client (remote.js makeClient) whose connections the part makes by hand: init() for each,
 * then, from the second on, the onReconnect listeners, as src/agent-host/client.js calls them.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const { createBackend: chatBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));

  function standIn() {
    let deps = null;
    const reconnects = new Set();
    const client = {
      connected: true, hello: {},
      request: async (method) => (method === 'configure' ? {} : null),
      onNotification: () => ({ dispose() {} }),
      onReconnect: (fn) => { reconnects.add(fn); return { dispose: () => reconnects.delete(fn) }; },
      onDisconnect: () => ({ dispose() {} }),
      ensure: async () => {}, close: () => {}, nudge: () => {},
    };
    let n = 0;
    const connect = async () => {
      n += 1;
      await deps.init({}, async () => ({}));
      if (n > 1) for (const fn of [...reconnects]) fn({});
    };
    return { make: (d) => { deps = d; return client; }, connect };
  }

  {
    const h = standIn();
    const b = remote.createBackend({ dirs: dirs(tmp('reconnected-dirs')), version: 't', start: () => {}, makeClient: h.make, engines: {} });
    let reached = 0;
    b.onDidReconnect(() => { reached++; });
    await h.connect();
    eq(reached, 0, 'the first connection is told once init is over, not during it');
    await wait(20);
    eq(reached, 1, 'and then it is told');
    await h.connect();
    eq(reached, 2, 'each later connection is told as well');
    await h.connect();
    eq(reached, 3, 'once each time');
    await b.dispose();
  }

  {
    const h = standIn();
    let reached = 0;
    const b = chatBackend({ host: true, load: () => ({ createBackend: (o) => remote.createBackend({ ...o, dirs: dirs(tmp('reconnected-chat-dirs')), version: 't', start: () => {}, makeClient: h.make, engines: {} }) }) });
    b.onDidReconnect(() => { reached++; });
    b.listen();
    await h.connect();
    await wait(20);
    eq(reached, 1, 'the chat pages\' backend passes it on, to a listener added before its module was loaded');
    await b.dispose();
    await h.connect().catch(() => {});
    eq(reached, 1, 'and no more once it is disposed');
  }
};
