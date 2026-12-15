import assert from 'node:assert/strict';
import test from 'node:test';
import { calculatePots, getPayoutOrder } from './calculatePots';

test('returns empty array when no chips contributed', () => {
  const pots = calculatePots([
    { id: 'p1', totalHandContribution: 0, isFolded: false },
    { id: 'p2', totalHandContribution: 0, isFolded: false },
  ]);
  assert.deepEqual(pots, []);
});

test('computes single main pot when all active contributors match', () => {
  const pots = calculatePots([
    { id: 'p1', totalHandContribution: 100, isFolded: false },
    { id: 'p2', totalHandContribution: 100, isFolded: false },
    { id: 'p3', totalHandContribution: 25, isFolded: true },
  ]);
  assert.deepEqual(pots, [
    {
      id: 'main',
      label: 'Main Pot',
      amount: 225,
      eligiblePlayerIds: ['p1', 'p2'],
    },
  ]);
});

test('splits main pot and one side pot for single short all-in', () => {
  const pots = calculatePots([
    { id: 'p1', totalHandContribution: 50, isFolded: false },
    { id: 'p2', totalHandContribution: 200, isFolded: false },
    { id: 'p3', totalHandContribution: 200, isFolded: false },
    { id: 'p4', totalHandContribution: 30, isFolded: true },
  ]);
  assert.deepEqual(pots, [
    {
      id: 'main',
      label: 'Main Pot',
      amount: 180,
      eligiblePlayerIds: ['p1', 'p2', 'p3'],
    },
    {
      id: 'side-1',
      label: 'Side Pot 1',
      amount: 300,
      eligiblePlayerIds: ['p2', 'p3'],
    },
  ]);
});

test('splits multiple side pots for staggered all-ins', () => {
  const pots = calculatePots([
    { id: 'p1', totalHandContribution: 40, isFolded: false },
    { id: 'p2', totalHandContribution: 100, isFolded: false },
    { id: 'p3', totalHandContribution: 250, isFolded: false },
    { id: 'p4', totalHandContribution: 250, isFolded: false },
  ]);
  assert.deepEqual(pots, [
    {
      id: 'main',
      label: 'Main Pot',
      amount: 160,
      eligiblePlayerIds: ['p1', 'p2', 'p3', 'p4'],
    },
    {
      id: 'side-1',
      label: 'Side Pot 1',
      amount: 180,
      eligiblePlayerIds: ['p2', 'p3', 'p4'],
    },
    {
      id: 'side-2',
      label: 'Side Pot 2',
      amount: 300,
      eligiblePlayerIds: ['p3', 'p4'],
    },
  ]);

  assert.deepEqual(
    getPayoutOrder(pots).map((p) => p.id),
    ['side-2', 'side-1', 'main']
  );
});

test('merges excess folded contribution into highest eligible pot', () => {
  const pots = calculatePots([
    { id: 'p1', totalHandContribution: 200, isFolded: true },
    { id: 'p2', totalHandContribution: 100, isFolded: false },
    { id: 'p3', totalHandContribution: 100, isFolded: false },
  ]);
  assert.deepEqual(pots, [
    {
      id: 'main',
      label: 'Main Pot',
      amount: 400,
      eligiblePlayerIds: ['p2', 'p3'],
    },
  ]);
});
