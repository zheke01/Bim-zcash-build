# Bim-zcash-build

Hackathon buildz.cash

## Собери ёлку — новогодний аукцион

Игра-аукцион на 2–6 игроков. У каждого уже стоит своя ёлка и есть одинаковый
бюджет ($10–$30; по умолчанию зависит от числа раундов). На аукцион выходят улучшения: пушистость, снег,
гирлянды, игрушки, мишура, верхушки, подарки и мистери боксы. Играть можно на
одном телефоне или каждый со своего — по коду комнаты из 8 символов. В конце все
ёлки раскрываются, и все голосуют, у кого она «самая не очень».

Каждый третий раунд — тайный: все одновременно называют сумму вслепую, видно
только, сколько человек уже поставили, а суммы открываются разом.

## Как устроено

Один Cloudflare Worker и Durable Object на комнату; клиент — статичные
`index.html` + `client.js` без сборки и библиотек. Ёлки нарисованы SVG прямо в
коде, картинок нет.

## Запуск

```bash
cd app
bun install --frozen-lockfile
bun run dev      # http://localhost:8787
bun run test     # 51 тест: правила, протокол, шаблонные гарды
bun run build    # check:logic → tsc --noEmit → бандл
```

## Что где

| Путь | Что это |
| --- | --- |
| `app/src/logic.js` | Все правила игры: шесть чистых функций (`meta`, `setup`, `validateAction`, `applyAction`, `isGameOver`, `viewFor`) |
| `app/src/room.ts` | Durable Object: сокеты, места, состояние комнаты, рассылка видов |
| `app/src/worker.ts` | Маршрут `/ws/<room>`, статика |
| `app/public/` | Экран: разметка, стили, сеть и отрисовка ёлок |
| `app/tests/` | Тесты правил и протокола |
| `ARCHITECTURE.md` | Подробная карта проекта: поток данных, состояние, действия, где что менять |

## Процесс

`main` — согласованная базовая ветка. Версия в production проверяется отдельно. Изменения делаем ветками и PR: правки в
`logic.js` идут вместе с тестом в `app/tests/logic.test.ts`, а деплой — только
после `bun run build` и зелёных тестов.

## Release notes

This source import includes security hardening: per-room random credentials,
host-only end/reset, same-origin browser sockets and per-room/per-socket limits.
The join protocol changed. Before any production release, plan a cutover for
existing rooms and clients, and confirm the platform deploys the same revision.
No deployment is triggered by this repository.

Run `bun audit` in `app/` before release. Keep local dev servers loopback-only.

### Zcash testnet demonstration
Optional online-only testnet pot, manual reconciliation, server-derived prize and refund requests. Free games remain the default. See [Zcash testnet flow and limitations](docs/ZCASH-TESTNET.md). No mainnet, wallet custody or automatic transfers.
