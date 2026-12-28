// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model provider the stand-in app-server (test/fake-codex-app-server.js) and its parts report for a conversation's
 * thread: FAKE_CODEX_THREAD_PROVIDER, else openai, the provider Codex reports for a ChatGPT sign-in's conversations. A
 * check of a model provider that reports its own usage (a gateway) names another one.
 */
module.exports = process.env.FAKE_CODEX_THREAD_PROVIDER || 'openai';
