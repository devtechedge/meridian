# Development Guide

## Prerequisites

- Node.js 20+ (CI uses Node 22)
- npm 10+

## Local Commands

```bash
npm install
npm run dev        # Development server at http://localhost:3000
npm run typecheck  # Strict TypeScript check
npm run lint       # ESLint check
npm test           # Run Node test suite via tsx
npm run build      # Production build (standalone output)
```

## Quick Deployment Testing

Append `?autostart=1` to bypass the main menu and immediately deploy into Drydock 09 TDM:

```
http://localhost:3000/?autostart=1
```

## Adding or Modifying Tests

Unit tests sit next to their pure modules (`*.test.ts`) and run with Node's built-in `node:test` runner via `tsx`:
- `src/game/core/Physics.test.ts`
- `src/game/core/KillcamBuffer.test.ts`
- `src/game/ai/BotController.test.ts`
- `src/game/data/weapons.test.ts`
- `src/game/storage/Persistence.test.ts`
- `src/game/rendering/Disposal.test.ts`

## Deployment (Vercel)

MERIDIAN // STATIC LINE is fully client-side with zero required backend secrets or database connections. Push to a connected Vercel project using the standard Next.js preset (`npm run build`).
