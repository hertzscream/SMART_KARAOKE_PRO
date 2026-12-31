# Local deployment receipt

Workspace/server: `E:\WORK AI\SMART KARAOKE PRO`.

Configured local URLs (not LAN/public):

- Admin: http://127.0.0.1:3000/admin
- Player: http://127.0.0.1:3000/player/main
- Guest request: http://127.0.0.1:3000/request/main (disabled until admin enables)
- Health: http://127.0.0.1:3000/healthz

`setup.ps1` has run npm ci/check and restricted app directories. `.env` contains localhost/mock defaults; it is ignored. No admin password was assigned during development. Create the first account at the Admin URL to control the room. Player now connects automatically on this server, without a pairing code or Connect click; a remote browser must sign in as admin first. Playback remains user initiated.

Initial start 2026-12-31T07:04:23Z verified health, HTML and first-run setup. After the code-free connection update, the app was gracefully restarted as owned PID 31796 and health again returned `ok:true`. The updated instance was left running for owner review; use status.ps1 for current state. Existing account/queue data was retained.

Tested on this machine: local HTTP, actual Edge headless contexts, SQLite persistence and isolated Windows lifecycle. Source is on [GitHub main](https://github.com/hertzscream/SMART_KARAOKE_PRO/tree/main). Later deployed to Railway in owner-requested public mode: https://smart-karaoke-pro-production.up.railway.app, deployment d445b1e8-2132-4921-a9ed-95ab7357760e, source commit 4c27b25509eab19e5c2e74f0f7d427f5116306f7. External Edge verification passed health, no-login Admin, fresh Player context and APPLIED playback command with cleanup. Persistent volume: karaoke-data, 500 MB, /var/data, region iad. Trial credit $5 checked; no paid upgrade selected. No local firewall/router/proxy/service/task changes were made.

Not tested: owner TV/mobile hardware, live YouTube key/media, trusted HTTPS LAN, autostart reboot, remote CI crash smoke or a deliberate cloud restart/restore drill. Public URL is a silent Demo, not a live YouTube validation.

Stop/status/backup commands and reviewable restore/update scripts are documented in README_TH.md and DEPLOY_WINDOWS_TH.md. Restore requires explicit overwrite flag. No production data was overwritten.
