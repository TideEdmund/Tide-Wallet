// Non-EVM networks: key derivation vectors, addresses and checksums, transaction encoding (BIP143, Solana message, Tron protobuf,
// Stellar XDR) on published vectors and on real mainnet transactions (test/fixtures/nonevm-live.json, public data
// taken from blockstream.info / api.trongrid.io / horizon.stellar.org / api.mainnet-beta.solana.com), sending through fake nodes
// (test/fakes/fake-nonevm.js) and the whole engine. No network access.   node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mnemonicToSeedSync } from '@scure/bip39';
import { mnemonicToAccount } from 'viem/accounts';
import { base58, base64 } from '@scure/base';
import { ed25519 } from '@noble/curves/ed25519';
import { slip10Ed25519, bip32Secp, PATHS } from '../src/core/nonevm/derive.js';
import { hexOf, fromHex, toUnits, fromUnits } from '../src/core/nonevm/bytes.js';
import * as btc from '../src/core/nonevm/btc.js';
import * as sol from '../src/core/nonevm/sol.js';
import * as tron from '../src/core/nonevm/tron.js';
import * as xlm from '../src/core/nonevm/xlm.js';
import { makeAdapters, checkAddress, addressFor, keysFor } from '../src/core/nonevm/adapters.js';
import { NONEVM, TOKENS } from '../src/core/chains.js';
import { createEngine } from '../src/core/engine.js';
import { createNonEvmFake } from './fakes/fake-nonevm.js';

const ABANDON = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const F = JSON.parse(fs.readFileSync(new URL('./fixtures/nonevm-live.json', import.meta.url), 'utf8'));
const seedA = mnemonicToSeedSync(ABANDON);

// ---------------- key derivation: published vectors ----------------
test('BIP84 vector: "abandon … about" m/84\'/0\'/0\'/0/0 = bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu (BIP-0084)', () => {
  assert.equal(btc.p2wpkhAddress(bip32Secp(seedA, PATHS.bitcoin(0)).publicKey), 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
  assert.equal(PATHS.bitcoin(3), "m/84'/0'/3'/0/0");
});
test('SLIP-0010 ed25519 test vector 1 (seed 000102…0f): m/0\' chain code, private and public key', () => {
  const k = slip10Ed25519(fromHex('000102030405060708090a0b0c0d0e0f'), "m/0'");
  assert.equal(hexOf(k.chainCode), '8b59aa11380b624e81507a27fedda59fea6d0b779a778918a2fd3590e16e9c69');
  assert.equal(hexOf(k.privateKey), '68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3');
  assert.equal(hexOf(k.publicKey), '8c8a13df77a28f3445213a0f432fde644acaa215fc72dcdf300d5efaa85d350c');
  assert.throws(() => slip10Ed25519(seedA, "m/44'/501'/0'/0"), /hardened/);
});
test('SEP-0005 test 1 (Stellar): "illness spike …" m/44\'/148\'/0..2\' addresses and secrets', () => {
  const s = mnemonicToSeedSync('illness spike retreat truth genius clock brain pass fit cave bargain toe');
  const want = [['GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6', 'SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN'],
    ['GBAW5XGWORWVFE2XTJYDTLDHXTY2Q2MO73HYCGB3XMFMQ562Q2W2GJQX', 'SCEPFFWGAG5P2VX5DHIYK3XEMZYLTYWIPWYEKXFHSK25RVMIUNJ7CTIS'],
    ['GAY5PRAHJ2HIYBYCLZXTHID6SPVELOOYH2LBPH3LD4RUMXUW3DOYTLXW', 'SDAILLEZCSA67DUEP3XUPZJ7NYG7KGVRM46XA7K5QWWUIGADUZCZWTJP']];
  want.forEach(([g, sec], i) => { const k = slip10Ed25519(s, PATHS.stellar(i)); assert.equal(xlm.addrOf(k.publicKey), g); assert.equal(xlm.secretOf(k.privateKey), sec); });
});
test('Solana: "abandon … about" m/44\'/501\'/0\'/0\' = HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk (Phantom/Solflare default path)', () => {
  // The vector is widely published for this path (Phantom, Solflare, Ledger Live "Solana" use m/44'/501'/i'/0'); SLIP-0010 is verified above
  assert.equal(sol.addrOf(slip10Ed25519(seedA, PATHS.solana(0)).publicKey), 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk');
});
test('Tron: "abandon … about" m/44\'/195\'/0\'/0/0 = TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH; same 20 bytes as the viem EVM address of that key', () => {
  // TronLink / Ledger path; the 20 address bytes = keccak(pubkey) as in Ethereum: checked against an independent viem derivation on the same path
  const t = tron.addrFromPub(bip32Secp(seedA, PATHS.tron(0)).publicKey);
  assert.equal(t, 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH');
  assert.equal('0x' + hexOf(tron.addrToBytes(t).slice(1)), mnemonicToAccount(ABANDON, { path: "m/44'/195'/0'/0/0" }).address.toLowerCase());
  assert.equal(tron.bytesToAddr(fromHex('41a614f803b6fd780986a42c78ec9c7f77e6ded13c')), 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', 'USDT contract hex ↔ base58check');
});
test('addressFor: different accounts give different addresses; keys never leave as anything but bytes', () => {
  const a0 = NONEVM.map(c => addressFor(c.id, seedA, 0)), a1 = NONEVM.map(c => addressFor(c.id, seedA, 1));
  assert.deepEqual(a0, ['bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH', xlm.addrOf(slip10Ed25519(seedA, PATHS.stellar(0)).publicKey)]);
  a1.forEach((x, i) => assert.notEqual(x, a0[i]));
  assert.equal(keysFor('bitcoin', seedA, 0).privateKey.length, 32);
});

// ---------------- addresses and checksums ----------------
test('addresses: Bitcoin bech32/bech32m/base58check, bad checksums, testnet and cross-network refused', () => {
  for (const a of ['bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'BC1QCR8TE4KR609GCAWUTMRZA0J4XV80JY8Z306FYU', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
    'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0', 'bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3']) assert.ok(checkAddress('bitcoin', a).ok, a);
  assert.match(checkAddress('bitcoin', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyv').error, /checksum/);
  assert.match(checkAddress('bitcoin', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306Fyu').error, /Mixed/);
  assert.match(checkAddress('bitcoin', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb').error, /checksum/);
  assert.match(checkAddress('bitcoin', 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx').error, /testnet/);
  assert.match(checkAddress('bitcoin', '0x' + 'ab'.repeat(20)).error, /EVM .* address, not Bitcoin/);
  assert.match(checkAddress('bitcoin', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t').error, /Tron address, not Bitcoin/);
  assert.match(checkAddress('bitcoin', 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0').warn, /P2TR/);
});
test('addresses: Solana base58 32 bytes, Tron base58check, Stellar StrKey CRC16; bad checksums and wrong families refused', () => {
  assert.ok(checkAddress('solana', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk').ok);
  assert.match(checkAddress('solana', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dq').error, /Not a Solana address/);
  assert.match(checkAddress('solana', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472u').error, /32 bytes/);
  assert.match(checkAddress('solana', '0x' + 'ab'.repeat(20)).error, /EVM .* address, not Solana/);
  assert.match(checkAddress('solana', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu').error, /Bitcoin address, not Solana/);
  assert.match(checkAddress('solana', sol.ataOf('HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')).warn, /program-derived/);
  assert.ok(checkAddress('tron', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t').ok);
  assert.match(checkAddress('tron', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u').error, /checksum/);
  assert.match(checkAddress('tron', '0x' + 'ab'.repeat(20)).error, /EVM .* address, not Tron/);
  assert.ok(checkAddress('stellar', 'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6').ok);
  assert.match(checkAddress('stellar', 'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ7').error, /checksum/);
  assert.match(checkAddress('stellar', 'SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN').error, /SECRET/);
  assert.match(checkAddress('stellar', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk').error, /Solana address, not Stellar/);
  assert.equal(xlm.crc16xmodem(new TextEncoder().encode('123456789')), 0x31c3, 'CRC-16/XMODEM check value');
});

// ---------------- Bitcoin: BIP143 and a real transaction ----------------
test('BIP143 native P2WPKH example: hashPrevouts, hashSequence, hashOutputs, sighash of input 1', () => {
  const tx = btc.parse('0100000002fff7f7881a8099afa6940d42d1e7f6362bec38171ea3edf433541db4e4ad969f0000000000eeffffffef51e1b804cc89d182d279655c3aa89e815b1b309fe287d9b2b55d57b90ec68a0100000000ffffffff02202cb206000000001976a9148280b37df378db99f66f85c95a783a76ac7a6d5988ac9093510d000000001976a9143bde42dbee7e4dbe6a21b2d50ce2f0167faa815988ac11000000');
  const h = btc.sighashP2wpkh(tx, 1, btc.hash160(fromHex('025476c2e83188368da1ff3e292e7acafcdb3566bb0ad253f62fc70f07aeee6357')), 600000000);
  assert.equal(hexOf(h.hashPrevouts), '96b827c8483d4e9b96712b6713a7b68d6e8003a781feba36c31143470b4efd37');
  assert.equal(hexOf(h.hashSequence), '52b0a642eea2fb7ae638c36f6252b6750293dbe574a806984b8e4d8548339a3b');
  assert.equal(hexOf(h.hashOutputs), '863ef3e1a92afbfdb97f31ad0fc7683ee943e9abcf2501590ff8f6551f47e5e5');
  assert.equal(hexOf(h.hash), 'c37af31116d1b27caf68aae9e3ac82f1477929014d5b917657d0eb49478cb670');
});
test('Bitcoin mainnet tx (fixture): parse → serialize is byte-exact, txid matches, every P2WPKH signature verifies with the prevout amounts', () => {
  const tx = btc.parse(F.btc.hex);
  assert.equal(hexOf(btc.serialize(tx)), F.btc.hex); assert.equal(btc.txid(tx), F.btc.txid);
  assert.ok(btc.verifyP2wpkh(tx, F.btc.prevouts.map(p => p.value)));
  assert.ok(!btc.verifyP2wpkh(tx, F.btc.prevouts.map((p, i) => p.value + (i === 0 ? 1 : 0))), 'a different amount breaks the BIP143 signature');
});
test('Bitcoin: coin selection (largest first, confirmed only), change to self, dust goes to fee, RBF on, signatures verify', () => {
  const k = bip32Secp(seedA, PATHS.bitcoin(0)), me = btc.p2wpkhAddress(k.publicKey);
  const U = [{ txid: 'aa'.repeat(32), vout: 0, value: 50000, confirmed: true }, { txid: 'bb'.repeat(32), vout: 1, value: 120000, confirmed: true }, { txid: 'cc'.repeat(32), vout: 0, value: 900000, confirmed: false }];
  const p = btc.selectCoins(U, 100000, 10, 'p2wpkh'); assert.equal(p.inputs.length, 1); assert.equal(p.inputs[0].value, 120000); assert.equal(p.change, 120000 - 100000 - p.fee); assert.equal(p.fee, btc.vsizeOf(1, ['p2wpkh', 'p2wpkh']) * 10);
  const big = btc.selectCoins(U, 200000, 10, 'p2wpkh'); assert.equal(big.error, 'FUNDS', 'unconfirmed coins are not spent');
  const dust = btc.selectCoins(U, 120000 - btc.vsizeOf(1, ['p2wpkh']) * 10 - 100, 10, 'p2wpkh'); assert.equal(dust.change, 0); assert.equal(dust.dustToFee, 100);
  const t = btc.buildSigned({ priv: k.privateKey, pub: k.publicKey, inputs: p.inputs, to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', amount: 100000, change: p.change });
  const tx = btc.parse(t.hex); assert.equal(btc.txid(tx), t.txid); assert.equal(tx.version, 2); assert.equal(tx.ins[0].sequence, 0xfffffffd, 'RBF');
  assert.equal(hexOf(tx.outs[0].script), '76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac'); assert.equal(tx.outs[0].value, 100000);
  assert.equal(hexOf(tx.outs[1].script), hexOf(btc.decodeAddress(me).script), 'change back to the same bc1q address');
  assert.ok(btc.verifyP2wpkh(tx, [120000]));
});

// ---------------- Solana ----------------
test('Solana ATA: derived address equals the real USDC token account of mainnet owners (fixture)', () => {
  assert.ok(F.solana.ata.length >= 1);
  for (const x of F.solana.ata) assert.equal(sol.ataOf(x.owner, x.mint), x.ata, x.owner);
});
test('Solana legacy message: SOL transfer bytes (header, key order, blockhash, System transfer data) and signature', () => {
  const k = slip10Ed25519(seedA, PATHS.solana(0)), from = sol.addrOf(k.publicKey), to = 'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6'.slice(0, 0) + base58.encode(new Uint8Array(32).fill(9)), bh = base58.encode(new Uint8Array(32).fill(7));
  const m = sol.compileMessage(from, [sol.ix.transfer(from, to, 1500000n)], bh);
  const want = new Uint8Array([1, 0, 1, 3, ...base58.decode(from), ...new Uint8Array(32).fill(9), ...new Uint8Array(32), ...new Uint8Array(32).fill(7), 1, 2, 2, 0, 1, 12, 2, 0, 0, 0, 0x60, 0xe3, 0x16, 0, 0, 0, 0, 0]);
  assert.equal(hexOf(m.bytes), hexOf(want));
  const tx = sol.signTx(m, k.privateKey), raw = base64.decode(tx.base64);
  assert.equal(raw[0], 1); assert.ok(ed25519.verify(raw.slice(1, 65), raw.slice(65), base58.decode(from)));
  assert.equal(sol.checkIntent(m.bytes, { kind: 'sol', from, to, amount: 1500000n }), null);
  assert.match(sol.checkIntent(m.bytes, { kind: 'sol', from, to: from, amount: 1500000n }), /recipient/);
  assert.match(sol.checkIntent(m.bytes, { kind: 'sol', from, to, amount: 1500001n }), /amount/);
  assert.deepEqual(Array.from(sol.shortVec(300)), [0xac, 0x02]);
});
test('Solana SPL: createIdempotent + transferChecked, accounts ordered signer-writable → writable → readonly; intent check catches a swapped recipient', () => {
  const k = slip10Ed25519(seedA, PATHS.solana(0)), from = sol.addrOf(k.publicKey), to = F.solana.ata[0].owner, mint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', bh = base58.encode(new Uint8Array(32).fill(3));
  const src = sol.ataOf(from, mint), dst = sol.ataOf(to, mint);
  const m = sol.compileMessage(from, [sol.ix.createAtaIdempotent(from, dst, to, mint), sol.ix.transferChecked(src, mint, dst, from, 2500000n, 6)], bh);
  const p = sol.parseMessage(m.bytes);
  assert.deepEqual(p.header, [1, 0, 5]);
  assert.equal(p.keys[0], from, 'fee payer first');
  assert.ok([dst, src].every(x => p.keys.slice(1, 3).includes(x)), 'both token accounts writable');
  assert.ok([to, mint, sol.SYSTEM, sol.TOKEN, sol.ATA_PROGRAM].every(x => p.keys.slice(3).includes(x)), 'read-only accounts after');
  assert.deepEqual(Array.from(p.ins[1].data), [12, 0xa0, 0x25, 0x26, 0, 0, 0, 0, 0, 6]);
  assert.equal(sol.checkIntent(m.bytes, { kind: 'spl', from, mint, dstAta: dst, amount: 2500000n, decimals: 6 }), null);
  assert.match(sol.checkIntent(m.bytes, { kind: 'spl', from, mint, dstAta: sol.ataOf(F.solana.ata[1].owner, mint), amount: 2500000n, decimals: 6 }), /recipient/);
});

// ---------------- Tron ----------------
test('Tron mainnet txs (fixture): raw_data decodes and re-encodes byte-exact, txID = sha256(raw), signature recovers the owner', () => {
  for (const k of ['trx', 'usdt']) {
    const x = F.tron[k], raw = fromHex(x.raw_data_hex), d = tron.decodeRaw(raw);
    assert.equal(hexOf(tron.encodeRaw(d)), x.raw_data_hex, k); assert.equal(tron.txIdOf(raw), x.txID, k);
    assert.equal(tron.recoverSigner(raw, fromHex(x.signature[0])), tron.bytesToAddr(fromHex(x.owner)), k);
  }
  const u = tron.decodeRaw(fromHex(F.tron.usdt.raw_data_hex)); assert.equal(u.type, 31); assert.equal(tron.bytesToAddr(u.contract), 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'); assert.equal(u.feeLimit, F.tron.usdt.fee_limit);
});
test('Tron: own TRX / USDT raw_data verifies; a tampered node response (recipient, amount, contract, fee limit, extra contract, memo) is refused', () => {
  const k = bip32Secp(seedA, PATHS.tron(0)), me = tron.addrFromPub(k.publicKey), to = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'.slice(0, 0) + tron.bytesToAddr(fromHex('41' + 'ab'.repeat(20))), ev = tron.bytesToAddr(fromHex('41' + 'cd'.repeat(20)));
  const ref = { refBlockBytes: fromHex('5058'), refBlockHash: fromHex('f2ac3572f815caa1'), expiration: 1764000060000, timestamp: 1764000000000 };
  const trx = tron.encodeRaw({ type: 1, owner: tron.addrToBytes(me), to: tron.addrToBytes(to), amount: 2500000n, ...ref });
  const want = { kind: 'trx', owner: me, to, amount: 2500000n, now: 1764000000000 };
  assert.equal(tron.verifyRaw(trx, want), null);
  const node = (o) => tron.encodeRaw({ type: 1, owner: tron.addrToBytes(me), to: tron.addrToBytes(to), amount: 2500000n, ...ref, ...o });
  assert.match(tron.verifyRaw(node({ to: tron.addrToBytes(ev) }), want), /recipient/);
  assert.match(tron.verifyRaw(node({ amount: 25000000n }), want), /amount/);
  assert.match(tron.verifyRaw(node({ owner: tron.addrToBytes(ev) }), want), /sender/);
  assert.match(tron.verifyRaw(node({ memo: new TextEncoder().encode('x') }), want), /memo/);
  const c11 = tron.pbDecode(trx).find(x => x.f === 11).v, two = new Uint8Array([...trx, 0x5a, ...(c11.length < 128 ? [c11.length] : [(c11.length & 0x7f) | 0x80, c11.length >> 7]), ...c11]);
  assert.match(tron.verifyRaw(two, want), /exactly one contract/);
  const usdt = (o) => tron.encodeRaw({ type: 31, owner: tron.addrToBytes(me), contract: tron.addrToBytes(tron.USDT), data: tron.trc20TransferData(tron.addrToBytes(to), 7000000n), ...ref, feeLimit: 30000000, ...o });
  const wu = { kind: 'trc20', owner: me, to, amount: 7000000n, contract: tron.USDT, maxFeeLimit: 30000000, now: 1764000000000 };
  assert.equal(tron.verifyRaw(usdt(), wu), null);
  assert.match(tron.verifyRaw(usdt({ data: tron.trc20TransferData(tron.addrToBytes(ev), 7000000n) }), wu), /recipient or the amount/);
  assert.match(tron.verifyRaw(usdt({ contract: tron.addrToBytes(ev) }), wu), /contract/);
  assert.match(tron.verifyRaw(usdt({ feeLimit: 1000000000 }), wu), /fee limit/);
  assert.match(tron.verifyRaw(usdt({ callValue: 5n }), wu), /sends TRX/);
  // node answer from the fixture (someone else's USDT transfer) is not ours
  assert.match(tron.verifyRaw(fromHex(F.tron.usdt.raw_data_hex), { ...wu, now: 0 }), /sender/);
  const s = tron.signRaw(trx, k.privateKey); assert.equal(tron.recoverSigner(trx, s.signature), me); assert.ok([0, 1].includes(s.signature[64]));
});

// ---------------- Stellar ----------------
test('Stellar mainnet envelopes (fixture): payment (USDC/Circle) and create_account decode, re-encode byte-exact, hash and signature verify', () => {
  for (const k of ['payment', 'create']) {
    const x = F.stellar[k], e = xlm.decodeEnvelope(x.envelope_xdr);
    assert.equal(hexOf(xlm.txHash(e.txXdr)), x.hash, k); assert.ok(xlm.verifyEnvelope(e), k);
    assert.equal(hexOf(xlm.encodeTx({ source: e.source, fee: e.fee, seq: e.seq, minTime: e.minTime, maxTime: e.maxTime, memo: e.memo, ops: e.ops })), hexOf(e.txXdr), k);
    assert.equal(e.ops[0].dest, x.to); assert.equal(fromUnits(e.ops[0].amount, 7), String(Number(x.amount)));
  }
  assert.equal(xlm.decodeEnvelope(F.stellar.payment.envelope_xdr).ops[0].asset.issuer, xlm.USDC_ISSUER);
});
test('Stellar XDR: own payment with memo text / id and create_account; signature over sha256(networkId || ENVELOPE_TYPE_TX || tx)', () => {
  const k = slip10Ed25519(seedA, PATHS.stellar(0)), me = xlm.addrOf(k.publicKey), dest = 'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6';
  assert.equal(hexOf(xlm.NETWORK_ID), '7ac33997544e3175d266bd022439b22cdb16508c01163f26e5cb2a3e1045a979');
  for (const [memo, op] of [[{ type: 'text', value: 'deposit 42' }, { type: 'payment', dest, asset: { native: true }, amount: 25000000n }], [{ type: 'id', value: '18446744073709551615' }, { type: 'payment', dest, asset: { code: 'USDC', issuer: xlm.USDC_ISSUER }, amount: 1234567n }], [{ type: 'none' }, { type: 'create_account', dest, amount: 10000000n }]]) {
    const txXdr = xlm.encodeTx({ source: me, fee: 100, seq: 5n, minTime: 0, maxTime: 1764000300, memo, ops: [op] }), env = xlm.signEnvelope(txXdr, k.privateKey, k.publicKey), d = xlm.decodeEnvelope(env.xdr);
    assert.equal(d.source, me); assert.deepEqual(d.memo, memo.type === 'none' ? { type: 'none' } : memo); assert.equal(d.ops[0].type, op.type); assert.equal(d.ops[0].amount, op.amount); assert.ok(xlm.verifyEnvelope(d));
    assert.equal(hexOf(d.sigs[0].hint), hexOf(k.publicKey.slice(28)));
  }
  assert.ok(!xlm.verifyEnvelope({ ...xlm.decodeEnvelope(xlm.signEnvelope(xlm.encodeTx({ source: me, fee: 100, seq: 5n, memo: { type: 'none' }, ops: [{ type: 'create_account', dest, amount: 10000000n }] }), k.privateKey, k.publicKey).xdr) }, new Uint8Array(32)), 'other network id: signature does not apply');
  assert.match(xlm.checkMemo({ type: 'text', value: 'x'.repeat(29) }).error, /28 bytes/); assert.match(xlm.checkMemo({ type: 'id', value: '12a' }).error, /whole number/);
});

// ---------------- adapters through fake nodes ----------------
const tok = id => TOKENS[id];
function adapters(fake) { return makeAdapters(NONEVM, tok, { fetch: fake.fetch, now: () => 1764000000000 }); }
test('Bitcoin adapter: balance, fee presets, quote and a broadcast the node accepts (BIP143 checked); fallback node when the primary is down', async () => {
  const fake = createNonEvmFake({ down: ['mempool.space'] }), A = adapters(fake), k = keysFor('bitcoin', seedA, 0), me = btc.p2wpkhAddress(k.publicKey);
  fake.fundBtc(me, 0.002); fake.fundBtc(me, 0.0005);
  assert.equal((await A.bitcoin.balances(me)).BTC, 250000n);
  const r = await A.bitcoin.feeRates(); assert.deepEqual([r.slow, r.normal, r.fast], [5, 9, 13], 'Esplora /fee-estimates rounded up on the fallback');
  const q = await A.bitcoin.quote({ from: me, to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', token: 'BTC', units: 150000n, level: 'fast' });
  assert.deepEqual(q.errors, []); assert.equal(q.feeRate, 13); assert.match(q.notes[0], /Change goes back to your own address/);
  const sent = await A.bitcoin.send(q.plan, k);
  const log = fake.state.log[0]; assert.equal(sent.hash, log.hash); assert.equal(log.tx.outs[0].value, 150000); assert.equal(log.fee, Number(q.fee));
  assert.ok(fake.state.calls.some(c => c.startsWith('blockstream.info')), 'fallback used');
  const dust = await A.bitcoin.quote({ from: me, to: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', token: 'BTC', units: 200n });
  assert.match(dust.errors.join(), /dust/);
});
test('Solana adapter: SOL send signed and accepted; USDC to a wallet without a token account creates it and shows the rent; rent rules', async () => {
  const fake = createNonEvmFake(), A = adapters(fake), k = keysFor('solana', seedA, 0), me = sol.addrOf(k.publicKey), to = F.solana.ata[0].owner;
  fake.sol(me, 0.5, 20);
  const b = await A.solana.balances(me); assert.equal(b.SOL, 500000000n); assert.equal(b.USDC, 20000000n);
  const tiny = await A.solana.quote({ from: me, to, token: 'SOL', units: 1000n }); assert.match(tiny.errors.join(), /new Solana account needs at least 0.00089088 SOL/);
  const q = await A.solana.quote({ from: me, to, token: 'SOL', units: 100000000n }); assert.deepEqual(q.errors, []); assert.equal(q.fee, 5000n);
  const r = await A.solana.send(q.plan, k); assert.equal(fake.state.log[0].hash, r.hash);
  const u = await A.solana.quote({ from: me, to: F.solana.ata[1].owner, token: 'USDC', units: 5000000n }); assert.deepEqual(u.errors, []);
  assert.equal(u.rent, 2039280n); assert.match(u.notes.join(), /creates it and pays its rent of 0.00203928 SOL/);
  await A.solana.send(u.plan, k); assert.equal((await A.solana.balances(F.solana.ata[1].owner)).USDC, 5000000n);
  const ta = await A.solana.quote({ from: me, to: sol.ataOf(F.solana.ata[1].owner, 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), token: 'USDC', units: 1n }); assert.match(ta.errors.join(), /token account, not a wallet/);
});
test('Tron adapter: USDT fee note "up to X TRX" from energy; too little TRX is refused; TRX to a new address burns 1 TRX activation', async () => {
  const fake = createNonEvmFake(), A = adapters(fake), k = keysFor('tron', seedA, 0), me = tron.addrFromPub(k.publicKey), to = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'.slice(0, 0) + tron.bytesToAddr(fromHex('41' + '12'.repeat(20)));
  fake.tron(me, 3, 50); fake.tron(to, 1, 0);
  const q = await A.tron.quote({ from: me, to, token: 'USDT', units: 10000000n });
  assert.equal(q.energy, 130285); assert.match(q.notes.join(' '), /about 13.0285 TRX, up to 19.543 TRX \(fee limit\)/);
  assert.match(q.errors.join(), /Not enough TRX to pay for energy and bandwidth: about 13.0285 TRX is needed, you have 3 TRX/);
  fake.tron(me, 40, 50);
  const q2 = await A.tron.quote({ from: me, to, token: 'USDT', units: 10000000n }); assert.deepEqual(q2.errors, []);
  const r = await A.tron.send(q2.plan, k); const L = fake.state.log[0]; assert.equal(L.hash, r.hash); assert.equal(L.raw.feeLimit, q2.plan.feeLimit);
  const fresh = tron.bytesToAddr(fromHex('41' + '34'.repeat(20)));
  const t = await A.tron.quote({ from: me, to: fresh, token: 'TRX', units: 2000000n }); assert.match(t.notes.join(), /not activated yet: this send activates it and burns 1.1 TRX/);
});
test('Stellar adapter: create_account for a new address (≥ 1 XLM), USDC needs a trustline, memo goes into the signed envelope, reserve kept', async () => {
  const fake = createNonEvmFake(), A = adapters(fake), k = keysFor('stellar', seedA, 0), me = xlm.addrOf(k.publicKey), fresh = 'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6', other = 'GBAW5XGWORWVFE2XTJYDTLDHXTY2Q2MO73HYCGB3XMFMQ562Q2W2GJQX';
  fake.xlm(me, 20, 10); fake.xlm(other, 5);
  const small = await A.stellar.quote({ from: me, to: fresh, token: 'XLM', units: 5000000n }); assert.match(small.errors.join(), /at least 1 XLM/);
  const c = await A.stellar.quote({ from: me, to: fresh, token: 'XLM', units: 20000000n }); assert.deepEqual(c.errors, []); assert.equal(c.plan.op, 'create_account');
  await A.stellar.send(c.plan, k); assert.equal(fake.state.log[0].env.ops[0].type, 'create_account');
  const u = await A.stellar.quote({ from: me, to: other, token: 'USDC', units: 10000000n }); assert.match(u.errors.join(), /no USDC trustline/);
  const all = await A.stellar.quote({ from: me, to: other, token: 'XLM', units: 175000000n }); assert.match(all.errors.join(), /must stay as the reserve/);
  const p = await A.stellar.quote({ from: me, to: other, token: 'XLM', units: 10000000n, memo: { type: 'id', value: '987654' } }); assert.deepEqual(p.errors, []); assert.match(p.notes.join(), /reserve of 1.5 XLM/);
  await A.stellar.send(p.plan, k); assert.deepEqual(fake.state.log[1].env.memo, { type: 'id', value: '987654' });
  const nm = await A.stellar.quote({ from: me, to: other, token: 'XLM', units: 10000000n }); assert.match(nm.warnings.join(), /Exchanges usually need a memo/);
});

// ---------------- the whole engine ----------------
function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
async function engine() {
  const fake = createNonEvmFake(), store = mem(), session = mem(); const t = 1764000000000;
  const rpc = c => ({ getBalance: async () => 0n, readContract: async () => 0n, multicall: async ({ contracts }) => contracts.map(() => ({ status: 'success', result: 0n })) });
  const E = createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000, nonevm: makeAdapters(NONEVM, tok, { fetch: fake.fetch, now: () => t }) });
  await E.importVault(ABANDON, 'correct horse 1');
  return { E, fake, store, session };
}
test('engine: accounts get Bitcoin / Solana / Tron / Stellar addresses from the phrase; only addresses on disk; balances and prices list them', async () => {
  const { E, fake, store } = await engine();
  const w = (await E.listWallets())[0];
  assert.deepEqual([w.addresses.bitcoin, w.addresses.solana, w.addresses.tron], ['bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH']);
  assert.equal(w.paths.solana, "m/44'/501'/0'/0'"); assert.equal(w.paths.stellar, "m/44'/148'/0'");
  const r2 = await E.createWallet('two'); assert.equal(r2.addresses.bitcoin, addressFor('bitcoin', seedA, 1));
  const disk = JSON.stringify([...store.m.entries()]);
  for (const id of ['bitcoin', 'solana', 'tron', 'stellar']) { const k = keysFor(id, seedA, 0); assert.ok(!disk.includes(hexOf(k.privateKey)) && !disk.includes(base58.encode(k.privateKey)), id + ' key not on disk'); }
  assert.ok(!disk.includes(hexOf(seedA)), 'seed not on disk');
  fake.fundBtc(w.addresses.bitcoin, 0.01); fake.sol(w.addresses.solana, 2, 7); fake.tron(w.addresses.tron, 100, 9); fake.xlm(w.addresses.stellar, 30, 4);
  const b = await E.getBalances();
  assert.deepEqual(b.assets.map(a => a.chain + ':' + a.symbol + ':' + a.balance), ['bitcoin:BTC:0.01', 'solana:SOL:2', 'solana:USDC:7', 'tron:TRX:100', 'tron:USDT:9', 'stellar:XLM:30', 'stellar:USDC:4']);
  assert.equal(b.totalUsd, 20, 'stablecoins counted at $1 before prices');
  assert.equal((await E.listTokens('solana')).map(t => t.symbol).join(), 'SOL,USDC,USDT');
  const fav = await E.toggleFavorite({ chain: 'solana', address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' }); assert.ok(fav.ok && fav.favorite);
  assert.deepEqual((await E.getFavorites('solana')).map(t => t.symbol), ['USDC']);
});
test('engine: send on Bitcoin — wrong-network address refused; quote shows mainnet, fee in BTC; execute broadcasts and logs a pending send', async () => {
  const { E, fake } = await engine(), w = (await E.listWallets())[0];
  fake.fundBtc(w.addresses.bitcoin, 0.01);
  const bad = await E.transferQuote({ chain: 'bitcoin', asset: 'BTC', to: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', amount: 0.001 }); assert.equal(bad.code, 'BAD_ADDRESS'); assert.match(bad.message, /Tron address, not Bitcoin/);
  assert.equal((await E.checkAddress('bitcoin', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyv')).ok, false);
  assert.match((await E.checkAddress('base', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu')).error, /Bitcoin address, not an EVM one/);
  const q = await E.transferQuote({ chain: 'bitcoin', asset: 'BTC', to: '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', amount: 0.004, feeLevel: 'slow' });
  assert.deepEqual(q.errors, []); assert.equal(q.mainnet, true); assert.equal(q.fee.symbol, 'BTC'); assert.equal(q.fee.level, 'slow'); assert.ok(q.fee.gasNative > 0 && q.fee.gasNative < 0.0001);
  const r = await E.transferExecute(q.id); assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.hash, fake.state.log[0].hash); assert.match(r.explorer, /^https:\/\/mempool\.space\/tx\//);
  const a = (await E.getActivity(5))[0]; assert.equal(a.chain, 'bitcoin'); assert.equal(a.status, 'pending'); assert.equal(a.hash, r.hash);
  const h = await E.getChainHistory('bitcoin'); assert.ok(h.ok); assert.equal(h.items[0].hash, r.hash); assert.equal(h.items[0].dir, 'out');
});
test('engine: agents stay on EVM — a non-EVM chain is refused with a clear message; swaps on Tron say soon', async () => {
  const { E } = await engine();
  const ag = await E.createAgent({ name: 'bot', dailyLine: 10, chains: ['base-sepolia', 'solana'] }); assert.ok(ag.ok);
  assert.deepEqual((await E.listAgents())[0].chains, ['base-sepolia'], 'solana is dropped from the agent chains');
  const r = await E.agentPropose({ agentId: ag.id, chain: 'solana', amount: 1, to: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', source: 's' });
  assert.equal(r.code, 'BAD_ARG'); assert.match(r.message, /EVM networks only.*Solana/);
  assert.match((await E.dryRun(ag.id, { type: 'pay', chain: 'tron', amount: 1, to: 'x' })).message, /EVM networks only/);
  const s = await E.swapQuote({ chain: 'tron', from: 'TRX', to: 'USDT', amount: 1 }); assert.equal(s.code, 'NO_DEX'); assert.match(s.message, /Swaps on Tron — soon/);
});
test('engine: locked wallet cannot quote or read history; contacts accept checked non-EVM addresses', async () => {
  const { E } = await engine();
  assert.ok((await E.saveContact({ name: 'cold', chain: 'bitcoin', address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu' })).ok);
  assert.match((await E.saveContact({ name: 'bad', chain: 'stellar', address: '0x' + 'ab'.repeat(20) })).message, /EVM .* address, not Stellar/);
  assert.equal((await E.listContacts())[0].address, 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
  await E.lock();
  assert.equal((await E.transferQuote({ chain: 'solana', asset: 'SOL', to: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', amount: 1 })).code, 'LOCKED');
  assert.equal((await E.getChainHistory('solana')).code, 'LOCKED');
});
test('units: decimal strings to integer units and back without floats', () => {
  assert.equal(toUnits('0.00000001', 8), 1n); assert.equal(toUnits('1.5', 9), 1500000000n); assert.throws(() => toUnits('1.123', 2)); assert.equal(fromUnits(123450000n, 8), '1.2345'); assert.equal(fromUnits(0n, 6), '0');
});
