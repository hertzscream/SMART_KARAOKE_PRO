# Known limitations / live prerequisites

- Release candidate with a verified public silent demo on Railway and local mock use. Real API key, owner-selected authorized YouTube media, TV/phone playback, autoplay/ads/restriction behavior and trusted LAN HTTPS have NOT been live-validated.
- One enforced room `main`, one administrator created at first setup. Operator RBAC exists at server authorization level but no user-provisioning UI. Favorites/playlists are a shared room library, not per-user isolation.
- Live errors stop for manual action; no auto-error skipping policy. This conservative behavior avoids skipping an entire queue on identity/network errors.
- Region check fixed to TH. Language changes core navigation/controls and preferences, but some descriptive copy/guest/privacy/player text remains bilingual or Thai. YouTube playlist import uses explicit pages of up to 50 items, capped at 500 saved refs, and needs live API validation.
- Play Now always uses explicitly confirmed skip-to-history; no alternate suspend-current mode.
- Touch reorder uses 44px up/down buttons; native drag/drop is desktop-oriented. No custom touch drag gesture. History display limited to latest 200 records; request display capped 200/admin and 50/guest.
- Metadata revalidation at user playback commands currently validates the visible queue; long queues may make additional videos.list calls if cache has expired. Auto-next fails closed when metadata is expired and requires manual Play to revalidate.
- No automatic retries of failed or timed-out playback commands. Check actual Player state and explicitly retry; autoplay requires browser gestures.
- Backup retention cleanup runs on backup execution, not a system schedule. Structured application logs rotate at 5 MiB (five archived files); launcher stdout/stderr retain 14 pairs. No startup task is enabled.
- Update only supports schema 1, local reviewed checkout and clean Git state. Source is uploaded to the owner's GitHub repository; hosting and remote CI are not validated. Cross-schema rollback, release publishing and autostart remain owner-reviewed operations. Optional logon task waits for the server exit and requests Scheduler retry on failure; registration is not run during development.
- Windows CIM access was restricted in the initial sandbox. Complete firewall/profile/service/OS-edition inventory and any deployment changes require owner review.
- SQLite is local disk only. No HA, distributed workers or public internet multi-tenant support.
- Node 24.18 built-in node:sqlite is documented Stability 1.2 (release candidate). Its actual SQL/backup behavior is tested here; requalify runtime/API compatibility before production upgrades.
- Railway Docker/Linux deployment reached SUCCESS and external HTTPS/browser control checks passed; there is no local Docker engine. Owner explicitly chose public access with no username/password, so any visitor can control the room. Source is pinned to verified commit 4c27b25509eab19e5c2e74f0f7d427f5116306f7. Trial credits and 500 MB volume were verified; no paid plan selected. Free/trial may sleep or suspend at limits. Linux CI crash smoke and cloud restart/restore drill remain unverified.

These gaps prevent a production-ready claim. See TEST_REPORT.md for observed automated outcomes and NOT RUN live checks.
