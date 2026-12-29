# Jarv

One Mac desktop for **Coding Station**, **Jarvis**, and **Health**. An optional iPhone app reads Apple Health and works on its own. All three desktop views share a planner. They never share health records with coding agents automatically.

## Open it on your Mac

1. Get the complete source. Use **Web preview → Download for Mac**, or download the `coding-station` branch as a ZIP from the private repository. Unzip it.
2. Open **Terminal**. Type `bash` followed by a space, drag **Launch.command** from the unzipped folder onto the Terminal window, then press **Return**. You can also run `bash Launch.command` inside the folder.
3. If the Apple tools are missing, run `xcode-select --install`, finish the installation and repeat step 2.
4. The first build opens **Jarv.app**. Keep the app in this folder or move it to Applications. After that, open it like any other Mac app.

Use macOS 14 or later and an up-to-date Apple Command Line Tools installation. The desktop compiles on your Mac and is signed locally. It has no npm install step, cloud database, subscription or API key requirement of its own. Connected agents and services may charge for use. Obsidian is optional.

You can try the browser version by opening `ui/index.html`. The web preview includes sample agent replies and a real planner, command shortcuts, prompt library and fitness dashboard. **Only the Mac app runs your coding tools.** The preview and Mac keep separate data. Use **Jarv → Data and backup** to transfer selected sections.

## Pair Claude Code and Codex

1. Install and sign in to the [Claude Code CLI](https://code.claude.com/docs/en/setup) and [Codex CLI](https://developers.openai.com/codex/cli/) on this Mac. Run each once in Terminal to finish sign-in. Use **Help → Coding tools → Locate CLI** if auto-detection misses one.
2. Pick a workspace or create one. Choose **Workspace → Choose folder**. The preloaded Daybook, AINA, Sales Copilot and Jarv entries are names only. They do not link to repositories or accounts.
3. Select **Pair agents**. Enter one goal. Assign planning and tests, or choose one implementer and one reviewer. Include workspace notes only if you want both to see them.
4. Read and edit the two prompts. Choose **Review launch** to inspect the commands, folder, roles and prompts. **Start and run both** passes each prompt as an argument. A launch prompt can be visible to other processes on the Mac.
5. When the implementer finishes, select its summary and click **Handoff**. Remove secrets, adjust the draft, paste it into the reviewer and press Return. Without a selection, Handoff uses recent visible output.

For a single shared prompt, use the bottom bar and choose **Start pair**. Neither agent starts as an editor by default. Leave **Run this prompt at launch** unchecked to finish CLI sign-in or trust prompts before pasting. Shared paste into running agents requires both to support bracketed paste. Read each terminal and press Return yourself.

- **All sessions** shows recent output across workspaces. Activity reflects terminal output. Check the actual terminal for approvals and progress.
- Drag, tile, zoom or minimize windows. Switching views and minimizing keep processes running. Quitting Jarv ends them. Run additional CLI agents in **Shell** or **Second shell**.
- Jarv starts Claude in plan or default mode and Codex in read-only or workspace-write mode with on-request approval. It restricts initial editor assignment per folder. You can change modes inside a CLI. Existing CLI settings, extensions, hooks, credentials and shell permissions still apply. Only open trusted folders and executables.
- **⌘K** searches workspaces, commands, tasks and prompts. **⌘J** opens Jarvis. **⌥0** splits the pair. **⌥1** and **⌥2** focus agents. **⌥3** opens All sessions.

## Review a working tree

For a review before you push, install and sign in to the current [CodeRabbit CLI](https://docs.coderabbit.ai/cli). Select **CodeRabbit** in a workspace, or say “Open CodeRabbit.” Inspect the folder and command, then choose **Run review**. The CLI sends changes and project context to CodeRabbit. The command uses `review --uncommitted` and excludes files Git isn't tracking. When findings arrive, select the relevant lines and use **Handoff**. No prompt is sent to either coding agent automatically. This optional CLI is separate from the GitHub app that reviews pull requests.

## Use Jarvis

Click the waveform icon in the Mac menu bar to bring Jarvis to the front while Jarv is running. It focuses the text field without starting the microphone. To hide the shortcut, uncheck **Jarv → Show Jarvis in Menu Bar** in the system menu.

Try typing or saying any of these.

- “Give me my morning briefing”
- “Remind me to review the build tomorrow at 10 am”
- “Remind me in 20 minutes to take a walk”
- “Pair agents to add a calendar view”
- “Open AINA”
- “Add a habit Read”
- “Journal Finished the prototype”
- “Remember that my best focus time is the morning”
- “How did I sleep?”
- “How many steps did I take yesterday?”

Reminders open a task draft. Check the suggested local date and time, then save it. Questions about individual fitness readings show the date, source and seven-day average over recorded days. “Last night” uses today's wake date. Jarvis never fills gaps with example readings.

**Planner** has dated tasks, linked goals, habit check-ins, energy, journal entries and a weekly report. **Memory** lets you search what you saved and name a command as a routine. You can export Markdown for Obsidian or a routine as `SKILL.md`. No vault access is required. **Example week** and **Example data** are separate from your saved records.

In **Connections**, enable only what you want.

| Feature | What it uses |
| --- | --- |
| Voice | A local English speech voice. Mac input requires microphone permission and on-device US English speech recognition. Tap the orb to talk. Enable “Hey Jarvis” in Voice settings while the Command page is in front. Leaving it or switching apps turns listening off. Browser dictation may use the browser’s remote speech service. |
| Calendar | Reads titles and times for the next seven days from calendars already in Apple Calendar, including synced Google accounts. macOS asks for full access. Jarv has no calendar write path. |
| Alerts | Optional generic Mac notifications for the next 50 timed tasks and a repeating cue to open the daily briefing. The browser gives cues only while the page is open. |
| Apple Intelligence | Optional on-device answers on a supported, enabled Mac with macOS 26 or later and a matching SDK at build time. Model suggestions go to an editor. The model has no tools. |
| Daybook | Start your existing trusted Daybook service at `127.0.0.1:8765`, then choose Connect. “Ask Daybook to prepare a meeting brief” opens a review dialog. Only the message you send goes to its main conversation. Existing Daybook providers, storage and permissions apply. Complete pending approvals in Daybook. |

Built-in commands work without a model. Calendar changes, sending messages, purchases and reservations are outside the built-in commands. Jarv never calls Daybook’s approval endpoint.

## Bring in fitness data

**Health → Connect** accepts a 30-day summary from the iPhone app or, on the Mac, the original Apple Health ZIP. You can also log days and set personal targets manually. [iPhone and wearable setup](docs/Health.md) explains both routes, what is included and how to refresh.

## Data and updates

- The Mac saves `state.json` and `paths.json` in `~/Library/Application Support/Jarv/`. They are private, plain-text files. Mac notification and calendar preferences live in app defaults. No web server listens for commands.
- Browser data is local to this site and browser profile. Clearing site data removes it. Saving requires browser storage and Web Locks. If a different tab writes first, back up recent edits in this tab and reload. **Data and backup** exports workspaces, planner or records separately.
- Terminal scrollback is in memory. Any text you save as a prompt, note, handoff draft or memory can persist. CLIs can keep their own histories. Keep passwords, exports, health records and tokens out of Git and shared folders.
- To update, quit Jarv, back up important data, move the old `Jarv.app` out of the source folder and run the new launcher. An existing app is reused until you move it. Recheck permissions after a rebuild. Uninstalling the app leaves its data in Application Support.

## Development and reviews

- `bash scripts/check.sh` runs Node, Python and C tests, plus Swift summary checks if Swift is installed.
- `bash Launch.command --build-only` compiles the desktop. `bash Launch.command --smoke` tests the bundled UI, storage and PTYs with a throwaway desktop and `/bin/echo` standing in for the three providers.
- `bash scripts/check-ios.sh` builds an unsigned iPhone simulator target with Xcode. Testing permissions, dictation, real agents and HealthKit requires your own devices and accounts.
- Push changes to a branch with an open pull request. `.coderabbit.yaml` enables automatic and incremental reviews, including draft PRs, with automatic pauses disabled. Grant the CodeRabbit GitHub app access to this repository and check that the bot reports on the latest commit. A direct push without a PR does not trigger this review.
- The vendored terminal and fit addon are xterm.js 6.0.0 and addon-fit 0.11.0. Their licenses and the bundled font licenses are beside the assets under `ui/`.
