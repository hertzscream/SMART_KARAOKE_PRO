# Backup and restore

`backup.ps1` calls Node SQLite online backup API; it does not copy only the main live WAL database file. The copy removes API metadata, sessions, device grants and guest requests, vacuums/checkpoints, runs integrity_check, then closes SQLite **before** hashing. A JSON manifest includes schema=1, version and SHA-256. No API keys or .env are bundled. Password hashes and app-owned singer/library refs are sensitive; restrict ACL using setup.ps1 and protect storage at rest as needed.

Backups older than seven days are deleted during each backup job. No automatic backup schedule is installed. If backups are moved externally, the owner must enforce equivalent access/deletion rules. API metadata is omitted entirely, so restore cannot resurrect expired provider data.

`restore.ps1 -BackupFile <reviewed.sqlite> -ConfirmOverwrite` stops only the owned process, validates manifest/schema/digest/integrity, creates a verified backup of the current database, stages the replacement, retires old WAL/SHM safely while stopped, and starts/health-checks the app. Bearer/device/guest grants are removed; login/pair again. Current is restored paused. A failed health test requires inspecting the returned rollback backup and restoring that known backup. Do not run restore against a running DB or an unverified path.

Automated tests exercise online WAL backup, restore to an isolated temporary directory and tamper rejection. Production restore and migration between schema versions are not implied by that test. This release only supports schema 1.
