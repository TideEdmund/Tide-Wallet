// Bridge: page (window.tide) <-> service worker. Isolated world of the content script.
// Passes only known methods and only plain data (JSON). The service worker takes the page origin from Chrome, not from here.
// Registered by bg.js only on sites the owner connected (chrome.scripting); may be injected into an already open tab; a second copy does not start.
(function () {
  'use strict';
  if (window.__tideBridge) return; window.__tideBridge = true;            // isolated world: the page cannot see this marker
  var CH = 'tidemark-v1', METHODS = ['tide_connect', 'tide_info', 'tide_propose', 'tide_swap', 'tide_check', 'tide_status', 'tide_disconnect',
    'tide_plan', 'tide_plans', 'tide_plan_cancel', 'tide_order', 'tide_orders', 'tide_order_cancel', 'tide_report', 'tide_x402'];
  var port = null, inflight = new Set();
  function reply(id, r) { window.postMessage({ ch: CH, dir: 'in', id: id, r: r }, location.origin); }
  function getPort() {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'tm-page' });
    port.onMessage.addListener(function (m) { if (!m || typeof m.id !== 'number') return; inflight.delete(m.id); reply(m.id, m.r); });
    port.onDisconnect.addListener(function () {
      port = null;
      inflight.forEach(function (id) { reply(id, { ok: false, code: 'UNAVAILABLE', message: 'Tide Wallet restarted. Try again.' }); }); inflight.clear();
    });
    return port;
  }
  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.ch !== CH || e.data.dir !== 'out') return;
    var id = e.data.id, method = e.data.method;
    if (typeof id !== 'number') return;
    if (METHODS.indexOf(method) < 0) { reply(id, { ok: false, code: 'BAD_METHOD', message: 'Unknown method. Use one of: ' + METHODS.join(', ') }); return; }
    var params;
    try { params = JSON.parse(JSON.stringify(e.data.params || {})); if (typeof params !== 'object' || Array.isArray(params)) params = {}; } catch (x) { params = {}; }
    try { inflight.add(id); getPort().postMessage({ id: id, method: method, params: params }); }
    catch (x) { inflight.delete(id); reply(id, { ok: false, code: 'UNAVAILABLE', message: 'Tide Wallet is not reachable. Reload the page.' }); }
  });
})();
