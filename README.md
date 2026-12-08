# RL Career Quick Games

Shorter games, shorter series and less waiting for [RL Career Hub](https://github.com/Elekid123/RLCareerHub-releases), the Rocket League career mode by STA & Elekid.

It adds one new choice to the **Series Length** list: **Quick 3 · 3-minute games**.

![The Edit Save screen with Quick 3, 3-minute games picked under Series Length](screenshots/series-length.png)

| Round | Series | Game length |
|---|---|---|
| Groups and early playoff rounds | Best of 1 | 3 minutes |
| Semi-finals | Best of 3 | 3 minutes |
| Finals | Best of 5 | 3 minutes |

It covers the Opens, Majors, LCQ, Worlds, the World Cup and the 1v1/2v2 events. The Hub's own options (Quick, Shortened and Authentic) work exactly as before.

**Beta.** Made for RL Career Hub **0.2.0-beta.37** on Windows.

## Rocket League stays open

Rocket League doesn't close after every series and training drill any more. It goes back to its menu, so the next match or drill loads into the game that's already open. The first one each session still takes the normal time.

| | Time to load a match |
| --- | --- |
| Rocket League has to open first (the Hub on its own does this for every series) | about 41 seconds |
| **Rocket League is already open (Quick Games, from the second match on)** | **about 4 seconds** |

Timed from pressing play to the match loading, from the Hub's log for two matches in a row on one PC with the Epic version. Yours will vary.

This works with every Series Length option, not only Quick 3. It's the newest part, so please report anything odd.

- It closes when you close the Hub, because it's running without anti-cheat and can't play online.
- The Hub's event pictures on the arena ad boards are turned off, so you see the game's normal boards. Rocket League only reads those pictures when it starts, so the Hub had to restart it for event matches.
- If keeping it open doesn't work, the Hub closes it as usual.

## What you need

- Windows, 64-bit.
- [RL Career Hub](https://github.com/Elekid123/RLCareerHub-releases) **0.2.0-beta.37** and BakkesMod, already installed and working. On another Hub version, Quick Games may not load. If it can't, the Hub opens as normal without it and a message tells you.

| | Tested? |
|---|---|
| Epic version of Rocket League | Yes |
| Steam version of Rocket League | Not yet. If you try it, please open an issue and say how it went |

## Install

1. [Download RL Career Quick Games.exe](https://github.com/camolot13/rl-career-quick-games/raw/main/RL%20Career%20Quick%20Games.exe). Put it anywhere you like, such as your desktop.
2. Close RL Career Hub and Rocket League.
3. Double-click the exe. Use it every time instead of the normal RL Career Hub icon.

**Did you install RL Career Hub in a folder you picked yourself?** Put the exe in that folder, next to `RL Career Hub.exe`. Otherwise it finds the Hub on its own.

### Windows or antivirus warnings

The exe isn't signed, so Windows may say "Windows protected your PC". Click **More info**, then **Run anyway**, if you're happy to run it. Some antivirus programs may block it.

If you'd rather not run an exe, or yours gets blocked, use the script version. It does the same thing:

1. [Download the zip](https://github.com/camolot13/rl-career-quick-games/archive/refs/heads/main.zip), right-click it and choose **Extract All**. Keep the folder somewhere you won't delete it.
2. Close RL Career Hub, then double-click **Start Quick Games.cmd**. This one only works with the Hub in its normal install folder.

All the code is here if you want to read it or build the exe yourself (`exe/build.sh`).

## Turn it on

- **New career:** pick **Quick 3** under Series Length.
- **Career you already have:** main menu, **Load a Save**, **Edit**, set Series Length to **Quick 3**, **Save Changes**. Only series that haven't started will change.

## Screenshots

Early playoff rounds are one game each:

![Open 1 playoff bracket with first-round and quarter-final series decided 1-0](screenshots/bracket.png)

Semi-finals are best of 3:

![Match preview for an Open 1 semi-final that says Best of 3](screenshots/semi-final.png)

## Good to know

- Your RL Career Hub install isn't changed. The option is added in memory each time you start it this way.
- The first start copies your saves into a `save-backup` folder. The exe keeps it, with its logs, in `%LOCALAPPDATA%\RL Career Quick Games` (press Windows + R and paste that). The script version keeps them next to its own files.
- If you open a Quick 3 save with the normal icon, games are 5 minutes again and new series use the Shortened lengths.
- Games you simulate still score like 5-minute games, and targets your manager sets aren't lowered.
- Training drills keep their own timers.

## If something goes wrong

- **"RL Career Hub is already open":** close it completely, then start Quick Games again.
- **"Quick Games could not load":** the Hub probably updated. It still works as normal, without the Quick 3 option.
- **The match stays at 5:00:** look at `quick-games-clock.log` (in the same place as `save-backup`) and open an issue with what it says.
- **Rocket League closes after every series, or the next match won't load:** close the Hub and Rocket League, start again, and open an issue with `quick-games.log` from the same place.

## Remove it

Change your save to another Series Length, then delete the exe and the `%LOCALAPPDATA%\RL Career Quick Games` folder. If you used the script version, delete its folder.

## How it works

- The exe holds the scripts below, saves them to your app data folder and runs `launch.js`.
- `launch.js` starts RL Career Hub and loads `hook.js` into it before its own code runs.
- `hook.js` adds the Series Length option and sets the length of each new series.
- `keep.js` and `stop.py` end a match without closing Rocket League.
- `clock.py` runs after a match loads, sets the clock to 3:00 through RLBot, checks that it worked, then closes.

## Credits

RL Career Hub is made by STA & Elekid. This is an unofficial add-on and contains none of their code or files. Not affiliated with RL Career Hub, Psyonix or Epic Games.

Made by camolot13 with Claude.
