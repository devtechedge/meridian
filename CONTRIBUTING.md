# Contributing to MERIDIAN // STATIC LINE

Thank you for your interest in improving **MERIDIAN // STATIC LINE**.

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Keep changes focused and preserve backward compatibility with saved `localStorage` profiles (`schemaVersion: 2`).
3. Maintain **zero external asset URLs** — procedural textures, geometries, and audio keep the app self-contained and fast to deploy.
4. Before opening a pull request, run:
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`
   - `npm run build`

## Code Standards

- Use strict TypeScript with explicit types for public interfaces and pure simulation helpers.
- Dispose any non-shared Three.js `BufferGeometry` or `Material` via `disposeObjectTree` in `src/game/rendering/Disposal.ts`.
- Keep React UI components lightweight and decoupled from the 60 Hz simulation loop.
- Avoid blocking calls inside `requestAnimationFrame`.
