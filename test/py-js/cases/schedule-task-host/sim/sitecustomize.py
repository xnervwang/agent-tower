# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""A stand-in for Agent Tower's conversation host in test/py-js/cases/schedule-task-*.json, Python's side.

Python imports it at start-up when this folder is on PYTHONPATH, and it answers the requests the script under test
writes under AGENT_TOWER_HOST_HOME from a thread of its own, while the script waits for the answer; host.js does the
same for Node. A request whose call has "answer" is answered with that value (a string as the answer file's own text),
one whose "answer" is null is taken and never answered, and any other is refused with the request's own text as the
reason, so that what the script wrote shows in what it prints.
"""
import json
import os
import re
import threading
import time

NAME = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$")


def serve(folder):
    while True:
        try:
            names = sorted(os.listdir(folder))
        except OSError:
            names = []
        for name in names:
            if not NAME.match(name):
                continue
            path = os.path.join(folder, name)
            try:
                with open(path, encoding="utf-8") as fh:
                    text = fh.read()
            except OSError:
                continue
            try:
                req = json.loads(text)
            except ValueError:
                req = None
            call = req.get("call") if isinstance(req, dict) else None
            given = isinstance(call, dict) and "answer" in call
            if not (given and call["answer"] is None):
                answer = call["answer"] if given else {"outcome": "refused", "reason": text}
                stem = path[:-len(".json")]
                with open(stem + ".answer.tmp", "w", encoding="utf-8") as fh:
                    fh.write(answer if isinstance(answer, str) else json.dumps(answer))
                os.replace(stem + ".answer.tmp", stem + ".result.json")
            try:
                os.remove(path)
            except OSError:
                pass
        time.sleep(0.01)


if os.environ.get("AGENT_TOWER_HOST_HOME"):
    threading.Thread(target=serve, args=(os.path.join(os.environ["AGENT_TOWER_HOST_HOME"], "schedules", "requests"),),
                     daemon=True).start()
