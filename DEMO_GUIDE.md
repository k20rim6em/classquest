# ClassQuest demo guide

## ClassQuest branding
The demo ships with the bilingual logo, four team crests, the four league badges, map artwork, the Confused Bot and the Midterm Golem in `public/img/`.

To swap the logo or team crests, replace these files and restart the server:

| File | Replaces |
|---|---|
| `logo.png` | the "ClassQuest" text logo (lecturer + student screens) |
| `team-sphinx.png`, `team-falcon.png`, `team-oryx.png`, `team-cedar.png` | the team crests everywhere |
| `confused-bot.png` | the robot in the student lobby and "Teach the bot" rounds |

png, webp, jpg or svg all work for team icons. Square images with a transparent background look best.

## What is live now
- **World map**: tiles light up from real answers. Under 45% = under attack (alarm + toast), 45-64% = fading, 65%+ = held. A good rematch heals a tile.
- **Team rescue vote**: between rounds, the lecturer can open a 10-second vote when at least two played concepts are below 65% mastery. The projector opens the World Map and shows the two candidates as banners with live vote counts. Each student gets one vote. A tie favors lower mastery, then map order. The rematch plays on the map and the tile raises a flag if it reaches 65% mastery.
- **Boss (Midterm Golem)**: every correct answer damages it. HP is sized to the class when round 1 starts. A round that half the class gets wrong costs a heart, a great round heals one. At zero hearts the Golem heals 30% and the hearts refill. The phones show how much your team hit it.
- **Shields**: each student has 3. A wrong answer uses one. With none left, a wrong quiz answer costs up to 25 points.
- **XP and levels**: kept on the student's phone between lectures.
- **Start round now / Edit / End round**: the lecturer can force a round from the last 3 minutes, edit the planned question with its options and answer, or close a round early.
- **League**: your 4 teams add today's points to a weekly baseline. The three rival teams are sample data.
- **End lecture** (button, or automatic when the scripted demo finishes): report with accuracy, participation, weak concepts with the AI's re-explain tips, winners, boss result. With an AI key, the AI writes the summary paragraph.
- **Sound**: synthesized, no files. There is a sound button on both screens. Browsers need one click first, so press any button before recording.
- **Fixes**: a closed phone tab no longer makes the round wait for the full timer. Demo bots answer with exact accuracy so round 3 always triggers the rematch suggestion.

## Recording checklist
1. `npm start`, open `http://localhost:3000/lecturer` (projector view). Use Chrome or Edge.
2. Join with 1-2 real phones (same WiFi). Click **+ Demo players** once.
3. Click **Simulate lecture**. Keep the lecturer on the **Live** tab.
4. After round 3, click **Open vote**. Vote for **LR schedule** on the phones and watch the counts on the World Map. Click **Launch winning rematch** to play the question on the projector and reveal whether the class reclaimed the tile.
5. Let it finish: the report opens by itself and the Golem falls.
6. Show **Boss** and **League** tabs for a few seconds.
7. For a "real AI" take: put `GEMINI_API_KEY` in `.env`, restart, check that the top bar says **AI: live**, click **Start mic**, speak 2-3 sentences, and let the agent create the round.

To record another take, click **Reset**, then **Simulate lecture** again.

## Suggested 90-second storyline
QR join, agent listening, AI plans a round, phones answer, results + team race, red tile, rematch, tile heals, Golem falls, report.
