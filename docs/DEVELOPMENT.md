# Development Guide

## Prerequisites

- Bun 1.2+ (matches committed `bun.lock` and CI)
- Node.js 20+ (CI uses Node 22)

## Local Commands

```bash
bun install --frozen-lockfile
bun run dev        # Development server at http://localhost:3000
bun run typecheck  # Strict TypeScript check
bun run lint       # ESLint flat-config check
bun run test       # Run Node test suite via tsx (9 test files, 39 tests)
bun run build      # Production build (standalone output)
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
- `src/game/core/InputManager.test.ts`
- `src/game/ai/BotController.test.ts`
- `src/game/data/weapons.test.ts`
- `src/game/storage/Persistence.test.ts`
- `src/game/rendering/Disposal.test.ts`
- `src/game/modes/Modes.test.ts`
- `src/game/combat/WeaponSystem.test.ts`

## Deployment (Vercel)

MERIDIAN // STATIC LINE is fully client-side with zero required backend secrets or database connections. Push to a connected Vercel project using the standard Next.js preset (`bun run build`).

