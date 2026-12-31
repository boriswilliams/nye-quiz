# Pub Quiz

The computer runs the quiz and shows it on a big screen. Everyone plays on their own phone on the same Wi-Fi, and you host from your phone.

## Start it

- **Windows:** double-click `start.bat`. Keep the black window open during the quiz.
- **Linux (or Mac):** run `npm install` once, then `npm run quiz`.

The big screen opens at http://localhost:3000/screen. It only works on the computer running the quiz, so make it full screen on the TV.

### Host from your phone

Before anyone arrives, scan the small **Host only** QR code in the corner of the big screen. It hides once your phone is signed in, and your phone stays signed in after a restart. To sign in another phone, press **H** on the computer's keyboard to show the code again. Anyone who scans it can see the answers.

The host screen has four tabs: **Live** runs the quiz, **Players** matches up players, **Questions** edits questions, and **More** has the log and **Start a new game**.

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
4. Plug in speakers. The big screen plays the sound effects, and you play the music round songs.
5. Turn off sleep on the computer.
6. Delete the test game with **More > Start a new game**.

## Running the night

Before the start, the big screen shows the join QR code and how many players have joined (for example 4/6). Each person joins on their own phone with a name they pick.

### Match players to people

On the **Players** tab, set **Really** for each player to who they actually are (Dylan, Mikhail, Kojo, Haris, Yash or David). A question about someone is then hidden from them and they sit it out. They score nothing on it, so give everyone the same number of questions about them. The Live tab reminds you about anyone not matched yet. If nobody is matched to a person, everyone plays the questions about them.

### Rounds

There are 9 rounds of 6 questions: General Knowledge, Jersey, Music, Guernsey, Locations, Sport, Danger Zone, Who Knows Who and Facesmash.

**Who Knows Who** has placeholder questions, one about each of you. Write the real ones in the **Questions** tab before the party. Pick the question from the list, change the text and answers, and set **Who is it about?**. Any question in any round can be about someone.

- **You press Start** on your phone when everyone's in.
- **Questions run themselves.** The result shows when everyone has answered or time runs out, then the scores for 5 seconds, then the next question. The big button moves on early.
- **You press the big button** to start each round, to start the timer in the music round once the song is playing, and to move on from the round scores.
- **Your phone shows the answers**, so keep it to yourself. The big screen only shows the answer at the reveal.
- **Music:** open the song with the YouTube or Spotify button. Have the songs ready beforehand, because adverts can interrupt.
- **Pause** freezes the timer and covers every phone and the big screen. No one loses points for paused time.

### Scoring

A right answer earns 500 points plus up to 500 for speed. Each Facesmash name is worth half. In the Danger Zone a wrong answer loses 500, and players can pass.

### Power-ups

Players choose them in the countdown before a question shows. Phones explain each one only when it can be won, apart from the cold plunge, which is in the tutorial.

| Power-up | How to win it | What it does |
|---|---|---|
| 💩 Poo flick | Each right answer in the Jersey round | Another player misses the question. A player can only be hit once per question |
| ⚡ 2x points | Each right answer in the Guernsey round | Doubles your points for the question, including losses |
| 🧊 Cold plunge | First right answer in under 10 seconds on 12 randomly chosen questions, up to 4 each | No points lost for a wrong answer in the Danger Zone |

Poo flicks and 2x points work from the round after they were won. A player hit by poo gets back any 2x or cold plunge they used on that question. Nobody can use a power-up on a question about themselves, or be hit by one.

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
