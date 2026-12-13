// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the Codex engine kept in files of their own. Each module here exports create(api) and returns an
 * object with any of these:
 *   engine                    methods added to the engine, when it has none of that name
 *   conversation(conv)        an object of methods added to each Conversation the engine makes, when it has none of
 *                             that name
 *   onNotification(m, p)      each notification from any of this window's app-servers, after the open conversation
 *                             it is for has had it
 *   sessionInfo(info, t)      fields added to the row a listed conversation gets, from Codex's thread `t`
 *   held(id, holder)          the engine did not open conversation `id` because another process holds it (holder as
 *                             holders.js holderOfThread gives it, or null when this system cannot name it)
 *   dispose()                 when the engine is disposed
 * `api` is { ctx, log, server(channel), open, fireSessions(ev), holderOf(id, s), subAgentsOf(s, id), codexHomeOf(s),
 * ownServers(), pick(channel), features }: open is the Map of this window's open conversations by id, and features the
 * list of the others' objects.
 */
module.exports = [
  require('./elsewhere'),
];
