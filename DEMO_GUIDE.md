# ClassQuest demo guide

## ClassQuest branding
The demo ships with the bilingual logo, four team crests, Silver and Gold league badges, map artwork, and the Midterm Golem in `public/img/`.

To swap the logo or team crests, replace these files and restart the server:

| File | Replaces |
|---|---|
| `logo.png` | the "ClassQuest" text logo (lecturer + student screens) |
| `team-sphinx.png`, `team-falcon.png`, `team-oryx.png`, `team-cedar.png` | the team emojis everywhere |

png, webp, jpg or svg all work for team icons. Square images with a transparent background look best.

## What is live now
- **World map**: tiles light up from real answers. Under 45% = under attack (alarm + toast), 45-64% = fading, 65%+ = held. A good rematch heals a tile.
- **Team rescue vote**: between rounds, the lecturer can open a 10-second vote when at least two played concepts are below 65% mastery. The projector opens the World Map and shows the two candidates as banners with live vote counts. Each student gets one vote. A tie favors lower mastery, then map order. The rematch plays on the map and the tile raises a flag if it reaches 65% mastery.
- **Boss (Midterm Golem)**: every correct answer damages it. HP is sized to the class when round 1 starts. A bad round costs the class a heart, a great round heals one. The phones show how much your team hit it.
- **League**: your 4 teams add today's points to a weekly baseline. The three rival teams are sample data.
- **End lecture** (button, or automatic when the scripted demo finishes): report with accuracy, participation, weak concepts with the AI's re-explain tips, winners, boss result. With an API key, Claude writes the summary paragraph.
- **Sound**: synthesized, no files. 🔊 button on both screens. Browsers need one click first, so press any button before recording.
- **Fixes**: a closed phone tab no longer makes the round wait for the full timer. Demo bots answer with exact accuracy so round 3 always triggers the rematch suggestion.

## Recording checklist
1. `npm start`, open `http://localhost:3000` (projector view). Use Chrome.
2. Join with 1-2 real phones (same WiFi). Click **+ Demo players** once.
3. Click **▶ Simulate lecture**. Keep the lecturer on the **Live** tab.
4. After round 3, click **Open vote**. Vote for **LR schedule** on the phones and watch the counts on the World Map. Click **Launch winning rematch** to play the question on the projector and reveal whether the class reclaimed the tile.
5. Let it finish: the report opens by itself and the Golem falls.
6. Show **Boss** and **League** tabs for a few seconds.
7. For a "real AI" take: put `ANTHROPIC_API_KEY` in `.env`, click **Start mic**, speak 2-3 sentences, and let the agent create the round.

## Suggested 90-second storyline
QR join, agent listening, AI plans a round, phones answer, results + team race, red tile, rematch, tile heals, Golem falls, report.
