# Contributing to Agent Tower

[docs/protocol.md](docs/protocol.md) describes how an extension shows its agent's conversations in Agent Tower.

## Tests

`node test/check.js` runs every check in `test/parts/`. There's nothing to install first.

The window test runs Agent Tower in real VS Code windows with a stand-in agent; to build the `.vsix` it takes, see [Build and try a package](#build-and-try-a-package). Outside continuous integration, it requires `--local`:

```sh
node test/vscode/run.js <the Agent Tower .vsix> --local
```

Add `--look` to save a screenshot of each step for review. Use `--out <folder>` to choose where screenshots and logs go. When a step fails, the test saves a screenshot and the window's HTML and text in `<folder>/state/`.

To select steps by name, set `AGENT_TOWER_UI_STEPS` to a regular expression. The window test runs the matching steps, each a file in `test/vscode/steps/` named after the step, and follows their `needs` (the steps each one depends on) to include their direct and indirect dependencies. For example, to run the `alone` and `first-start` steps:

```sh
AGENT_TOWER_UI_STEPS='^(alone|first-start)$' node test/vscode/run.js <the Agent Tower .vsix> --local --out <folder>
```

`.github/workflows/vscode.yml` runs `test/vscode/run.js` on Linux, macOS and Windows. To start a run on GitHub, open the `vscode` workflow and click "Run workflow". Choose one system or `all` in `os`. The `steps` field takes a regular expression; leave it empty to run every step.

For each VS Code window, `test/vscode/run.js` and `test/vscode/chat/run.js` point `HOME`, `CODEX_HOME` and, on Windows, `USERPROFILE` into a new temporary folder and unset `CLAUDE_CONFIG_DIR` so it follows `HOME`. This keeps Claude Code and Codex conversations out of your own `~/.claude` and `~/.codex`. If your script calls `open()` from `test/vscode/lib/window.js` or `test/vscode/chat/lib/window.js`, use the same temporary folder setup, but set `CLAUDE_CONFIG_DIR` to a path in that folder too; otherwise `open()` throws before VS Code starts and names the variable and the folder it points to.

### Split a whole run over machines

As each step ends, the chat window test (`test/vscode/chat/run.js`) and the window test (`test/vscode/run.js`) write how long it took to `step-times.json` in their `--out` folder. Each record's `kind` field names the test that wrote it. Each test reads only its own records, so the two tests can share a folder. `test/vscode/full-plan.js` reads these records to split a whole run of both tests into segments, each run by one test on one machine.

#### Make a plan

For a whole Linux run, this command uses earlier results to write `plan.json` and prints a summary:

```sh
node test/vscode/full-plan.js --os linux --times <folder of earlier results> --machines machines.json --release --out plan.json --text
```

`test/vscode/full-plan.js` builds the plan without running tests or opening a window.

- `--os`: Choose `linux`, `win32` or `darwin`.
- `--times`: Give a record file or a folder of records, and repeat `--times` for more. Folder searches skip `rerun/` folders, which hold the results of reruns.
- `--machines`: Give the classes of machine to plan for, described in [Describe the machines](#describe-the-machines).
- `--out`: Write the plan as JSON to a file. Without this option, the JSON goes to standard output.
- `--text`: Print a summary to standard output in place of the JSON.
- `--release`: Include steps that run only when named.
- `--core whole`, `--core split`: Add the window test as one segment, or cut it into several.
- `--look`, `--no-look`: Plan the window test's `--look` run, or leave it out.
- `--acceptance [<os>]`: Include screenshot-only steps for comparison with Claude Code's own panel. These steps run on one system: the one you give, or `linux` if you give none.

The head of `test/vscode/full-plan.js` lists every option.

The planner uses the latest time recorded for a step on the target system. When only another system has a record for the step, the planner multiplies that time by the median ratio of the target system's time to the other system's, across steps with records on both. With fewer than five such steps, it uses a default factor for the pair. For a step with no record on any system, the planner uses the median recorded time for steps whose names start with the same word, or a default time if none have records.

The planner keeps dependent steps in the same segment while limiting each segment's expected time (`--limit` in minutes, or `--corpus-limit` for segments that build the test corpus) and the number of steps a segment names (`--most`). Steps that build a test corpus of conversations share segments only with each other and with the steps that read that corpus. Restricted Mode (`--restricted`) gets its own segment.

By default, the plan runs the window test once on Linux, as a look run (`test/vscode/run.js --look`), cuts the window test into several segments on macOS and leaves it out on Windows.

#### Describe the machines

`machines.json` lists classes of machine. A class has these fields:

- `name`: a name of your choosing, different for each class.
- `slots`: how many segments the class runs at once.
- `speed`: a factor that multiplies each segment's expected time on this class. The expected time is a segment's time on the machines that wrote the records.
- `overhead`: seconds added to each segment.
- `boot`: seconds before the class can start, 0 when left out.
- `cannot`: the segment kinds the class doesn't run (`chat`, `corpus`, `restricted`, `core`, `look`). Add `build-id` to keep the class off segments with checks that name the package build.
- `together`: `true` if each slot runs the steps from its segments together in one test run. Each slot takes segments from only one group: `corpus`, `chat`, `core`, or `look`. After its chat run finishes, a chat slot starts a separate run for the Restricted Mode segment. The planner chooses how many of the class's slots each group gets. A slot pays `overhead` once. Each test run pays once for the time before its first step (fetching VS Code, making the corpus, installing the package, opening the window) and for the `new-conversation` step that every chat run starts with. A slot gets no segments if using it wouldn't make the whole run finish sooner.

To give each system its own classes, put a `{ "classes": [...] }` object under each of the keys `linux`, `win32` and `darwin`: `{ "linux": { "classes": [...] }, ... }`. Without `--machines`, one slot runs everything. This `machines.json` gives every system the same two classes:

```json
{ "classes": [
  { "name": "fleet", "slots": 4, "speed": 1, "overhead": 30, "boot": 300, "cannot": [] },
  { "name": "pool", "slots": 2, "speed": 1.5, "overhead": 60, "cannot": ["corpus", "restricted", "build-id"] }
] }
```

The planner puts the segments in one queue, longest first, and the next free slot takes the first one its class can run. Ties between slots free at the same moment go to the class listed first in `machines.json`. The plan lists each slot's segments and expected end time and names the slot that finishes last. Rerunning the planner with the same records, `machines.json` and options produces the same plan.

#### Run a segment or a shard

Check the segment's `runner` in `plan.json`: `chat` selects the chat window test and `core` selects the window test. Pass `--plan-file plan.json --segment <name>` to the selected test. It runs the segment's steps with any options specified for that segment, such as `--restricted` or `--look`. For example:

```sh
node test/vscode/chat/run.js --plan-file plan.json --segment chat-03 --local --vscode <VS Code executable> --vsix <the Agent Tower .vsix>
node test/vscode/run.js <the Agent Tower .vsix> --local --plan-file plan.json --segment look
```

Without a plan file, either test takes `--shard <index>/<count>` (`1/3` to `3/3` for three shards) with `--shard-times <record files or folders>` to split its own steps by recorded time. Add `--plan` to print the split without opening a window.

### Run failed steps on their own

After the summary line with the counts of passed and failed checks, the chat window test (`test/vscode/chat/run.js`) and the window test (`test/vscode/run.js`) rerun steps that had a failed check. Each rerun opens a VS Code window of its own and runs the failed step once more, together with the steps it needs. It uses the same VS Code, the same `.vsix` and the original run's options, including `--look`, `--restricted` or the options from a plan segment. It drops `--shard`.

`--reruns <n>` sets how many failed steps are rerun, 10 by default; `--reruns 0` turns reruns off. The window test also reads this count from `AGENT_TOWER_UI_RERUNS`.

Before each rerun, the test estimates how long the failed step will take on its own. The estimate includes the failed step's time and the time for each direct or indirect dependency. For each step, the test uses the time from this run if available, then checks the records named by `--shard-times`. A dependency with no recorded time adds nothing, and a failed step with none of its own is rerun on this machine.

If the estimate exceeds 10 minutes, the test leaves the step for another machine (see [Run steps left for another machine](#run-steps-left-for-another-machine)). These steps don't count toward `--reruns`.

Each rerun writes its results to `<out>/rerun/<n>-<step>/` and its printed output to `<out>/rerun/<n>-<step>.txt`. The two-digit count `<n>` starts at `01` and follows the order in which the steps failed. The test stops a rerun after 45 minutes and continues with the remaining steps.

#### Read the rerun results

When the reruns are done, each test prints the failed steps by group. It also writes the groups to `<out>/reruns.json`:

| Group | JSON field | When a failure counts here |
|---|---|---|
| Passed alone | `passedAlone` | The rerun passed, so something the surrounding steps left behind or a difference in timing caused the original failure. |
| Fails alone | `failsAlone` | The rerun had a failed check, couldn't start, ended before printing a summary line, or exited non-zero with no failed checks. |
| Not run alone | `notRerun` | The failure came before the first step, or the step was past the `--reruns` limit or had an estimated time over 10 minutes on its own. A step that ran on its own also counts here if it ran no check and exited with status 0. |

The last line is `VS Code window after the reruns: <n> passed alone, <n> fails alone, <n> not run alone`. For a `--look` run of the window test, the line starts with `look run` in place of `VS Code window`.

The chat window test exits non-zero if a step fails alone or was not run alone, which with `--reruns 0` means any failed check. The window test keeps the exit status from its original steps.

#### Run steps left for another machine

The `elsewhere` field in a `notRerun` entry marks a step for another machine. The field holds `runner` (`chat` for the chat window test or `core` for the window test), `args` (the original options, such as `--restricted` or `--look`), `step` (its name), `pattern` (a regular expression that selects that step alone) and `seconds` (its estimated time alone).

To plan those steps after a whole run, give `test/vscode/full-plan.js` the results folder:

```sh
node test/vscode/full-plan.js --os linux --reruns-from <folder of the run's results> --machines machines.json --out alone.json --text
```

`--reruns-from <results folder>` reads `elsewhere` entries from each `reruns.json` in the folder and its subfolders, skipping `rerun/` folders. You can also name a `reruns.json` file, repeat the option, or give several folders separated as in `PATH`.

With `--os <os>` and `--reruns-from`, you can use `--machines`, `--out` and `--text`. Other plan options don't apply. The planner writes one segment per step, longest first, named `alone-01`, `alone-02` and so on. If two runs left the same step with the same `runner` and `args`, the planner includes it once. Each segment gets the kind (`chat`, `corpus`, `restricted`, `core` or `look`) and any `build-id` tag the step would get in a whole run. The `cannot` lists in `machines.json` apply.

Run each segment as in [Run a segment or a shard](#run-a-segment-or-a-shard), with `alone.json` as the plan file. The test runs that one step with its dependencies and the segment's options. It does no reruns of its own. Its result tells you the step's group: passed alone or fails alone.

### Skip step pictures in the chat window test

If you won't review the step pictures, pass `--no-shots` to `test/vscode/chat/run.js` or set `AGENT_TOWER_CHAT_UI_SHOTS` to `off`, `0`, `false` or `no`. This skips the short wait before each picture. The chat window test then neither saves step pictures in `<out>/shots` nor writes `look.json`, which lists those pictures. A failed check still saves its screenshot and the visible text of each frame in `<out>/failures/`.

The window test (`test/vscode/run.js`) has no `--no-shots` option: it saves step pictures only with `--look`.

## Build and try a package

`bash build/pack.sh` builds `build/xnervwang.agent-tower-<version>.vsix`. To try the package, run `code --install-extension <file> --force`. A rebuilt `.vsix` has the same version number as the installed package, so you need `--force` to replace it.

If the rebuilt `.vsix` changes a view's `when` clause, quit VS Code and open it again. Reloading the window is not enough.

`bash build/pre-push.sh` runs `node test/check.js`, builds the package and installs it in a separate copy of VS Code to check that Agent Tower starts. Run `git config core.hooksPath .githooks` in your clone so that each `git push` runs `build/pre-push.sh` first.

## Screenshots

`test/vscode/readme-shots.js` takes the [handbook](docs/README.md) screenshots. It opens a separate copy of VS Code with only the Agent Tower `.vsix` you supply installed. It runs no `claude`, `codex` or `opencode` program. The demo conversations run on the same stand-ins as the window tests, so the screenshots show the conversations as they were recorded. The script's header lists its requirements and describes how a shot is written.

The script copies the demo project and conversations from the demo pack into a throwaway home folder. The demo pack is not in this repository and is not published. The script's header describes the folder it expects, if you want to make your own. The pack's `pack.json` lists the Claude Code and Codex conversations. Its `opencode` entry names the folder that holds OpenCode's database. If your machine has a copy of the work tree but not the pack, copy the pack into `.shots-pack/` at the work tree's root and pass `--pack .shots-pack`. The records contain paths from the machine where the conversations were recorded, so `.gitignore` keeps `.shots-pack/` out of git.

```sh
xvfb-run -a -s '-screen 0 3200x2000x24' node test/vscode/readme-shots.js --pack <demo pack> --vsix <the Agent Tower .vsix> [--out <folder>] [--list] [<shot> | <prefix>* ...]
```

In `test/vscode/shots/`, `shared.js` lists shots common to all three kinds of conversation. `opencode.js`, `claude.js` and `codex.js` list each agent's own shots, whose names start with the agent's name. Use `--list` to print the names without taking a screenshot. A trailing `*` takes all shots whose names start with the preceding text. Without `--out`, the script saves screenshots in `images/shots/`.
