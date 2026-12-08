// Extension icons from mark 07 (logo/tidemark-favicon.svg): PNG 16/32/48/128. Needs playwright (NODE_PATH).
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const svg = fs.readFileSync(path.resolve(__dirname, '../../logo/tidemark-favicon.svg'), 'utf8');
  const b = await chromium.launch(); const p = await b.newPage();
  for (const n of [16, 32, 48, 128]) {
    await p.setViewportSize({ width: n, height: n });
    await p.setContent('<style>html,body{margin:0;background:transparent}svg{display:block;width:' + n + 'px;height:' + n + 'px}</style>' + svg);
    await p.screenshot({ path: path.resolve(__dirname, '../static/icons/' + n + '.png'), omitBackground: true });
  }
  await b.close(); console.log('icons ok');
})();
