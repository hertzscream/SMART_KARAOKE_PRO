# Test report

Date: 2026-12-31. Actual workspace: `E:\WORK AI\SMART KARAOKE PRO`. Windows kernel 10.0.26300, PowerShell 7.6.9, Node 24.18.0, npm 11.16.0. Mock metadata/text only; no protected media selected or fetched for testing.

| Check | Observed result |
|---|---|
| `pwsh -NoProfile -File scripts/windows/setup.ps1` | PASS: npm ci, lint/typecheck/test/build, app-only ACL setup; no default password |
| `npm run check` | PASS: ESLint, strict TypeScript, 63 tests / 7 files, production Vite/server/operations build |
| `npm run test:e2e` | PASS in local Edge headless: three browser tests, private and public Admin/Player flows plus guest contexts |
| `npm run secrets` | PASS: candidate source paths/content and browser build checked without printing secret values; staged diff review also required |
| npm audit during fresh install/ci | PASS: 0 vulnerabilities after pinning compatible TypeScript and patched glob override |
| PowerShell AST parsing | PASS on all operation scripts; no syntax errors |
| Windows start/status/backup/stop/restore/start/stop | PASS on isolated `data/ops-test`, backup path `backups/ops-test`, port 3120. Actual PID/entry ownership checks and graceful named-pipe stop; integrity/rollback manifest verified |
| SQLite consistent WAL backup/restore/tamper rejection | PASS on temporary directories; no production restore executed |
| Queue persistence/restart/restore-paused | PASS in backend tests; browser reconnect re-cues paused |
| Responsive browser screenshots | PASS at 390×844, 800×1280, 1366×768, 1920×1080; no horizontal document overflow. Desktop/mobile screenshots inspected visually |

Backend tests cover 100 queue items, revision collision, duplicate warnings, clear/current invariants, repeat one/all, auto-next, clamped seek/volume, exact device/epoch/item validation, duplicate/stale ENDED, STOP/RESTART races, buffering, command idempotency/ACK/APPLIED/TIMEOUT, offline lease, restart, errors 2/5/100/101/150/153, auth/CSRF/Origin/Host/room access, guest moderation, session revocation, mock API budget/cache dedup, explicit playlist import ordering and invalid URL rejection. Real WebSocket tests reject forged roles/origins and second active devices; admin cannot forge Player events.

Browser flow covers first-run account setup, automatic separate Player connection, actual mocked command acknowledgements, next on ended, reorder, favorites/history/playlist creation, guest request approval, reconnect pause, explicit code-free screen replacement and Player offline. No IFrame exists on Admin. Screenshots are under `docs/screenshots`; only generated test usernames/metadata are visible, not credentials/pair codes.

Code-free connection update: added tests for automatic local player-only grants/reuse, remote admin/CSRF enforcement, forwarded-origin boundaries and explicit takeover without a code. Browser flow now opens a fresh Player context and connects automatically without entering a code or clicking Connect, including reload and replacement-screen validation.

Hosting update: 7 additional tests cover HTTPS origin detection, Secure cookies, hosted first-admin creation without public setup, missing initial credentials, preserving an existing admin, persistent-volume path guards, runtime lock ownership/recovery and independent SQLite persistence. Local Edge flow rerun passed 2/2 after the changes. Docker engine is not installed locally; Linux container build/crash smoke is a GitHub Actions job whose remote result remains unverified until inspected.

Owner-requested public mode: 2 more backend tests verify automatic no-password controller sessions, CSRF/device guards, disabled password forms/endpoints and revocation of public identity authority when switched back to private. A third browser test opens /admin without entering any username/password, connects a fresh Player context and verifies PLAYING. Final local totals: 63 backend tests and 3 browser tests passed.

## Actual online validation

Railway Docker/Linux deployment d445b1e8-2132-4921-a9ed-95ab7357760e reached SUCCESS on commit 4c27b25509eab19e5c2e74f0f7d427f5116306f7. At 2026-12-31T07:59:38Z, `node scripts/verify-online.mjs https://smart-karaoke-pro-production.up.railway.app` passed HTTPS health/admin 200, public session and no username/password fields, separate fresh Player context connected, PLAYING/APPLIED from remote demo Player, responsive document width and cleanup of only the generated test queue/history. Machine-readable result: ONLINE_VERIFICATION.json. Screenshots: online-admin.png, online-player.png, online-mobile.png. Provider remains mock; no external music was selected/fetched. Volume live at /var/data, 500 MB; no deliberate cloud crash/restart or production restore test was performed.

Measured UI round trip (click to expected actual state and APPLIED) is recorded in `docs/browser-metrics.json`: 10 local headless samples. This is a localhost mock metric, **not** physical LAN latency or YouTube startup. Use the JSON values from the final browser run; do not extrapolate to TV, Wi-Fi, ads or live video.

Code-free update run 2026-12-31T07:22:19Z: p95 **92.7 ms**, 10 samples (45.4–92.7 ms). Local mock target under 500 ms was met; physical LAN target remains NOT RUN.

Initial failures were real and corrected, not counted as passing attempts: sandbox could not launch Edge (rerun with approved access); dependency conflict and advisory; backup digest changed on WAL close; event budget dropped a rapid-burst ACK; controlled guest checkbox needed a pending state. Subsequent checks passed.

## NOT RUN / owner-assisted acceptance

- Google Cloud restricted key, live quota exhaustion/transport against the real project, and user-selected authorized YouTube media.
- Live IFrame startup/autoplay blocked, advertisements, live region/private/deleted restrictions and Made for Kids behavior on actual devices.
- HDMI TV/projector and actual vivo X200 Pro / Samsung Tab S9, physical touch/keyboard/screen reader assessment, wake lock/fullscreen permissions on those browsers.
- Trusted HTTPS/certificate chain, private LAN firewall/proxy/WebSocket review and physical LAN p95 target.
- Scheduled task installation, reboot/crash supervision, reviewed release update between distinct clean checkouts, and GitHub CI execution. Source push to the owner's existing GitHub repository was performed later and its main commit verified; this does not constitute hosted runtime validation.
- Restore over an actual production database. Only isolated test data was replaced.

No go-live until these checks and any critical defects are resolved with the owner. See KNOWN_LIMITATIONS.md for remaining product scope.
