# Tide Wallet — пакет для подачи в Chrome Web Store (v0.2.0)

Тексты для полей Developer Dashboard — на английском (в блоках кода, копировать как есть). Заметки владельцу — по-русски.
Перед отправкой сверить с официальными страницами Google: **Program Policies**, **Privacy practices / Limited Use**, **Prepare your extension**, **Troubleshooting violations** — они меняются.

---

## 0. Что загружать (всё уже лежит в репозитории)

| Поле Dashboard | Файл | Как пересобрать |
|---|---|---|
| Package (zip) | `extension/release/tide-wallet-0.2.0.zip` (≈ 900 KB, 182 файла) | `CHAT_PROXY=https://api.tidewallet.cc npm run pack` |
| Store icon 128×128 | `extension/store/icon-128.png` (знак 96×96 + поле 16 px) | `node demo/build-demo.mjs && NODE_PATH=… node tools/store-assets.cjs` |
| Screenshots 1280×800 (5) | `extension/store/screenshot-01-home.png`, `-02-rails`, `-03-approve`, `-04-report`, `-05-chat` (без названий сетей в подписях; один аккаунт, агенты на Base) | `node demo/build-demo.mjs && NODE_PATH=… node tools/store-shots.cjs store` |
| Small promo tile 440×280 | `extension/store/promo-small-440x280.png` | то же |
| Marquee 1400×560 (опционально) | `extension/store/marquee-1400x560.png` | то же |

Проверка релиза одной командой: `node tools/check-release.mjs` (+ `--smoke` с `NODE_PATH` к playwright — грузит релизную сборку в Chromium, обычный импорт кошелька, чат при недоступном прокси).
После `npm run pack` в `dist/` лежит РЕЛИЗ; для e2e верните dev: `node build.mjs`.

Скриншоты: панель снята с демо-страницы (`demo/tidemark-panel-demo.html` — тот же `panel.js` + `wallet.js`, поддельная сеть), кошелёк создан обычным импортом фразы (не Skip), балансы мейннетов — образцы, агенты — образцы демо (в тестовой сети Base Sepolia, как у агентов по умолчанию). Демо-меток на кадрах нет. Логотипы сторонних брендов — только логотипы сетей и монет внутри UI.

---

## 1. Store listing

**Name:** `Tide Wallet` (из manifest)

**Summary** (из manifest, 126 из 132):
```
Self-custody crypto wallet with rails for AI agents: you set the limits, agents spend inside them and ask before big payments.
```

**Category:** `Tools` (запасной вариант — Productivity). **Language:** `English`.

**Detailed description:**
```
Tide Wallet is a self-custody crypto wallet built for the moment your AI agent needs to pay. You draw the line; the agent spends below it, and anything above it waits for you.

YOUR WALLET
• Create a wallet with a 12-word recovery phrase, or import one. The phrase is encrypted with your password and never leaves your browser.
• Many popular networks in one wallet: EVM networks and several other major blockchains. Each account has its own address on each network, all from the same recovery phrase. AI agents pay on EVM networks only.
• One balance across networks, with prices and 24h change. Each coin carries a badge of its network.
• Send, receive (with a QR code) and swap. A swap has a minimum you will receive, or nothing is swapped. Every mainnet confirmation says "Mainnet · real funds".
• Contacts, activity history, auto-lock, and restore with your recovery phrase if you forget the password.

RAILS FOR AI AGENTS
Every agent gets five rails, checked before anything is signed:
• switch: pause or stop an agent; optional working hours and temporary access (1 hour, 1 day, 7 days)
• chart: the networks and addresses it may pay
• sounding: a price source is required
• buoy: a limit per payment and daily, weekly and monthly spending lines; a payment that would cross one is refused whole
• lighthouse: above your threshold, a payment waits for your Approve or Cancel. No answer means not sent. With the panel closed you get a notification with both buttons.
Templates (Careful, Standard, Open), a 7-day spending report per agent and a "Stop all agents" button.

PLANS YOU APPROVE ONCE
An agent can ask to run a plan: regular purchases, rebalancing, a recurring payment, or a limit order. You approve it once, with a hard budget; every step still passes all five rails, and you can pause or cancel it at any time. Tide Wallet does not predict prices and promises no returns.

AGENT SITES, ONLY WHERE YOU SAY SO
Tide Wallet runs on a website only after you press "Connect this site" and allow that one site in Chrome's prompt. You see the real site address and set its rails. Disconnecting the site removes the access.

WALLET ASSISTANT
A built-in chat answers questions about the wallet and prepares cards: swap, send, pause an agent, or change a rail shown as was → now. It only proposes: every change happens on your click. It never signs and never asks for your recovery phrase. Without a connection it answers on your device.

PRIVACY
No analytics, no tracking, no ads. Prices come from a public price API that never receives your address. The chat sends your messages and a short wallet summary, never your address, phrase, password or keys. Details: https://tidewallet.cc/#docs/privacy

Not financial advice. Crypto transactions are irreversible: check the address and the network. Start with small amounts.
```

**Homepage URL:** `https://tidewallet.cc`
**Support URL:** `https://tidewallet.cc` (или страница поддержки на ленде, если появится) · **Support email:** `support@tidewallet.cc`
**Privacy policy URL:** `https://tidewallet.cc/#docs/privacy` (страницу делает отдельный агент на ленде — проверить, что открывается до отправки).

---

## 2. Privacy practices (вкладка Privacy)

### Single purpose
```
Tide Wallet is a self-custody crypto wallet for multiple blockchains: it holds the user's keys locally and lets the user, and AI-agent websites the user explicitly connects, make payments and swaps only within spending limits ("rails") set by the user.
```

### Permission justifications

| Permission | Justification (вставить как есть) |
|---|---|
| `storage` | `Stores the encrypted wallet vault, account addresses, agent rails, contacts, settings and the encrypted chat history on the device (chrome.storage.local). While the wallet is unlocked, the decrypted key material is kept only in chrome.storage.session and is cleared when the wallet locks.` |
| `sidePanel` | `The wallet interface opens in the Chrome side panel, so the user can keep the wallet next to the page of an AI agent they are watching.` |
| `alarms` | `Locks the wallet after the user's idle time, expires payment approval requests after their time limit, and pauses agents whose temporary access has ended, also while the panel is closed.` |
| `notifications` | `When a connected AI-agent site asks to connect or asks for a payment above the user's approval threshold and the wallet panel is closed, shows a notification with Approve and Cancel buttons. No other notifications are shown.` |
| `scripting` | `Registers the small window.tide bridge script only on websites the user connected with "Connect this site" (after Chrome's permission prompt for that site), and unregisters it when the site is disconnected. There are no static content scripts.` |
| `activeTab` | `When the user opens the wallet from the toolbar, pre-fills the address of the current tab in "Connect this site". Only the tab's origin is used; page content is not read.` |

| Host permissions | Justification |
|---|---|
| 34 hosts: public RPC endpoints of supported EVM networks (`https://mainnet.base.org/*`, `https://ethereum-rpc.publicnode.com/*`, `https://eth.drpc.org/*`, … — полный список в manifest) | `Public JSON-RPC endpoints of the 17 supported EVM networks (15 EVM mainnets and the Base Sepolia and Sepolia test networks): a main and a backup endpoint per network. The wallet uses them only to read balances, estimate fees, get swap quotes and broadcast transactions the user signed. They receive the wallet address and the signed transactions, never keys or passwords. The list is fixed at build time and the build refuses any other host.` |
| `https://mempool.space/*`, `https://blockstream.info/*` | `Bitcoin: public block explorer APIs (Esplora), main and backup. Used only to read the balance and unspent outputs of the user's Bitcoin address, fee rates (slow / normal / fast), transaction status and history, and to broadcast a transaction the user signed in the extension. They receive the Bitcoin address and the signed transaction, never keys.` |
| `https://api.mainnet-beta.solana.com/*`, `https://solana-rpc.publicnode.com/*` | `Solana: public JSON-RPC endpoints, main and backup. Used only to read SOL and token (USDC, USDT) balances of the user's Solana address, the recent blockhash and fee, signature status and history, and to send a transaction the user signed in the extension. They receive the Solana address and the signed transaction, never keys.` |
| `https://api.trongrid.io/*`, `https://tron-rpc.publicnode.com/*` | `Tron: public HTTP API endpoints (TronGrid, backup publicnode), no API key. Used only to read TRX and USDT balances, account resources (energy, bandwidth) and network fee parameters, a recent block for the transaction reference, transaction status and history, and to broadcast a transaction the user signed (the wallet builds and checks it locally). They receive the Tron address and the signed transaction, never keys.` |
| `https://horizon.stellar.org/*`, `https://horizon.stellar.lobstr.co/*` | `Stellar: public Horizon API servers, main (Stellar Development Foundation) and backup. Used only to read XLM and USDC balances, the account sequence and reserve, whether the recipient exists and has a USDC trustline, fee statistics, transaction status and history, and to submit a transaction the user signed. They receive the Stellar address and the signed transaction, never keys.` |
| `https://coins.llama.fi/*` | `Public price API (DefiLlama coins). Returns USD prices and 24h change for coins shown on mainnets. The request never contains the wallet address: the wallet always asks for the same fixed list of built-in tokens, so it does not reveal what the user holds. No cookies are sent.` |
| Optional: `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*` | `Requested one site at a time, only when the user presses "Connect this site" and approves Chrome's prompt for that exact origin. It lets the window.tide bridge run on that AI-agent site so the site can propose payments that the wallet checks against the user's rails. The bridge does not read page content. Disconnecting the site removes the permission.` |

Узлы Bitcoin / Solana / Tron / Stellar — публичные, без ключей API; основной и запасной на каждую сеть, оба в CSP `connect-src` и host_permissions (build.mjs и check-release это проверяют). Bitcoin: один адрес на аккаунт (BIP84), **сдача возвращается на тот же адрес** — проще и видно в истории, но наблюдатель связывает платежи (меньше приватности, чем новые адреса сдачи); это написано в листе отправки. Агенты в этих сетях не платят (только EVM).

Сервер чата `https://api.tidewallet.cc` — **не** host permission: он есть только в CSP `connect-src` (запросы из service worker, сервер отвечает CORS для id расширения). Если ревью спросит про него — это «Personal communications» ниже.

### Remote code
`No, I am not using remote code.`
```
All JavaScript is bundled in the package. The extension CSP is script-src 'self'; there is no eval, no new Function, no remote scripts or modules. Network requests return data only (JSON-RPC results, prices, chat text), never code.
```
Проверено: `tools/check-release.mjs` (grep по релизной сборке: нет `eval(`, `new Function(`, `importScripts(http…`, `<script src=http…`, динамических `import(http…)`; CSP без `unsafe-eval`).

### Data usage — что отмечать (строго по коду)

«Сбор» в форме Google = данные покидают устройство (к разработчику или третьим лицам).

| Категория в форме | Отметить | Почему (по коду) |
|---|---|---|
| Personally identifiable information | Нет | имя, email, адрес и т. п. не запрашиваются |
| Health information | Нет | — |
| **Financial and payment information** | **Да** | адрес кошелька (EVM, а для Bitcoin / Solana / Tron / Stellar — адрес этой сети) и подписанные пользователем транзакции уходят на публичный узел выбранной сети (RPC / Esplora / Horizon / TronGrid) — без этого кошелёк не работает. В чат уходят символы монет на балансе с округлёнными суммами |
| Authentication information | Нет | пароль и фраза остаются на устройстве (пароль не хранится и не передаётся, фраза зашифрована локально). Если хотите перестраховаться — можно отметить, но по факту не передаются |
| **Personal communications** | **Да** | текст, который пользователь пишет в чат кошелька, уходит на сервер чата (api.tidewallet.cc) и через него — провайдеру ИИ-модели для ответа. Режим «Offline only» в настройках чата отключает отправку. Перед первой отправкой чат показывает предупреждение (что уходит и что не уходит никогда) с кнопками Continue / Offline only: до нажатия на сервер ничего не уходит (prominent disclosure + consent) |
| Location | Нет | — |
| Web history | Нет | — |
| User activity | Нет | кликов, нажатий, посещений не собираем; аналитики нет |
| Website content | Нет | мост `window.tide` на подключённых сайтах страницы не читает |

**Сертификации** (поставить все три галочки — верно по коду):
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

Что уходит на сервер чата (для текста политики): последние сообщения чата (до 20, по 2000 символов), упомянутые монеты, символы монет на балансе текущей сети с суммами, округлёнными до 4 значащих цифр, текущая сеть, краткая сводка агентов (имя, пауза, траты за день/неделю/месяц, лимиты — без адресов и сайтов), ожидающие одобрения в кратком виде (получатель только как «contact <name>» / «on allow-list» / «unknown address»), последние события кратко, имена аккаунтов и имена контактов с сетями (без адресов). Адреса и 64-символьные hex-строки в тексте заменяются заглушками; сообщение, похожее на фразу восстановления, не отправляется и не сохраняется. Никогда не уходят: адрес кошелька, адреса контактов и получателей, хэши транзакций, подключённые сайты, фраза, пароль, ключи. История чата хранится на устройстве в зашифрованном виде.

---

## 3. Test instructions (поле для ревьюера)
```
No account or login is needed. The test networks Base Sepolia and Sepolia are enough to review every feature; no funds are required.
1. Click the toolbar icon to open the side panel. "Create a new wallet": set any 8+ character password, write down the 12 words, confirm three of them.
2. Home shows balances (zero for a new wallet), the network picker and Swap / Send / Receive.
3. Agents tab -> New agent: set a daily line and an approval threshold. In the agent card, "Try a payment" to "An address not on the chart" shows a refusal by the <chart> rail without sending anything.
4. AI tab (wallet assistant): ask "how do rails work?" or "set <agent name> daily line to 50 USDC" to get a was -> now card; nothing changes until you press Apply. If the chat server is unreachable, the chat answers offline on the device.
5. Agent sites: open any https page, then Menu -> Connected sites -> Connect this site and allow the site in Chrome's prompt. Only then does the page get window.tide. Disconnect removes the access.
6. Lock (menu), then "Forgot password?" on the unlock screen: restore with the recovery phrase or erase the wallet.
```

---

## 4. Чек-лист владельца (сделать самому)

1. **Аккаунт разработчика** Chrome Web Store: разовый регистрационный взнос $5, Google-аккаунт с **двухэтапной аутентификацией** (без неё публикация не пройдёт). Лучше отдельный аккаунт проекта, а не личный.
2. **Профиль разработчика**: публичное имя (Tide Wallet), контактный email `support@tidewallet.cc` (подтвердить письмом), при публикации в ЕС — декларация **trader / non-trader** (DSA); trader требует адрес и телефон, которые станут публичными.
3. **Домен** `tidewallet.cc`: до отправки ленд и `https://tidewallet.cc/#docs/privacy` должны открываться. Опционально — подтвердить домен в **Google Search Console** тем же аккаунтом и привязать его к расширению как официальный сайт (значок «verified publisher»/официальный сайт в карточке).
4. **Сервер чата**: развернуть прокси на `https://api.tidewallet.cc` с ключом модели в `.env` сервера (не в расширении). После первой загрузки zip в Dashboard появится **ID расширения** → на сервере `ALLOWED_ORIGINS=chrome-extension://<id>`. Без этого чат просто работает офлайн (проверено: запрос падает, ответ — локальный, ошибок страницы нет), но в форме Privacy всё равно отмечать «Personal communications», потому что сборка будет отправлять, как только сервер оживёт.
5. **Загрузить**: zip, иконку, 5 скриншотов, промо 440×280 (+ marquee по желанию), тексты из разделов 1–3, Privacy policy URL.
6. **Visibility**: сначала можно Unlisted или Public с **отложенной публикацией** (publish manually after approval), чтобы выпуск совпал с анонсом.
7. Время ревью: **может занять от нескольких дней**; для новых аккаунтов, кошельков и широких разрешений бывает дольше. Подавать заранее.

### Чего опасаться на ревью кошелька
- **Host permissions.** С 0.2.7 обязательных host permissions **нет** (`host_permissions: []`): все RPC, узлы Bitcoin / Solana / Tron / Stellar, coins.llama.fi и сервер чата отвечают по CORS, поэтому при установке Chrome не показывает список сайтов. Куда расширение может ходить, жёстко задаёт CSP `connect-src` (сборка проверяет). В панели разработчика удалите обоснование для host permissions, если поле осталось. Опциональные `https://*/*` и localhost — только для сайтов агентов, по запросу владельца на каждый origin.
- **Описание.** Без обещаний дохода, «гарантий безопасности», «audited», без списков ключевых слов и чужих брендов как приманки (сети перечислены как факт поддержки). Не использовать логотипы/названия других кошельков.
- **Соответствие описания и кода.** Всё, что заявлено (чат, цены, RPC), раскрыто в Privacy practices и политике; расхождение — частая причина отказа.
- **Remote code** — нет (проверено скриптом), CSP строгая.
- **Политика конфиденциальности** обязательна (финансовые данные + переписка с чатом) и должна быть доступна по URL без входа.
- **Фишинг-проверки**: кошельки иногда проверяют на сходство с известными брендами. Имя/иконка свои — ок.
- Отказ приходит письмом с кодом нарушения (например, Purple Potassium — лишние разрешения, Blue Argon — удалённый код, Red Titanium — обфускация): исправить и отправить заново.

---

## 5. Что проверено в релизе (tools/check-release.mjs, 36 проверок + 3 smoke)

Нет кнопки «Skip this step (testing)» и пароля `tidewallet` (вырезаны через `__DEV__=false`), нет демо-хуков (`TM_DEMO_ACTIONS`, `tmDemo*`), нет `eval`/`new Function`/удалённого кода, нет source map и локальных путей, нет `console.log/debug/info`; manifest: имя, описание ≤132, версия = package.json, иконки 16/32/48/128 точного размера, `side_panel`, `minimum_chrome_version` 116, ровно 6 разрешений, `host_permissions` = 34 RPC + coins.llama.fi, CSP `connect-src` = те же + `https://api.tidewallet.cc`, нет localhost; zip собирается.

### Разрешения manifest — кратко зачем
`storage` — зашифрованный кошелёк и настройки · `sidePanel` — интерфейс в боковой панели · `alarms` — автоблокировка, истечение одобрений и временного доступа агентов · `notifications` — Approve/Cancel при закрытой панели · `scripting` — мост `window.tide` только на подключённых сайтах · `activeTab` — подставить адрес текущей вкладки в «Connect this site».
