# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""A hook script of test/py-js/cases/hook_runner-*.json: each run takes the next of the event's steps and does what it
says. hr_shared.loads has the arguments of each time this file was loaded, hr_shared.done the steps taken."""
import json
import os
import sys

import hr_shared

hr_shared.loads.append(sys.argv[1:])


def main():
    event = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    step = event["steps"][len(hr_shared.done)]
    hr_shared.done.append(step)
    if "err" in step:
        sys.stderr.write(step["err"])
    if "meddle" in step:
        sys.argv.append("extra")
        sys.path.insert(0, "/nowhere")
        os.environ["HR_MEDDLE"] = "set"
        os.chdir("/")
        sys.stdin = None
        print("not JSON")
    if "report" in step:
        print(json.dumps({"systemMessage": "cwd=%s env=%s argv=%s process=%s loads=%s" % (
            os.getcwd(), os.environ.get("HR_MEDDLE", "-"), json.dumps(sys.argv[1:]), json.dumps(sys.argv[1:]),
            json.dumps(hr_shared.loads))}))
    if "context" in step:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "X", "additionalContext": "A %s %s" % (
            event["say"], json.dumps(hr_shared.loads))}}))
    if "answer" in step:
        print(json.dumps(step["answer"]))
    if "out" in step:
        sys.stdout.write(step["out"])
    if "raise" in step:
        raise ValueError(step["raise"])
    if "exit" in step:
        sys.exit(step["exit"])
    return 0
