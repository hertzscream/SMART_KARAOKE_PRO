# Local deployment receipt

Workspace/server: `E:\WORK AI\SMART KARAOKE PRO`.

Configured local URLs (not LAN/public):

- Admin: http://127.0.0.1:3000/admin
- Player: http://127.0.0.1:3000/player/main
- Guest request: http://127.0.0.1:3000/request/main (disabled until admin enables)
- Health: http://127.0.0.1:3000/healthz

`setup.ps1` has run npm ci/check and restricted app directories. `.env` contains localhost/mock defaults; it is ignored. No admin password was assigned during development. Create the first account at the Admin URL to control the room. Player now connects automatically on this server, without a pairing code or Connect click; a remote browser must sign in as admin first. Playback remains user initiated.

Initial start 2026-12-31T07:04:23Z verified health, HTML and first-run setup. After the code-free connection update, the app was gracefully restarted as owned PID 31796 and health again returned `ok:true`. The updated instance was left running for owner review; use status.ps1 for current state. Existing account/queue data was retained.

Tested on this machine: local HTTP, actual Edge headless contexts, SQLite persistence and isolated Windows lifecycle. Source uploaded and verified on [GitHub main](https://github.com/hertzscream/SMART_KARAOKE_PRO/tree/main); no hosted runtime deployment performed. Not tested: owner hardware, YouTube real playback/key, trusted HTTPS LAN, autostart reboot or GitHub Actions execution. No firewall/router/proxy/service/task changes or public port exposure were performed.

Stop/status/backup commands and reviewable restore/update scripts are documented in README_TH.md and DEPLOY_WINDOWS_TH.md. Restore requires explicit overwrite flag. No production data was overwritten.
