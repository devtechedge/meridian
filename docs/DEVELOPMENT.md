# Development Guide

## Prerequisites

- Bun 1.4.5+ (matches committed `bun.lock` and CI)
- Node.js 20+ (CI uses Node 22)

## Local Commands

```bash
bun install --frozen-lockfile
bun run dev          # Development server at http://localhost:3000
bun run typecheck    # Strict TypeScript check (`tsc --noEmit`)
bun run lint         # ESLint flat-config check
bun run test         # Run Node test suite via tsx (151 tests passing)
bun run build        # Production build (standalone output)
bun run check:chunks # Verify three.js stays out of `.next/server/**/*.js`
```

## Quick Deployment Testing

Append `?autostart=1` to bypass the main menu and immediately deploy into Drydock 09 TDM:

```
http://localhost:3000/?autostart=1
```

## Server/Client Boundary

`src/components/MeridianClient.tsx` loads `MeridianApp` via `next/dynamic(..., { ssr: false })` so `three.js` and `lucide-react` stay out of Next.js server RSC vendor chunks. Always run `bun run check:chunks` after a production build (enforced in CI). If switching from `next build` back to `next dev`, clear `.next/` first.

## Adding or Modifying Tests

Unit, integration, and headless soak tests sit next to their pure modules (`*.test.ts`) and run automatically with Node's built-in `node:test` runner via `scripts/run-tests.mjs` (`tsx --test`). Covered domains include:
- Core physics, 300-tick multi-map soak, 1,800-tick seeded `SimulationKernel` determinism, killcam & replay theater, blueprint share codes
- Ballistics (drop/drag/wind/penetration/ricochet), destruction runtime (barrels/chains/EMP/doors/glass), combat resolver, actor state machine (`+1` chamber, fire modes, barrel glow, ergonomics)
- Bot pathfinding, `SquadDirector` roles/heatmap/orders, tactics, danger evasion, grenade throws
- Modes: `TDM`, `DOM`, `HP`, `KC`, `SURVIVAL`, `SEARCH`, `GUNGAME`, `RANGE` drills
- Persistence (`schemaVersion: 5` migration, clamping, `weaponStats`, `rangeBestScores`, `mapStats`, `medals`, `prestige`, `savedReplays`)
- Audio occlusion, atmosphere simulation & renderer helpers, `ProceduralIK`, disposal, mesh builders, `QualityGovernor`

## Deployment (Vercel)

MERIDIAN // STATIC LINE is fully client-side with zero required backend secrets or database connections. Push to a connected Vercel project using the standard Next.js preset (`bun run build`).
