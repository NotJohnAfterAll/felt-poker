import assert from 'node:assert/strict';
import test from 'node:test';
import {
  awardPotToWinner,
  collectStreetBets,
  createRoom,
  executeDelayedAutoBlinds,
  joinRoom,
  leaveRoom,
  performPlayerAction,
  postBlindsForHand,
  rebuyPlayer,
  reconnectRoom,
  startPayout,
  undoLastAction,
  updateTableSettings,
} from './gameEngine';
import { ROOM_TTL_MS, cleanupInactiveRooms, getRoom } from './roomStore';

test('free raise by any amount, side pots, blind rotation, and pending low blind', () => {
  const created = createRoom('Alice', 1000, 'sock-a');
  assert.equal(created.ok, true);
  const code = created.roomCode!;
  const aliceToken = created.playerToken!;
  const aliceId = created.playerId!;

  const bobJoined = joinRoom(code, 'Bob', 'sock-b');
  const bobToken = bobJoined.playerToken!;
  const bobId = bobJoined.playerId!;

  const carolJoined = joinRoom(code, 'Carol', 'sock-c');
  const carolToken = carolJoined.playerToken!;
  const carolId = carolJoined.playerId!;

  // Host sets custom clockwise order: Carol -> Alice (Dealer) -> Bob
  let res = updateTableSettings(code, aliceToken, {
    orderedPlayerIds: [carolId, aliceId, bobId],
    dealerPlayerId: aliceId,
    lowBlind: 10,
  });
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.dealerPlayerId, aliceId);
  assert.equal(res.state?.sbPlayerId, bobId);
  assert.equal(res.state?.bbPlayerId, carolId);

  // Post blinds for Hand #1
  res = postBlindsForHand(code, aliceToken);
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.blindsPosted, true);
  assert.equal(res.state?.players.find((p) => p.id === bobId)?.streetBet, 10);
  assert.equal(res.state?.players.find((p) => p.id === carolId)?.streetBet, 20);
  assert.equal(res.state?.currentHighestBet, 20);

  // Alice raises by ANY amount (+5 -> 25 total)
  res = performPlayerAction({
    roomCode: code,
    playerToken: aliceToken,
    type: 'bet',
    targetStreetBet: 25,
  });
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.currentHighestBet, 25);

  // Host updates Low Blind mid-hand to 25 -> queued as pendingLowBlind for next payout
  res = updateTableSettings(code, aliceToken, { lowBlind: 25 });
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.lowBlind, 10);
  assert.equal(res.state?.pendingLowBlind, 25);

  // Bob calls 25, Carol calls 25 -> street settled
  performPlayerAction({ roomCode: code, playerToken: bobToken, type: 'call' });
  res = performPlayerAction({ roomCode: code, playerToken: carolToken, type: 'call' });
  assert.equal(res.state?.streetSettled, true);
  assert.equal(res.state?.totalPot, 75);

  // Non-interruptive rollover on Street 2
  res = performPlayerAction({ roomCode: code, playerToken: aliceToken, type: 'check' });
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.streetNumber, 2);

  // Undo Street 2 check -> back to Street 1 settled
  res = undoLastAction(code, aliceToken);
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.streetNumber, 1);

  // Explicit collect
  res = collectStreetBets(code, bobToken);
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.streetNumber, 2);

  // Bob goes All-In (975 left -> 1000 total), Carol calls 975 (All-In), Alice folds
  // Wait: let's rebuy Bob or test side pot where Alice has fewer chips!
  // Let's have Alice go All-In for 975, Bob bets 200, Carol folds -> actually all had 1000.
  performPlayerAction({ roomCode: code, playerToken: bobToken, type: 'all-in' });
  performPlayerAction({ roomCode: code, playerToken: carolToken, type: 'call' });
  res = performPlayerAction({ roomCode: code, playerToken: aliceToken, type: 'fold' });
  assert.equal(res.state?.totalPot, 2025);

  // Host awards pot to Carol
  startPayout(code, aliceToken);
  res = awardPotToWinner(code, aliceToken, carolId);
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.handNumber, 2);
  // Blinds wait until the 4s payout splash finishes (executeDelayedAutoBlinds)
  assert.equal(res.state?.blindsPosted, false);
  assert.equal(res.state?.lowBlind, 25);
  assert.equal(res.state?.pendingLowBlind, null);
  assert.equal(res.state?.dealerPlayerId, carolId);
  assert.equal(res.state?.sbPlayerId, carolId);
  assert.equal(res.state?.bbPlayerId, aliceId);

  const afterDelay = executeDelayedAutoBlinds(code, 2);
  assert.ok(afterDelay);
  assert.equal(afterDelay.blindsPosted, true);
  assert.equal(afterDelay.players.find((p) => p.id === carolId)?.streetBet, 25);
  assert.equal(afterDelay.players.find((p) => p.id === aliceId)?.streetBet, 50);

  // Busted Bob can rebuy between/at start of hand
  res = rebuyPlayer(code, bobToken, bobId, 1000);
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.players.find((p) => p.id === bobId)?.stack, 1000);

  // Reconnect works
  const reconnected = reconnectRoom(code, bobToken, 'sock-b-2');
  assert.equal(reconnected.ok, true);

  // Cleanup after 6 hours
  const internalRoom = getRoom(code)!;
  internalRoom.lastActivityAt = Date.now() - (ROOM_TTL_MS + 1000);
  assert.equal(cleanupInactiveRooms().includes(code), true);
  assert.equal(getRoom(code), undefined);
});

test('side pots split cleanly and award in Side Pot -> Main Pot sequence', () => {
  const created = createRoom('Alice', 100, 's1');
  const code = created.roomCode!;
  const aliceToken = created.playerToken!;
  const aliceId = created.playerId!;

  const bob = joinRoom(code, 'Bob', 's2');
  const bobToken = bob.playerToken!;
  const bobId = bob.playerId!;

  const carol = joinRoom(code, 'Carol', 's3');
  const carolToken = carol.playerToken!;
  const carolId = carol.playerId!;

  // Give Bob and Carol bigger stacks before hand starts
  rebuyPlayer(code, aliceToken, bobId, 400); // Bob: 500
  rebuyPlayer(code, aliceToken, carolId, 400); // Carol: 500

  // Alice all-in 100, Bob bets 300, Carol calls 300
  performPlayerAction({ roomCode: code, playerToken: aliceToken, type: 'all-in' });
  performPlayerAction({ roomCode: code, playerToken: bobToken, type: 'bet', targetStreetBet: 300 });
  const afterCall = performPlayerAction({ roomCode: code, playerToken: carolToken, type: 'call' });

  assert.equal(afterCall.state?.pots.length, 2);
  assert.deepEqual(afterCall.state?.pots[0], {
    id: 'main',
    label: 'Main Pot',
    amount: 300,
    eligiblePlayerIds: [aliceId, bobId, carolId].sort(),
  });
  assert.deepEqual(afterCall.state?.pots[1], {
    id: 'side-1',
    label: 'Side Pot 1',
    amount: 400,
    eligiblePlayerIds: [bobId, carolId].sort(),
  });

  // Start payout: prompts Side Pot 1 first, then Main Pot
  let res = startPayout(code, aliceToken);
  assert.equal(res.state?.payoutState?.remainingPots[0].id, 'side-1');

  // Cannot award Side Pot 1 to Alice (not eligible)
  const invalid = awardPotToWinner(code, aliceToken, aliceId);
  assert.equal(invalid.res.ok, false);

  // Award Side Pot 1 to Bob (400) -> round NOT closed yet, so handTransition stays unchanged
  const prevTransitionId = res.state?.handTransition?.id ?? null;
  res = awardPotToWinner(code, aliceToken, bobId);
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.payoutState?.remainingPots[0].id, 'main');
  assert.equal(res.state?.handTransition?.id ?? null, prevTransitionId);

  // Award Main Pot to Alice (300) -> all pots awarded, round closes with full awards list!
  res = awardPotToWinner(code, aliceToken, aliceId);
  assert.equal(res.res.ok, true);
  assert.equal(res.state?.handNumber, 2);
  assert.equal(res.state?.handTransition?.awards.length, 2);
  assert.deepEqual(
    res.state?.handTransition?.awards.map((a) => ({
      label: a.label,
      winnerName: a.winnerName,
      amount: a.amount,
    })),
    [
      { label: 'Side Pot 1', winnerName: 'Bob', amount: 400 },
      { label: 'Main Pot', winnerName: 'Alice', amount: 300 },
    ]
  );

  // Alice got 300 (minus any auto-posted blind if she's SB/BB on Hand 2), Bob got 600 total
  const aliceAfter = res.state!.players.find((p) => p.id === aliceId)!;
  const bobAfter = res.state!.players.find((p) => p.id === bobId)!;
  assert.equal(aliceAfter.stack + aliceAfter.streetBet, 300);
  assert.equal(bobAfter.stack + bobAfter.streetBet, 600);
});

test('leaveRoom works cleanly even after auto-blinds post or mid-hand fold', () => {
  const created = createRoom('Alice', 1000, 's1');
  const code = created.roomCode!;
  const aliceToken = created.playerToken!;

  const bob = joinRoom(code, 'Bob', 's2');
  const bobToken = bob.playerToken!;

  const carol = joinRoom(code, 'Carol', 's3');
  const carolToken = carol.playerToken!;
  const carolId = carol.playerId!;

  // Post blinds: Alice=D, Bob=SB(10), Carol=BB(20)
  postBlindsForHand(code, aliceToken);

  // Carol (BB) leaves before anyone acts -> unacted blinds refunded and Alice/Bob re-blinded heads-up!
  const leftPreAction = leaveRoom(code, carolToken);
  assert.equal(leftPreAction.res.ok, true);
  assert.equal(leftPreAction.state?.players.length, 2);
  assert.equal(leftPreAction.state?.players.some((p) => p.id === carolId), false);
  assert.equal(leftPreAction.state?.totalPot, 30);

  // Alice calls/bets voluntarily, then Bob folds and leaves mid-hand -> Bob's contribution stays in totalPot!
  performPlayerAction({ roomCode: code, playerToken: aliceToken, type: 'bet', targetStreetBet: 50 });
  performPlayerAction({ roomCode: code, playerToken: bobToken, type: 'fold' });
  const totalBeforeBobLeave = getRoom(code)!.players.reduce((s, p) => s + p.totalHandContribution, 0);
  const leftMidHand = leaveRoom(code, bobToken);
  assert.equal(leftMidHand.res.ok, true);
  assert.equal(leftMidHand.state?.players.length, 1);
  assert.equal(leftMidHand.state?.totalPot, totalBeforeBobLeave);
});
