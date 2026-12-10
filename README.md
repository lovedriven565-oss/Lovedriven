# Ледяной Желоб — 3D Спуск на санях (Telegram Mini App)

Соревновательный 3D-спуск на санях для Telegram Mini App на базе React, Vite, Three.js и WebSocket-мультиплеера.  
Все трассы, текстуры, геометрия и освещение генерируются **100% процедурно на клиенте** — проект полностью автономен и **не требует никаких ключей ИИ (ни Google AI, ни OpenAI)**.

## Стек и архитектура

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Three.js (PBR-материалы, процедурные нормал-карты, динамические зоны и скайдом).
- **Процедурные биомы внутри спуска:**  
  1. **Зона 1 (0–34%)** — *Альпийское плато*: заснеженный склон, ели и резная ледяная колея.  
  2. **Зона 2 (34–68%)** — *Ледяной каньон*: ледяные утёсы, светящиеся кристаллы и ледяная арка.  
  3. **Зона 3 (68–100%)** — *Альпийская деревня*: уютные шале с тёплым светом и дымком, поленницы, фонари и парадный финишный павильон.
- **Backend / Мультиплеер (2 равноценных варианта):**
  - `server.ts` — Node.js + Express + `ws` (подходит для локальной разработки, VPS, Railway, Render, Fly.io).
  - `cloudflare/worker.ts` — Cloudflare Workers + Durable Objects (`MatchmakerDO` + `IceChuteRoomDO`) с полной поддержкой комнат, матчмейкинга, телеметрии и `/api/challenge`.

## Локальный запуск (и работа в Devin Cloud)

```bash
npm install
npm run dev
```

Приложение поднимается на `http://localhost:3000` (фронтенд + `/ws` + `/api/challenge`).

Для локальных дуэлей вне Telegram создайте `.env` с `ALLOW_UNVERIFIED_CLIENTS=true`; без `TELEGRAM_BOT_TOKEN` сервер иначе отклоняет вход в комнаты. В продакшене этот флаг не включайте.

Проверка типов и продакшен-сборка:

```bash
npm run lint
npm run build
npm start
```

## Переменные окружения (`.env`)

Скопируйте `.env.example` при необходимости раздельного хостинга:

- `VITE_WS_URL` — адрес WebSocket-сервера (например `wss://ice-chute-realtime.<subdomain>.workers.dev/ws`), если фронт на Cloudflare Pages, а бэкенд на Cloudflare Workers.
- `VITE_API_URL` — базовый URL API (например `https://ice-chute-realtime.<subdomain>.workers.dev`), если раздельный хостинг.
- `VITE_TG_APP_URL` — ссылка на Telegram Mini App (например `https://t.me/YourBot/app`) для шаринга дуэлей и вызовов.

При развёртывании с единого домена (через `server.ts` или маршрутизацию `/ws` и `/api/*` на одном домене Cloudflare) переменные `VITE_WS_URL` и `VITE_API_URL` можно оставить пустыми.

## Деплой на Cloudflare

### Вариант 1: Cloudflare Pages (фронт) + Cloudflare Workers (мультиплеер)

1. Задеплойте бэкенд с Durable Objects:
   ```bash
   cd cloudflare
   npx wrangler deploy
   ```
2. Для продакшен-мультиплеера задайте секрет бота, чтобы сервер проверял Telegram `initData` при входе в комнаты:
   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   ```
   `ALLOW_UNVERIFIED_CLIENTS=true` используйте только для локальной отладки вне Telegram.
3. Подключите GitHub-репозиторий к **Cloudflare Pages**:
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variables: `VITE_WS_URL=wss://<your-worker>.workers.dev/ws` и `VITE_API_URL=https://<your-worker>.workers.dev`

## Подключение 3D-моделей из Mesh AI (`.glb`)

В движок встроен загрузчик `src/engine/glbAssets.ts` (`loadNormalizedGlbModel`), который автоматически масштабирует и центрирует `.glb`-модели. Готовые файлы можно складывать в `public/models/` (подробности — в `public/models/README.md`).
