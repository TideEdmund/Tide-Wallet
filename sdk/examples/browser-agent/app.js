// Data feed buyer: connect, show limits, buy one feed for 2 USDC, show refused / pending / sent clearly.
(function () {
  'use strict';
  var SDK = window.TideAgentSDK, Q0 = new URLSearchParams(location.search);
  // ?chain=base&price=1 for a small mainnet check; default: Base Sepolia, 2 USDC
  var CHAIN = /^[a-z0-9-]{2,24}$/.test(Q0.get('chain') || '') ? Q0.get('chain') : 'base-sepolia';
  var PRICE = Math.min(1000, Math.max(0.01, Number(Q0.get('price')) || 2));
  var $ = function (id) { return document.getElementById(id); };
  var tide = null, provider = null, busy = false, timer = null;
  $('origin').textContent = location.origin;
  var q = Q0; if (q.get('to')) $('seller').value = q.get('to');
  var bb = document.getElementById('buybtn'); if (bb) bb.textContent = 'Buy feed · ' + PRICE + ' USDC';

  function state(cls, text) { var el = $('prov'); el.className = 'state ' + (cls || ''); el.querySelector('p').textContent = text; }
  function cell(label, value) { var d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = value; s.textContent = label; d.append(b, s); return d; }
  function usd(x) { return x == null ? 'off' : x + ' USDC'; }

  function answer(kind, title, big, text, note) {
    var a = $('answer'); a.hidden = false; a.className = 'card answer is-' + kind;
    $('atitle').textContent = title; $('abig').textContent = big; $('atext').textContent = text || ''; $('anote').textContent = note || '';
  }

  async function showLimits() {
    var L = await tide.limits();
    var g = $('limgrid'); g.textContent = '';
    g.append(cell('today left', usd(L.remaining.today)), cell('ask owner above', usd(L.approveAbove)), cell('per payment', usd(L.perTxLimit)),
      cell('week left', usd(L.remaining.week)), cell('hours', L.hours ? L.hours.from + '–' + L.hours.to : 'any time'), cell('networks', L.chains.join(', ') || '—'));
    $('lims').hidden = false; $('buy').hidden = false;
    if (!$('seller').value) { var a = L.allowlist.find(function (x) { return x.chain === CHAIN; }); if (a) $('seller').value = a.address; }
    return L;
  }

  async function init() {
    try { provider = await SDK.waitForTide({ timeout: 2500 }); }
    catch (e) { state('is-wait', e.message); $('howto').hidden = false; return; }
    $('howto').hidden = true;
    tide = new SDK.TideAgent(provider);
    tide.on('status', function (e) {
      if (e.phase === 'pending') $('cstate').textContent = 'Waiting for the owner to approve in Tide Wallet…';
      if (e.phase === 'retry') $('cstate').textContent = 'Wallet busy, retrying (' + e.code + ')…';
    });
    var i = await tide.info();
    if (i.connected) { connected(); return; }
    state('is-wait', 'Tide Wallet is here. Connect this page as an agent.');
    $('connect').disabled = !!i.pending; if (i.pending) $('cstate').textContent = 'A connection request is waiting for the owner.';
  }
  async function connected() {
    state('is-ok', 'Connected. The wallet decides every payment by the owner\'s rails.');
    $('connect').disabled = true; $('connect').textContent = 'Connected'; $('cstate').textContent = '';
    try { await showLimits(); } catch (e) { answer('refused', 'Could not read limits', e.code, e.message); }
  }

  $('connect').addEventListener('click', async function () {
    $('connect').disabled = true;
    try { await tide.requestConnect({ name: 'Data feed buyer', reason: 'buys one data feed for 2 USDC' }); connected(); }
    catch (e) { $('cstate').textContent = e.code + ': ' + e.message; $('connect').disabled = e.code === 'SITE_NOT_ALLOWED'; }
  });

  function params() { return { chain: CHAIN, amount: PRICE, to: $('seller').value.trim(), source: 'seller price list', what: 'data feed, 24 h' }; }

  $('checkbtn').addEventListener('click', async function () {
    if (busy) return; busy = true;
    try {
      var c = await tide.check(params());
      var label = c.estimate ? 'Check · local estimate (the wallet decides)' : 'Check · by the wallet, nothing sent';
      if (c.verdict === 'allowed') answer('sent', label, 'Would pass', 'All rails would let this payment through now.', c.note);
      else if (c.verdict === 'needs_approval') answer('wait', label, 'Would wait for the owner', SDK.explainRefusal('NEEDS_APPROVAL'), c.note);
      else answer('refused', label, 'Would be refused <' + (c.rail || '?') + '> ' + (c.code || ''), SDK.explainRefusal(c.code), c.note);
    } catch (e) { answer('refused', 'Error · nothing sent', e.code, e.message); }
    busy = false;
  });

  $('buybtn').addEventListener('click', async function () {
    if (busy) return; busy = true; $('buybtn').disabled = true; clearInterval(timer);
    var key = 'feed-' + new Date().toISOString().slice(0, 10) + '-' + $('seller').value.trim().toLowerCase();   // one feed per day per seller
    try {
      var r = await tide.pay(Object.assign(params(), { idempotencyKey: key }));
      if (r.status === 'pending') {
        var tick = function () { var s = Math.max(0, Math.ceil((r.expiresAt - Date.now()) / 1000)); answer('wait', 'Waiting for the owner · <lighthouse>', s + ' s left', 'Above the owner\'s threshold: the owner approves or cancels in Tide Wallet. No answer means nothing is sent.'); };
        tick(); timer = setInterval(tick, 500);
        r = await r.wait(); clearInterval(timer);
      }
      show(r);
    } catch (e) {
      clearInterval(timer);
      answer('refused', 'Not sent · ' + (e.retryable ? 'try again later' : 'error'), e.code, e.message, e.retryable ? 'Nothing was sent. The wallet was busy, locked or offline.' : '');
    }
    try { await showLimits(); } catch (e) { /* */ }
    busy = false; $('buybtn').disabled = false;
  });

  function show(r) {
    if (r.status === 'sent') {
      var h = r.receipt && r.receipt.hash;
      answer('sent', 'Sent' + (r.replayed ? ' (already bought today: same idempotency key, not paid again)' : ''), 'Feed unlocked', h ? 'Transaction ' + h : 'Receipt in Tide Wallet.', h ? 'https://sepolia.basescan.org/tx/' + h : '');
    } else if (r.status === 'refused') {
      answer('refused', 'Refused by the wallet · <' + (r.rail || '?') + '>', r.code, r.message, SDK.explainRefusal(r.code) + ' This agent will not retry or work around it.');
    } else if (r.status === 'cancelled') answer('refused', 'Cancelled', 'Owner said no', r.message || 'Nothing was sent.');
    else if (r.status === 'expired') answer('refused', 'Expired', 'No answer in time', r.message || 'Nothing was sent.');
    else answer('wait', 'Unknown', r.status, r.message || 'Check Tide Wallet activity.');
  }

  window.addEventListener('tide#initialized', function () { if (!tide) init(); });
  init();
})();
