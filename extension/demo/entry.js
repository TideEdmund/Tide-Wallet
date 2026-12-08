// DEMO ONLY. Entry point of the panel demo page (demo/build-demo.mjs -> demo/tidemark-panel-demo.html).
// Order matters: shim installs chrome.* and the engine with the fake network, then the real panel src/panel.js.
import './shim.js';
import '../src/panel.js';
