# Security Policy

## Scope

MERIDIAN // STATIC LINE is a client-side browser game with no required backend database, user authentication, or third-party API keys. Saved profiles are stored locally in `window.localStorage` and validated on load via `validateAndMigrateProfile`.

## Reporting a Vulnerability

If you discover a security issue (such as unsafe DOM rendering, storage parsing bugs, or dependency vulnerabilities), please open a private security advisory on GitHub or report details directly to the repository maintainers before disclosing publicly.

## Hygiene Practices

- Never commit `.env` files, API tokens, or credentials.
- All user-supplied text (callsign, loadout names) is length-limited and rendered via safe React text bindings.
- Profile payloads loaded from `localStorage` are strictly clamped and validated against enum allow-lists before use.
