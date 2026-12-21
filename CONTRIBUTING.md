# Contributing to Agent Tower

[docs/protocol.md](docs/protocol.md) describes how an extension shows its agent's conversations in Agent Tower.

## Tests

`node test/check.js` runs every check in `test/parts/`. There's nothing to install first.

The window test runs Agent Tower in real VS Code windows with a stand-in agent; to build the `.vsix` it takes, see [Build and try a package](#build-and-try-a-package). Outside continuous integration, it requires `--local`:

```sh
node test/vscode/run.js <the Agent Tower .vsix> --local
```

Add `--look` to save a screenshot of each step for review. Use `--out <folder>` to choose where screenshots and logs go. When a step fails, the test saves a screenshot and the window's HTML and text in `<folder>/state/`.

To select steps by name, set `AGENT_TOWER_UI_STEPS` to a regular expression. The window test runs the matching steps, each a file in `test/vscode/steps/`, and follows their `needs` to include their direct and indirect dependencies. For example, to run the first two steps:

```sh
AGENT_TOWER_UI_STEPS='^(alone|first-start)$' node test/vscode/run.js <the Agent Tower .vsix> --local --out <folder>
```

`.github/workflows/vscode.yml` runs `test/vscode/run.js` on Linux, macOS and Windows. To start a run on GitHub, open the `vscode` workflow and click "Run workflow". Choose one system or `all` in `os`. The `steps` field takes a regular expression; leave it empty to run every step.

For each VS Code window, `test/vscode/run.js` and `test/vscode/chat/run.js` point `HOME`, `CODEX_HOME` and, on Windows, `USERPROFILE` into a new temporary folder and unset `CLAUDE_CONFIG_DIR` so it follows `HOME`. This keeps Claude Code and Codex conversations out of your own `~/.claude` and `~/.codex`. If your script calls `open()` from `test/vscode/lib/window.js` or `test/vscode/chat/lib/window.js`, use the same temporary folder setup, but set `CLAUDE_CONFIG_DIR` to a path in that folder too; otherwise `open()` throws before VS Code starts and names the variable and the folder it points to.

### Split a whole run over machines

As each step ends, the chat window test (`test/vscode/chat/run.js`) and the window test (`test/vscode/run.js`) write its time to `step-times.json` in their `--out` folder. Both tests can keep their records in one folder, because each reads only the records whose `kind` names it as the writer. `test/vscode/full-plan.js` reads these records to plan how a whole run of both tests is split over machines.

This command plans a whole Linux run from earlier results, writes it to `plan.json` and prints a summary:

```sh
node test/vscode/full-plan.js --os linux --times <folder of earlier results> --machines machines.json --release --out plan.json --text
```

`test/vscode/full-plan.js` runs no test and opens no window.

- `--os`: Choose `linux`, `win32` or `darwin`.
- `--times`: Give a record file or folder. Repeat for more files or folders. Folder searches skip `rerun/`. Without `--times`, every step gets a default time.
- `--out`: Write the plan as JSON to a file. Without this option, the JSON goes to standard output.
- `--text`: Print a summary.
- `--release`: Include steps that run only when named.
- `--core whole`, `--core split`: Add the window test as one segment, or cut it into several.
- `--look`, `--no-look`: Add or drop the look run.
- `--acceptance [<os>]`: Include the steps that only take pictures to compare with Claude Code's own panel, on one system, `linux` unless you give another.

The head of `test/vscode/full-plan.js` lists every option.

If the target system has a record for a step, the planner uses the latest time for that step on that system. If only another system has a record, the planner multiplies that time by the median ratio of the two systems' times on the steps both have records for, or by a default factor when they share fewer than five. If no system has a record for the step, the planner uses the median time for steps whose names start with the same word, or a default if none have recorded times.

The plan cuts the steps into segments, each run by one runner on one machine. Options limit each segment's expected time and number of named steps. Dependent steps stay together. Steps that build a test corpus of conversations share segments only with each other and with the steps that read that corpus. Restricted Mode (`--restricted`) gets its own segment. On Linux the plan runs the window test once, as a look run (`test/vscode/run.js --look`). macOS cuts the window test into several segments, and Windows leaves it out.

`machines.json` lists classes of machine. `slots` counts segments the class can run at once. `speed` multiplies each segment's expected time, which is its time on the machines that wrote the records; `overhead` adds seconds per segment. `boot` is the wait in seconds before the class can start. `cannot` excludes segment kinds (`chat`, `corpus`, `restricted`, `core`, `look`) or the `build-id` tag for segments whose checks name the package build.

To give each system its own classes, put one such object under each of the keys `linux`, `win32` and `darwin`: `{ "linux": { "classes": [...] }, ... }`. Without `--machines`, one slot runs everything. For example:

```json
{ "classes": [
  { "name": "fleet", "slots": 4, "speed": 1, "overhead": 30, "boot": 300, "cannot": [] },
  { "name": "pool", "slots": 2, "speed": 1.5, "overhead": 60, "cannot": ["corpus", "restricted", "build-id"] }
] }
```

The planner simulates one queue, longest segment first. The next free slot takes the first remaining segment its class can run. When several slots are free at once, the class listed first in `machines.json` takes the segment. The plan lists each slot's segments and expected end time and identifies the slowest slot. Identical records, machine classes and options give the same plan.

For a segment with `runner` set to `chat` in `plan.json`, pass `--plan-file plan.json --segment <name>` to the chat window test. For `core`, pass the same options to the window test. The test runs the steps with the options listed for that segment, such as `--restricted` or `--look`. In these commands `chat-03` and `look` are segment names from the plan:

```sh
node test/vscode/chat/run.js --plan-file plan.json --segment chat-03 --local --vscode <VS Code executable> --vsix <the Agent Tower .vsix>
node test/vscode/run.js <the Agent Tower .vsix> --local --plan-file plan.json --segment look
```

Without a plan file, either test takes `--shard <index>/<count>` (`1/3` to `3/3` for three shards) with `--shard-times <record files or folders>` to split its own steps by recorded time. Add `--plan` to print the split without opening a window.

### Run failed steps on their own

After the summary line, the chat window test (`test/vscode/chat/run.js`) and the window test (`test/vscode/run.js`) rerun steps that had a failed check. Each rerun opens its own VS Code window and runs the failed step once with the steps it needs. It uses the same VS Code, the same `.vsix` and the original run's options, including `--look`, `--restricted` or the options from a plan segment. It drops `--shard`.

- `--reruns <n>`: Run up to `<n>` failed steps on their own. The default is 10. Use `--reruns 0` to run none. The window test also reads this count from `AGENT_TOWER_UI_RERUNS`.

Before each rerun, the test estimates how long the failed step will take on its own. It adds the step's time to the times of the steps it needs, including their dependencies. For each step, it uses the time from this run if available, then checks the records named by `--shard-times`. A dependency with no recorded time adds nothing. If the failed step itself has no recorded time, the test runs it on its own. If the estimate exceeds 10 minutes, the test leaves the step for another machine. These steps don't count toward `--reruns`.

Each rerun writes its results to `<out>/rerun/<n>-<step>/` and its printed output to `<out>/rerun/<n>-<step>.txt`. The two-digit count `<n>` starts at `01` and follows the order in which the steps failed. The test stops a rerun after 45 minutes and continues with the remaining steps.

After the summary line, each test prints the failed steps by group. It also writes the groups to `<out>/reruns.json`:

| Group | JSON field | When a failure counts here |
|---|---|---|
| Passed alone | `passedAlone` | The step passed on its own. Something the surrounding steps left behind or a difference in timing caused the original failure. |
| Fails alone | `failsAlone` | A check failed on the rerun. This group also includes reruns that couldn't start, ended before printing a summary line, or exited non-zero with no failed checks. |
| Not run alone | `notRerun` | The failure occurred before the first step, the step fell beyond the `--reruns` limit, the step ran no check on its own, or its estimated time alone exceeded 10 minutes. |

The last line is `VS Code window after the reruns: <n> passed alone, <n> fails alone, <n> not run alone`. For a `--look` run of the window test, the line starts with `look run` in place of `VS Code window`.

The chat window test exits non-zero if a step fails alone or was not run alone. A step that passes alone doesn't make the test fail. With `--reruns 0`, any failed check makes it exit non-zero. The window test keeps the exit status from its original steps.

For a step left for another machine, the `notRerun` entry has an `elsewhere` field. It contains `runner` (`chat` for the chat window test or `core` for the window test), `args` (the original options, such as `--restricted` or `--look`), `step`, `pattern` and `seconds`.

To plan those steps after a whole run, give `test/vscode/full-plan.js` the results folder:

```sh
node test/vscode/full-plan.js --os linux --reruns-from <folder of the run's results> --machines machines.json --out alone.json --text
```

- `--reruns-from <results folder>`: Read `elsewhere` entries from each `reruns.json` in the folder and its subfolders, skipping `rerun/` folders. You can also name a `reruns.json` file, repeat the option, or give several folders separated as in `PATH`.

With `--os <os>` and `--reruns-from`, you can use `--machines`, `--out` and `--text`. Other plan options don't apply. The planner writes one segment per step, longest first, named `alone-01`, `alone-02` and so on. If two runs left the same step with the same `runner` and `args`, the planner includes it once. Each segment gets the kind (`chat`, `corpus`, `restricted`, `core` or `look`) and any `build-id` tag the step would get in a whole run. The `cannot` lists in `machines.json` apply.

Run each segment with `--plan-file <plan> --segment <name>` on the test named by `runner`. In this example, `alone-01` has `runner` set to `chat` and `alone-02` has it set to `core`:

```sh
node test/vscode/chat/run.js --plan-file alone.json --segment alone-01 --local --vscode <VS Code executable> --vsix <the Agent Tower .vsix>
node test/vscode/run.js <the Agent Tower .vsix> --local --plan-file alone.json --segment alone-02
```

The test runs that one step with its dependencies and the segment's options. It doesn't rerun failed steps again. If the step passes there, it passed alone. If it fails, it fails alone.

### Skip step pictures in the chat window test

When you won't review step pictures, such as in a whole run, pass `--no-shots` to `test/vscode/chat/run.js` or set `AGENT_TOWER_CHAT_UI_SHOTS` to `off`, `0`, `false` or `no`. The chat window test skips the wait for the page to settle before each picture, saves no step pictures in `<out>/shots` and writes no `look.json`. A failed check still saves its screenshot and the visible text of each frame in `<out>/failures/`.

The window test (`test/vscode/run.js`) saves step pictures only with `--look` and has no `--no-shots` option.

## Build and try a package

`bash build/pack.sh` builds `build/xnervwang.agent-tower-<version>.vsix`. To try the package, run `code --install-extension <file> --force`. A rebuilt `.vsix` has the same version number as the installed package, so you need `--force` to replace it.

If the rebuilt `.vsix` changes a view's `when` clause, quit VS Code and open it again. Reloading the window is not enough.

`bash build/pre-push.sh` runs `node test/check.js`, builds the package and installs it in a separate copy of VS Code to check that Agent Tower starts. Run `git config core.hooksPath .githooks` in your clone so that each `git push` runs `build/pre-push.sh` first.

## Screenshots

`test/vscode/readme-shots.js` takes the [handbook](docs/README.md) screenshots. It opens a separate copy of VS Code with only the Agent Tower `.vsix` you supply installed. It runs no `claude`, `codex` or `opencode` program. The demo conversations run on the same stand-ins as the window tests, so the screenshots show the conversations as they were recorded. The script's header lists its requirements and describes how a shot is written.

The script copies the demo project and conversations from the demo pack into a throwaway home folder. The pack's `pack.json` lists the Claude Code and Codex conversations. Its `opencode` entry names the folder that holds OpenCode's database. If your machine has a copy of the work tree but not the pack, copy the pack into `.shots-pack/` at the work tree's root and pass `--pack .shots-pack`. The records contain paths from the machine where the conversations were recorded, so `.gitignore` keeps `.shots-pack/` out of git.

```sh
xvfb-run -a -s '-screen 0 3200x2000x24' node test/vscode/readme-shots.js --pack <demo pack> --vsix <the Agent Tower .vsix> [--out <folder>] [--list] [<shot> | <prefix>* ...]
```

In `test/vscode/shots/`, `shared.js` lists shots common to all three kinds of conversation. `opencode.js`, `claude.js` and `codex.js` list each agent's own shots, whose names start with the agent's name. Use `--list` to print the names without taking a screenshot. A trailing `*` takes all shots whose names start with the preceding text. Without `--out`, the script saves screenshots in `images/shots/`.
