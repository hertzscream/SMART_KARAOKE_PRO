# Local Git / private GitHub workflow

Source uploaded to the owner's existing [hertzscream/SMART_KARAOKE_PRO](https://github.com/hertzscream/SMART_KARAOKE_PRO) repository, branch `main`. The initially empty remote was checked before push. Runtime is available locally and on Railway at https://smart-karaoke-pro-production.up.railway.app. Railway source is pinned to verified public-mode commit 4c27b25509eab19e5c2e74f0f7d427f5116306f7; later documentation-only pushes do not redeploy automatically. To update runtime, test a reviewed commit, take a backup and explicitly deploy that commit.

Before a commit: run npm run check, inspect staged diff and secrets, verify .env/data/backups/logs/node_modules/dist are excluded. `.github/workflows/ci.yml` is provided as optional reviewable CI; it runs only after an owner-approved push to a repository with Actions enabled. No real API key, deploy or media fetch.

The remote was added without replacing an existing remote; Git's existing authentication allowed the upload. No token was requested in chat or printed. GitHub CLI is not installed. Remote visibility and Actions execution have not been verified. No force push, release tag or runtime deployment was performed. CI uses read-only permissions, npm ci and mock-only tests. Tag v1.0.0 only after live validation and delivery acceptance.

Update from a reviewed full commit in an isolated local checkout. `update.ps1` does not fetch or rewrite the current repository. Release packaging and published tags are not fabricated.
