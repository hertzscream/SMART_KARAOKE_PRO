# Local deployment receipt

Workspace/server: `E:\WORK AI\SMART KARAOKE PRO`.

Configured local URLs (not LAN/public):

- Admin: http://127.0.0.1:3000/admin
- Player: http://127.0.0.1:3000/player/main
- Guest request: http://127.0.0.1:3000/request/main (disabled until admin enables)
- Health: http://127.0.0.1:3000/healthz

`setup.ps1` has run npm ci/check and restricted app directories. `.env` contains localhost/mock defaults; it is ignored. No admin password was assigned during development. The owner must create the first account at the Admin URL, pair with a two-minute single-use code, and explicitly connect the Player.

Observed start 2026-12-31T07:04:23Z: owned application PID 12848, health `ok:true`, `/admin` HTTP 200, `setupRequired:true`, provider `mock`. This instance was left running for owner review; use status.ps1 for current state.

Tested on this machine: local HTTP, actual Edge headless contexts, SQLite persistence and isolated Windows lifecycle. Not tested: owner hardware, YouTube real playback/key, trusted HTTPS LAN, autostart reboot, remote GitHub. No firewall/router/proxy/service/task changes or public port exposure were performed.

Stop/status/backup commands and reviewable restore/update scripts are documented in README_TH.md and DEPLOY_WINDOWS_TH.md. Restore requires explicit overwrite flag. No production data was overwritten.
