# Try this build

For Mateo, on your Mac. About 15 minutes. PR #80, branch `polish/round-1`.

## 1. Back up and open it

1. Quit Jarv. This stops any running agents, so finish those first.
2. Copy your data. Paste this into Terminal:

   ```
   D=~/Library/Application\ Support/Jarv; B=~/Desktop/Jarv-data-before-80; mkdir -p ~/Desktop; [ -e "$B" ] && B="$B-$(date +%m%d-%H%M%S)"; P="$B.partial-$(date +%H%M%S)"; if [ ! -d "$D" ]; then echo "No saved data yet"; elif cp -R "$D" "$P" && mv "$P" "$B"; then echo "Saved to $B"; else echo "NOT saved"; fi
   ```

   Carry on when it says "Saved to" or "No saved data yet". If it says "NOT saved", stop and fix that first. Running it again makes a new copy with the time in its name.
3. On GitHub, open the repository, switch to the branch `polish/round-1`, then **Code → Download ZIP**. Unzip it.
4. In Terminal, type `bash` and a space, drag **Launch.command** from the unzipped folder onto the window and press Return. The first build takes a few minutes.

It opens your existing Jarv data. Leave your current Jarv in Applications until you've decided. Don't run both at once.

## 2. Check these first

They need a real Mac with live agents. Nothing here was tested that way. Alerts were checked against recordings of the real Claude Code and Codex on Linux.

- [ ] Start Claude Code and Codex in one workspace. Choose the folder, read the dialog, press Start.
- [ ] Write a prompt in the bottom bar and press Return. It should appear in the terminal **without running**. Then press Return in the terminal yourself.
- [ ] Press **⌥4** for the floor. Pick a desk, type an instruction, press Paste, then Press Return.
- [ ] Turn on alerts with the bell on the floor. Ask an agent for something short, switch to another app and wait. You should get one notification. Click it: the right agent should open.
- [ ] **The one that matters most:** ask an agent for something that needs your approval, such as running a command, and switch to another app. An alert should arrive about 20 seconds after it asks. Turn on the bell first. Jarv should say Stopped, not Working. Answer in the terminal.
- [ ] Look at the Dock icon while an agent needs a look. It should show a count.
- [ ] Press **⌘2**, tap the orb and say "remind me tomorrow at 3 pm to call Sam". Say "save" when it asks.
- [ ] If you use VoiceOver or Increase Contrast, turn it on and try the floor.
- [ ] Press Tab through one screen. Every button should be reachable.

If something is wrong, note what you pressed and what you saw. That's enough to fix it.

## 3. Worth knowing on day one

- **⌘K** opens on agents to check, then what's running and what's due.
- **⌘2** then "brief me" starts with the one thing to do.
- **⌥5** goes to the next agent that needs you.
- **⌥6** to **⌥9** open Notes, Tasks, Prompts and Pull requests. Each replaces the last one unless you've moved it.

## 4. Go back

Quit this build and open your old Jarv from Applications. It reads the same data. The first time it saves, it drops the few things only this build knows: app text size, minutes of finished focus sessions, which agents to offer again after a restart, and whether in-app agent alerts are off. Everything else was checked both ways in a browser, not on a Mac.

To restore the copy from step 1, quit Jarv, then paste this into Terminal. If you made more than one, change the name to the one you want. It keeps the newer data beside it as `Jarv-newer`. If there is no copy, or `Jarv-newer` is already there, it changes nothing. The copy is finished before anything moves, so a full disk can't leave you with half of it.

```
B=~/Desktop/Jarv-data-before-80; cd ~/Library/Application\ Support && [ -d "$B" ] && [ ! -e Jarv-newer ] && rm -rf Jarv-restoring && cp -R "$B" Jarv-restoring && { [ ! -e Jarv ] || mv Jarv Jarv-newer; } && mv Jarv-restoring Jarv && echo Restored || echo "Nothing restored"
```

## 5. Then decide

- Merge #80 when you're happy with it. #81 is closed.
- Jarv on your phone: [setup](Phone-setup.md).
