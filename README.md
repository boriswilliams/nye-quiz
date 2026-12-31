# Pub Quiz

The computer runs the quiz and shows it on a big screen. Everyone plays on their own phone on the same Wi-Fi, and you host from your phone.

## Start it

- **Windows:** double-click `start.bat`. Keep the black window open during the quiz.
- **Linux (or Mac):** run `npm install` once, then `npm run quiz`.

The big screen opens at http://localhost:3000/screen. It only works on the computer running the quiz, so make it full screen on the TV.

### Host from your phone

Before anyone arrives, scan the small **Host only** QR code in the corner of the big screen. It hides once your phone is signed in, and your phone stays signed in after a restart. To sign in another phone, press **H** on the computer's keyboard to show the code again. Anyone who scans it can see the answers.

The host screen has four tabs: **Live** runs the quiz, **Players** matches up players, **Questions** edits questions, and **More** has the log and **Start a new game**.

### The police intro

With the quiz running, double-click `intro.bat` on Windows, or run `npm run intro` on Linux. After 5 minutes the police come knocking: a full-screen intro on the computer with loud knocks, sirens and a spoken warning, about 25 seconds long. Then it carries on as the big screen, so close the old big screen window. To change the wait, add the minutes, for example `npm run intro -- 2` or `intro.bat 0.5`. Press P during the countdown to skip the wait, Ctrl+C to call it off. Once the intro is playing, any key skips it, and F11 leaves full screen.

It opens Chrome or Edge with a setting that lets the sound play straight away. Without either browser, it opens your normal browser and someone has to click to start it. The spoken voice uses the computer's built-in voices, so it sounds different on each computer and may be silent on Linux.

### Show the Wi-Fi details

Copy `wifi.example.json` to `wifi.json` next to it and put in your Wi-Fi name and password. The big screen and the join QR screen on your phone then show them, with a QR code that joins the network when scanned. git ignores `wifi.json`, so the password never gets committed. Changes show up within 10 seconds, without a restart.

## Set up once on Windows: let phones through the firewall

Open PowerShell **as administrator** and run:

```powershell
New-NetFirewallRule -DisplayName "Pub Quiz" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```

To undo it later: `Remove-NetFirewallRule -DisplayName "Pub Quiz"`

Windows may also have rules that **block** Node.js, and those override the one above. Turn them off in the same window:

```powershell
Get-NetFirewallRule -DisplayName "Node.js JavaScript Runtime" | Where-Object Action -eq Block | Disable-NetFirewallRule
```

If Windows asks about Node.js when you start the quiz, choose Allow. On Linux, if phones can't connect, open port 3000 (for example `sudo firewall-cmd --add-port=3000/tcp` on Fedora).

## Before the party

1. Connect the computer to the Wi-Fi everyone will use, and start the quiz.
2. Sign in your phone with the host QR code.
3. Scan the join QR code on the big screen with an iPhone and an Android phone. If they can't connect, the Wi-Fi probably stops devices talking to each other. Use your own router or a hotspot.
4. Plug in speakers. The big screen plays the sound effects.
5. Turn off sleep on the computer.
6. Delete the test game with **More > Start a new game**.

## Running the night

Before the start, the big screen shows the join QR code and how many players have joined (for example 3/5). Each person joins on their own phone with a name they pick.

### Match players to people

On the **Players** tab, set **Really** for each player to who they actually are (Dylan, Mikhail, Kojo, Haris or Yash). A question about someone is then hidden from them and they sit it out. They score nothing on it, so give everyone the same number of questions about them. The Live tab reminds you about anyone not matched yet. If nobody is matched to a person, everyone plays the questions about them.

### Rounds

There are 6 rounds: General Knowledge, Locations (Manchester), Kanye, Danger Zone, Big Hand Gang (5 questions, one about each of you) and Facesmash. The others have 6 questions each.

**Big Hand Gang** is the round about you lot. Each question is about one person, who sits it out and watches the others guess. To change one, pick it in the **Questions** tab, edit the text and answers, and check **Who is it about?**. Any question in any round can be about someone.

### Nobody knows paddle

Like on QI, each player can play a **Nobody knows** paddle instead of answering, twice per game, in any round. It scores as a right answer when the question's answer is "nobody knows" (set that with **None of these** in the Questions tab), and counts as a wrong answer otherwise, so it loses 500 points in the Danger Zone. Changing your answer, or the host replaying the question, gives the paddle back. "Is Yash an illegal immigrant?" is a paddle question.

- **You press Start** on your phone when everyone's in.
- **Questions run themselves.** The result shows when everyone has answered or time runs out, then the scores for 5 seconds, then the next question. The big button moves on early.
- **You press the big button** to start each round, and to move on from the round scores.
- **Your phone shows the answers**, so keep it to yourself. The big screen only shows the answer at the reveal.
- **Pause** freezes the timer and covers every phone and the big screen. No one loses points for paused time.

### Scoring

A right answer earns 500 points plus up to 500 for speed. Each Facesmash name is worth half. In the Danger Zone a wrong answer loses 500, and players can pass.

### Power-ups

Players choose them in the countdown before a question shows. Phones explain each one only when it can be won, apart from the cold plunge, which is in the tutorial.

No round gives out poo flicks or 2x points at the moment. To bring one back, add `"power": "poo"` or `"power": "double"` to a round in `content/questions.json`. You can also give them out by hand in **Players**.

| Power-up | How to win it | What it does |
|---|---|---|
| 💩 Poo flick | Each right answer in a round with `"power": "poo"` | Another player misses the question. A player can only be hit once per question |
| ⚡ 2x points | Each right answer in a round with `"power": "double"` | Doubles your points for the question, including losses |
| 🤝 Friendship | Each right answer in Big Hand Gang | You and a player you pick both get double points. It stacks: if two people pick you, or you pick someone who picks you, it's 4x. With 2x on top it doubles again |
| 🧊 Cold plunge | First right answer in under 10 seconds on 3 random questions in each round before the Danger Zone, up to 4 each | No points lost for a wrong answer in the Danger Zone |

Poo flicks, 2x points and friendships work from the round after they were won, so friendships from Big Hand Gang are for Facesmash. A player hit by poo gets back any 2x or cold plunge they used on that question. Nobody can use a power-up on a question about themselves, or be hit by one.

## If something goes wrong

| Problem | Fix |
|---|---|
| Phone locked or lost Wi-Fi | After about 3 seconds offline the quiz pauses for everyone. It carries on by itself when they reconnect, with the same score |
| You don't want to wait for someone | Press **Continue without…**. They can still come back later |
| Phone died, or they have to use another | In **Players**, tap them, then **Move to another phone**, and scan that code |
| Someone couldn't answer in time | In **Players**, tap them and set their answer, or add points |
| Question went wrong | **Replay** clears its points and runs it again, **Drop question** removes it. Both give back power-ups used on it |
| Computer restarted or the window was closed | Start the quiz again. The game comes back paused, so press **Resume** |
| Power-up went wrong | In **Players**, tap them, then give or take one |

## Changing questions

Use the **Questions** tab, on your phone or at http://localhost:3000/host on the computer, which is easier for long edits. Facesmash questions have a builder: choose two photos, drag each half into line, tap **Use this picture**, then save. To add or remove questions, rounds or people, edit `content/questions.json`.
