# SMART KARAOKE PRO

Local Windows karaoke room controller. Separate React Admin/Player, Fastify + authenticated Socket.IO, durable SQLite queue, silent demo provider, official YouTube metadata/IFrame adapters, playlists/favorites/history and moderated guest requests.

Cloud deployment packaging: pinned Docker image, persistent volume, hosted first-admin bootstrap and HTTPS origin detection. Follow [online deployment instructions](docs/DEPLOY_ONLINE_TH.md). A connected hosting account and verified deployment are still required.

Read [README_TH.md](README_TH.md) for setup and operation. Node 24 LTS >=24.18.0 is required. Run `npm ci`, `npm run check`, then `npm start`. Create your own local admin account at `http://127.0.0.1:3000/admin`; there are no default credentials. The Player connects automatically on this server or in an authenticated admin browser, without a pairing code or Connect click. An active screen is replaced only through the explicit Use this screen action. Playback may still need a browser gesture.

Default is localhost-only, silent mock mode. Source is published to [hertzscream/SMART_KARAOKE_PRO](https://github.com/hertzscream/SMART_KARAOKE_PRO), branch `main`. Runtime has not been deployed to a hosting service. Real YouTube playback, HTTPS and physical devices need owner setup and live validation. See [known limitations](docs/KNOWN_LIMITATIONS.md).
