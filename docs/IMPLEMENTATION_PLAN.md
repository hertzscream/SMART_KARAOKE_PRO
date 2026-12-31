# Implementation plan

1. Local TypeScript React/Vite + Fastify/Socket.IO application; SQLite migrations and secure first-run setup.
2. Authoritative transactional queue with revision checks, device pairing, lease/epoch and command acknowledgement; deterministic silent demo adapter.
3. Server-only YouTube metadata provider and visible official IFrame adapter. No media seeds or external music fetched by development/testing.
4. Playlists, favorites, history, singer labels, moderated requests and persistent preferences.
5. Security tests, browser mock E2E, build, Windows operations and documented deployment gaps.

Architecture choice: one default room `main` deliberately enforced by server. SQLite relational tables separate user references from expiring API metadata. HTTP local-only allowed for development; LAN credentials require configured trusted TLS proxy and explicit deployment review.

No system changes or remote publication are part of the local implementation. Missing credentials do not block demo implementation. Release status must distinguish automated mock tests from live device validation.
