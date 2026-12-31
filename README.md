# SMART KARAOKE PRO

Local Windows karaoke room controller. Separate React Admin/Player, Fastify + authenticated Socket.IO, durable SQLite queue, silent demo provider, official YouTube metadata/IFrame adapters, playlists/favorites/history and moderated guest requests.

Read [README_TH.md](README_TH.md) for setup and operation. Node 24 LTS >=24.18.0 is required. Run `npm ci`, `npm run check`, then `npm start`. Create your own local admin account at `http://127.0.0.1:3000/admin`; there are no default credentials. Pair the Player using a single-use code and explicitly click Connect on the Player screen.

Default is localhost-only, silent mock mode. Real YouTube playback, trusted HTTPS LAN deployment and physical devices need owner setup and live validation. No public exposure or remote repository has been created. See [known limitations](docs/KNOWN_LIMITATIONS.md).
