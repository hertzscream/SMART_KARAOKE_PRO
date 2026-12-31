# Project maintenance

- Read README_TH.md and docs/KNOWN_LIMITATIONS.md before changing playback/security.
- Preserve server-authoritative queue revisions and Player-authoritative actual state. ACKED is not APPLIED.
- Default localhost + mock provider; never seed real music, fetch/download streams or embed secrets.
- No firewall/public exposure, service/task registration or remote Git operations as incidental development steps.
- Run npm run check, npm run secrets and npm run test:e2e for relevant runtime/UI changes. Use only silent fixtures and isolated test databases.
- Keep actual live prerequisites and NOT RUN device tests explicit. Do not label mock results production-ready.
