# Local Git / private GitHub workflow

Local source repository only. No remote has been created and nothing pushed. Runtime is this Windows PC; GitHub Pages cannot run this backend/database.

Before a commit: run npm run check, inspect staged diff and secrets, verify .env/data/backups/logs/node_modules/dist are excluded. `.github/workflows/ci.yml` is provided as optional reviewable CI; it runs only after an owner-approved push to a repository with Actions enabled. No real API key, deploy or media fetch.

If the owner chooses GitHub: sign in locally with gh (never paste tokens into chat), review repo name `smart-karaoke-pro`, create it PRIVATE with approval, verify remote without replacing an existing one, then approve push. No force push. Configure CI least privilege, use npm ci and mock-only tests. Tag v1.0.0 only after live validation and delivery acceptance; v0.1 local candidate is not a production release.

Update from a reviewed full commit in an isolated local checkout. `update.ps1` does not fetch or rewrite the current repository. Release packaging and published tags are not fabricated.
