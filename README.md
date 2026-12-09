# Prestige Conditions Override RU

Серверный мод для **SPT 4.1**. [Mod](https://sp-mod.com/mod/2716/the-balance-of-gaining-prestige)

Подтягивает требования на престиж ближе к **оригинальному Escape from Tarkov**: уровень, деньги, навыки, убежище и старт престиж-квестов - **без сюжетных квестов**, которых в SPT нет. Условия и награды за престиж настраиваются через веб-интерфейс.

## Веб-интерфейс

После запуска сервера SPT откройте панель в браузере (**https**, не http: у SPT самоподписанный сертификат, предупреждение браузера нужно принять):

- **https://127.0.0.1:6969/prestigeoverride/app.html**

Разделы: обзор, условия престижа (уровень, рубли, навыки, зоны убежища), награды (предметы, кастомизация, навыки, доп. ежедневные задания), квесты (чёрный список и условия старта), настройки. Правки применяются сразу, без перезапуска сервера: мод хранит чистый снимок базы и накатывает конфиг заново при каждом сохранении.

## Требования

- SPT ~4.1
- WTT-ContentBackport ^2.0.0 и WTT-ServerCommonLib ^3.0.0
- .NET 10 SDK, если собираете сами

## Конфиги

`user/mods/com.zloymolodoy.prestigeconditionoverride/config/`: `mod.json` (переключатели и подробное логирование), `conditions.json` (требования по престижам), `quests.json` (чёрный список квестов и условия их старта), `rewards.json` (награды; престиж без `"override": true` получает награды из игры без изменений).

# Prestige Conditions Override ENG

Server mod for **SPT 4.1**. [Mod](https://sp-mod.com/mod/2716/the-balance-of-gaining-prestige)

Brings prestige requirements closer to **original Escape from Tarkov**: level, money, skills, hideout, and prestige quest start - **without story quests** that aren't available in SPT. Prestige conditions and rewards are configurable from a web dashboard.

## Web UI

After the SPT server starts, open the dashboard in a browser (**https**, not http: SPT uses a self-signed cert, so accept the browser warning):

- **https://127.0.0.1:6969/prestigeoverride/app.html**

Sections: overview, prestige conditions (level, roubles, skills, hideout areas), rewards (items, customization, skills, extra daily quests), quests (blacklist and start conditions), settings. Edits apply immediately, with no server restart: the mod keeps a pristine snapshot of the database and re-applies the whole config on every save.

## Requirements

- SPT ~4.1
- WTT-ContentBackport ^2.0.0 and WTT-ServerCommonLib ^3.0.0
- .NET 10 SDK if you want to build it yourself

## Configs

`user/mods/com.zloymolodoy.prestigeconditionoverride/config/`: `mod.json` (feature switches and verbose logging), `conditions.json` (per-prestige requirements), `quests.json` (quest blacklist and quest start conditions), `rewards.json` (rewards; a prestige without `"override": true` keeps the game's own rewards).
