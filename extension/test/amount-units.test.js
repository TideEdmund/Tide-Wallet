// v0.2.2: dollar amount input ("ETH ⇄ $"): the pure conversion helpers of wallet/wallet.js (TidemarkWallet.amountUnits)
// and the engine guard for a mainnet agent created from the connect sheet (realFunds).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ctx = { window: {} }; ctx.window.window = ctx.window;
vm.runInNewContext(fs.readFileSync(path.resolve(DIR, '../../wallet/wallet.js'), 'utf8'), ctx);
const U = ctx.window.TidemarkWallet.amountUnits;

test('usdToCoin: $1 of ETH at $3000 = 0.00033333 (8 decimals, rounded down)', () => {
  assert.equal(U.usdToCoin(1, 3000, 18, 0), 0.00033333);
  assert.ok(U.usdToCoin(1, 3000, 18, 0) * 3000 <= 1);
});

test('usdToCoin: stablecoin 1:1 with 6 decimals; no price or no amount = 0', () => {
  assert.equal(U.usdToCoin(25.5, 1, 6, 0), 25.5);
  assert.equal(U.usdToCoin(0.1234567, 1, 6, 0), 0.123456);
  assert.equal(U.usdToCoin(10, 0, 18, 1), 0);
  assert.equal(U.usdToCoin(0, 3000, 18, 1), 0);
  assert.equal(U.usdToCoin('abc', 3000, 18, 1), 0);
  assert.equal(U.usdToCoin(-5, 3000, 18, 1), 0);
});

test('usdToCoin: never above the balance when the shown balance (rounded to cents) is typed', () => {
  // balance 0.0041 ETH at $3000 = $12.30 exactly; 0.00410001 would be one unit more: the exact balance comes back
  assert.equal(U.usdToCoin(12.3, 3000, 18, 0.0041), 0.0041);
  // balance worth $12.3449 shown as $12.34: typing it gives the whole balance, not 0.00411333
  const bal = 12.3449 / 3000;
  assert.equal(U.usdToCoin(12.34, 3000, 18, bal), bal);
  // a real overspend (much more than the balance) stays as typed: the quote then says "not enough"
  assert.equal(U.usdToCoin(100, 3000, 18, bal), 0.03333333);
});

test('usdToCoin: token decimals below 8 are respected (BTC 8, USDC 6, XLM 7)', () => {
  assert.equal(U.usdToCoin(1, 97000, 8, 0), 0.00001030);
  assert.equal(U.usdToCoin(1, 0.4, 7, 0), 2.5);
  assert.equal(U.usdToCoin(1 / 3, 1, 6, 0), 0.333333);
});

test('coinToUsd: cents, rounded; floorDec never rounds up', () => {
  assert.equal(U.coinToUsd(0.0006, 3000), 1.8);
  assert.equal(U.coinToUsd(1.004, 1), 1);
  assert.equal(U.coinToUsd(0, 3000), 0);
  assert.equal(U.coinToUsd(1, 0), 0);
  assert.equal(U.floorDec(0.123456789, 6), 0.123456);
  assert.equal(U.floorDec(0.3, 8), 0.3);
  assert.equal(U.floorDec(1.99999999999, 2), 1.99);
  assert.equal(U.floorDec(-1, 2), 0);
});

test('round trip: coin -> $ -> coin stays within one cent and never above the coin amount', () => {
  for (const [c, p, d] of [[0.0123, 3012.55, 18], [5, 1, 6], [0.5, 150.12, 9], [0.00042, 97000, 8]]) {
    const u = U.coinToUsd(c, p), back = U.usdToCoin(u, p, d, c);
    assert.ok(back <= c + 1e-12, 'not above the balance ' + [c, p, back]);
    assert.ok(Math.abs(back * p - c * p) < 0.011, 'within a cent ' + [c, p, back]);
  }
});
