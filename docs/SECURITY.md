# Security verification and operational boundaries

Implemented: no default user/password, loopback setup + short-lived cookie, scrypt salted password hashing, random hashed sessions/device grants, HttpOnly/SameSite cookies + Secure on configured HTTPS, password change/session revocation, CSRF/Origin/Host checks, role/device scopes, single-use pairing, lease/epoch/item checks, payload/rate bounds, SQL parameters, React escaping, allowlisted URL parsing, official fixed API endpoints, CSP, limited health and authenticated readiness, personal-data deletion, isolated web root and secret ignores.

Setup restricts app data/backups/log ACL. Local runtime shutdown token must remain private. Logs avoid bodies/query strings/credentials; do not add verbose HTTP tracing around provider URLs. No telemetry or background media. Expired cache cleanup is automatic; bearer sessions are revoked on restore.

Before LAN go-live: trusted TLS proxy and certificate on every actual device; reviewed Host/Origin/WebSocket forwarding; Private-profile/subnet firewall review; restricted YouTube key/quotas; physical TV/mobile interaction tests; backup restore drill in isolated storage; owner-approved guest settings/PIN. None of those is inferred from mock test success.

Threat boundary: a user with filesystem access to this Windows account can modify code/database and reset credentials; protect OS account/storage. Guest grants are memory-only and lost on restart. There is one room and one shared library, not tenant isolation. Do not expose publicly as a hosted multi-tenant service.

Owner-requested ACCESS_MODE=public intentionally allows every visitor to obtain a controller session with no username/password. All visitors can control queue/settings and read room data; guest moderation does not make /admin private in this mode. API keys and host credentials remain server-side. Session cookies, CSRF, Host/Origin checks and one active Player still apply. Default configuration remains private. Switching back to private invalidates public-controller session authority and requires a real administrator; the managed public identity cannot authenticate with a password.

Code-free connection is allowed for direct loopback requests only when PUBLIC_BASE_URL is also loopback and no X-Forwarded-For is present; elsewhere it requires an admin session and CSRF. The result is a player-only HttpOnly device cookie, not an admin session. Origin/Host checks, active lease, device revocation and explicit takeover remain enforced. Player connection does not start media automatically.
