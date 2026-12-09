// window.tide: provider for AI agent pages. Runs in the page world (MAIN world); no keys and no engine here:
// a request goes via window.postMessage to the extension content script, and from there to the service worker.
//   await window.tide.request({ method: 'tide_connect', params: { name, reason } })
// Methods: tide_connect, tide_info, tide_propose, tide_swap, tide_check, tide_status, tide_disconnect,
// tide_plan, tide_plans, tide_plan_cancel, tide_order, tide_orders, tide_order_cancel, tide_report, tide_x402 (see docs/AGENT-API.md).
(function () {
  'use strict';
  if (window.tide) return;
  var CH = 'tidemark-v1', n = 0, pending = new Map();
  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.ch !== CH || e.data.dir !== 'in') return;
    var p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data.r); }
  });
  function request(args) {
    args = args || {};
    return new Promise(function (resolve) {
      var id = ++n; pending.set(id, resolve);
      window.postMessage({ ch: CH, dir: 'out', id: id, method: String(args.method || ''), params: args.params || {} }, location.origin);
    });
  }
  var provider = Object.freeze({ isTide: true, version: '1', request: request });
  Object.defineProperty(window, 'tide', { value: provider, writable: false, configurable: false, enumerable: true });
  window.dispatchEvent(new Event('tide#initialized'));
})();
