// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
'use strict';
/*
 * Process ids for the processes a check makes up: in a folder standing in for /proc, in a lock list, in a host record,
 * and the extension host an engine is told it runs in (ctx.hostPid). An engine compares the ids it reads with real
 * ones: its own process's and its parent's, those of the app-servers it started and what runs under them, and, where
 * there is no /proc, whether a process by that id runs. A made-up id that is also the id of one of those processes
 * changes what the engine concludes, and the check's result would hang on which ids the machine running it gave out.
 *
 * fakePid(n) is odd and above 2^26, beyond what any system the checks run on gives a process: Linux gives ids below
 * 4194304 (the largest pid_max it allows), macOS below 100000, and Windows only multiples of 4. `n` is a whole number
 * naming the made-up process within its check, so that fakePid(20) and fakePid(21) can stand for a process and its
 * child.
 */
const FIRST = 2 ** 26 + 1;
const fakePid = (n) => FIRST + 2 * n;

module.exports = { fakePid, FIRST };
