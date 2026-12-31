# Build status — local candidate 0.1.0

| Phase | Observed status |
|---|---|
| 0 Environment and setup | Empty workspace inspected; local Git initialized; real versions pinned with lockfile; environment constraints recorded |
| 1 Working local application | Admin auth, SQLite migrations, queue CRUD, real Socket.IO and silent Player implemented and tested |
| 2 Provider/player adapters | Official metadata/search/playlist page and visible IFrame adapter implemented; mock/injected transport tests pass; real API/media/hardware validation NOT RUN |
| 3 Library and requests | Playlist CRUD/reorder/labels/enqueue/import pages, favorites/history, singer labels, guest moderation, preferences, conditional trusted-HTTPS QR implemented |
| 4 Resilience and operations | Epoch/lease/revision/idempotency/security tests; backup/restore integrity; Windows scripts and actual isolated lifecycle; npm ci/check and browser tests performed |
| 5 Acceptance and handoff | Local mock acceptance complete subject to TEST_REPORT; owner-assisted real YouTube/TV/phone/HTTPS acceptance remains blocked on external setup. No production-ready claim |

New local installs default to localhost/private/mock. Source is on hertzscream/SMART_KARAOKE_PRO main, and an owner-requested public mock room is now live on Railway HTTPS. No local service/task/firewall/router changes were made. Known scope and remaining live-media/device gaps: KNOWN_LIMITATIONS.md.

Code-free Player update: local Player opens/connects automatically; other devices use an existing admin session. No pairing-code UI or Connect click. Active-device replacement requires explicit Use this screen. Validation: 54 backend tests plus browser auto-connect/reload/takeover flow.

Hosted deployment: Docker packaging, optional private-admin bootstrap, generated HTTPS origin, volume guards and container restart locks implemented. Owner selected public access with no username/password. Local validation: 63 backend tests + 3 browser tests. Railway Docker deploy SUCCESS with 500 MB persistent volume; external HTTPS, no-login Admin, fresh Player and PLAYING/APPLIED verified. See DEPLOY_ONLINE_TH.md and ONLINE_VERIFICATION.json. Real YouTube/hardware and cloud restart drills remain conditional.

Defects found and fixed during validation: dependency compatibility and vulnerable transitive glob; SQLite backup hash timing relative to WAL close; same-origin WebSocket transport; dropped acknowledgements under rapid control bursts; checkbox pending state; mobile control placement; stop/restart epoch and late-ended races; autoplay/error state preservation.
