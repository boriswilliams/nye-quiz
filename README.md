# Pub Quiz

The laptop runs the quiz. Each team joins with one phone on the same Wi-Fi by scanning a QR code.

## Start it

Double-click `start.bat`. The host screen opens at http://localhost:3001 and only works on this laptop. Keep the black window open during the quiz.

## Set up once: let phones through Windows Firewall

Open PowerShell **as administrator** and run:

```powershell
New-NetFirewallRule -DisplayName "Pub Quiz" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```

To undo it later: `Remove-NetFirewallRule -DisplayName "Pub Quiz"`

Windows may also have rules that **block** Node.js, and those override the one above. This laptop had them for private networks when the quiz was built. Turn them off in the same window:

```powershell
Get-NetFirewallRule -DisplayName "Node.js JavaScript Runtime" | Where-Object Action -eq Block | Disable-NetFirewallRule
```

To turn them back on later, run the same line with `Enable-NetFirewallRule` at the end.

If Windows asks about Node.js when you start the quiz, choose Allow.

## Before quiz night, at the venue

1. Connect the laptop to the Wi-Fi your teams will use, and start the quiz.
2. Click **Show join QR code** and scan it with an iPhone and an Android phone.
3. If phones can't connect, try the other entries in the **Network** list. If none work, the venue's Wi-Fi probably stops devices talking to each other. Use your own router or the laptop's hotspot (check how many phones it allows).
4. Plug in speakers and test a song.
5. Plug in the charger and turn off sleep.
6. Delete the test game with **Log > Start a new game**.

## Running the night

There are 8 rounds of 6 questions: General Knowledge, Jersey, Music, Guernsey, Locations, Sport, Danger Zone and Facesmash.

- **Questions run themselves.** The result shows when every team has answered or time runs out, then the scores for 5 seconds, then the next question. The yellow button moves on early.
- **You press the yellow button** to start each round, to start the timer in the music round once the song is playing, and to move through the round scores, photos and gallery.
- **Your screen shows the answers**, so keep it turned away. The full-screen QR page is safe to show.
- **Music:** open the song with the YouTube or Spotify button. Have the songs ready beforehand, because adverts can interrupt.
- **Pause** freezes the timer and covers every phone. No one loses points for paused time.
- **Sound** plays on the laptop and on phones. The speaker button turns it off. iPhones on silent may stay quiet.

### Scoring

A right answer earns 500 points plus up to 500 for speed. Each Facesmash name is worth half. In the Danger Zone a wrong answer loses 500, and teams can pass.

### Power-ups

Teams choose them in the countdown before a question shows. Phones explain each one only when it can be won, apart from the cold plunge, which is in the tutorial.

| Power-up | How to win it | What it does |
|---|---|---|
| 💩 Poo flick | Each right answer in the Jersey round | Another team misses the question. A team can only be hit once per question |
| ⚡ 2x points | Each right answer in the Guernsey round | Doubles your points for the question, including losses |
| 🧊 Cold plunge | First right answer in under 10 seconds on 12 randomly chosen questions, up to 4 per team | No points lost for a wrong answer in the Danger Zone |

Poo flicks and 2x points work from the round after they were won. A team hit by poo gets back any 2x or cold plunge it used on that question.

## If something goes wrong

| Problem | Fix |
|---|---|
| Phone locked or lost Wi-Fi | After about 3 seconds offline the quiz pauses for everyone. It carries on by itself when they reconnect, with the same team and score |
| You don't want to wait for a team | Press **Continue without…**. They can still come back later |
| Phone died, or the team has to use another | Click the team, then **Move to another phone**, and scan that code |
| Team couldn't answer in time | Click the team and set their answer, or add points |
| Question went wrong | **Replay** clears its points and runs it again, **Drop question** removes it. Both give back power-ups used on it |
| Laptop restarted or the window was closed | Run `start.bat` again. The game comes back paused, so press **Resume** |
| Power-up went wrong | Click the team, then give or take one |
| Unsuitable picture | **Hide** it in the reactions list, or click the team and hide their picture |

## Changing questions

Use the **Questions** tab. Facesmash questions have a builder: choose two photos, drag each half into line, click **Use this picture**, then save. You can also upload a finished picture instead.

Questions are saved in `content/questions.json`. Photo credits are in `content/CREDITS.md`. Teams, scores and photos are saved in `data`, which you can delete after the event.

## For developers

- `npm run build` rebuilds the pages after a code change
- `npm test` runs the game rule tests
- `npm run test:e2e` plays full games in real browsers (first run `npx playwright install chromium webkit`)
