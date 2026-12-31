# SMART KARAOKE PRO

Karaoke room controller for local Windows or hosted Linux Docker. Separate React Admin/Player, Fastify + scoped Socket.IO, durable SQLite queue, silent demo provider, official YouTube metadata/IFrame adapters, playlists/favorites/history and moderated guest requests.

Live public silent demo: [Admin](https://smart-karaoke-pro-production.up.railway.app/admin) · [Player](https://smart-karaoke-pro-production.up.railway.app/player/main). No username/password in the owner-requested public mode; all visitors can control the room. Verified HTTPS, automatic sessions/Player and APPLIED control acknowledgements. See [online deployment instructions](docs/DEPLOY_ONLINE_TH.md).

Read [README_TH.md](README_TH.md) for setup and operation. Node 24 LTS >=24.18.0 is required. Run `npm ci`, `npm run check`, then `npm start`. Create your own local admin account at `http://127.0.0.1:3000/admin`; there are no default credentials. The Player connects automatically on this server or in an authenticated admin browser, without a pairing code or Connect click. An active screen is replaced only through the explicit Use this screen action. Playback may still need a browser gesture.

New local installations default to localhost/private/mock. Source is published to [hertzscream/SMART_KARAOKE_PRO](https://github.com/hertzscream/SMART_KARAOKE_PRO), branch `main`; Railway runs the verified public-mode Docker commit with persistent SQLite. Real YouTube API credentials/media and physical TV/mobile testing are still needed. See [known limitations](docs/KNOWN_LIMITATIONS.md).
