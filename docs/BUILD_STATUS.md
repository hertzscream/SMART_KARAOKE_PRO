# Build status — local candidate 0.1.0

| Phase | Observed status |
|---|---|
| 0 Environment and setup | Empty workspace inspected; local Git initialized; real versions pinned with lockfile; environment constraints recorded |
| 1 Working local application | Admin auth, SQLite migrations, queue CRUD, real Socket.IO and silent Player implemented and tested |
| 2 Provider/player adapters | Official metadata/search/playlist page and visible IFrame adapter implemented; mock/injected transport tests pass; real API/media/hardware validation NOT RUN |
| 3 Library and requests | Playlist CRUD/reorder/labels/enqueue/import pages, favorites/history, singer labels, guest moderation, preferences, conditional trusted-HTTPS QR implemented |
| 4 Resilience and operations | Epoch/lease/revision/idempotency/security tests; backup/restore integrity; Windows scripts and actual isolated lifecycle; npm ci/check and browser tests performed |
| 5 Acceptance and handoff | Local mock acceptance complete subject to TEST_REPORT; owner-assisted real YouTube/TV/phone/HTTPS acceptance remains blocked on external setup. No production-ready claim |

Default runtime remains localhost and mock, with no default admin account, no public exposure and no registered service/task. Source has been pushed to the owner's hertzscream/SMART_KARAOKE_PRO repository on main; hosted runtime remains unconfigured. Known feature scope and deployment gaps: KNOWN_LIMITATIONS.md.

Code-free Player update: local Player opens/connects automatically; other devices use an existing admin session. No pairing-code UI or Connect click. Active-device replacement requires explicit Use this screen. Validation: 54 backend tests plus browser auto-connect/reload/takeover flow.

Hosted deployment preparation: Docker packaging, first-admin environment bootstrap, generated HTTPS origin, volume guards and container restart locks implemented. Latest local validation: 61 backend tests plus 2 browser tests. Railway trial account connected and project/service/domain created; live deployment/credentials are tracked separately in DEPLOY_ONLINE_TH.md. Do not equate reserved domain with a working online service.

Defects found and fixed during validation: dependency compatibility and vulnerable transitive glob; SQLite backup hash timing relative to WAL close; same-origin WebSocket transport; dropped acknowledgements under rapid control bursts; checkbox pending state; mobile control placement; stop/restart epoch and late-ended races; autoplay/error state preservation.
