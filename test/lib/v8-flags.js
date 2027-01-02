// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The V8 flags the unit test runners start their Node processes with: test/check.js its shards, test/parts/97-chat.js
 * its `node --test`, which passes them on to the process of each test file. NODE_OPTIONS cannot carry them.
 *
 * --no-concurrent-recompilation. V8 12 (Node 22 and 23) builds Isolate::map_updater_access on a POSIX rwlock and takes
 * it with a try first and a blocking lock after: exclusively on the main thread, when a store makes a field more
 * general (MapUpdater::ReconfigureToDataField), and shared on the Turbofan and Maglev threads that compile in the
 * background, as they read maps (compiler::MapData). glibc before 2.30 can lose a waiter's wake-up in
 * pthread_rwlock_trywrlock and pthread_rwlock_tryrdlock (sourceware bug 23844), and the process then stops for good
 * with its main thread in pthread_rwlock_wrlock and a compiler thread in pthread_rwlock_rdlock while no thread holds
 * the lock. With no background compiles the main thread is the only one to take that lock, which then never waits.
 * The flag is given on every system; all it changes is that those compiles run on the main thread.
 *
 * Remove it once the tests run on Node 24 or later only (from V8 13.6 that lock is an absl::Mutex, with no rwlock
 * under it), or only where glibc is 2.30 or later.
 */
const FLAGS = ['--no-concurrent-recompilation'];

/* `execArgv` with FLAGS after it, each that it does not have already. */
const withFlags = (execArgv) => [...execArgv, ...FLAGS.filter((f) => !execArgv.includes(f))];

module.exports = { FLAGS, withFlags };
