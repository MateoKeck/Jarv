# Jarv

Five apps share one Mac installation and a planner. Open any of them without the other apps on screen. The browser links below use the private Jarv site. An optional iPhone app reads Apple Health and can run on its own.

| Open a focused app | Try in the browser | Added by the Mac build |
| --- | --- | --- |
| [Coding Station](https://jarv-mk.coderabbit-0540.chatgpt.site/#station) | Organize workspaces, write prompts and try simulated terminals | Run your installed CLIs, pair agents and read GitHub checks |
| [Jarvis](https://jarv-mk.coderabbit-0540.chatgpt.site/#jarvis) | Open the [Daily brief](https://jarv-mk.coderabbit-0540.chatgpt.site/#brief), find time, plan a week or save a memory | Use Apple Calendar, Mac notifications, local voice and optional Daybook |
| [Health](https://jarv-mk.coderabbit-0540.chatgpt.site/#health) | Log activity, import a summary and compare daily targets | Import the Apple Health ZIP directly |
| [Market Desk](https://jarv-mk.coderabbit-0540.chatgpt.site/#markets) | Paste daily readings, compare with SPY and prepare a call sheet | Request Treasury yields, crypto closes and US stock or ETF prices |
| [Creator Studio](https://jarv-mk.coderabbit-0540.chatgpt.site/#creator) | Draft captions, plan posts, preview timed cuts, retouch photos and log analytics | Export a vertical MP4 or approve a paid photo edit |

Bookmark an app link for a separate tab. Use the top-left app menu → **Show all apps** to return to the desktop. Health and Market Desk open on your records, even with an empty history. Use **View example** or **View simulation** to explore. Example days, market simulations and sample agent replies are labeled. They do not describe your activity or current prices.

## Open it on your Mac

1. Download and unzip the Mac source. To try a change from GitHub, select its branch under **Code**, then **Code → Download ZIP**. Each branch also includes its parent changes. The [private site download](https://jarv-mk.coderabbit-0540.chatgpt.site/Jarv.zip) matches the published browser version and can lag open PRs.
2. Open **Terminal**. Type `bash` followed by a space, drag **Launch.command** from the unzipped folder onto the Terminal window, then press **Return**. You can also run `bash Launch.command` inside the folder.
3. If the Apple tools are missing, run `xcode-select --install`, finish the installation and repeat step 2.
4. The first build opens **Jarv.app**. Quit, move it to Applications and open it there.
5. Choose **App shortcuts → Show in Finder** from the top-left app menu. Drag the icons you want to the Dock. Leave the original shortcuts inside the app. You can also right-click Jarv in the Dock to pick a view.

Opening a pull request build for the first time? [Try this build](docs/Try-this-build.md) covers backing up, what to check first and how to go back.

Use macOS 14 or later and an up-to-date Apple Command Line Tools installation. The desktop compiles on your Mac and is signed locally. It has no npm install step, cloud database, subscription or API key requirement of its own. Connected agents and services may charge for use. Obsidian is optional.

The shortcuts reuse the same Mac window and keep terminal jobs running. Quitting Jarv stops the active terminal sessions. A focused shortcut hides the app switcher. It does not isolate files or permissions. Health data is never added to coding prompts automatically.

The browser and Mac keep separate data. Use the top-left menu → **Data and backup** to transfer selected sections. You can also open `ui/index.html` directly to try the interface. Local file URLs may restrict browser storage.

## Pair Claude Code and Codex

1. Install and sign in to the [Claude Code CLI](https://code.claude.com/docs/en/setup) and [Codex CLI](https://developers.openai.com/codex/cli/) on this Mac. Run each once in Terminal to finish sign-in. Use **Help → Coding tools → Locate** if auto-detection misses one.
2. Pick a workspace or create one. Choose **Workspace → Choose folder**. A new install starts with one workspace, “My project”, which is a name only until you choose its folder; the welcome sheet lets you rename it. It doesn't link to a repository or account.
3. Select **Pair agents**. Enter one goal. Assign planning and tests, or choose one implementer and one reviewer. Include workspace notes only if you want both to see them.
4. Read and edit the two prompts. Choose **Review launch** to inspect the commands, folder, roles and prompts. **Start and run both** passes each prompt as an argument. Jarv saves each approved launch prompt under **Prompts** on this Mac before starting either agent. This also applies to a shared prompt attached at launch. If a CLI or its interpreter fails, check the path and reopen your saved prompt. Remove it there when finished. Launch prompts can be visible to other processes on the Mac.
5. When the implementer finishes, select its summary and click **Handoff**. Remove secrets, adjust the draft, paste it into the reviewer and press Return. Without a selection, Handoff uses recent visible output.

For a single shared prompt, use the bottom bar and choose **Start pair**. Neither agent starts as an editor by default. Leave **Run this prompt at launch** unchecked to finish CLI sign-in or trust prompts before pasting. Shared paste into running agents requires both to support bracketed paste. Read each terminal and press Return yourself.

- **All sessions** shows recent output across workspaces. Activity reflects terminal output. Check the actual terminal for approvals and progress.
- Drag, tile, zoom or minimize windows. Switching views and minimizing keep processes running. **Stop session** and Quit signal the foreground command and the session group, allowing a short grace period before forcing them to stop. Processes that detach or run in other background groups may need to be stopped separately. Run additional CLI agents in **Shell** or **Second shell**.
- Jarv starts Claude in plan or default mode and Codex in read-only or workspace-write mode with on-request approval. It restricts initial editor assignment per folder. You can change modes inside a CLI. Existing CLI settings, extensions, hooks, credentials and shell permissions still apply. Only open trusted folders and executables.
- **⌘K** searches workspaces, commands, tasks and prompts. **⌘J** opens Jarvis. **⌥0** splits the pair. **⌥1** and **⌥2** focus agents. **⌥3** opens All sessions. **⌥4** opens the Agent floor. **⌥5** jumps to the next agent to check. **⌥6** to **⌥9** open Notes, Tasks, Prompts and Pull requests, except while you type in a text field. Each replaces the last one unless you moved it. **⌘,** opens Settings. **Help → Keyboard and windows** lists them all.

### Watch every agent on the floor

Choose **Agent floor** under Tools, press **⌥4** or ask Jarvis to “Show the agent floor.” It opens as its own window over the paired agents. Close or minimize it to return to them as you left them. Jarv always reopens on the split view. If the floor was open when you quit, it waits minimized.

- Each workspace is a group of desks, seen from behind your chair. Claude Code and Codex always have a desk. CodeRabbit and the shells appear once they run. **Active** shows only the current workspace and those with sessions. Scroll to walk the floor.
- A desk reads **Working** while its screen changed in the last few seconds, then **Quiet**. Status dots that only blink, as Claude Code's does while it waits for you, don't count. Labels come from output timing, the initial role and the exit code. Jarv can't tell whether an agent is thinking or waiting for your approval.
- **To check** counts agents with something new you haven't seen: output stopped after your request, no output for a minute after it, or an exit you didn't cause. It can't tell whether an agent finished or is asking for approval. Agents you never asked anything stay out of the count, and looking at one clears it. Turn on Mac notifications with the bell on the floor. They show the agent and workspace name, never terminal text. This was checked against recordings of Claude Code 2.1.358 and Codex 0.180.0, not yet with live agents on a Mac.
- Press **⌥5** anywhere to jump to the next agent to check. On the floor, arrow keys move between desks, **Return** opens the instruction box, **O** opens the terminal and **Escape** steps back.
- Select a desk to see its recent output, mode, run time and launch prompt. Type or dictate an instruction, or pick a saved prompt. **Paste** or **⌘Return** puts the text in that terminal's input. Nothing runs until you press Return again. Jarv moves you to **Press Return** only once your text shows in the terminal, since an agent that is asking for approval can ignore a paste. If the agent prints something new in between, Jarv moves you to that output first. Up arrow in an empty box brings back earlier instructions. Read the output first in case the agent is asking for approval.
- **Start** opens the usual launch review in that workspace. **Open terminal** jumps to the real window. **Stop session** asks first.
- Say “Tell Codex in Jarv to run the tests” to open the floor on that agent with the text ready. Jarvis never pastes or sends it.
- The browser preview fills the floor with labeled sample agents. Nothing runs there.

### If a terminal ends with no output

- Read the exit code beside **Ended**. Confirm the workspace folder, then check the CLI path under **Help → Coding tools**. Try the CLI in Terminal to finish any account setup. Check the project for changes before repeating an editing request.
- From the unzipped source folder, run `bash Launch.command --smoke`. Jarv opens a temporary desktop with `/bin/echo` in place of the providers. It starts a read-only pair, restarts with each editor in turn and checks for fresh, separate output. This works without access to your provider accounts.
- A failure mentioning `PTY` identifies the simulated CLI. `received no` means the window got no bytes. The report distinguishes a timeout, a nonzero exit and a missing argument. `bash scripts/check.sh` also tests a delayed reader and quitting with output still pending.
- On GitHub, open the **build** job and check whether a Mac started and checked out the PR. If no Mac started, inspect the annotations before retrying. A rerun can use a different architecture. Check the runner label on each attempt against the [Mac runner table](#which-mac-runs-the-build).
- For branches that start on Apple Silicon, the current workflow requests Intel on the second attempt. If you still need an Apple Silicon result, run a third attempt and confirm the job ran on `macos-15`. If only the **status** job failed, inspect the **build** job directly before repeating the build.
- If a test ran and failed, keep the run link, commit, Mac architecture and first error. Check those details for secrets before sharing them. Leave out your live terminal history.

## Review a working tree

For a review before you push, install and sign in to the current [CodeRabbit CLI](https://docs.coderabbit.ai/cli). Select **CodeRabbit** in a workspace, or say “Open CodeRabbit.” Inspect the folder and command, then choose **Run review**. The CLI sends changes and project context to CodeRabbit. The command uses `review --uncommitted` and excludes files Git isn't tracking. When findings arrive, select the relevant lines and use **Handoff**. No prompt is sent to either coding agent automatically. This optional CLI is separate from the GitHub app that reviews pull requests.

To monitor submitted work, install the [GitHub CLI](https://cli.github.com/) and run `gh auth login`. Open **Pull requests → Link repository** in the appropriate Mac workspace. Enter the owner and repository, then **Link and read**. The panel shows the 12 most recently updated open PRs and checks on each displayed commit. **Load up to 60** reads a larger list. **Load next 60** adds older PRs, up to 240 total. Each click makes a separate request. Adding a page leaves the time of the first reading unchanged. If the count changes, a PR repeats or the list is over five minutes old, choose **Refresh newest 60** and load more again. Automatic refreshes return to 12.

Use **CodeRabbit unconfirmed** to find PRs without a verified completion on the current commit. This includes rate-limited and skipped reviews and incomplete check lists. **Failed checks** filters on GitHub's aggregate status. These filters cover the loaded PRs. **CodeRabbit only** means GitHub returned only CodeRabbit checks or statuses. Legacy statuses alone cannot confirm a review or a build. Skipped, mixed and incomplete checks have distinct labels. Expand the checks to see what ran. A finished review can still contain open findings. **Needs action** shows failed checks and requested changes. **Pair on this…** prepares an investigation prompt. Review the repository, commit and roles before starting either agent. This connection cannot merge PRs, publish comments or rerun jobs.

## Use Jarvis

Click the waveform icon in the Mac menu bar to bring Jarvis to the front while Jarv is running. It focuses the text field without starting the microphone. To hide the shortcut, uncheck **Jarv → Show Jarvis in Menu Bar** in the system menu.

Try typing or saying any of these.

- “Give me my morning briefing”
- “What should I work on next?”
- “Find time for a 45 minute workout tomorrow”
- “Remind me to review the build tomorrow at 10 am”
- “Remind me in 20 minutes to take a walk”
- “Pair agents to add a calendar view”
- “Who needs me?”
- “What is Codex doing in Jarv?”
- “Show the agent floor”
- “Open My project”
- “Add a habit Read”
- “Journal Finished the prototype”
- “Remember that my best focus time is the morning”
- “How did I sleep?”
- “How many steps did I take yesterday?”
- “Read my market brief”
- “How did NVIDIA do versus SPY?”
- “What is the ten-year Treasury yield?”
- “Quote Bitcoin”

Reminders open a task draft. Check the suggested local date and time, then save it. A spoken reminder asks “Save it?” instead. Only “save” or “yes” saves it, and you can undo. Questions about individual fitness readings show the date, source and seven-day average over recorded days. “Last night” uses today's wake date. Jarvis never fills gaps with example readings.

**Daily brief** ranks up to three actions from upcoming events, tasks, local posting reminders and linked PRs. A missed posting reminder stays available until you clear the plan or mark it posted. Open the draft to see its content. You can opt in to exercise progress and select individual market events to include. **Find time** looks for three openings between 8 am and 8 pm over the next three days, starting today. To narrow the search, request today, tomorrow or a weekday, or pick a single day in the coming week. It checks timed tasks, planned posts and, when connected, Apple Calendar events. A post or a timed task without a duration reserves 15 minutes. Choose a suggestion, review the task and save. The resulting block lives in your Jarv planner.

**Planner** has dated tasks, linked goals, habit check-ins with streaks, a note of what's due after this week, energy, journal entries and a weekly report. **Memory** lets you search what you saved and name a command as a routine. You can export Markdown for Obsidian or a routine as `SKILL.md`. No vault access is required. **Example week** and **Example data** are separate from your saved records.

In **Connections** and **Settings**, enable only what you want. Voice and alerts are under Settings.

| Feature | What it uses |
| --- | --- |
| Voice | A local English speech voice. Mac input requires microphone permission and on-device US English speech recognition. Tap the orb to talk. Enable “Hey Jarvis” in Voice settings while the Command page is in front. Leaving it or switching apps turns listening off. Browser dictation may use the browser’s remote speech service. |
| Calendar | Reads titles and times for the next seven days from calendars already in Apple Calendar, including synced Google accounts. macOS asks for full access. Jarv has no calendar write path. |
| Alerts | Optional generic Mac notifications for the next 50 timed tasks and planned posts combined, plus a repeating cue for the daily briefing. The browser gives cues only while the page is open. |
| Apple Intelligence | Optional on-device answers on a supported, enabled Mac with macOS 26 or later and a matching SDK at build time. Model suggestions go to an editor. The model has no tools. |
| Daybook | Start your existing trusted Daybook service at `127.0.0.1:8765`, then choose Connect. “Ask Daybook to prepare a meeting brief” opens a review dialog. Only the message you send goes to its main conversation. Existing Daybook providers, storage and permissions apply. Complete pending approvals in Daybook. |

Built-in commands work without a model. Calendar changes, sending messages, purchases and reservations are outside the built-in commands. Jarv never calls Daybook’s approval endpoint.

## Bring in fitness data

**Health → Connect** accepts a 30-day summary from the iPhone app or, on the Mac, the original Apple Health ZIP. **Targets** and **Target history** compare activity over the last seven days ending on the selected date. Missing readings remain unknown. You can also log days and plan workouts manually. [iPhone and wearable setup](docs/Health.md) explains both import routes. The Mac gets a snapshot each time you import. There is no background phone sync.

## Prepare for a markets call

1. Start with your own watchlist. If you chose **View simulation**, use **Simulation · Use my desk** to leave it. In **Data sources → Edit list**, include SPY for stock comparisons. SOXX, NVDA, AMD and other semiconductor names are on the starter list.
2. **Paste readings** takes rows in `symbol,date,value` order from a spreadsheet. Use ISO dates, USD prices and percent yields. Keep a single source per symbol. On the Mac, **Choose sources → Fetch selected** requests daily observations. Inspect the dates and warnings before saving.
3. **Yield curve** compares US Treasury par yields. **Call prep → Build from readings** drafts dated observations, the 10Y minus 2Y spread and a ranking relative to SPY. The ranking uses matching observation dates and sources. Add your evidence and a question for the call. The draft stays fixed until you rebuild it.
4. Add earnings, macro releases or other events in **Catalysts**. Verify the dates yourself. Record your thesis, reserve time to prepare and add selected notes to your call sheet.

The Mac can request public Treasury par yields and completed Coinbase USD daily candles for BTC, ETH or SOL. Raw US equity and ETF closes use your own Alpha Vantage key, held in memory for the session. Provider limits and charges may apply. Fetches are on demand. There is no real-time feed, individual corporate bond pricing or trading. Price changes omit split and dividend adjustments. Use data you have permission to store and share. Independently verify observations and corporate actions before using a call sheet.

Jarvis answers market commands from the latest two **saved** observations. It cannot quote simulated readings. A market brief excludes the text of your call sheet and personal catalyst notes.

### Practice an institutional sales call

In **Call prep → Practice a call**, pick a stock or ETF. Try **NVDA** with **SOXX** as the second comparison. Read the price change and its difference from SPY and SOXX over the same dates. Each comparison requires the same source and observation dates as the selected ticker. A dash means the comparison is unavailable. If you have no readings yet, use the labeled simulation.

Choose **Start practice**. Spend 20 seconds on the observed move, 20 on a hypothesis and the evidence needed to test it, and 20 on the next event and a question for the investor. Pause, resume or reset the clock as needed. Changing a ticker resets it. This exercise leaves your notes unchanged and uses no microphone.

## Turn a trip into a post

1. Choose **New reel → Add videos**. Select up to 16 local recordings. Try “Make a 30 second trip reel, use the middle, mute” with at least 30 seconds of footage. Select **Review edit** and inspect the proposed cuts. You can trim, reorder, fit the whole frame or adjust the crop for each shot.
2. **Preview** the cut. The browser plays an approximation. On the Mac, **Export MP4** writes a new 1080 × 1920 file, up to 180 seconds, with original audio or muted. The editor works from timings and order. It cannot recognize scenes, add music or retouch video.
3. Write the idea and separate Instagram and TikTok captions. Choose **Work on caption** to edit a request for the selected platform. Copy it into a chat, then paste the suggestion back. With Apple Intelligence available, **Draft on device** generates a suggestion from the request on your Mac. Check the details and choose **Use caption** or **Replace draft**. **Copy draft brief** includes both captions for feedback. Review what you share. Original recordings stay on your device.
4. **Plan time** sets a local reminder for each platform. In **Publishing & reminders**, export a calendar reminder, copy your caption, or open Meta Business Suite or TikTok Studio. Select your account and finished media there to schedule or publish. Jarv does not auto-post or connect to your social accounts.
5. After publishing, select **Mark posted → Log analytics**. Enter cumulative counts from each platform. **Analytics** uses the latest reading for each post and platform. Its interaction rate counts likes, comments, saves and shares per 100 views where all five counts are available.

### Work on a cut with ChatGPT

1. Link your recordings and choose **Work on cuts**. Expand **Match clip numbers to your local files**. Add details like “The train pulls in at 4 seconds in clip 3. End on the sunset in clip 1.”
2. Review the request, then **Copy request** and paste it into your chat. Jarv generates a list of clip numbers and times without filenames, paths or recordings. The text you type is included. If you want the chat to see the footage, decide which clips to attach and label them with the same numbers.
3. Keep the timeline open. Paste the reply, including its temporary **Cuts** code, into **Suggested cuts**. Each row uses a clip number, start time and end time in seconds. Use each clip exactly once. Choose **Review cuts**, inspect the order and trims by local filename, then **Use these cuts** or **Back**. You can undo the last edit. Framing and sound settings stay the same.

The code belongs to the current timeline. After changing it or restarting Jarv, make a fresh request. Jarv validates the timing and order locally. It does not upload a recording or sign in to your chat account.

### Edit a photo

Choose **New photo** and select an image. Try “warmer, brighter, crop 4:5” or enable **Heal a spot**, zoom in and tap a small mark. **Save PNG** writes a copy with a maximum edge of 2,048 pixels. In the browser, verify that the named PNG downloaded before choosing **I saved the file**. Choose **Keep editing** if the download failed. Save before quitting or reloading. Photo edits remain in memory until exported.

For a larger change such as removing a person, open **AI edit options** on the Mac. Describe the change and optionally paint the area to edit. The selection protects the surrounding pixels in the result. Approving **Send once** uploads the **whole working photo**, prompt and optional mask to OpenAI. It bills your API project. The key is entered in a native dialog and used for one request. Inspect the result before keeping it. Local edits need no key.

## Data and updates

- The Mac saves `state.json` and `paths.json` in `~/Library/Application Support/Jarv/`. They are private, plain-text files. Mac notification and calendar preferences live in app defaults. No web server listens for commands.
- Browser data is local to this site and browser profile. Clearing site data removes it. Saving requires browser storage and Web Locks. Separate tabs can edit different sections. Use the refresh arrow to see newer changes. If both tabs edit the same section, saving pauses in the conflicting tab. Back up its edits before reloading.
- **Data and backup** exports workspaces, planner, fitness, Market Desk and Creator Studio separately. Health exports include movement targets. Restoring an older records file without targets leaves the current targets alone. Creator backups include drafts, times, analytics, filenames and cuts. Export edited photos separately and keep original videos to relink after reopening. Backups contain readable personal data.
- Terminal scrollback is in memory. Any text you save as a prompt, note, handoff draft or memory can persist. CLIs can keep their own histories. Keep passwords, exports, health records and tokens out of Git and shared folders.
- To update, back up important data, quit Jarv and run the new launcher. If there is an older app in the source folder, move it out first. The launcher checks the local signature, Mac architecture and desktop files before reusing a build. It leaves an older or unrecognized app alone. Replace your copy in Applications after testing the new one. Recheck permissions and Dock shortcuts after a rebuild. Your data stays in Application Support.

### Move to another GitHub account or site

The complete source lives on the release branch until merged. Take `fix/jarv-release` with you or merge it into your default branch before moving the project. Set `sourceRepo` and `sourceBranch` in `ui/common.js` to the GitHub repository and branch that will hold the complete source. The Mac download and review links in the browser use those settings. The five app views share one repository. If you host the web interface, serve only the contents of `ui/` over HTTPS with the access restrictions you want. Bookmark the new address with `#station`, `#jarvis`, `#health`, `#markets` or `#creator`. Never publish personal exports, Apple Health files or API keys. Reconnect CodeRabbit for the destination repository and relink it under **Coding Station → Pull requests** on the Mac.

A new web address or browser profile may have an empty local store. Moving the Git repository alone leaves personal data where it was saved.

1. In the old browser, finish any edits and export edited photos. Keep original clips. Open the top-left menu → **Data and backup → Export all**. Confirm the download and keep `Jarv-browser.json` private. If saving is paused, the recovery file only reflects the current tab. Save work in other tabs separately.
2. On the new site, use **Data and backup → Export all** first if you have already saved anything there. Close the other Jarv tabs. Choose **Restore all**, check the counts and approve **Replace and reload**. This replaces data for all five apps and settings in this browser at this site.
3. Check a known task, movement target, prompt, market reading and creator draft. Relink your media. Keep the original site data and backups until you have verified the move.

For older versions without **Export all**, export each section separately and record your targets and settings. Use the individual import buttons at the destination. Browser backups exclude folder permissions, account connections, calendar events and media bytes. The Mac data folder stays in place when you change GitHub accounts.

## Development and reviews

To check a download without a hosted runner, open Terminal in the unzipped source folder.

| Command | Checks on this Mac |
| --- | --- |
| `bash Launch.command --verify` | Unit and terminal tests, a signed desktop and five shortcuts, then a temporary desktop with synthetic data, agents, video and photos |
| `bash Launch.command --verify-all` | All of the above plus the iPhone simulator build |

Use a logged-in Mac with Apple Command Line Tools, a current Node.js and Python 3. The simulator also needs full Xcode with the iPhone simulator SDK selected. Both commands build in a temporary folder, leave existing apps and data in place and stop on a failed check. The final line identifies the desktop sources and architecture. To compare with an installed copy, open its package contents and read `Contents/Resources/Jarv-build.txt`. The label excludes tests, the iPhone companion and the Apple SDK.

### Individual checks

- `bash scripts/check.sh` runs Node, Python and C tests, plus Swift summary checks if Swift is installed.
- `bash Launch.command --build-only` compiles the desktop. `bash Launch.command --smoke` tests the focused apps, scoped photo edits, storage and PTYs with a throwaway desktop and `/bin/echo` standing in for the three providers. It renders two synthetic clips and checks the exported dimensions, colors, sound track and overwrite protection.
- `bash scripts/check-ios.sh` builds an unsigned iPhone simulator target with Xcode. Testing permissions, dictation, real agents and HealthKit requires your own devices and accounts.
- The [Apple CI workflow](.github/workflows/verify.yml) checks out the PR commit. Check the [Mac runner table](#which-mac-runs-the-build) below before retrying a job.
- Push changes to a branch with an open pull request. `.coderabbit.yaml` enables automatic and incremental reviews, including draft PRs, with automatic pauses disabled. Grant the CodeRabbit GitHub app access to this repository and check that the bot reports on the latest commit. A direct push without a PR does not trigger this review.
- If a release PR already includes the earlier changes and targets the default branch, review it and preserve its history with a merge commit. For other sequences of dependent PRs, follow the dependency links in their descriptions. Start with the PR targeting the default branch. Preserve commit history with a merge commit. Before each subsequent merge, retarget the next PR to the default branch if necessary and confirm its diff, checks and review. Skip any verification-only drafts.
- The vendored terminal and fit addon are xterm.js 6.0.0 and addon-fit 0.11.0. Their licenses and the bundled font licenses are beside the assets under `ui/`.

### Which Mac runs the build?

The [prefix check ignores letter case](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#startswith). `intel/fix` and `INTEL/fix` both request Intel first.

| Source branch prefix | First attempt | Second attempt | Third and later attempts |
| --- | --- | --- | --- |
| `intel/` in any letter case | Intel | Apple Silicon | Intel |
| All other branches | Apple Silicon | Intel | Apple Silicon |

The runner labels are `macos-15-intel` for Intel and `macos-15` for Apple Silicon. Each attempt requests the same tests. An older run uses the workflow from its original revision.
