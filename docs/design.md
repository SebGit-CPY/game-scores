# Game Scores: design

A score keeper for family card and board games, used by one person on an iPad. Five Crowns first; Joker Rummy, Yahtzee, cribbage and Mexican Train follow one at a time.

**Goals:** no mental arithmetic, big buttons, works offline, nothing lost if the app closes.
**Not doing:** syncing between devices, timers, dice.

**Approaches:** an installable web app (chosen: free, same as the meal tracker). An App Store app needs a paid account. A spreadsheet is fiddly to tap. Adding it to the meal tracker mixes two unrelated things.

**Five Crowns (printed rules):** 11 rounds. Round 1 deals 3 cards and 3s are wild, up to round 11 with 13 cards and Kings wild. Left in hand: joker 50, the round's wild card 20, others face value (J 11, Q 12, K 13). Lowest total wins.

**Joker Rummy (as the family plays):** each player holds an orange card to complete, and keeps the same one on the next deal if they did not. A completed orange card is a point, and so is every sun card drawn. The first to reach a number chosen at the start wins (the printed rules say 5). If several are given that number, they all win.

**Yahtzee (printed rules):** a full score card per player, one column each. Tap a box, then tap one of the scores that box can hold. The app adds the 35 bonus at 63 and 100 for each extra Yahtzee. It does not check the dice or enforce which box an extra Yahtzee goes in. Highest total wins.

**Cribbage:** chosen at the start. With a real board, the app only records who played and the one player who won. With the iPad as the board, each player has a track of 121 holes with a front and a back peg, one-tap scores, Undo, and skunk lines after 60 and 90. Skunks are shown with the result but every game counts as 1 win. The app does not count hands.

**Mexican Train (usual printed rules):** the biggest domino (9, 12 or 15) is chosen at the start and sets the number of rounds. Dots left in hand count, and the double blank is 50. Dominoes are tapped in by their two ends, or the total is typed. Lowest total wins.

**Farkle (usual printed rules):** the list of turns is what is saved, and tapping one fixes it. Each turn is added up by tapping the scoring dice, or the total is typed. Three 1s are 300 or 1,000, chosen at the start. The app works out who is next from who has waited longest. When someone reaches 10,000, everyone else gets one last turn, then the highest total wins. The 500 needed to get on the board is in the rules but not enforced.

**Phase 10 (usual printed rules):** each round saves the cards left and whether the phase was finished. A new round is added until someone finishes Phase 10. Most phases wins, then the lowest total.

**Extras:** players are kept in the order they were ticked, which decides whose deal it is (Five Crowns, Phase 10). For cribbage in teams of two, the first player's partner is picked when the game starts, and both partners get the win. Play again repeats the players and settings. Stats adds up every game. After 5 finished games without a backup, the Scores page says so. The screen stays on during a game where the iPad allows it, until 10 minutes pass without a touch.

**Decisions**
- Tap a card once for each copy held. Never more cards than were dealt, 10 of a rank or 6 jokers (two decks).
- A typed total can be used instead. "Went out" scores 0.
- Each score saves as soon as it is entered. A game is finished when every box is filled, and can still be corrected.
- Everyone tied for lowest gets a win. Only finished games count on the main board.
- Any game can be ended early: the best score then wins and it counts. Five Crowns only between rounds.
- The Rules page has the rules of each game in our own words, plus house rules typed in by the family. Those stay on the device.
- A player who has games can be renamed but not removed.
- Data lives in localStorage on the device, with backup and restore through a file.

**Plan**
1. Scoring rules, storage and screens (`app.js`, `index.html`), proven by `test.js` driving the real app.
2. Offline and Home Screen install (`sw.js`, manifest, icons), also in `test.js`.
3. Publish on GitHub Pages and try it on the iPad.
