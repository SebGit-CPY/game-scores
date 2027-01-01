const VERSION = 21; // same number as in sw.js
const KEY = 'game-scores';

// ---------- Five Crowns rules ----------
// Rounds and cards both count from 0, so card number `round` is that round's wild card.
const CARDS = ['3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'Joker'];
const ROUNDS = 11, JOKER = 11;
const dealt = round => round + 3;
const worth = (card, round) => card === JOKER ? 50 : card === round ? 20 : card + 3;
const copies = card => card === JOKER ? 6 : 10; // in the two decks
const handPoints = (cards, round) => cards.reduce((t, n, card) => t + n * worth(card, round), 0);
const points = (entry, round) => entry.typed ?? handPoints(entry.cards, round);
const wilds = round => CARDS[round] + 's are wild';

const total = (g, p) => g.scores.reduce((t, row, r) => t + (row[p] ? GAMES[g.game].entry(row[p], r) : 0), 0);
const currentRound = g => g.scores.findIndex(row => row.includes(null)); // -1 when the game is finished

const MAX_GOAL = 15, goalOf = g => g.goal ?? 7; // games started in version 5 had no choice and went to 7

// ---------- Mexican Train rules ----------
// Round 0 starts with the biggest double, and the last round with the double blank.
const SETS = [9, 12, 15], biggest = g => g.scores.length - 1, doubleName = n => n ? `Double ${n}` : 'Double blank';
const tilePoints = ([a, b]) => a + b || 50; // only the double blank adds up to 0
const trainPoints = entry => entry.typed ?? entry.tiles.reduce((t, tile) => t + tilePoints(tile), 0);
const isTrainEntry = big => x => x === null || (x && (whole(x.typed) || (x.typed == null && Array.isArray(x.tiles) && x.tiles.every(t => Array.isArray(t) && t.length === 2 && t.every(n => whole(n) && n <= big)))));

// ---------- Phase 10 rules ----------
const PHASES = ['2 sets of 3', '1 set of 3 and 1 run of 4', '1 set of 4 and 1 run of 4', '1 run of 7', '1 run of 8', '1 run of 9', '2 sets of 4', '7 cards of one color', '1 set of 5 and 1 set of 2', '1 set of 5 and 1 set of 3'];
const PHASE_CARDS = [{ name: '1 to 9', worth: 5, copies: 72 }, { name: '10 to 12', worth: 10, copies: 24 }, { name: 'Skip', worth: 15, copies: 4 }, { name: 'Wild', worth: 25, copies: 8 }];
const phasePoints = x => x.typed ?? x.cards.reduce((t, n, card) => t + n * PHASE_CARDS[card].worth, 0);
// Phases finished before the given round, or in the whole game. Stops at the last phase, so there is always a name to show.
const phasesDone = (g, p, round) => Math.min(round == null ? PHASES.length : PHASES.length - 1, g.scores.slice(0, round).filter(row => row[p]?.phase).length);
const phaseWon = g => g.players.some((_, p) => phasesDone(g, p) === PHASES.length);
// Nobody knows how many rounds there will be, so an empty one is added each time until someone finishes Phase 10.
function growRounds(g) {
  while (g.scores.length > 1 && g.scores.at(-1).every(x => x === null)) g.scores.pop();
  if (!g.scores.at(-1).includes(null) && !phaseWon(g)) g.scores.push(g.players.map(() => null));
}

// ---------- Farkle rules ----------
// moves lists every turn as [player, points]. A Farkle is a turn with 0.
const FARKLE_GOAL = 10000;
const FARKLE_DICE = [['Single 1', 100], ['Single 5', 50], ['Three 1s', 300], ['Three 2s', 200], ['Three 3s', 300], ['Three 4s', 400], ['Three 5s', 500], ['Three 6s', 600],
  ['4 of a kind', 1000], ['5 of a kind', 2000], ['6 of a kind', 3000], ['1 to 6', 1500], ['3 pairs', 1500], ['4 of a kind + a pair', 1500], ['Two triplets', 2500]];
const THREE_ONES = 2, ONES = [300, 1000], onesOf = g => g.ones ?? 300; // games started in version 15 had no choice
const diceWorth = (g, d) => d === THREE_ONES ? onesOf(g) : FARKLE_DICE[d][1];
const farkleTotal = (g, p) => g.moves.reduce((t, [who, n]) => t + (who === p ? n : 0), 0);
// The turn that first reached the goal, or -1.
function goalTurn(g) {
  const sums = g.players.map(() => 0);
  return g.moves.findIndex(([p, n]) => (sums[p] += n) >= FARKLE_GOAL);
}
// Once someone reaches the goal, everyone else gets one more turn.
const hadLastTurn = (g, p) => { const at = goalTurn(g); return at >= 0 && g.moves.slice(at).some(m => m[0] === p); };
// Whoever has waited longest. Null until the order round the table is known.
function nextUp(g) {
  const waited = g.players.map((_, p) => ({ p, at: g.moves.findLastIndex(m => m[0] === p) })).filter(x => !hadLastTurn(g, x.p)).sort((a, b) => a.at - b.at);
  return waited.length && waited[1]?.at !== -1 ? waited[0].p : null;
}

// ---------- Yahtzee rules ----------
// The 13 boxes in card order. choices: every score the box can hold. same: how many dice must match, for boxes that add up all five.
const upTo = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const DICE = upTo(5, 30); // five dice added up
const BOXES = [
  ...['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes'].map((name, i) => ({ name, hint: `Add up only the ${i + 1}s.`, choices: upTo(0, 5).map(n => n * (i + 1)), face: i + 1 })),
  { name: '3 of a kind', hint: 'At least 3 dice the same.', same: 3, choices: [0, ...DICE] },
  { name: '4 of a kind', hint: 'At least 4 dice the same.', same: 4, choices: [0, ...DICE] },
  { name: 'Full house', hint: '3 of one number and 2 of another.', choices: [0, 25] },
  { name: 'Small straight', hint: '4 numbers in a row.', choices: [0, 30] },
  { name: 'Large straight', hint: '5 numbers in a row.', choices: [0, 40] },
  { name: 'Yahtzee', hint: 'All 5 dice the same.', choices: [0, 50] },
  { name: 'Chance', hint: 'Anything goes.', same: 1, choices: DICE },
];
const UPPER = 6, YAHTZEE = 11, EXTRAS = upTo(0, 12);
const sumOf = list => list.reduce((a, b) => a + b, 0); // an empty box is null, which adds nothing
const upperSum = (g, p) => sumOf(g.boxes[p].slice(0, UPPER));
const upperBonus = (g, p) => upperSum(g, p) >= 63 ? 35 : 0;
const extraPoints = (g, p) => g.boxes[p][YAHTZEE] === 50 ? g.extra[p] * 100 : 0; // extras only count after a real Yahtzee
const yahtzeeTotal = (g, p) => sumOf(g.boxes[p]) + upperBonus(g, p) + extraPoints(g, p);
const filled = (g, p) => g.boxes[p].filter(x => x !== null).length;
const turnsDone = g => Math.min(...g.players.map((_, p) => filled(g, p)));

// ---------- cribbage board ----------
// moves lists every peg as [player, points], so Undo only has to drop the last one.
const CRIB_GOAL = 121, PEG = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12], PEG_MORE = [11, 13, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 28, 29]; // no hand can score 19, 25, 26 or 27
// In teams of two, players 0 and 2 play against 1 and 3. Pegs and winner then count teams, not players.
const sideOf = (g, p) => g.teams ? p % 2 : p;
const sideNames = g => g.teams ? [0, 1].map(t => list([t, t + 2].map(p => nameOf(g.players[p])))) : g.players.map(nameOf);
const sideCount = g => g.teams ? 2 : g.players.length;
function pegs(g) {
  const front = Array(sideCount(g)).fill(0), back = [...front];
  for (const [p, n] of g.moves) { back[p] = front[p]; front[p] = Math.min(CRIB_GOAL, front[p] + n); }
  return { front, back };
}

// Who had not passed the skunk lines (60 and 90) when someone reached 121. Needs the iPad as the board.
function skunkText(g) {
  const at = g.moves ? pegs(g).front : [];
  if (!at.includes(CRIB_GOAL)) return '';
  const who = (from, to) => g.players.filter((_, p) => at[sideOf(g, p)] >= from && at[sideOf(g, p)] <= to).map(nameOf);
  return [[who(0, 60), 'double skunked'], [who(61, 90), 'skunked']].filter(([names]) => names.length).map(([names, word]) => `${list(names)} ${names.length > 1 ? 'were' : 'was'} ${word}.`).join(' ');
}

// ---------- every game ----------
const whole = n => Number.isInteger(n) && n >= 0;
const isEntry = tiles => x => x === null || (x && (whole(x.typed) || (x.typed == null && Array.isArray(x.cards) && x.cards.length === tiles && x.cards.every(whole))));
const RULES = {
  'five-crowns': {
    'Goal': ['Have the lowest total after 11 rounds.'],
    'Playing a round': [
      'Deal 3 cards each in round 1, then one more card every round, up to 13.',
      'Jokers are always wild. So is the card that matches the number dealt: 3s in round 1, 4s in round 2, up to Kings in round 11.',
      'On your turn, take the top card of the deck or the discard pile, then discard one card.',
      'Make books (3 or more of the same card) and runs (3 or more in a row in one suit). A wild can stand in for any card.',
      'Go out when every card in your hand is in a book or a run, with one left to discard. Everyone else then gets one more turn.',
    ],
    'Scoring': [
      'Put down the books and runs you have. The cards left over count against you.',
      'Jokers are 50, that round\'s wild card is 20, Jack 11, Queen 12, King 13, and the other cards are their number.',
    ],
  },
  'yahtzee': {
    'Goal': ['Have the highest total after everyone has filled all 13 boxes.'],
    'Your turn': [
      'Roll all 5 dice. You can then roll any of them again, up to 2 more times.',
      'After your last roll, fill in exactly one empty box. If nothing fits, you have to put a 0 somewhere.',
      'Each box is used once per game.',
    ],
    'Upper section': [
      'Ones to Sixes: add up only the dice with that number.',
      'If your upper section adds up to 63 or more, you get a 35 point bonus. The app adds it for you.',
    ],
    'Lower section': [
      '3 of a kind and 4 of a kind: add up all 5 dice.',
      'Full house (3 of one number and 2 of another): 25.',
      'Small straight (4 in a row): 30. Large straight (5 in a row): 40.',
      'Yahtzee (all 5 the same): 50.',
      'Chance: add up all 5 dice, whatever they are.',
    ],
    'Extra Yahtzees': [
      'If your Yahtzee box has 50 and you roll another one, you get 100 extra points. Add it in the Extra Yahtzees row. If you put a 0 in the Yahtzee box, there is no extra 100.',
      'You still fill in a box for that roll. Use the upper box for that number if it is empty.',
      'If it is already used, fill any empty lower box. Full house, small straight and large straight then score their full points.',
      'If the lower section is full too, put a 0 in an empty upper box.',
    ],
  },
  'cribbage': {
    'Goal': ['Be the first to 121 points on the cribbage board. The game stops as soon as someone gets there.'],
    'The deal': [
      'Cut the cards to pick the first dealer. The lowest card deals, and the deal passes to the left each hand.',
      '2 players: deal 6 cards each, and everyone puts 2 in the crib. 3 players: deal 5 each and 1 to the crib, and everyone puts in 1. 4 players: deal 5 each, and everyone puts in 1.',
      'The crib is an extra hand that belongs to the dealer.',
      'Cut the deck and turn one card face up. This is the starter. If it is a Jack, the dealer gets 2.',
    ],
    'Playing the cards': [
      'Starting to the left of the dealer, take turns putting down a card and saying the running total. Aces are 1, and face cards are 10.',
      'The total cannot go over 31. If you cannot play, say "go". Whoever plays the last card before that gets 1.',
      'After 31 or a go, start again from 0 until all the cards are played. The very last card gets 1.',
      'Reaching exactly 15 gets 2. Reaching exactly 31 gets 2.',
      'A pair gets 2, three of a kind 6, and four of a kind 12.',
      'A run of 3 or more in a row gets 1 for each card. The cards can be played in any order.',
    ],
    'Counting the hands': [
      'The player to the left of the dealer counts first, the dealer counts last, and then the dealer counts the crib. The starter counts as part of every hand.',
      'Each group of cards that adds up to 15 gets 2. Each pair gets 2.',
      'Each run of 3 or more gets 1 for each card.',
      '4 cards in your hand of the same suit get 4, or 5 if the starter matches too. In the crib, all 5 have to match.',
      'A Jack in your hand with the same suit as the starter gets 1.',
    ],
    'Skunks': [
      'If you have 90 or less when someone reaches 121, you are skunked.',
      'If you have 60 or less, you are double skunked.',
      'Some families count a skunk as 2 wins and a double skunk as more. This app counts every game as 1 win.',
    ],
  },
  'mexican-train': {
    'Goal': ['Have the lowest total after the last round.'],
    'Setting up': [
      'Shuffle the dominoes face down. Everyone draws the same number. The number depends on your set and how many are playing, so check its rule sheet. With a double 12 set and up to 4 players, it is often 15 each.',
      'The rest stay face down as the boneyard.',
      'Put the starting double in the middle. Round 1 uses the biggest double in the set, and each round goes down by one, ending with the double blank. A double 12 set has 13 rounds.',
    ],
    'Your turn': [
      'Play one domino. The end you play must match the number it touches.',
      'You can play on your own train, on the Mexican Train, or on any player\'s train that has a marker on it. Every train starts from the double in the middle.',
      'The Mexican Train belongs to everyone. Anyone can start it on their turn with a domino that matches the starting double.',
      'If you cannot play, draw one from the boneyard. If it fits, play it right away. If not, put a marker on your train and your turn is over.',
      'A marker means anyone can play on your train. Take it off when you play on your own train again.',
    ],
    'Doubles': [
      'When you play a double, play another domino right away. It can go on the double or anywhere else you are allowed to play.',
      'If you cannot, draw one. If that does not fit either, put a marker on your train.',
      'A double with nothing played on it has to be covered before anyone can play anywhere else. Each player in turn must cover it, or draw and try, or put a marker on their own train.',
    ],
    'Ending a round and scoring': [
      'The round ends when someone plays their last domino, or when nobody can play and the boneyard is empty.',
      'Everyone adds up the dots on the dominoes they have left. Going out scores 0.',
      'The double blank counts as 50.',
    ],
  },
  'farkle': {
    'Goal': ['Be the player with the most points after someone reaches 10,000.'],
    'Your turn': [
      'Roll all 6 dice. After each roll, set aside at least one die that scores.',
      'Then stop and keep your points, or roll the dice you have left to try for more.',
      'If a roll has nothing that scores, that is a Farkle. You lose the points from this turn and your turn is over.',
      'If all 6 dice score, you can pick them all up and keep rolling, adding to the same turn.',
      'Dice only count together if they came from the same roll.',
      'To get on the board, your first score has to be at least 500 in one turn.',
    ],
    'What scores': [
      'Each 1 is 100. Each 5 is 50.',
      'Three 1s are 300 or 1,000, depending on your set. You choose when you start a game. Three 2s are 200, three 3s 300, three 4s 400, three 5s 500 and three 6s 600.',
      'Four of a kind is 1,000, five of a kind 2,000 and six of a kind 3,000.',
      '1 to 6 in a row is 1,500. Three pairs are 1,500. Four of a kind with a pair is 1,500. Two sets of three are 2,500.',
    ],
    'Ending the game': ['When someone reaches 10,000, everyone else gets one last turn to beat them. The highest total wins.'],
  },
  'phase-10': {
    'Goal': ['Be the first to finish all 10 phases. If two players finish Phase 10 in the same round, the lower score wins.'],
    'The 10 phases': PHASES.map((text, i) => `Phase ${i + 1}: ${text}.`),
    'Words to know': [
      'A set is cards with the same number. A run is cards in number order. Colors only matter in Phase 8.',
      'A Wild can stand for any number or color. A Skip makes another player miss a turn and cannot be part of a phase.',
    ],
    'Your turn': [
      'Everyone gets 10 cards. Draw one from the deck or the discard pile, and end your turn by discarding one.',
      'When you have your whole phase, put it down in front of you. You can only put down one phase in a round.',
      'After that, you can add your other cards to any phase on the table, yours or someone else\'s.',
      'The round ends when someone gets rid of all their cards.',
    ],
    'Scoring': [
      'Count the cards left in your hand: 1 to 9 are 5 points each, 10 to 12 are 10, a Skip is 15 and a Wild is 25. Going out scores 0.',
      'If you put your phase down, you go on to the next one. If not, you try the same phase again.',
    ],
  },
  'joker-rummy': {
    'Goal': ['Be the first to complete 5 orange cards (the rule card calls them program cards). In this app you can pick a different number when you start a game.'],
    'Setting up': [
      'To pick the first dealer, shuffle the 108 playing cards and deal them face up, one at a time. The first person to get a spade deals.',
      'The dealer shuffles the orange cards and gives one to each player. Keep yours secret until you complete it.',
      'The dealer gathers the playing cards, shuffles again, and deals 13 to each player. Keep your hand hidden.',
      'Put the rest face down in the middle as the deck. Turn the top card face up beside it to start the discard pile.',
      'Play goes clockwise.',
    ],
    'Your turn': [
      'The player to the left of the dealer starts each round.',
      'First, take a card: either the top of the deck or the top of the discard pile.',
      'If you now hold everything your orange card asks for, you can complete it.',
      'End your turn by discarding one card, unless you have already finished the round by playing your last one.',
    ],
    'Completing your orange card': [
      'Show your orange card and lay down the cards that complete it.',
      'Some orange cards ask for more than one thing. You need all of it before you can show the card.',
      'Leave the finished card face up in front of you for the rest of the game, so everyone can see how many you have.',
    ],
    'Playing the rest of your hand': [
      'Once your orange card is done, you can lay down groups of 3 or more of a kind.',
      'You can also add cards to any set on the table, yours or someone else\'s.',
      'You cannot start a new straight.',
      'You still end your turn with a discard.',
    ],
    'End of a round': [
      'The round ends when someone plays their last card, either as a discard or onto a set on the table.',
      'It also ends when everyone has completed their orange card.',
    ],
    'Next round and winning': [
      'The deal passes to the next player clockwise.',
      'Only players who completed their orange card get a new one. Everyone else keeps trying the same card.',
      'All the playing cards go back to the dealer, who shuffles and deals 13 new ones to each player.',
      'The first to complete the 5th orange card wins right away, even with cards still in hand.',
      'If you fail to complete the same orange card for three rounds, you may swap it for a new one.',
    ],
    'Reading an orange card': [
      'Straight (arrow going diagonally): cards in a row, all the same suit. You choose where it starts, but use the number of cards shown.',
      '3 or more of a kind (arrow going straight up and down): cards of the same value. You choose the value, but use the number of cards shown.',
      'A number or letter on one of the cards: you must use that value.',
      'Suits at the bottom: use only those suits. You do not have to use all of them.',
      '2x or 3x at the top: you need that many of the combination.',
      'A crossed-out joker at the bottom: no jokers or 2s allowed.',
    ],
    'Wild cards and Aces': [
      'There are 12 wild cards: 4 jokers and all eight 2s. They can stand in for any card. A 2 is always wild, never a plain 2.',
      'Once a wild is played as a certain card, it stays that card for the rest of the round.',
      'In a straight, an Ace can be the lowest card or the highest, after the King. Once played, it stays that way for the round.',
    ],
    'Sun cards': [
      'There are two, and each one counts as a completed orange card for free.',
      'If you are dealt one, put it with your completed cards and ask the dealer for another orange card.',
      'If the sun is your 5th, you win right away.',
    ],
    'Not allowed': [
      'A set made only of wild cards. It needs at least one regular card.',
      'Adding to other players\' sets before you have completed your own orange card.',
      'Splitting up a set on the table to make new ones.',
      'Taking from the discard pile when you have only one card left. You must take from the deck.',
    ],
  },
};
// deals: shows whose deal it is. record: which score is the best one ever, for Stats. rank: decides the winner when that is not simply the score. grow: tidies the rounds after a change. start: what a new game holds. option: a question asked when it starts, and how to read the answer from last time. best: which score wins. valid: checks a game from a backup.
const GAMES = {
  'five-crowns': {
    name: 'Five Crowns', max: 7, deals: true, record: Math.min, best: Math.min, score: total, page: roundsPage,
    entry: points, scoreRound: scoreHand, column: 'Wild', row: (g, r) => CARDS[r] + 's', hint: (g, r) => `Deal ${dealt(r)} cards. ${wilds(r)}.`,
    start: players => ({ scores: Array.from({ length: ROUNDS }, () => players.map(() => null)) }),
    done: g => currentRound(g) < 0, status: g => `Round ${currentRound(g) + 1} of ${ROUNDS}`,
    valid: g => Array.isArray(g.scores) && g.scores.length === ROUNDS && g.scores.every(row => Array.isArray(row) && row.length === g.players.length && row.every(isEntry(CARDS.length))),
  },
  'joker-rummy': {
    name: 'Jok-R-ummy', max: 8,
    option: { label: 'Completed sets needed to win', choices: upTo(1, MAX_GOAL).map(n => [n, String(n)]), first: 5, of: g => g.goal }, best: Math.max, score: (g, p) => g.points[p], page: jokerPage,
    start: (players, goal) => ({ points: players.map(() => 0), goal: Number(goal) }),
    done: g => g.points.includes(goalOf(g)), status: g => `First to ${goalOf(g)}`,
    valid: g => Array.isArray(g.points) && g.points.length === g.players.length && whole(goalOf(g)) && goalOf(g) > 0 && goalOf(g) <= MAX_GOAL && g.points.every(n => whole(n) && n <= goalOf(g)),
  },
  'yahtzee': {
    name: 'Yahtzee', max: 8, record: Math.max, best: Math.max, score: yahtzeeTotal, page: yahtzeePage,
    start: players => ({ boxes: players.map(() => BOXES.map(() => null)), extra: players.map(() => 0) }),
    done: g => turnsDone(g) === BOXES.length, status: g => `Turn ${turnsDone(g) + 1} of ${BOXES.length}`,
    valid: g => Array.isArray(g.boxes) && g.boxes.length === g.players.length && g.boxes.every(b => Array.isArray(b) && b.length === BOXES.length && b.every((x, i) => x === null || BOXES[i].choices.includes(x)))
      && Array.isArray(g.extra) && g.extra.length === g.players.length && g.extra.every(n => EXTRAS.includes(n)),
  },
  // With a real board the app only keeps who won. With the iPad as the board, moves holds the pegging.
  'cribbage': {
    name: 'Cribbage', max: 4, best: Math.max, score: (g, p) => g.moves ? pegs(g).front[sideOf(g, p)] : sideOf(g, p) === g.winner ? 1 : 0,
    page: g => g.moves ? pegPage(g) : cribbagePage(g), noPoints: g => !g.moves,
    option: { label: 'Where will you keep score?', choices: [['own', 'On our own cribbage board'], ['ipad', 'On this iPad'], ['own-teams', 'On our own board, in teams of two'], ['ipad-teams', 'On this iPad, in teams of two']], first: 'own', of: g => (g.moves ? 'ipad' : 'own') + (g.teams ? '-teams' : '') },
    start(players, where) {
      const teams = where.endsWith('-teams');
      if (teams && players.length !== 4) throw new Error('Teams of two need 4 players.');
      return { winner: null, ...(where.startsWith('ipad') && { moves: [] }), ...(teams && { teams }) };
    },
    done: g => g.moves ? pegs(g).front.includes(CRIB_GOAL) : g.winner !== null, status: g => g.moves ? `First to ${CRIB_GOAL}` : 'Waiting for a winner',
    valid: g => (g.teams == null || (g.teams === true && g.players.length === 4)) && (g.moves == null ? g.winner === null || (whole(g.winner) && g.winner < sideCount(g))
      : g.winner === null && Array.isArray(g.moves) && g.moves.every(m => Array.isArray(m) && m.length === 2 && whole(m[0]) && m[0] < sideCount(g) && (PEG.includes(m[1]) || PEG_MORE.includes(m[1])))),
  },
  'mexican-train': {
    name: 'Mexican Train', max: 8, record: Math.min, best: Math.min, score: total, page: roundsPage,
    entry: trainPoints, scoreRound: scoreTrain, column: 'Start', row: (g, r) => doubleName(biggest(g) - r), hint: (g, r) => `Start with the ${doubleName(biggest(g) - r).toLowerCase()}.`,
    option: { label: 'Biggest domino in your set', choices: SETS.map(n => [n, `Double ${n} (${n + 1} rounds)`]), first: 12, of: biggest },
    start: (players, big) => ({ scores: Array.from({ length: Number(big) + 1 }, () => players.map(() => null)) }),
    done: g => currentRound(g) < 0, status: g => `Round ${currentRound(g) + 1} of ${g.scores.length}`,
    valid: g => Array.isArray(g.scores) && SETS.includes(biggest(g)) && g.scores.every(row => Array.isArray(row) && row.length === g.players.length && row.every(isTrainEntry(biggest(g)))),
  },
  'farkle': {
    name: 'Farkle', max: 8, record: Math.max, best: Math.max, score: farkleTotal, page: farklePage,
    option: { label: 'Three 1s are worth', choices: ONES.map(n => [n, n.toLocaleString()]), first: 300, of: onesOf },
    start: (players, ones) => ({ moves: [], ones: Number(ones) }),
    done: g => g.players.every((_, p) => hadLastTurn(g, p)), status: () => `First to ${FARKLE_GOAL.toLocaleString()}`,
    valid: g => ONES.includes(onesOf(g)) && Array.isArray(g.moves) && g.moves.every(m => Array.isArray(m) && m.length === 2 && whole(m[0]) && m[0] < g.players.length && whole(m[1]) && m[1] % 50 === 0),
  },
  'phase-10': {
    name: 'Phase 10', max: 6, deals: true, record: Math.min, best: Math.max, rank: (g, p) => phasesDone(g, p) * 1e6 - total(g, p), score: total, page: roundsPage,
    entry: phasePoints, scoreRound: scorePhase, column: 'Round', row: (g, r) => String(r + 1), grow: growRounds,
    hint: g => g.players.map((id, p) => { const at = phasesDone(g, p); return h('div', {}, h('b', {}, `${nameOf(id)}: Phase ${at + 1}. `), PHASES[at]); }),
    foot: ['Phases done', phasesDone], tip: 'Most phases finished wins, then the lowest total. ✓ means the phase was finished in that round. Tap a score to fix it.',
    start: players => ({ scores: [players.map(() => null)] }),
    done: g => currentRound(g) < 0, status: g => `Round ${currentRound(g) + 1}`,
    valid: g => Array.isArray(g.scores) && g.scores.length > 0 && g.scores.every(row => Array.isArray(row) && row.length === g.players.length && row.every(x => isEntry(PHASE_CARDS.length)(x) && (x === null || typeof x.phase === 'boolean')))
      && (currentRound(g) >= 0 || phaseWon(g)),
  },
};
const isDone = g => !!g.ended || GAMES[g.game].done(g);
// Player numbers with the best score, so a tie gives more than one.
function leaders(g) {
  const { score, best, rank = score } = GAMES[g.game], scores = g.players.map((_, p) => rank(g, p)), top = best(...scores);
  return scores.flatMap((t, p) => t === top ? [p] : []);
}

// ---------- storage ----------
let S, tab = 'Scores', openGame = null;
const load = () => JSON.parse(localStorage.getItem(KEY)) || { players: [], games: [], notes: {}, backupAt: 0 };
// Reads again first, so a second open window cannot overwrite this one.
function change(edit) {
  const s = load();
  edit(s);
  localStorage.setItem(KEY, JSON.stringify(s));
  S = s; render();
}
const nameOf = id => S.players.find(p => p.id === id).name;
const gameIn = (s, id) => { const g = s.games.find(g => g.id === id); if (!g) throw new Error('That game was deleted.'); return g; };
function addPlayer(name, id) {
  name = name.trim();
  if (!name) throw new Error('Type a name first.');
  if (S.players.some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a player called ${name}.`);
  const player = { id: id || crypto.randomUUID(), name };
  change(s => { const old = s.players.find(p => p.id === id); if (old) old.name = name; else s.players.push(player); });
  return player;
}

// ---------- page building ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el[k] = v; else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
const problem = e => e.name === 'QuotaExceededError' ? 'The iPad is out of space, so that was not saved.' : e.message || 'Something went wrong. That was not saved.';
const btn = (text, onclick, cls, more) => h('button', { type: 'button', class: cls, ...more, onclick: async () => { try { await onclick(); } catch (e) { toast(problem(e)); } } }, text);
let toastTimer;
function toast(text) {
  document.querySelector('#toast').textContent = text;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { document.querySelector('#toast').textContent = ''; }, 6000);
}
// Each action closes the window unless it throws, and then the reason is shown inside.
function popup(title, body, actions, cancel = 'Cancel') {
  const err = h('p', { class: 'err', role: 'alert' });
  const act = ([text, run, cls]) => h('button', { type: 'button', class: cls, onclick: () => { try { run(); box.close(); } catch (e) { err.textContent = problem(e); } } }, text);
  const box = h('dialog', { 'aria-label': title, onclose: () => box.remove() }, h('h2', { tabindex: -1, autofocus: true }, title), body, err, h('div', { class: 'row acts' }, actions.map(act), h('button', { type: 'button', onclick: () => box.close() }, cancel)));
  for (const type of ['click', 'input']) body.addEventListener(type, () => { err.textContent = ''; }); // the reason goes away once they act on it
  document.body.append(box); box.showModal();
}
const nameBox = (value = '') => h('input', { 'aria-label': 'Name', placeholder: 'Name', maxlength: 20, autocomplete: 'off', value });
const showDate = at => new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const winPanel = (g, hint) => h('div', { class: 'panel win row' }, h('div', { class: 'grow' }, h('h2', {}, resultText(g)), g.ended ? `Ended early. ${hint}` : hint),
  btn('Play again', () => { const { option } = GAMES[g.game]; startGame(g.game, g.players, option && (option.of(g) ?? option.first)); }, 'go'));
const resultText = g => GAMES[g.game].noPoints?.(g) ? winText(g) : `${winText(g)} with ${count(GAMES[g.game].score(g, leaders(g)[0]), 'point')}`;
const winText = g => { const w = leaders(g).map(p => nameOf(g.players[p])); return w.length > (g.teams ? 2 : 1) ? `${list(w)} tied` : `${list(w)} won`; };
const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const goTo = (name, game = null) => { tab = name; openGame = game; render(); scrollTo(0, 0); };

// ---------- playing ----------
function startGame(game, players, answer) {
  const id = crypto.randomUUID();
  change(s => s.games.push({ id, game, startedAt: Date.now(), players, ...GAMES[game].start(players, answer) }));
  goTo('Scores', id);
}
function newGame(game) {
  const { name: title, max, option } = GAMES[game], order = [...(S.games.at(-1)?.players || [])], people = h('div'), seats = h('div', { class: 'seats', role: 'status' });
  const tick = (p, on) => people.append(h('label', { class: 'pick' }, h('input', { type: 'checkbox', class: 'tick', value: p.id, checked: on, onchange: e => { if (e.target.checked) order.push(p.id); else order.splice(order.indexOf(p.id), 1); showSeats(); } }), p.name));
  S.players.forEach(p => tick(p, order.includes(p.id)));
  const before = S.games.findLast(g => g.game === game), answer = option && h('select', {}, option.choices.map(([value, text]) => h('option', { value }, text)));
  if (option) answer.value = (before && option.of(before)) ?? option.first; // same as last time
  // The order they were ticked in only matters for the deal. Teams are picked by choosing the first player's partner.
  const teams = () => !!answer?.value.endsWith('-teams');
  let partner = before?.teams && before.players.join() === order.join() ? order[2] : null; // same teams as last time
  const inTeams = () => { const rest = order.slice(1).filter(id => id !== partner); return [order[0], rest[0], partner, rest[1]]; };
  function showSeats() {
    const names = order.map(nameOf);
    if (!order.slice(1).includes(partner)) partner = null;
    if (teams() && order.length !== 4) seats.replaceChildren('Tick the 4 people playing, then pick the teams here.');
    else if (teams()) {
      const [a, b, c, d] = partner ? inTeams().map(nameOf) : [];
      seats.replaceChildren(h('b', {}, `Who is on ${names[0]}'s team?`), h('div', { class: 'row picks' }, order.slice(1).map(id => h('button', { type: 'button', 'aria-pressed': String(id === partner), onclick: () => { partner = id; showSeats(); seats.querySelector('[aria-pressed=true]').focus(); } }, nameOf(id)))),
        partner ? `${a} and ${c} against ${b} and ${d}` : '');
    } else seats.replaceChildren(GAMES[game].deals && names.length > 1 ? `The deal will go ${names.join(', then ')}. Not how you sit? Untick everyone, then tick them in the right order.` : '');
  }
  if (option) answer.onchange = showSeats;
  showSeats();
  const name = nameBox(), err = h('p', { class: 'err', role: 'alert' });
  const add = () => { try { const p = addPlayer(name.value); tick(p, true); order.push(p.id); showSeats(); name.value = err.textContent = ''; } catch (e) { err.textContent = problem(e); } };
  name.onkeydown = e => { if (e.key === 'Enter') add(); };
  popup(`Who is playing ${title}?`, h('div', {}, [people, h('div', { class: 'row' }, h('div', { class: 'grow' }, name), h('button', { type: 'button', onclick: add }, 'Add player')), err, option && h('label', { class: 'goal' }, option.label, answer), seats].filter(Boolean)), [['Start', () => {
    if (name.value.trim()) throw new Error(`Tap Add player to add ${name.value.trim()}, or clear the name.`);
    if (order.length < 2 || order.length > max) throw new Error(`Tick 2 to ${max} players.`);
    if (teams() && order.length === 4 && !partner) throw new Error(`Pick who is on ${nameOf(order[0])}'s team.`);
    startGame(game, teams() && partner ? inTeams() : order, answer?.value);
  }, 'go']]);
}

// Saves one player's round, then goes on to the next player who has no score yet.
function saveRound(id, round, p, entry) {
  change(s => { const x = gameIn(s, id); x.scores[round][p] = entry; GAMES[x.game].grow?.(x); });
  if (!entry) return;
  const g = gameIn(S, id), next = g.scores[round].indexOf(null);
  if (next >= 0) GAMES[g.game].scoreRound(id, round, next); // keep going round the table
}
// The buttons under a round's score window. read gives the entry, or throws to say what is missing.
function roundActions(id, round, p, read, out = { typed: 0 }) {
  const g = gameIn(S, id), old = g.scores[round][p];
  return [['Save', () => saveRound(id, round, p, read()), 'go'],
    ['Went out: 0', () => saveRound(id, round, p, out)],
    !old && p > 0 && [`Back to ${nameOf(g.players[p - 1])}`, () => GAMES[g.game].scoreRound(id, round, p - 1)],
    old && ['Erase score', () => saveRound(id, round, p, null), 'bad']].filter(Boolean);
}
// A typed total, or null when the box is empty.
function readTotal(typed, most) {
  const t = typed.value.trim();
  if (t && !(/^\d+$/.test(t) && Number(t) <= most)) throw new Error(`The total has to be a number from 0 to ${most}.`);
  return t ? { typed: Number(t) } : null;
}
const totalBox = (old, oninput) => h('input', { inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Or type the total', placeholder: 'Or type the total', value: old?.typed ?? '', oninput });

// Each domino is two taps, one for each end.
function scoreTrain(id, round, p) {
  const g = gameIn(S, id), old = g.scores[round][p], big = biggest(g), start = big - round, most = big * (big + 1) * (big + 2) / 2 + 50; // every domino in the set
  const tiles = (old?.tiles || []).map(t => [...t]), end = n => n === 0 ? 'blank' : String(n);
  let first = null;
  const typed = totalBox(old, () => { tiles.length = 0; first = null; show(); });
  const sum = h('p', { class: 'sum', role: 'status' }), mine = h('div', { class: 'tiles' }), err = h('p', { class: 'err', role: 'alert' });
  const clear = h('button', { type: 'button', onclick: () => { tiles.length = 0; first = null; typed.value = err.textContent = ''; show(); } }, 'Clear');
  const tap = n => {
    typed.value = err.textContent = '';
    if (first === null) first = n;
    else {
      const tile = [Math.min(first, n), Math.max(first, n)];
      first = null;
      if (tiles.some(t => t.join() === tile.join())) err.textContent = `${end(tile[0])} and ${end(tile[1])} is already in the list. There is only one of each domino.`;
      else if (tile[0] === start && tile[1] === start) err.textContent = `The ${doubleName(start).toLowerCase()} starts this round, so nobody can have it left.`;
      else tiles.push(tile);
    }
    show();
  };
  const ends = upTo(0, big).map(n => h('button', { type: 'button', 'aria-label': `Domino end: ${end(n)}`, onclick: () => tap(n) }, n ? String(n) : 'blank'));
  function show() {
    ends.forEach((b, n) => b.setAttribute('aria-pressed', String(n === first)));
    mine.replaceChildren(...tiles.map((t, i) => h('button', { type: 'button', class: 'tile', 'aria-label': `Take back ${end(t[0])} and ${end(t[1])}`, onclick: () => { tiles.splice(i, 1); err.textContent = ''; show(); } }, h('span', {}, t[0] ? String(t[0]) : ' '), h('span', {}, t[1] ? String(t[1]) : ' '))),
      ...(first === null ? [] : [h('span', { class: 'tile half' }, h('span', {}, first ? String(first) : ' '), h('span', {}, '?'))]));
    clear.disabled = !tiles.length && first === null && !typed.value;
    sum.textContent = typed.value.trim() ? `Total: ${typed.value.trim()}` : first !== null ? 'Now tap the other end.' : tiles.length ? `${count(tiles.length, 'domino').replace('dominos', 'dominoes')}: ${trainPoints({ tiles })} points` : 'Tap both ends of each domino left.';
  }
  show();
  popup(`${nameOf(g.players[p])}: round ${round + 1}`, h('div', {}, h('div', { class: 'choices many ends' }, ends), h('p', { class: 'soft under' }, 'Dominoes left (tap one to take it back)'), mine, err, h('div', { class: 'row sumrow' }, h('div', { class: 'grow' }, sum), clear), typed),
    roundActions(id, round, p, () => {
      const total = readTotal(typed, most);
      if (total) return total;
      if (first !== null) throw new Error('Tap the other end of the last domino first.');
      if (!tiles.length) throw new Error('Tap the dominoes left, or tap Went out.');
      return { tiles };
    }));
}
// Tiles to tap once for each copy, or a typed total. read gives { cards } or { typed }, or throws to say what is missing.
function pickTiles({ names, worth, copies, limit, most, wild, empty, missing, cls = '' }, old) {
  const cards = old?.cards ? [...old.cards] : names.map(() => 0), held = () => sumOf(cards);
  const typed = totalBox(old, () => { cards.fill(0); show(); });
  const sum = h('p', { class: 'sum', role: 'status' });
  const tap = (card, by) => { cards[card] += by; typed.value = ''; show(); };
  const tiles = names.map((name, card) => {
    const label = h('span'), add = h('button', { type: 'button', class: 'add', onclick: () => tap(card, 1) }, label, h('small', {}, card === wild ? `WILD · ${worth(card)}` : `${worth(card)} points`));
    const less = h('button', { type: 'button', class: 'less', 'aria-label': `Remove one ${name}`, onclick: () => tap(card, -1) }, '−');
    const more = h('button', { type: 'button', class: 'more', 'aria-label': `Add one ${name}`, onclick: () => tap(card, 1) }, '+');
    return { card, name, label, add, less, more, box: h('div', { class: 'card' }, add, h('div', { class: 'pm' }, less, more)) };
  });
  const clear = h('button', { type: 'button', onclick: () => { cards.fill(0); typed.value = ''; show(); } }, 'Clear');
  function show() {
    for (const { card, name, label, add, less, more, box } of tiles) {
      const n = cards[card];
      label.textContent = n ? `${name} ×${n}` : name;
      add.disabled = more.disabled = held() >= limit || n >= copies(card);
      less.disabled = !n;
      box.className = `card${n ? ' has' : ''}${card === wild ? ' wild' : ''}`;
    }
    clear.disabled = !held() && !typed.value;
    const parts = cards.flatMap((n, card) => Array(n).fill(worth(card)));
    sum.textContent = typed.value.trim() ? `Total: ${typed.value.trim()}` : parts.length ? `${parts.length > 1 ? parts.join(' + ') + ' = ' : 'Total: '}${sumOf(parts)}` : empty;
  }
  show();
  return {
    body: [h('div', { class: `cards ${cls}` }, tiles.map(t => t.box)), h('div', { class: 'row sumrow' }, h('div', { class: 'grow' }, sum), clear), typed],
    read() {
      const total = readTotal(typed, most);
      if (!total && !held()) throw new Error(missing);
      return total || { cards };
    },
  };
}
function scoreHand(id, round, p) {
  const g = gameIn(S, id), picker = pickTiles({
    names: CARDS, worth: card => worth(card, round), copies, limit: dealt(round), most: dealt(round) * 50, wild: round,
    empty: 'Tap each card left in the hand.', missing: 'Tap the cards left in the hand, or tap Went out.',
  }, g.scores[round][p]);
  popup(`${nameOf(g.players[p])}: round ${round + 1}`, h('div', {}, h('p', {}, `${wilds(round)}. ${dealt(round)} cards were dealt.`), picker.body), roundActions(id, round, p, picker.read));
}
// Phase 10: the cards left, and whether the phase was put down.
function scorePhase(id, round, p) {
  const g = gameIn(S, id), old = g.scores[round][p], name = nameOf(g.players[p]), at = phasesDone(g, p, round);
  let phase = old?.phase ?? null;
  const picker = pickTiles({
    names: PHASE_CARDS.map(c => c.name), worth: card => PHASE_CARDS[card].worth, copies: card => PHASE_CARDS[card].copies, limit: 10, most: 250,
    empty: 'Tap each card left in the hand.', missing: 'Tap the cards left in the hand, or tap Went out.',
  }, old);
  const answers = [[true, 'Yes'], [false, 'No']].map(([value, text]) => h('button', { type: 'button', 'aria-pressed': String(phase === value), onclick: e => {
    phase = value; answers.forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
  } }, text));
  popup(`${name}: round ${round + 1}`, h('div', {}, h('div', { class: 'row phase', role: 'group', 'aria-label': 'Phase finished?' }, h('div', { class: 'grow' }, h('b', {}, `Did ${name} finish Phase ${at + 1}?`), h('br'), PHASES[at]), answers), picker.body),
    roundActions(id, round, p, () => {
      const entry = picker.read();
      if (phase === null) throw new Error(`Tap Yes or No: did ${name} finish Phase ${at + 1}?`);
      return { ...entry, phase };
    }, { typed: 0, phase: true })); // nobody can go out without finishing their phase
}

const about = g => `${GAMES[g.game].name} · ${list(g.players.map(nameOf))} · ${showDate(g.startedAt)}`;
function deleteGame(g) {
  popup('Delete this game?', h('div', {}, h('p', {}, about(g)), h('p', {}, 'Its scores will be gone for good, and it will not count on the main board.')),
    [['Delete', () => { change(s => { s.games = s.games.filter(x => x.id !== g.id); }); goTo(isDone(g) ? 'History' : 'Scores'); }, 'bad']], 'Keep it');
}
const rulesFor = game => [...Object.entries(RULES[game]).flatMap(([title, lines]) => [h('h3', {}, title), h('ul', { class: 'rules' }, lines.map(r => h('li', {}, r)))]), h('h3', {}, 'Our house rules'), h('p', { class: S.notes?.[game] ? 'notes' : 'soft' }, S.notes?.[game] || 'None yet. Add them on the Rules page.')];
const begun = g => [g.scores, g.boxes].flat(3).some(x => x != null) || !!g.points?.some(Boolean) || !!g.moves?.length || g.winner != null;
function pickFirst(g) {
  popup(`${nameOf(g.players[Math.floor(Math.random() * g.players.length)])} goes first`, h('p', {}, 'Picked at random.'), [['Pick again', () => pickFirst(g)]], 'Close');
}
const rulesButton = g => [!begun(g) && btn('Who goes first?', () => pickFirst(g)), btn('Rules', () => popup(`${GAMES[g.game].name} rules`, h('div', {}, rulesFor(g.game)), [], 'Close'))];
function editNotes(game) {
  const box = h('textarea', { rows: 8, maxlength: 5000, 'aria-label': 'Our house rules' });
  box.value = S.notes?.[game] || '';
  popup(`${GAMES[game].name}: our house rules`, box, [['Save', () => change(s => { (s.notes ||= {})[game] = box.value.trim(); }), 'go']]);
}
// Ends a game before its natural finish, or carries on with one that was ended.
const setEnded = (g, ended) => change(s => { gameIn(s, g.id).ended = ended; });
const endButton = (g, whyNot) => g.ended ? btn('Keep playing', () => setEnded(g, false)) : !isDone(g) && btn('End game early', () => {
  if (whyNot) throw new Error(whyNot);
  popup('End this game now?', h('p', {}, `${resultText(g)}. It will count on the main board.`), [['End game', () => setEnded(g, true), 'go']], 'Keep playing');
});
// A point for each orange card completed and each sun drawn.
function jokerPage(g) {
  const names = g.players.map(nameOf), lead = leaders(g), best = g.points[lead[0]], done = isDone(g), goal = goalOf(g);
  const bump = (p, by) => {
    change(s => { const x = gameIn(s, g.id); x.points[p] = Math.min(goal, Math.max(0, x.points[p] + by)); });
    document.querySelectorAll(by > 0 ? '.more' : '.less')[p].focus(); // the page was redrawn
  };
  return [h('div', { class: 'row top' }, h('h1', { class: 'grow' }, 'Jok-R-ummy'), rulesButton(g), btn('Back', () => goTo(done ? 'History' : 'Scores'))),
    done ? winPanel(g, 'Saved in History. You can still fix the points below.')
      : h('div', { class: 'panel' }, 'Tap + when someone completes their orange card, and for every sun they draw.'),
    h('div', { class: 'players' }, names.map((n, p) => {
      const first = best > 0 && lead.includes(p);
      return h('div', { class: `card${first ? ' wild' : ''}` }, h('h2', {}, n), h('div', { class: 'points', role: 'status', 'aria-label': `${n}: ${count(g.points[p], 'point')}` }, `${g.points[p]}${first ? ' ★' : ''}`),
        h('div', { class: 'pm' }, btn('−', () => bump(p, -1), 'less', { 'aria-label': `One less for ${n}`, disabled: !g.points[p] }), btn('+', () => bump(p, 1), 'more', { 'aria-label': `One more for ${n}`, disabled: g.points[p] >= goal })));
    })),
    h('p', { class: 'soft' }, `First to ${goal} wins.`),
    h('div', { class: 'row' }, endButton(g, !best && 'Nobody has a point yet. You can delete the game instead.'), btn('Delete this game', () => deleteGame(g), 'bad'))];
}
function pegPage(g) {
  const names = sideNames(g), { front, back } = pegs(g), done = isDone(g), lead = leaders(g), last = g.moves.at(-1);
  const peg = (p, n) => {
    change(s => { const x = gameIn(s, g.id); if (!isDone(x)) x.moves.push([p, n]); });
    document.getElementById(`peg-${p}-${n}`)?.focus(); // the page was redrawn
  };
  const hole = (p, at) => h('i', { class: at === front[p] ? 'front' : at === back[p] ? 'back' : at < front[p] && 'past' });
  const track = p => h('div', { class: 'track', 'aria-hidden': 'true' }, upTo(0, 3).flatMap(r => [h('div', { class: 'holes' },
    upTo(0, 5).map(five => h('span', {}, upTo(1, 5).map(i => hole(p, r * 30 + five * 5 + i)))), r < 3 ? h('b', {}, String((r + 1) * 30)) : h('b', { class: 'finish' }, hole(p, CRIB_GOAL))), r === 1 && h('div', { class: 'skunk' }, 'Double skunk'), r === 2 && h('div', { class: 'skunk' }, 'Skunk')]));
  return [h('div', { class: 'row top' }, h('h1', { class: 'grow' }, 'Cribbage'), rulesButton(g), btn('Back', () => goTo(done ? 'History' : 'Scores'))),
    done && winPanel(g, `${skunkText(g)} Saved in History. Wrong tap? Use Undo.`.trim()),
    h('div', { class: 'lanes' }, names.map((n, p) => h('div', { class: `panel lane lane${p}` },
      h('div', { class: 'row lanehead' }, h('h2', { class: 'grow' }, n), last?.[0] === p && h('span', { class: 'soft' }, `+${last[1]}`), h('div', { class: 'pegscore', role: 'status', 'aria-label': `${n}: ${count(front[p], 'point')}` }, `${front[p]}${front[p] && lead.includes(p) ? ' ★' : ''}`)),
      track(p), !done && h('div', { class: 'pegbuttons' }, PEG.map(v => btn(`+${v}`, () => peg(p, v), null, { id: `peg-${p}-${v}`, 'aria-label': `${n} scored ${v}` })),
        btn('More', () => pickScore(`${n} scored`, 'The bigger hands. 29 is the highest there is.', PEG_MORE.map(v => [v]), null, v => peg(p, v)), null, { 'aria-label': `More scores for ${n}` }))))),
    h('div', { class: 'row' }, btn(last ? `Undo ${names[last[0]]} +${last[1]}` : 'Undo', () => change(s => { const x = gameIn(s, g.id); x.moves.pop(); x.ended = false; }), null, { disabled: !last }),
      endButton(g, !last && 'Nobody has a point yet. You can delete the game instead.'), btn('Delete this game', () => deleteGame(g), 'bad'))];
}
function cribbagePage(g) {
  const done = isDone(g);
  return [h('div', { class: 'row top' }, h('h1', { class: 'grow' }, 'Cribbage'), rulesButton(g), btn('Back', () => goTo(done ? 'History' : 'Scores'))),
    done ? winPanel(g, 'Saved in History. Wrong person? Tap someone else, or tap the winner again to clear it.') : h('div', { class: 'panel' }, h('h2', {}, 'Who won?'), 'Keep score on the cribbage board, then tap the winner here.'),
    h('div', { class: 'winners' }, sideNames(g).map((n, p) => btn(`${n}${p === g.winner ? ' ★' : ''}`, () => {
      change(s => { const x = gameIn(s, g.id); x.winner = x.winner === p ? null : p; });
      document.querySelectorAll('.winners button')[p].focus(); // the page was redrawn
    }, null, { 'aria-pressed': String(p === g.winner) }))),
    btn('Delete this game', () => deleteGame(g), 'bad')];
}
// Tap the five dice and the app adds them up.
function diceAdder(same, done) {
  const picked = [], face = n => h('span', { class: 'die', 'aria-hidden': 'true' }, '⚀⚁⚂⚃⚄⚅'[n - 1]);
  const faces = upTo(1, 6).map(n => h('button', { type: 'button', 'aria-label': `Add a ${n}`, onclick: () => { picked.push(n); show(); } }, face(n)));
  const mine = h('div', { class: 'dice' }), text = h('p', { class: 'sum grow', role: 'status' });
  const use = h('button', { type: 'button', class: 'go', onclick: e => done(sumOf(picked), e) });
  function show() {
    const full = picked.length === 5, fits = upTo(1, 6).some(n => picked.filter(x => x === n).length >= same);
    faces.forEach(f => { f.disabled = full; });
    mine.replaceChildren(...upTo(0, 4).map(i => picked[i] ? h('button', { type: 'button', class: 'mine', 'aria-label': `Take back the ${picked[i]}`, onclick: () => { picked.splice(i, 1); show(); } }, face(picked[i])) : h('span', { class: 'slot' })));
    text.textContent = !picked.length ? 'Tap the dice you rolled.' : !full ? `${sumOf(picked)} so far. ${5 - picked.length} more to tap.` : fits ? `${picked.join(' + ')} = ${sumOf(picked)}` : `That is not ${same} of a kind, so it scores 0 here.`;
    use.hidden = !(full && fits);
    use.textContent = `Save ${sumOf(picked)}`;
  }
  show();
  return h('div', {}, h('div', { class: 'dice' }, faces), h('p', { class: 'soft under' }, 'Your dice (tap one to take it back)'), mine, h('div', { class: 'row sumrow' }, text, use), h('h3', {}, 'Or tap the total yourself'));
}
// One tap on a score saves it.
function pickScore(title, hint, options, chosen, save, same) {
  const use = (value, e) => { try { save(value); e.target.closest('dialog').close(); } catch (x) { toast(problem(x)); } };
  const body = h('div', {}, h('p', {}, hint), same && diceAdder(same, use), h('div', { class: same ? 'choices many' : 'choices' }, options.map(([value, note]) =>
    h('button', { type: 'button', 'aria-pressed': String(value === chosen), onclick: e => use(value, e) }, String(value), !same && note && h('small', {}, note)))));
  popup(title, body, chosen == null ? [] : [['Erase score', () => save(null), 'bad']]);
}
function yahtzeePage(g) {
  const names = g.players.map(nameOf), done = isDone(g), turns = turnsDone(g), lead = leaders(g);
  const even = done || (turns > 0 && g.players.every((_, p) => filled(g, p) === turns));
  const next = g.players.findIndex((_, p) => filled(g, p) === turns);
  const row = (label, cells, cls) => h('tr', { class: cls }, h('th', { scope: 'row' }, label), cells);
  const boxRow = i => row(BOXES[i].name, names.map((n, p) => {
    const { name, hint, choices, face, same } = BOXES[i], x = g.boxes[p][i];
    const note = v => face ? count(v / face, 'die').replace('dies', 'dice') : v === 0 ? 'missed it' : choices.length === 2 && 'got it';
    return h('td', {}, btn(x === null ? '–' : String(x), () => pickScore(`${n}: ${name}`, hint, choices.map(v => [v, note(v)]), x, v => change(s => { gameIn(s, g.id).boxes[p][i] = v; }), same),
      null, { 'aria-label': `${n}, ${name}: ${x ?? 'empty'}`, disabled: done && x === null }));
  }));
  const plain = (label, value, cls) => row(label, names.map((_, p) => h('td', {}, String(value(p)))), cls);
  const head = label => h('tr', { class: 'now' }, h('th', { scope: 'col' }, label), names.map(n => h('th', { scope: 'col' }, n)));
  const extras = row('Extra Yahtzees', names.map((n, p) => h('td', {}, btn(extraPoints(g, p) ? `+${extraPoints(g, p)}` : '–',
    () => pickScore(`${n}: extra Yahtzees`, 'How many Yahtzees after the first one? Each is worth 100.', EXTRAS.map(v => [v, v > 0 && `+${v * 100}`]), g.extra[p], v => change(s => { gameIn(s, g.id).extra[p] = v ?? 0; })),
    null, { 'aria-label': `${n}, extra Yahtzees: ${extraPoints(g, p)}`, disabled: g.boxes[p][YAHTZEE] !== 50 }))));
  return [h('div', { class: 'row top' }, h('h1', { class: 'grow' }, 'Yahtzee'), rulesButton(g), btn('Back', () => goTo(done ? 'History' : 'Scores'))),
    done ? winPanel(g, 'Saved in History. Tap any score to fix it.') : h('div', { class: 'panel' }, h('h2', {}, `${names[next]}'s turn`), `Turn ${turns + 1} of ${BOXES.length}. Tap an empty box to score it.`),
    h('div', { class: 'panel scroll' }, h('table', { class: 'sheet yahtzee' }, h('tbody', {},
      head('Upper'), upTo(0, UPPER - 1).map(boxRow), plain('Upper total', p => upperSum(g, p), 'soft'), plain('Bonus at 63', p => upperBonus(g, p) ? '+35' : '–', 'soft'),
      head('Lower'), upTo(UPPER, BOXES.length - 1).map(boxRow), extras),
      h('tfoot', {}, row('Total', names.map((_, p) => { const first = even && lead.includes(p); return h('td', { class: first && 'lead' }, `${yahtzeeTotal(g, p)}${first ? ' ★' : ''}`); }))))),
    h('p', { class: 'soft' }, 'Highest total wins. Tap a score to fix it.'),
    h('div', { class: 'row' }, endButton(g, !even && 'Finish this turn first, so everyone has filled the same number of boxes.'), btn('Delete this game', () => deleteGame(g), 'bad'))];
}
// dealer is who dealt round 1. The deal then moves one place round the table each round.
function dealerLine(g, round) {
  const n = g.players.length, set = p => change(s => { gameIn(s, g.id).dealer = (p - round % n + n) % n; });
  return h('div', { class: 'row dealer' }, g.dealer != null && h('b', {}, `${nameOf(g.players[(g.dealer + round) % n])} deals`),
    btn(g.dealer == null ? 'Who deals?' : 'Change', () => popup('Who deals this round?', h('p', {}, 'After that it moves one place round the table each round.'), g.players.map((id, p) => [nameOf(id), () => set(p)])), null, g.dealer != null && { 'aria-label': 'Change dealer' }));
}
function roundsPage(g) {
  const { name, column, row: rowName, hint, scoreRound, status, foot, tip = 'Lowest total wins. Tap a score to fix it.' } = GAMES[g.game];
  const done = isDone(g), now = done ? -1 : currentRound(g), lead = leaders(g);
  // Totals are only fair to compare when everyone has played the same number of rounds.
  const even = done || (now > 0 && g.scores[now].every(x => x === null));
  const names = g.players.map(nameOf);
  return [h('div', { class: 'row top' }, h('h1', { class: 'grow' }, name), rulesButton(g), btn('Back', () => goTo(done ? 'History' : 'Scores'))),
    done ? winPanel(g, 'Saved in History. Tap any score to fix it.')
      : h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', {}, status(g)), hint(g, now), GAMES[g.game].deals && dealerLine(g, now)), btn(`Score round ${now + 1}`, () => scoreRound(g.id, now, g.scores[now].indexOf(null)), 'go')),
    h('div', { class: 'panel scroll' }, h('table', { class: 'sheet' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, column), names.map(n => h('th', { scope: 'col' }, n)))),
      h('tbody', {}, g.scores.map((row, r) => h('tr', { class: r === now && 'now' }, h('th', { scope: 'row' }, rowName(g, r)), row.map((x, p) => h('td', {},
        btn(x ? `${GAMES[g.game].entry(x, r)}${x.phase ? ' ✓' : ''}` : '–', () => scoreRound(g.id, r, p), null, { disabled: !x && r !== now, 'aria-label': `${names[p]}, round ${r + 1}: ${x ? GAMES[g.game].entry(x, r) : 'no score'}${x?.phase ? ', phase finished' : ''}` })))))),
      h('tfoot', {}, foot && h('tr', {}, h('th', { scope: 'row' }, foot[0]), names.map((_, p) => h('td', {}, String(foot[1](g, p))))), h('tr', {}, h('th', { scope: 'row' }, 'Total'), names.map((_, p) => { const first = even && lead.includes(p); return h('td', { class: first && 'lead' }, `${total(g, p)}${first ? ' ★' : ''}`); }))))),
    h('p', { class: 'soft' }, tip),
    h('div', { class: 'row' }, endButton(g, !even && 'Finish scoring this round first, so everyone has played the same number.'), btn('Delete this game', () => deleteGame(g), 'bad'))];
}

// ---------- backup ----------
// i: which turn to fix, or none for a new one.
function scoreTurn(id, p, i) {
  const g = gameIn(S, id), name = nameOf(g.players[p]);
  const save = n => change(s => { const x = gameIn(s, id); if (i != null) x.moves[i] = [p, n]; else if (!isDone(x) && !hadLastTurn(x, p)) x.moves.push([p, n]); });
  const picker = pickTiles({ names: FARKLE_DICE.map(d => d[0]), worth: d => diceWorth(g, d), copies: () => 99, limit: 99, most: 30000, cls: 'small', empty: 'Tap what was set aside, for the whole turn.', missing: 'Tap what was set aside, or tap Farkle.' }, i != null && { typed: g.moves[i][1] });
  popup(`${name}: ${i == null ? 'this turn' : 'fix a turn'}`, h('div', {}, picker.body), [['Save', () => {
    const { typed, cards } = picker.read(), n = typed ?? cards.reduce((t, k, d) => t + k * diceWorth(g, d), 0);
    if (n % 50) throw new Error('Farkle scores always end in 00 or 50.');
    save(n);
  }, 'go'], ['Farkle: 0', () => save(0)], i != null && ['Remove this turn', () => change(s => { gameIn(s, id).moves.splice(i, 1); }), 'bad']].filter(Boolean));
}
function farklePage(g) {
  const names = g.players.map(nameOf), done = isDone(g), lead = leaders(g), next = nextUp(g), last = g.moves.at(-1), at = goalTurn(g);
  const turns = g.players.map((_, p) => g.moves.flatMap((m, i) => m[0] === p ? [{ i, n: m[1] }] : []));
  const whyNot = !last ? 'Nobody has a score yet. You can delete the game instead.' : turns.some(t => t.length !== turns[0].length) && 'Finish this time round the table first, so everyone has had the same number of turns.';
  return [h('div', { class: 'row top' }, h('h1', { class: 'grow' }, 'Farkle'), rulesButton(g), btn('Back', () => goTo(done ? 'History' : 'Scores'))),
    done ? winPanel(g, 'Saved in History. Tap any turn to fix it.')
      : h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', {}, next === null ? 'Who is rolling?' : `${names[next]} is next`), at >= 0 ? `${names[g.moves[at][0]]} reached ${FARKLE_GOAL.toLocaleString()}. Everyone else gets one last turn.` : next === null ? 'Tap Add turn under their name. The app learns the order as you go.' : `First to ${FARKLE_GOAL.toLocaleString()}.`), next !== null && btn(`Score ${names[next]}`, () => scoreTurn(g.id, next), 'go')),
    h('div', { class: 'players' }, names.map((n, p) => h('div', { class: 'panel turnbox' }, h('h2', {}, n),
      h('div', { class: 'pegscore', role: 'status', 'aria-label': `${n}: ${count(farkleTotal(g, p), 'point')}` }, `${farkleTotal(g, p).toLocaleString()}${last && lead.includes(p) ? ' ★' : ''}`),
      !done && btn('Add turn', () => scoreTurn(g.id, p), null, { 'aria-label': `Add turn for ${n}`, disabled: hadLastTurn(g, p) }),
      h('div', { class: 'turns' }, turns[p].map((t, k) => btn(t.n.toLocaleString(), () => scoreTurn(g.id, p, t.i), null, { 'aria-label': `${n}, turn ${k + 1}: ${t.n}` })))))),
    h('div', { class: 'row' }, btn(last ? `Undo ${names[last[0]]} ${last[1].toLocaleString()}` : 'Undo', () => change(s => { const x = gameIn(s, g.id); x.moves.pop(); x.ended = false; }), null, { disabled: !last }),
      endButton(g, whyNot), btn('Delete this game', () => deleteGame(g), 'bad'))];
}
async function saveBackup() {
  const file = new File([JSON.stringify({ app: KEY, version: 1, state: S })], `Game Scores backup ${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [file] })) { // the iPad's share window, with Save to Files and Mail
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; throw e; }
  } else {
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  change(s => { s.backupAt = Date.now(); });
  toast('Backup saved');
}
function checkBackup(b) {
  const text = t => typeof t === 'string' && t !== '', s = b?.state;
  const ok = b?.app === KEY && b.version === 1 && Array.isArray(s?.players) && Array.isArray(s.games) && Number.isFinite(s.backupAt)
    && (s.notes == null || (typeof s.notes === 'object' && Object.values(s.notes).every(n => typeof n === 'string')))
    && s.players.every(p => text(p?.id) && text(p.name))
    && s.games.every(g => text(g?.id) && Object.hasOwn(GAMES, g.game) && Number.isFinite(g.startedAt)
      && Array.isArray(g.players) && g.players.length > 1 && g.players.every(id => s.players.some(p => p.id === id)) && (g.ended == null || typeof g.ended === 'boolean') && (g.dealer == null || (whole(g.dealer) && g.dealer < g.players.length)) && GAMES[g.game].valid(g));
  if (!ok) throw new Error('That is not a Game Scores backup, or it is damaged. Nothing was changed.');
  return s;
}
async function restore(file) {
  let b; try { b = JSON.parse(await file.text()); } catch { /* checkBackup explains */ }
  const s = checkBackup(b);
  popup('Restore this backup?', h('p', {}, `It has ${count(s.players.length, 'player')} and ${count(s.games.length, 'game')}. Everything in the app now will be replaced, and this cannot be undone.`),
    [['Replace everything', () => { change(now => Object.assign(now, { notes: {} }, s)); toast('Backup restored'); }, 'bad']]);
}

// ---------- updates ----------
async function updateNow() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return location.reload();
  toast('Checking for a new version…');
  const before = reg.active;
  try { await reg.update(); } catch { throw new Error('Could not check. Make sure the iPad is online, then try again.'); }
  const fresh = reg.installing || reg.waiting;
  if (fresh) await new Promise((ok, no) => {
    const look = () => { if (fresh.state === 'activated') ok(); if (fresh.state === 'redundant') no(new Error('The new version did not finish downloading. Try again in a few minutes.')); };
    fresh.onstatechange = look; look();
  });
  if (fresh || reg.active !== before || document.querySelector('#update')) return location.reload();
  toast(`You have the newest version (${VERSION}).`);
}

// ---------- pages ----------
const gameList = games => h('ul', {}, [...games].reverse().map(g => h('li', {}, h('div', { class: 'grow' }, isDone(g) ? `${winText(g)}${skunkText(g) && `. ${skunkText(g)}`}` : GAMES[g.game].status(g), h('small', {}, about(g))), btn(isDone(g) ? 'See scores' : 'Continue', () => goTo(isDone(g) ? 'History' : 'Scores', g.id), !isDone(g) && 'go'), btn('Delete', () => deleteGame(g), 'bad', { 'aria-label': `Delete ${about(g)}` }))));
// One line per game that opens when tapped. One open at a time, and it stays open when the page is redrawn.
const unfolded = {};
const fold = (group, game, ...body) => h('details', { class: 'panel', name: group, open: unfolded[group] === game, ontoggle: e => { if (e.target.open) unfolded[group] = game; else if (unfolded[group] === game) unfolded[group] = null; } },
  h('summary', {}, h('h2', {}, GAMES[game].name)), ...body);
// Wins for everyone who played in these finished games. Streaks are the most wins in a row, among the games that person played.
function standings(games) {
  return S.players.map(p => {
    const won = games.filter(g => g.players.includes(p.id)).map(g => leaders(g).some(i => g.players[i] === p.id));
    let now = 0, longest = 0;
    for (const w of won) { now = w ? now + 1 : 0; longest = Math.max(longest, now); }
    return { name: p.name, wins: won.filter(Boolean).length, played: won.length, now, longest };
  }).filter(x => x.played).sort((a, b) => b.wins - a.wins || a.played - b.played);
}
const winTable = (board, more = []) => h('table', { class: 'board' }, h('thead', {}, h('tr', {}, ['Player', 'Wins', 'Games played', ...more.map(m => m[0])].map(t => h('th', { scope: 'col' }, t)))),
  h('tbody', {}, board.map(x => h('tr', { class: x.wins > 0 && x.wins === board[0].wins && 'win' }, h('th', { scope: 'row' }, x.name), [x.wins, x.played, ...more.map(m => x[m[1]])].map(n => h('td', {}, String(n)))))));
function winBoard(game) {
  const { name } = GAMES[game], board = standings(S.games.filter(g => g.game === game && isDone(g)));
  return h('div', { class: 'foldrow' }, btn('New game', () => newGame(game), 'go', { 'aria-label': `New ${name} game` }), fold('wins', game, board.length ? winTable(board)
    : h('p', { class: 'soft' }, 'Wins show up here after your first finished game.')));
}
// The best winning score of a game that was played to the end.
function bestEver(game) {
  const { record, score, name } = GAMES[game], games = S.games.filter(g => g.game === game && !g.ended && isDone(g)).map(g => ({ g, n: score(g, leaders(g)[0]) }));
  if (!record || !games.length) return null;
  const n = record(...games.map(x => x.n)), { g } = games.find(x => x.n === n);
  return h('li', {}, h('div', { class: 'grow' }, `${name}: ${count(n, 'point')}`, h('small', {}, `${list(leaders(g).map(p => nameOf(g.players[p])))} · ${showDate(g.startedAt)}`)));
}
// Scores live only on this iPad, so say so once enough games would be lost.
const REMIND_AFTER = 5;
function backupReminder() {
  const n = S.games.filter(g => isDone(g) && g.startedAt > S.backupAt).length;
  return n >= REMIND_AFTER && h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('b', {}, S.backupAt ? `${n} games since your last backup` : `${n} games and no backup yet`), h('br'), 'Everything is kept only on this iPad.'), btn('Save a backup', saveBackup));
}
const PAGES = {
  Scores() {
    const going = S.games.filter(g => !isDone(g));
    return [h('div', { class: 'row top' }, h('h1', {}, 'Game Scores')), backupReminder(),
      going.length > 0 && h('div', { class: 'panel' }, h('h2', {}, 'Still playing'), gameList(going)), h('p', { class: 'soft' }, 'Tap a game to see its total wins.'), ...Object.keys(GAMES).map(winBoard)];
  },
  Players() {
    const edit = p => { const name = nameBox(p?.name); popup(p ? 'Change name' : 'Add a player', name, [['Save', () => addPlayer(name.value, p?.id), 'go']]); };
    const remove = p => {
      if (S.games.some(g => g.players.includes(p.id))) throw new Error(`${p.name} has games saved, so the name can be changed but not removed.`);
      change(s => { s.players = s.players.filter(x => x.id !== p.id); });
    };
    return [h('div', { class: 'row top' }, h('h1', {}, 'Players'), btn('Add a player', () => edit(), 'go')),
      h('div', { class: 'panel' }, S.players.length ? h('ul', {}, S.players.map(p => h('li', {}, h('div', { class: 'grow' }, p.name), btn('Change', () => edit(p), null, { 'aria-label': `Change ${p.name}` }), btn('Remove', () => remove(p), 'bad', { 'aria-label': `Remove ${p.name}` })))) : h('p', { class: 'soft' }, 'No players yet.'))];
  },
  History() {
    const done = S.games.filter(isDone);
    return [h('div', { class: 'row top' }, h('h1', {}, 'History')), h('div', { class: 'panel' }, done.length ? gameList(done) : h('p', { class: 'soft' }, 'No finished games yet.'))];
  },
  Stats() {
    const done = S.games.filter(isDone), board = standings(done), best = Object.keys(GAMES).map(bestEver).filter(Boolean), hot = board.filter(x => x.now > 1);
    return [h('div', { class: 'row top' }, h('h1', {}, 'Stats')),
      h('div', { class: 'panel' }, h('h2', {}, 'All games together'), board.length ? winTable(board, [['Most wins in a row', 'longest']]) : h('p', { class: 'soft' }, 'Stats show up here after your first finished game.'), hot.map(x => h('p', {}, `${x.name} has won the last ${x.now} in a row.`))),
      best.length > 0 && h('div', { class: 'panel' }, h('h2', {}, 'Best winning scores'), h('ul', {}, best), h('p', { class: 'soft' }, 'Games ended early are left out.'))];
  },
  Rules() {
    return [h('div', { class: 'row top' }, h('h1', {}, 'Rules')), h('p', { class: 'soft' }, 'Tap a game to open its rules.'), ...Object.entries(GAMES).map(([game, { name }]) =>
      fold('rules', game, ...rulesFor(game), btn(S.notes?.[game] ? 'Change house rules' : 'Add house rules', () => editNotes(game), null, { 'aria-label': `House rules for ${name}` })))];
  },
  Backup() {
    const file = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, 'aria-label': 'Backup file', onchange: async () => { const f = file.files[0]; file.value = ''; if (f) try { await restore(f); } catch (e) { toast(problem(e)); } } });
    return [h('div', { class: 'row top' }, h('h1', {}, 'Backup')),
      h('div', { class: 'panel' }, h('h2', {}, 'Save a backup'), h('p', {}, 'Names, scores and house rules are kept only on this iPad. Save a copy somewhere else now and then, such as in your email.'), h('p', { class: 'soft' }, S.backupAt ? `Last backup: ${showDate(S.backupAt)}` : 'No backup yet.'), btn('Save a backup', saveBackup, 'go')),
      h('div', { class: 'panel' }, h('h2', {}, 'Restore a backup'), h('p', {}, 'Replaces everything in the app with what is in the backup file.'), btn('Choose a backup file', () => file.click()), file),
      h('div', { class: 'panel' }, h('h2', {}, 'Update the app'), h('p', {}, `This is version ${VERSION}. Updating keeps all your names and scores.`), btn('Check for updates', updateNow))];
  },
};
// Stops the iPad going dark while a game is being played. Older iPads cannot do this and carry on as before.
let awake = null, idle = false, idleTimer;
function keepAwake() {
  const g = S.games.find(g => g.id === openGame), want = !!g && !isDone(g) && !idle && document.visibilityState === 'visible';
  if (want && !awake) {
    const mine = awake = navigator.wakeLock?.request('screen').catch(() => null), gone = () => { if (awake === mine) awake = null; };
    mine?.then(lock => lock ? lock.addEventListener('release', gone) : gone());
  } else if (!want && awake) { awake.then(lock => lock?.release()); awake = null; }
}
document.addEventListener('visibilitychange', keepAwake);
// After 10 minutes without a touch, the iPad may lock itself as usual. Any touch or typing starts the 10 minutes again.
function touched() {
  idle = false; clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { idle = true; keepAwake(); }, 10 * 60 * 1000);
  keepAwake();
}
for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, touched, true);
function render() {
  keepAwake();
  const g = S.games.find(g => g.id === openGame);
  document.querySelector('main').replaceChildren(...(g ? GAMES[g.game].page(g) : PAGES[tab]()).filter(Boolean));
  document.querySelector('nav').replaceChildren(...Object.keys(PAGES).map(p => h('button', { type: 'button', 'aria-current': p === tab && 'page', onclick: () => goTo(p) }, p)));
}

// ---------- start ----------
try {
  S = load(); render();
  navigator.storage?.persist?.().catch(() => {});
  addEventListener('storage', () => { S = load(); render(); });
  let worker;
  navigator.serviceWorker?.register('sw.js').then(r => { worker = r; }).catch(() => {});
  navigator.serviceWorker?.addEventListener('controllerchange', () => {
    if (!document.querySelector('#update')) document.querySelector('main').before(h('div', { id: 'update', role: 'status' }, h('span', { class: 'grow' }, 'A new version is ready.'), btn('Update now', () => location.reload())));
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) worker?.update().catch(() => {}); });
} catch (e) {
  document.querySelector('main').replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'The app could not open its saved scores'), h('p', {}, 'Close it and open it again. It does not work in a private window.'), h('p', { class: 'soft' }, String(e.message || e))));
}
