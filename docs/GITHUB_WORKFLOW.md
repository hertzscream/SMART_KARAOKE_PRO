# Local Git / private GitHub workflow

Source uploaded to the owner's existing [hertzscream/SMART_KARAOKE_PRO](https://github.com/hertzscream/SMART_KARAOKE_PRO) repository, branch `main`. The initially empty remote was checked before push; uploaded source commit a1aec140ea7b91eb338e4eb0f62ec97d5ad3e70c was verified with git ls-remote. Runtime remains this Windows PC. No hosting deployment has been configured.

Before a commit: run npm run check, inspect staged diff and secrets, verify .env/data/backups/logs/node_modules/dist are excluded. `.github/workflows/ci.yml` is provided as optional reviewable CI; it runs only after an owner-approved push to a repository with Actions enabled. No real API key, deploy or media fetch.

The remote was added without replacing an existing remote; Git's existing authentication allowed the upload. No token was requested in chat or printed. GitHub CLI is not installed. Remote visibility and Actions execution have not been verified. No force push, release tag or runtime deployment was performed. CI uses read-only permissions, npm ci and mock-only tests. Tag v1.0.0 only after live validation and delivery acceptance.

Update from a reviewed full commit in an isolated local checkout. `update.ps1` does not fetch or rewrite the current repository. Release packaging and published tags are not fabricated.
