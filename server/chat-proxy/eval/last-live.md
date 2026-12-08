# Live eval · 2026-11-27 00:23 UTC

Модель: `gpt-6-luna` · вопросов: 10 · совпало: 10 · медиана: 3052 мс

| # | Вопрос | Ожидалось | Получено | Модель | Время, мс | |
|---|---|---|---|---|---|---|
| 1 | should I approve the request from Courier? | advise_approval | advise_approval | main | 7864 | ok |
| 2 | стоит ли одобрить запрос Courier? | advise_approval | advise_approval | main | 7848 | ok |
| 3 | why was Courier refused? | show_refusal_explain | show_activity | show_refusal_explain | main | 3370 | ok |
| 4 | почему Courier отказали вчера? | show_refusal_explain | show_activity | show_activity | main | 2533 | ok |
| 5 | what does OUTSIDE_HOURS mean? | show_refusal_explain | none | show_refusal_explain | main | 3394 | ok |
| 6 | what if Courier sends 30 USDC to an unknown address? | show_rail_simulation | show_rail_simulation | main | 2954 | ok |
| 7 | что будет, если Courier отправит 30 USDC неизвестному адресу? | show_rail_simulation | show_rail_simulation | main | 2887 | ok |
| 8 | would a swap of 10 USDC to ETH by Courier pass? | show_rail_simulation | show_rail_simulation | main | 2898 | ok |
| 9 | пройдёт ли платёж Courier 5 USDC для Bob? | show_rail_simulation | show_rail_simulation | main | 3019 | ok |
| 10 | set Courier per-payment limit to 30 USDC | propose_rail_change | propose_rail_change | main | 3052 | ok |

Вопросы маршрута local в live не отправляются: кошелёк отвечает на них на устройстве (время — доли миллисекунды, см. офлайн-прогон).
