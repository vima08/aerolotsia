# Аэролоция

Веб-игра для компании в одной комнате: дирижабли прокладывают маршруты между летающими островами. Карта — на общем экране, карты игроков — на их телефонах.

Нужен Node.js 24.

```
npm ci
npm run dev         # http://localhost:5173/aerolotsia/
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e    # проверяет собранный dist; один раз выполнить npx playwright install chromium
```

Правила игры, архитектура и этапы описаны в [AGENTS.md](AGENTS.md), требования к арту — в [ART_GUIDE.md](ART_GUIDE.md).
