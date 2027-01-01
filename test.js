// Drives the real app in a browser. Needs Playwright. Run: node test.js [folder for screenshots]
const { chromium } = require('playwright');
const assert = require('assert'), fs = require('fs'), path = require('path');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const shots = process.argv[2], read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

// Reads a table even when it is folded away.
const rowsIn = table => table.locator('tbody tr').evaluateAll(rows => rows.map(r => [...r.children].map(c => c.textContent).join(' ')));
const helpers = p => {
  const box = () => p.locator('dialog').last();
  const tap = (name, scope = p) => scope.getByRole('button', { name, exact: true }).click();
  const card = async (...names) => { for (const n of names) await box().locator('.add').filter({ hasText: new RegExp(`^${n}( ×\\d+)?(WILD|\\d+ points)`) }).click(); };
  const title = t => box().getByRole('heading', { name: t, exact: true }).waitFor();
  const closed = () => p.locator('dialog').waitFor({ state: 'detached' });
  const totals = () => p.locator('tfoot td').allInnerTexts();
  const shot = async n => shots && p.screenshot({ path: path.join(shots, n + '.png') });
  const page = n => tap(n, p.locator('nav'));
  return { box, tap, card, title, closed, totals, shot, page };
};

// Farkle and Phase 10, in their own window so they can run at the same time as the rest.
async function newerGames(ctx, url, errors) {
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(url); const { box, tap, card, title, closed, totals, shot, page } = helpers(p);
  const begin = async (game, names) => { await p.evaluate(([game, names]) => change(s => { s.players = ['Ann', 'Bo', 'Cy'].map(name => ({ id: name, name })); s.games.push({ id: game, game, startedAt: 1, players: names, ...GAMES[game].start(names, GAMES[game].option?.first) }); }), [game, names]); await p.evaluate(id => goTo('Scores', id), game); };
  const wins = name => rowsIn(p.locator('details').filter({ has: p.getByRole('heading', { name, exact: true }) }));
  const type = async n => { await box().getByLabel('Or type the total').fill(String(n)); await tap('Save', box()); await closed(); };
  const check = g => p.evaluate(g => GAMES[g.game].valid(g), g), saved = id => p.evaluate(id => S.games.find(g => g.id === id), id);

  // Farkle: dice are added up, the order is learned, and turns can be fixed
  await begin('farkle', ['Ann', 'Bo', 'Cy']); const scores = () => p.locator('.pegscore').allInnerTexts();
  await tap('End game early'); await p.getByText('Nobody has a score yet').waitFor();
  await tap('Add turn for Bo'); await title('Bo: this turn'); await tap('Save', box()); await box().getByText('or tap Farkle').waitFor();
  await tap('Add one Three 1s', box()); await tap('Add one Single 5', box()); await tap('Add one Single 5', box()); await tap('Add one Two triplets', box()); await box().getByText('= 2900').waitFor(); await shot('farkle-turn');
  for (const size of [{ width: 1080, height: 810 }, { width: 810, height: 1080 }]) { await p.setViewportSize(size); assert(await box().evaluate(d => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth), `Farkle window scrolls at ${size.width} wide`); }
  await tap('Save', box()); await closed(); await p.getByText('Who is rolling?').waitFor();
  await tap('Add turn for Cy'); await tap('Farkle: 0', box()); await closed(); await p.getByText('Ann is next').waitFor(); await tap('End game early'); await p.getByText('Finish this time round the table').waitFor();
  await tap('Score Ann'); await box().getByLabel('Or type the total').fill('525'); await tap('Save', box()); await box().getByText('end in 00 or 50').waitFor(); await type(550);
  await p.getByText('Bo is next').waitFor(); assert.deepEqual(await scores(), ['550', '2,900 ★', '0']);
  await tap('Cy, turn 1: 0'); await title('Cy: fix a turn'); await type(600); assert.deepEqual(await scores(), ['550', '2,900 ★', '600']);
  await tap('Undo Ann 550'); assert.deepEqual(await scores(), ['0', '2,900 ★', '600']); await tap('Score Ann'); await type(550); await shot('farkle');
  // Reaching 10,000 gives everyone else one last turn, and they can still win
  await tap('Score Bo'); await type(7100); await p.getByText('Bo reached 10,000').waitFor(); await p.getByText('Cy is next').waitFor(); assert(await p.getByRole('button', { name: 'Add turn for Bo' }).isDisabled());
  await tap('Score Cy'); await type(9500); await p.getByText('Ann is next').waitFor(); assert(await p.getByRole('button', { name: 'Add turn for Cy' }).isDisabled());
  await tap('Score Ann'); await tap('Farkle: 0', box()); await closed(); await p.getByText('Cy won with 10,100 points').waitFor();
  await page('Scores'); assert.deepEqual(await wins('Farkle'), ['Cy 1 1', 'Ann 0 1', 'Bo 0 1']);
  const turns = await saved('farkle'); assert(await check(turns)); for (const bad of [[3, 50], [0, 75], [0, -50], [0]]) assert(!await check({ ...turns, moves: [bad] }), `Farkle took ${bad}`);

  assert(await check({ ...turns, ones: undefined })); assert(!await check({ ...turns, ones: 5 })); // version 15 games have no choice saved
  // Three 1s can be 1,000, and the next game remembers it
  await tap('New Farkle game'); const ones = box().getByLabel('Three 1s are worth'); assert.equal(await ones.inputValue(), '300'); await ones.selectOption('1000'); await shot('farkle-start'); await tap('Start', box()); await closed();
  await tap('Add turn for Ann'); await tap('Add one Three 1s', box()); await tap('Add one Single 5', box()); await box().getByText('= 1050').waitFor(); await tap('Save', box()); await closed(); assert.deepEqual(await scores(), ['1,050 ★', '0', '0']);
  await page('Scores'); await tap('New Farkle game'); assert.equal(await ones.inputValue(), '1000'); await tap('Cancel', box()); await closed();

  // The main board folds up to one line per game, and New game does not open or close a line
  await p.evaluate(() => { change(s => { s.games.pop(); }); goTo('Scores'); }); const openWins = () => p.locator('details[open] h2').allInnerTexts();
  assert.deepEqual(await openWins(), []); assert(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'the folded main board needs scrolling');
  await tap('New Farkle game'); await tap('Cancel', box()); await closed(); assert.deepEqual(await openWins(), []);
  await p.locator('summary').filter({ hasText: 'Farkle' }).click(); await p.getByRole('cell', { name: 'Cy' }).or(p.getByRole('rowheader', { name: 'Cy' })).waitFor(); assert.deepEqual(await openWins(), ['Farkle']);
  await p.evaluate(() => toast('')); await shot('board-folded');

  // Phase 10: the phase has to be answered, going out finishes it, and rounds are added as needed
  await begin('phase-10', ['Ann', 'Bo']); await p.getByText('2 sets of 3').first().waitFor();
  await tap('Score round 1'); await title('Ann: round 1'); await card('1 to 9', '1 to 9', 'Wild', 'Skip'); await box().getByText('5 + 5 + 15 + 25 = 50').waitFor(); await tap('Save', box()); await box().getByText('Tap Yes or No').waitFor();
  await tap('No', box()); await shot('phase-turn'); await tap('Save', box()); await title('Bo: round 1'); await tap('Went out: 0', box()); await closed();
  assert.deepEqual(await totals(), ['0', '1', '50', '0 ★']); await p.getByText('1 set of 3 and 1 run of 4').waitFor(); assert.equal(await p.locator('tbody tr').count(), 2);
  await tap('Ann, round 1: 50'); await tap('Yes', box()); await tap('Save', box()); await closed(); assert.deepEqual(await totals(), ['1', '1', '50', '0 ★']);
  await tap('Ann, round 1: 50, phase finished'); await tap('Erase score', box()); await closed(); assert.equal(await p.locator('tbody tr').count(), 1);
  await tap('Score round 1'); await tap('Yes', box()); await type(50);
  await p.evaluate(() => { for (let r = 1; r < 9; r++) { saveRound('phase-10', r, 0, { typed: 10, phase: true }); document.querySelectorAll('dialog[open]').forEach(d => d.close()); saveRound('phase-10', r, 1, { typed: 0, phase: r !== 4 }); } }); await closed();
  assert.deepEqual(await totals(), ['9', '8', '130 ★', '0']); await shot('phase');
  // Ann finishes Phase 10 and wins, although Bo has far fewer points
  await tap('Score round 10'); await box().getByText('Did Ann finish Phase 10?').waitFor(); await tap('Went out: 0', box()); await title('Bo: round 10'); await tap('Yes', box()); await type(5);
  await p.getByText('Ann won with 130 points').waitFor(); assert.equal(await p.locator('tbody tr').count(), 10); await page('Scores'); assert.deepEqual(await wins('Phase 10'), ['Ann 1 1', 'Bo 0 1']);
  // Two players finishing in the same round: the lower score wins. Undoing the last phase brings the game back.
  const both = await saved('phase-10'); assert(await check(both)); both.scores[4][1].phase = true; assert.deepEqual(await p.evaluate(g => leaders(g), both), [1]);
  await p.evaluate(() => saveRound('phase-10', 9, 0, { typed: 30, phase: false })); await p.evaluate(() => goTo('Scores', 'phase-10')); await p.getByRole('heading', { name: 'Round 11' }).waitFor();
  assert(!await check({ ...both, scores: [[{ typed: 5 }, null]] })); assert(!await check({ ...both, scores: [] })); assert(!await check({ ...both, scores: both.scores.slice(0, 3) }));
  await ctx.close();
}

// The extras: seats, dealer, who goes first, play again, teams, stats, backup reminder, screen kept on.
async function extras(ctx, url, errors) {
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.addInitScript(() => { window.locks = 0; Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { const lock = new EventTarget(); window.locks++; lock.release = async () => { window.locks--; lock.dispatchEvent(new Event('release')); }; return lock; } } }); });
  await p.clock.install(); await p.goto(url); const { box, tap, closed, shot, page } = helpers(p), game = () => p.evaluate(() => S.games.at(-1)), locks = () => p.evaluate(() => locks);
  const check = g => p.evaluate(g => { try { checkBackup({ app: KEY, version: 1, state: { ...S, games: [g] } }); return true; } catch { return false; } }, g);
  await p.evaluate(() => change(s => { s.players = ['Ann', 'Bo', 'Cy', 'Dee'].map(name => ({ id: name, name })); }));

  // Ticking sets the seats, and the deal goes round them
  await tap('New Five Crowns game'); assert.equal(await p.locator('.seats').innerText(), '');
  for (const n of ['Cy', 'Ann', 'Bo']) await box().getByLabel(n).check();
  await box().getByLabel('Ann').uncheck(); await box().getByLabel('Ann').check(); await box().getByText('The deal will go Cy, then Bo, then Ann.').waitFor(); await shot('seats');
  await tap('Start', box()); await closed(); assert.deepEqual((await game()).players, ['Cy', 'Bo', 'Ann']); assert.equal(await locks(), 1);
  await tap('Who goes first?'); await box().getByText(/^(Cy|Bo|Ann) goes first$/).waitFor(); await tap('Pick again', box()); await box().last().getByText(/goes first$/).waitFor(); await tap('Close', box()); await closed();
  await tap('Who deals?'); await tap('Bo', box()); await closed(); await p.getByText('Bo deals').waitFor();
  const score = r => p.evaluate(r => change(s => { s.games.at(-1).scores[r] = [5, 0, 9].map(typed => ({ typed })); }), r);
  await score(0); await p.getByText('Ann deals').waitFor(); assert.equal(await p.getByRole('button', { name: 'Who goes first?' }).count(), 0); await score(1); await p.getByText('Cy deals').waitFor(); await shot('dealer');
  await tap('Change dealer'); await tap('Ann', box()); await closed(); await p.getByText('Ann deals').waitFor(); await score(2); await p.getByText('Cy deals').waitFor();
  assert(await check(await game())); assert(!await check({ ...await game(), dealer: 3 }));
  await page('Scores'); assert.equal(await locks(), 0, 'the screen stays on after leaving a game'); await tap('Continue'); assert.equal(await locks(), 1);
  // 10 minutes without a touch lets the screen turn off, and any touch starts the time again
  await p.clock.fastForward(9 * 60e3); assert.equal(await locks(), 1); await p.locator('h1').click(); await p.clock.fastForward(9 * 60e3); assert.equal(await locks(), 1, 'a touch did not extend the time');
  await p.clock.fastForward(61e3); assert.equal(await locks(), 0, 'the screen stays on with nobody there'); await p.locator('h1').click(); assert.equal(await locks(), 1);
  for (let r = 3; r < 11; r++) await score(r);
  await p.getByText('Bo won with 0 points').waitFor(); assert.equal(await locks(), 0, 'the screen stays on after a game');
  await tap('Play again'); await p.getByText('Round 1 of 11').waitFor(); assert.deepEqual((await game()).players, ['Cy', 'Bo', 'Ann']); assert.equal(await p.evaluate(() => S.games.length), 2); await p.evaluate(() => { change(s => { s.games.pop(); }); goTo('Scores'); });

  // Cribbage in teams: pick the partner, share a track, and both get the win. No seating order is shown.
  await tap('New Cribbage game'); await box().getByLabel('Where will you keep score?').selectOption('own'); assert.equal(await p.locator('.seats').innerText(), ''); await box().getByLabel('Where will you keep score?').selectOption('ipad-teams'); await box().getByText('Tick the 4 people').waitFor(); await tap('Start', box()); await box().getByText('need 4 players').waitFor();
  await box().getByLabel('Dee').check(); await tap('Start', box()); await box().getByText("Pick who is on Cy's team.").waitFor();
  await tap('Dee', box()); await box().getByText('Cy and Dee against Bo and Ann').waitFor(); await box().getByLabel('Dee').uncheck(); await box().getByLabel('Dee').check(); assert.equal(await box().locator('.picks [aria-pressed=true]').count(), 0);
  await tap('Ann', box()); await box().getByText('Cy and Ann against Bo and Dee').waitFor(); await shot('teams-pick'); await tap('Start', box()); await closed();
  assert.equal(await p.locator('.lane').count(), 2); await tap('Bo and Dee scored 12'); for (let i = 0; i < 11; i++) await tap('Cy and Ann scored 12');
  await p.getByText('Cy and Ann won with 121 points').waitFor(); await p.getByText('Bo and Dee were double skunked.').waitFor(); await shot('teams'); const pegged = await game(); assert(await check(pegged)); assert(!await check({ ...pegged, moves: [[2, 1]] })); assert(!await check({ ...pegged, players: ['Ann', 'Bo'] }));
  await tap('Play again'); assert.equal((await game()).teams, true); await p.evaluate(() => { change(s => { s.games.pop(); }); goTo('Scores'); });
  await tap('New Cribbage game'); await box().getByLabel('Where will you keep score?').selectOption('own-teams'); await box().getByText('Cy and Ann against Bo and Dee').waitFor(); await tap('Start', box()); await closed(); await tap('Bo and Dee'); await p.getByRole('heading', { name: 'Bo and Dee won' }).waitFor(); assert(await check(await game())); assert(!await check({ ...await game(), winner: 2 }));

  // Stats add up every game, and the reminder counts games since the last backup
  await page('Stats'); assert.deepEqual(await rowsIn(p.locator('.board')), ['Bo 2 3 1', 'Dee 1 2 1', 'Ann 1 3 1', 'Cy 1 3 1']); await p.getByText('Five Crowns: 0 points').waitFor(); assert.equal(await p.getByText('in a row.').count(), 0);
  await p.evaluate(() => change(s => { for (let i = 0; i < 2; i++) s.games.push({ ...s.games.at(-1), id: 'more' + i, startedAt: Date.now() }); })); await p.getByText('Bo has won the last 3 in a row.').waitFor(); await shot('stats');
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.setViewportSize({ width: 390, height: 800 }); assert(await p.evaluate(() => document.querySelector('nav').scrollWidth <= innerWidth), 'the tabs do not fit a phone'); await p.setViewportSize({ width: 810, height: 1080 });
  await page('Scores'); await p.getByText('5 games and no backup yet').waitFor(); await shot('reminder'); await Promise.all([p.waitForEvent('download'), tap('Save a backup')]); await p.getByText('no backup yet').waitFor({ state: 'detached' });
  await ctx.close();
}

(async () => {
  assert.equal(read('sw.js').match(/'game-scores-(\d+)'/)[1], read('app.js').match(/VERSION = (\d+)/)[1], 'version numbers differ');
  let newer = 0, down = false;
  const server = require('http').createServer((q, a) => { // a subfolder, the way GitHub Pages does it
    if (down) return q.socket.destroy();
    const f = path.join(__dirname, path.normalize(new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html')).replace('/app/', '/'));
    if (!q.url.startsWith('/app/') || !fs.existsSync(f)) return a.writeHead(404).end();
    const body = fs.readFileSync(f);
    a.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }).end(newer && f.endsWith('sw.js') ? String(body).replace(/game-scores-\d+'/, `game-scores-${newer}'`) : body);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/app/`;
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 810, height: 1080 }, hasTouch: true, deviceScaleFactor: shots ? 2 : 1 });
  const errors = [], p = await ctx.newPage(); p.setDefaultTimeout(6000);
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const apart = () => browser.newContext({ viewport: { width: 810, height: 1080 }, hasTouch: true, serviceWorkers: 'block', deviceScaleFactor: shots ? 2 : 1 });
  const others = Promise.all([newerGames(await apart(), url, errors), extras(await apart(), url, errors)]);
  others.catch(() => {}); // reported at the end
  await p.goto(url);
  const { box, tap, card, title, closed, totals, shot, page } = helpers(p);

  // The rules: wild is 20 only in its own round, jokers are always 50
  assert.deepEqual(await p.evaluate(() => [worth(5, 5), worth(5, 4), worth(11, 0), worth(8, 0), worth(10, 0), worth(10, 10), dealt(0), dealt(10)]), [20, 8, 50, 11, 13, 20, 3, 13]);

  // Starting a game
  await tap('New Five Crowns game');
  const add = async n => { await box().getByLabel('Name').fill(n); await tap('Add player', box()); };
  await add('Ann'); await tap('Start', box()); await box().getByText('Tick 2 to 7 players').waitFor();
  await add('ann'); await box().getByText('already a player').waitFor();
  await tap('Start', box()); await box().getByText('Tap Add player to add ann').waitFor();
  await add('<b>Bo</b>'); await add('Cy'); await tap('Start', box()); await closed();
  assert.equal(await p.locator('main b').count(), 0, 'a name was read as HTML');

  // Round 1, all three in a row: no more cards than were dealt, and nothing saved by accident
  await tap('Score round 1'); await title('Ann: round 1');
  await tap('Save', box()); await box().getByText('or tap Went out').waitFor();
  await card('3', 'Joker', 'Joker'); await box().getByText('20 + 50 + 50 = 120').waitFor();
  assert.equal(await box().locator('.add:enabled').count(), 0, 'a fourth card was allowed'); assert.equal(await box().locator('.more:enabled').count(), 0, 'a fourth card was allowed with +');
  await tap('Remove one Joker', box()); await box().getByText('20 + 50 = 70').waitFor();
  await tap('Save', box()); await title('<b>Bo</b>: round 1');
  await box().getByLabel('Or type the total').fill('151'); await tap('Save', box()); await box().getByText('from 0 to 150').waitFor();
  await box().getByLabel('Or type the total').fill('25'); await tap('Save', box()); await title('Cy: round 1');

  // Closing part way keeps what was entered, and no leader is shown while the round is uneven
  await p.reload(); await tap('Continue'); assert.deepEqual(await totals(), ['70', '25', '0']);
  await tap('Score round 1'); await title('Cy: round 1'); await tap('Went out: 0', box()); await closed();
  assert.deepEqual(await totals(), ['70', '25', '0 ★']);

  // Undoing: Clear empties the hand, Back returns to a wrong "Went out", Erase makes a score blank again
  await tap('Score round 2'); await card('5', '5'); await tap('Clear', box()); await box().getByText('Tap each card left').waitFor();
  assert.equal(await box().locator('.less:enabled').count(), 0);
  await tap('Add one King', box()); await tap('Add one King', box()); await tap('Remove one King', box()); await box().getByText('Total: 13').waitFor(); await tap('Clear', box());
  await tap('Went out: 0', box()); await title('<b>Bo</b>: round 2'); await tap('Back to Ann', box()); await title('Ann: round 2');
  await tap('Clear', box()); await card('5'); await tap('Save', box()); await title('<b>Bo</b>: round 2'); await tap('Cancel', box()); await closed();
  assert.deepEqual(await totals(), ['75', '25', '0']);
  await tap('Ann, round 2: 5'); await tap('Erase score', box()); await closed();
  assert.deepEqual(await totals(), ['70', '25', '0 ★']);

  // Fixing an old score opens the same cards and does not move on to another player
  await tap('Ann, round 1: 70'); await box().getByText('20 + 50 = 70').waitFor(); await tap('Remove one Joker', box()); await tap('Save', box()); await closed();
  assert.deepEqual(await totals(), ['20', '25', '0 ★']);
  assert(await p.getByRole('button', { name: 'Ann, round 3: no score' }).isDisabled());

  // Rounds 2 to 11. In round 6 an 8 is worth 20.
  for (let r = 2; r <= 11; r++) {
    await tap(`Score round ${r}`);
    await title(`Ann: round ${r}`);
    if (r === 6) { await card('5', 'Jack', 'Jack', '8', 'Joker'); await box().getByText('5 + 20 + 11 + 11 + 50 = 97').waitFor(); await shot('hand'); for (const c of ['5', 'Jack', 'Jack', '8', 'Joker']) await tap(`Remove one ${c}`, box()); }
    await tap('Went out: 0', box()); await title(`<b>Bo</b>: round ${r}`);
    await card('4'); await tap('Save', box()); await title(`Cy: round ${r}`);
    await card(r === 2 ? '4' : '10'); await tap('Save', box()); await closed();
  }
  assert.deepEqual(await totals(), ['20 ★', '81', '120']); // Bo 25+20+9×4, Cy 20+10×8+20 in round 8
  await p.getByText('Ann won with 20 points').waitFor();
  const board = (n = 0) => rowsIn(p.locator('.board').nth(n));
  await page('Scores'); assert.deepEqual(await board(), ['Ann 1 1', '<b>Bo</b> 0 1', 'Cy 0 1']);

  // A tie gives both a win, and last time's players are already ticked
  await page('Players'); await tap('Change <b>Bo</b>'); await box().getByLabel('Name').fill('Bo'); await tap('Save', box()); await closed();
  await tap('Remove Bo'); await p.getByText('has games saved').waitFor();
  await page('Scores'); await tap('New Five Crowns game'); await box().getByLabel('Cy').uncheck(); await tap('Start', box()); await closed();
  for (let r = 1; r <= 11; r++) { await tap(`Score round ${r}`); await title(`Ann: round ${r}`); await tap('Went out: 0', box()); await title(`Bo: round ${r}`); await tap('Went out: 0', box()); await closed(); }
  await p.getByText('Ann and Bo tied with 0 points').waitFor();
  await page('Scores'); assert.deepEqual(await board(), ['Ann 2 2', 'Bo 1 2', 'Cy 0 1']);

  // Backup, damaged files, restore
  await page('Backup');
  const [file] = await Promise.all([p.waitForEvent('download'), tap('Save a backup')]);
  const saved = fs.readFileSync(await file.path(), 'utf8'), give = t => p.getByLabel('Backup file').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from(t) });
  const broken = JSON.parse(saved); broken.state.games[0].players[0] = 'nobody';
  for (const bad of ['nope', 'null', '{}', JSON.stringify(broken)]) { await give(bad); await p.getByText('Nothing was changed').waitFor(); await p.evaluate(() => toast('')); }
  await page('History'); await tap('See scores', p.locator('li').first()); await tap('Delete this game'); await tap('Delete', box()); await closed();
  await page('Scores'); assert.deepEqual(await board(), ['Ann 1 1', 'Bo 0 1', 'Cy 0 1']);
  await page('Backup'); await give(saved); await tap('Replace everything', box()); await closed();
  // Delete straight from a list, and change your mind
  await page('History'); const firstDelete = () => p.locator('li').first().getByRole('button', { name: /^Delete Five Crowns/ }).click();
  await firstDelete(); await tap('Keep it', box()); await closed(); assert.equal(await p.locator('li').count(), 2);
  await firstDelete(); await tap('Delete', box()); await closed(); assert.equal(await p.locator('li').count(), 1);
  await page('Backup'); await give(saved); await tap('Replace everything', box()); await closed();
  await page('Scores'); assert.equal((await board()).length, 3); assert.equal((await board())[0], 'Ann 2 2');

  // Joker Rummy: first to 7 wins, a wrong tap can be taken back, and it has its own board
  await tap('New Jok-R-ummy game'); await box().getByLabel('Cy').check(); const goal = () => box().getByLabel('Completed sets needed to win');
  assert.equal(await goal().inputValue(), '5'); await shot('start'); await goal().selectOption('7'); await tap('Start', box()); await closed();
  const pts = () => p.locator('.points').allInnerTexts();
  assert(await p.getByRole('button', { name: 'One less for Ann' }).isDisabled());
  for (const n of ['Ann', 'Bo', 'Bo', 'Bo', 'Cy']) await tap(`One more for ${n}`);
  await tap('One less for Bo'); assert.deepEqual(await pts(), ['1', '2 ★', '1']);
  await p.reload(); await tap('Continue'); assert.deepEqual(await pts(), ['1', '2 ★', '1']);
  for (let i = 0; i < 5; i++) await tap('One more for Bo');
  await p.getByText('Bo won with 7 points').waitFor(); assert(await p.getByRole('button', { name: 'One more for Bo' }).isDisabled());
  await tap('One less for Bo'); await p.getByText('Bo won with').waitFor({ state: 'detached' }); await tap('One more for Bo');
  for (let i = 0; i < 6; i++) await tap('One more for Ann');
  await p.getByText('Ann and Bo tied with 7 points').waitFor();
  // House rules: typed once, shown on the Rules page and inside a game, and read as plain text
  await page('Rules'); const openRules = () => p.locator('details[open] h2').allInnerTexts(), rulesOf = name => p.locator('summary').filter({ hasText: name }).click();
  assert.deepEqual(await openRules(), []); assert(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'the closed rules need scrolling'); await shot('rules-closed');
  await rulesOf('Five Crowns'); await p.getByText('Jokers are 50, that round').waitFor(); await rulesOf('Yahtzee'); assert.deepEqual(await openRules(), ['Yahtzee']); await rulesOf('Jok-R-ummy'); assert.deepEqual(await openRules(), ['Jok-R-ummy']); await shot('fullrules'); await tap('House rules for Jok-R-ummy');
  await box().getByLabel('Our house rules').fill('Snacks first\n<b>No phones</b>'); await tap('Save', box()); await closed(); assert.deepEqual(await openRules(), ['Jok-R-ummy']);
  await p.locator('.notes').getByText('<b>No phones</b>').waitFor(); await shot('rules');
  await page('History'); await tap('See scores', p.locator('li').first()); await tap('Rules', p.locator('main')); await box().getByText('Snacks first').waitFor(); await tap('Close', box()); await closed();

  // Ending early: the most points wins and it counts, and it can be taken back. The goal is remembered.
  await page('Scores'); await tap('New Jok-R-ummy game'); assert.equal(await goal().inputValue(), '7'); await goal().selectOption('3'); await tap('Start', box()); await closed();
  await tap('End game early'); await p.getByText('Nobody has a point yet').waitFor(); await tap('One more for Cy');
  await tap('End game early'); await box().getByText('Cy won with 1 point.').waitFor(); await tap('End game', box()); await closed();
  await p.getByText('Ended early').waitFor(); await page('Scores'); assert.deepEqual(await board(1), ['Ann 1 2', 'Bo 1 2', 'Cy 1 2']);
  await page('History'); await tap('See scores', p.locator('li').first()); await tap('Keep playing'); await p.getByText('Tap + when').waitFor();
  await tap('One more for Ann'); await tap('One more for Ann'); await tap('One more for Ann'); await p.getByText('Ann won with 3 points').waitFor();
  assert.equal(await p.getByRole('button', { name: 'End game early' }).count(), 0); await tap('Delete this game'); await tap('Delete', box()); await closed();
  assert.equal(await p.evaluate(() => isDone({ game: 'joker-rummy', players: ['a', 'b'], points: [6, 0] }) || !isDone({ game: 'joker-rummy', players: ['a', 'b'], points: [7, 0] })), false, 'a game from version 5 goes to 7');

  // Five Crowns ends early only between rounds
  await page('Scores'); await tap('New Five Crowns game'); await tap('Start', box()); await closed();
  await tap('End game early'); await p.getByText('Finish scoring this round first').waitFor();
  await tap('Score round 1'); await card('3'); await tap('Save', box()); await title('Bo: round 1'); await tap('Went out: 0', box()); await title('Cy: round 1'); await card('King'); await tap('Save', box()); await closed();
  await tap('End game early'); await box().getByText('Bo won with 0 points').waitFor(); await tap('End game', box()); await closed();
  await p.getByText('Ended early').waitFor(); assert.deepEqual(await totals(), ['20', '0 ★', '13']);
  await tap('Keep playing'); await p.getByRole('button', { name: 'Score round 2' }).waitFor(); await tap('Delete this game'); await tap('Delete', box()); await closed();

  await page('Scores'); assert.deepEqual(await board(1), ['Ann 1 1', 'Bo 1 1', 'Cy 0 1']); assert.equal((await board())[0], 'Ann 2 2');
  await page('Backup'); const [both] = await Promise.all([p.waitForEvent('download'), tap('Save a backup')]);
  await give(fs.readFileSync(await both.path(), 'utf8')); await box().getByText('3 players and 3 games').waitFor(); await tap('Replace everything', box()); await closed();

  assert.match(await p.evaluate(() => S.notes['joker-rummy']), /Snacks first/, 'house rules were lost in a backup');

  // Yahtzee: one tap per score, bonus exactly at 63, extras only after a real 50
  await page('Scores'); await tap('New Yahtzee game'); await box().getByLabel('Cy').uncheck(); await tap('Start', box()); await closed();
  const cell = async (who, name, value) => { await p.getByRole('button', { name: new RegExp(`^${who}, ${name}: `) }).click(); await box().locator(`xpath=.//button[text()="${value}"]`).click(); await closed(); };
  const extra = who => p.getByRole('button', { name: new RegExp(`^${who}, extra Yahtzees`) });
  assert.deepEqual(await p.evaluate(() => BOXES.map(b => b.choices.length + ':' + Math.max(...b.choices))), ['6:5', '6:10', '6:15', '6:20', '6:25', '6:30', '27:30', '27:30', '2:25', '2:30', '2:40', '2:50', '26:30']);
  await p.getByText("Ann's turn").waitFor(); await cell('Ann', 'Ones', 3); await p.getByText("Bo's turn").waitFor();
  await tap('End game early'); await p.getByText('Finish this turn first').waitFor();
  await cell('Bo', 'Ones', 2); await p.getByText('Turn 2 of 13').waitFor(); assert.deepEqual(await totals(), ['3 ★', '2']);
  await cell('Ann', 'Ones', 2); assert.deepEqual(await totals(), ['2 ★', '2 ★']); await cell('Ann', 'Ones', 3); // a score can be changed
  await tap('Bo, Ones: 2'); await tap('Erase score', box()); await closed(); await cell('Bo', 'Ones', 2);
  for (const [n, a, b] of [['Twos', 6, 6], ['Threes', 9, 9], ['Fours', 12, 12], ['Fives', 15, 15], ['Sixes', 18, 18]]) { await cell('Ann', n, a); await cell('Bo', n, b); }
  assert.deepEqual(await totals(), ['98 ★', '62']); // 63 gets the 35, 62 does not
  assert(await extra('Ann').isDisabled());
  for (const [n, a, b] of [['3 of a kind', 24, 0], ['4 of a kind', 0, 30], ['Full house', 25, 25], ['Small straight', 30, 30], ['Large straight', 0, 40]]) { await cell('Ann', n, a); await cell('Bo', n, b); }
  await cell('Ann', 'Yahtzee', 50); await extra('Ann').click(); await box().locator('.choices button').nth(2).click(); await closed();
  await cell('Bo', 'Yahtzee', 0); assert(await extra('Bo').isDisabled());
  await shot('yahtzee'); 
  // Dice can be tapped instead of added up, and a hand that does not fit cannot be saved
  await tap('Ann, 3 of a kind: 24'); for (const n of [2, 2, 5, 5, 6]) await tap(`Add a ${n}`, box());
  await box().getByText('not 3 of a kind').waitFor(); assert.equal(await box().getByRole('button', { name: /^Save/ }).count(), 0); assert(await box().getByRole('button', { name: 'Add a 1', exact: true }).isDisabled());
  await tap('Take back the 6', box()); await tap('Add a 5', box()); await box().getByText('2 + 2 + 5 + 5 + 5 = 19').waitFor(); await tap('Save 19', box()); await closed(); await cell('Ann', '3 of a kind', 24);
  await tap('Ann, Chance: empty'); for (const n of [1, 3, 4, 6, 6]) await tap(`Add a ${n}`, box()); await shot('chance');
  for (const size of [{ width: 810, height: 1080 }, { width: 1080, height: 810 }]) { await p.setViewportSize(size); assert(await box().evaluate(d => d.scrollHeight <= d.clientHeight), `dice window scrolls at ${size.width} wide`); }
  await p.setViewportSize({ width: 810, height: 1080 }); await tap('Cancel', box()); await closed();
  await cell('Ann', 'Chance', 5); await cell('Bo', 'Chance', 30);
  assert.deepEqual(await totals(), ['432 ★', '217']); // Ann 98+24+25+30+50+200+5, Bo 62+30+25+30+40+30
  await p.getByText('Ann won with 432 points').waitFor(); await page('Scores'); assert.deepEqual(await board(2), ['Ann 1 1', 'Bo 0 1']);
  await page('Backup'); const [all] = await Promise.all([p.waitForEvent('download'), tap('Save a backup')]), whole = fs.readFileSync(await all.path(), 'utf8');
  const odd = JSON.parse(whole); odd.state.games.at(-1).boxes[0][8] = 26; await give(JSON.stringify(odd)); await p.getByText('Nothing was changed').waitFor();
  await give(whole); await box().getByText('3 players and 4 games').waitFor(); await tap('Cancel', box()); await closed();

  // Cribbage: only who won, and a wrong tap can be changed or cleared
  await page('Scores'); await tap('New Cribbage game'); await tap('Start', box()); await closed();
  await p.getByText('Who won?').waitFor(); await tap('Ann'); await p.getByRole('heading', { name: 'Ann won', exact: true }).waitFor();
  await tap('Ann ★'); await p.getByText('Who won?').waitFor(); await tap('Ann'); await tap('Bo'); await p.getByRole('heading', { name: 'Bo won', exact: true }).waitFor();
  await page('Scores'); assert.deepEqual(await board(3), ['Bo 1 1', 'Ann 0 1']);
  await page('Backup'); const [crib] = await Promise.all([p.waitForEvent('download'), tap('Save a backup')]), cribText = fs.readFileSync(await crib.path(), 'utf8');
  const nobody = JSON.parse(cribText); nobody.state.games.at(-1).winner = 2; await give(JSON.stringify(nobody)); await p.getByText('Nothing was changed').waitFor();
  await give(cribText); await box().getByText('3 players and 5 games').waitFor(); await tap('Cancel', box()); await closed();

  // Cribbage on the iPad: two pegs each, undo, stops at 121
  await page('Scores'); await tap('New Cribbage game'); const where = box().getByLabel('Where will you keep score?'); assert.equal(await where.inputValue(), 'own');
  await where.selectOption('ipad'); await tap('Start', box()); await closed();
  await tap('End game early'); await p.getByText('Nobody has a point yet').waitFor();
  const laneScores = () => p.locator('.pegscore').allInnerTexts(), at = (lane, cls) => p.evaluate(([l, c]) => [...document.querySelectorAll(`.lane${l} .holes i`)].findIndex(i => i.className === c) + 1, [lane, cls]);
  await tap('Ann scored 12'); await tap('Ann scored 8'); assert.deepEqual([await at(0, 'front'), await at(0, 'back'), await at(1, 'front')], [20, 12, 0]);
  await tap('More scores for Bo'); assert.equal(await box().locator('xpath=.//button[text()="19"]').count(), 0); await box().locator('xpath=.//button[text()="29"]').click(); await closed();
  assert.deepEqual(await laneScores(), ['20', '29 ★']); await tap('Undo Bo +29'); assert.deepEqual(await laneScores(), ['20 ★', '0']);
  await p.reload(); await tap('Continue'); assert.deepEqual(await laneScores(), ['20 ★', '0']);
  for (let i = 0; i < 6; i++) await tap('Bo scored 7');
  await tap('Ann scored 3'); await shot('cribbage');
  for (const width of [768, 810, 1080]) { await p.setViewportSize({ width, height: 1080 }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `cribbage board is too wide at ${width}`); }
  await p.setViewportSize({ width: 810, height: 1080 });
  for (let i = 0; i < 9; i++) await tap('Ann scored 10'); await tap('Ann scored 7'); // 23 + 90 + 7 = 120
  assert.equal((await laneScores())[0], '120 ★'); await tap('Ann scored 12'); // stops at 121
  await p.getByText('Ann won with 121 points').waitFor(); assert.equal(await at(0, 'front'), 121); assert.equal(await p.locator('.pegbuttons').count(), 0);
  await tap('Undo Ann +12'); assert.equal((await laneScores())[0], '120 ★'); await tap('Ann scored 1'); await p.getByText('Ann won with 121 points').waitFor();
  await p.locator('.win').getByText('Bo was double skunked.').waitFor(); assert.deepEqual(await p.locator('.lane0 .skunk').allInnerTexts(), ['Double skunk', 'Skunk']);
  const skunk = (...others) => p.evaluate(list => { const ids = S.players.map(x => x.id); return skunkText({ players: ids.slice(0, list.length), moves: list.flatMap((n, i) => Array(n).fill([i, 1])) }); }, others);
  assert.deepEqual([await skunk(121, 60), await skunk(121, 61), await skunk(121, 90), await skunk(121, 91), await skunk(120, 10), await skunk(121, 90, 20)],
    ['Bo was double skunked.', 'Bo was skunked.', 'Bo was skunked.', '', '', 'Cy was double skunked. Bo was skunked.']);
  await shot('skunk'); await page('History'); await p.getByText('Ann won. Bo was double skunked.').waitFor();
  await page('Scores'); assert.deepEqual(await board(3), ['Ann 1 2', 'Bo 1 2']);
  await page('Backup'); const [pegged] = await Promise.all([p.waitForEvent('download'), tap('Save a backup')]), pegText = fs.readFileSync(await pegged.path(), 'utf8');
  const wrongPeg = JSON.parse(pegText); wrongPeg.state.games.at(-1).moves[0] = [5, 2]; await give(JSON.stringify(wrongPeg)); await p.getByText('Nothing was changed').waitFor();
  await give(pegText); await box().getByText('3 players and 6 games').waitFor(); await tap('Cancel', box()); await closed();

  // Mexican Train: 13 rounds for a double 12 set, dominoes by their two ends, double blank 50
  await page('Scores'); await tap('New Mexican Train game'); const biggestBox = box().getByLabel('Biggest domino in your set'); assert.equal(await biggestBox.inputValue(), '12');
  await tap('Start', box()); await closed(); await p.getByText('Start with the double 12.').waitFor(); assert.equal(await p.locator('tbody tr').count(), 13);
  const domino = async (...ends) => { for (const e of ends) await tap(`Domino end: ${e}`, box()); };
  await tap('Score round 1'); await title('Ann: round 1'); await tap('Save', box()); await box().getByText('or tap Went out').waitFor();
  await domino(5); await tap('Save', box()); await box().getByText('Tap the other end of the last domino').waitFor(); await domino(3); await box().getByText('Tap the other end of the last domino').waitFor({ state: 'detached' });
  await domino('blank', 'blank'); await box().getByText('2 dominoes: 58 points').waitFor();
  await domino(3, 5); await box().getByText('already in the list').waitFor(); await domino(12, 12); await box().getByText('double 12 starts this round').waitFor();
  await domino('blank', 7); await domino(11, 12); await box().getByText('4 dominoes: 88 points').waitFor(); await shot('train');
  await tap('Take back 11 and 12', box()); await box().getByText('3 dominoes: 65 points').waitFor(); await tap('Save', box()); await title('Bo: round 1');
  await tap('Went out: 0', box()); await closed(); assert.deepEqual(await totals(), ['65', '0 ★']);
  await tap('Ann, round 1: 65'); await box().getByText('3 dominoes: 65 points').waitFor(); await tap('Cancel', box()); await closed();
  for (let r = 2; r <= 13; r++) { await tap(`Score round ${r}`); await title(`Ann: round ${r}`); await tap('Went out: 0', box()); await title(`Bo: round ${r}`); await box().getByLabel('Or type the total').fill('6'); await tap('Save', box()); await closed(); if (r === 12) await p.getByText('Start with the double blank.').waitFor(); }
  await p.getByText('Ann won with 65 points').waitFor(); await page('Scores'); assert.deepEqual(await board(4), ['Ann 1 1', 'Bo 0 1']);
  await page('Backup'); await p.evaluate(() => toast('')); const [train] = await Promise.all([p.waitForEvent('download'), tap('Save a backup')]), trainText = fs.readFileSync(await train.path(), 'utf8');
  const offTrack = JSON.parse(trainText); offTrack.state.games.at(-1).scores[0][0].tiles[0] = [3, 13]; await give(JSON.stringify(offTrack)); await p.getByText('Nothing was changed').waitFor();
  await give(trainText); await box().getByText('3 players and 7 games').waitFor(); await tap('Cancel', box()); await closed();

  // Seven players fit on an upright iPad, and the score window needs no scrolling
  await page('Scores'); await tap('New Five Crowns game'); await box().getByLabel('Cy').check();
  for (const n of ['Dee', 'Eli', 'Fay', 'Gus']) await add(n);
  await tap('Start', box()); await closed();
  assert(await p.evaluate(() => { const s = document.querySelector('.scroll'); return s.scrollWidth <= s.clientWidth; }), 'seven players do not fit');
  await p.evaluate(() => { const g = S.games.at(-1); window.crowns = g.id; change(s => { const ids = s.players.map(x => x.id); s.games.push({ id: 'wide', game: 'yahtzee', startedAt: 1, players: ids, ...GAMES.yahtzee.start(ids) }); }); goTo('Scores', 'wide'); });
  assert(await p.evaluate(() => { const s = document.querySelector('.scroll'); return s.scrollWidth <= s.clientWidth; }), 'seven Yahtzee players do not fit');
  await p.evaluate(() => change(s => { const g = s.games.at(-1); s.games[s.games.length - 1] = { id: 'wide', game: 'mexican-train', startedAt: 1, players: g.players, ...GAMES['mexican-train'].start(g.players, 15) }; }));
  assert(await p.evaluate(() => { const s = document.querySelector('.scroll'); return s.scrollWidth <= s.clientWidth; }), 'seven Mexican Train players do not fit');
  await p.evaluate(() => { change(s => { s.games.pop(); }); goTo('Scores', window.crowns); });
  await tap('Score round 1');
  for (const size of [{ width: 810, height: 1080 }, { width: 1080, height: 810 }]) { await p.setViewportSize(size); assert(await box().evaluate(d => d.scrollHeight <= d.clientHeight), `score window scrolls at ${size.width} wide`); }
  await p.setViewportSize({ width: 810, height: 1080 }); await tap('Cancel', box()); await closed();

  // Works with no internet, then notices a new version
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload();
  await ctx.setOffline(true); await p.reload(); await p.getByText('Tap a game to see its total wins').waitFor();
  await page('Backup'); await ctx.setOffline(false); down = true; await tap('Check for updates'); await p.getByText('Make sure the iPad is online').waitFor(); down = false;
  await tap('Check for updates'); await p.getByText('You have the newest version').waitFor();
  const before = await p.evaluate(k => localStorage.getItem(k), 'game-scores');
  newer = 998; await Promise.all([p.waitForEvent('load'), tap('Check for updates')]);
  await p.waitForFunction(async () => (await caches.keys()).join() === 'game-scores-998');
  assert.equal(await p.evaluate(k => localStorage.getItem(k), 'game-scores'), before, 'updating changed the scores');
  newer = 999; await p.evaluate(async () => (await navigator.serviceWorker.ready).update()); await p.getByText('A new version is ready').waitFor();

  await page('Backup'); await Promise.all([p.waitForEvent('load'), tap('Check for updates')]); assert.equal(await p.locator('#update').count(), 0);

  if (shots) { // made-up game for pictures
    await p.evaluate(() => { change(s => { s.games = s.games.slice(0, 7); const g = structuredClone(s.games[0]); g.id = 'pic'; g.scores = g.scores.map((_, r) => r < 5 ? [[12, 0, 31], [0, 18, 24], [27, 40, 0], [0, 9, 33], [16, 0, 21]][r].map(typed => ({ typed })) : [null, null, null]); s.games.push(g); }); goTo('Scores'); });
    await shot('board'); await page('Backup'); await shot('backup'); await page('Scores'); await tap('Continue'); await shot('game');
    await p.evaluate(() => { const g = S.games.find(g => g.game === 'joker-rummy'); change(s => { Object.assign(s.games.find(x => x.id === g.id), { points: [4, 2, 3] }); }); goTo('Scores', g.id); }); await shot('joker');
  }
  await others;
  assert.deepEqual(errors, []);
  await browser.close(); server.close(); console.log('All passed');
})().catch(e => { console.error(e); process.exit(1); });
