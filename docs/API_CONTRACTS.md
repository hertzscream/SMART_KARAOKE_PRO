# API contracts v0.1

Prefix `/api/v1`. JSON. Mutation headers: exact `Origin=PUBLIC_BASE_URL origin`; authenticated writes also `X-CSRF-Token` from `/auth/me`. Cookies HttpOnly. Error: `{code,message,requestId,retryable}`. Room id other than `main` is rejected. Schemas: `packages/shared/src/schema.ts`; route-specific bounds in `apps/server/src/app.ts`.

| Endpoint | Permission / payload |
|---|---|
| GET /auth/me | Public; user, CSRF, setup status; sets local setup cookie only before configuration |
| POST /auth/setup | Loopback + setup cookie; username/password; creates sole admin |
| POST /auth/login, /auth/logout, /auth/change-password | Login rate limited; logout needs CSRF; password change current/password, all prior sessions revoked |
| GET /rooms/main/snapshot | Admin/operator; complete room snapshot |
| POST /rooms/main/pair/start | Admin; `{takeover:false}`; 8-digit code, 120s, takeover requires explicit true |
| POST /rooms/main/pair/confirm | Code only; rate limited; single-use device cookie, older devices revoked |
| GET /rooms/main/player; POST /rooms/main/player/revoke | Paired device snapshot; revoke is admin-only |
| POST /rooms/main/player/connect | Code-free device grant for direct loopback with local origin, or authenticated admin + CSRF elsewhere. `{takeover:false}`; active Player requires explicit takeover=true. Guest has no control/admin rights |
| GET /youtube/search | Admin or enabled guest; q max150, mode karaoke/general/instrumental, pageToken, refresh; actualQuery, items, nextPageToken, demo |
| POST /youtube/resolve | `{url}` max500, strict host/id parsing, no fetch of user URLs |
| GET /youtube/status | Admin; provider, configured, searchBudget, never key |
| POST /rooms/main/queue | `{ref,singer?,next?,allowDuplicate?}`; metadata validated; duplicate ->409 |
| PATCH /rooms/main/queue/reorder | `{expectedRevision,ids}` full upcoming permutation |
| DELETE /rooms/main/queue/:itemId | `{expectedRevision}`; upcoming only |
| POST /rooms/main/queue/clear | `{expectedRevision}`; keeps current |
| POST /rooms/main/commands | `{commandId:UUID,type,value?}` see shared enum |
| GET/PATCH /settings | Admin; locale/repeat/autoNext/guestEnabled/guestPin; no API key configuration via browser |
| GET/POST /playlists | List, create `{name}` |
| PATCH/DELETE /playlists/:id | Rename `{name}`, delete |
| POST /playlists/:id/items | `{ref,label?}` app-owned label, bounded |
| DELETE /playlists/:id/items/:itemId | Removes saved ref |
| PATCH /playlists/:id/items/:itemId | `{expectedRevision,label}` unknown/karaoke/original/instrumental app-owned category |
| POST /playlists/:id/import-youtube | `{url,pageToken?,expectedRevision}` explicit official playlistItems.list + videos.list metadata page, ≤50/page, ≤500 saved refs; returns count/nextPageToken/unavailable/revision |
| PATCH /playlists/:id/order | `{expectedRevision,ids}` |
| POST /playlists/:id/enqueue | `{allowDuplicate?}`; prevalidates all, atomic append |
| GET/POST/DELETE /favorites[/:ref] | Shared room library; POST `{ref}` |
| GET/DELETE /history | Latest 200, clear admin-only |
| GET/POST /rooms/main/guest | Public feature status; POST PIN creates 4h guest cookie |
| GET/POST /rooms/main/requests | Admin sees requests; guest only own; POST `{ref,singer?}` 5/min |
| POST /rooms/main/requests/:id/approve or reject | Admin/operator; approve `{allowDuplicate?}` transactional moderation |
| DELETE /personal-data | Admin; deletes history, requests, singer labels; no YouTube account impact |
| GET /readyz | Admin database check |
| GET /healthz | Public outside API prefix; `{ok:true}` only |

Commands: PLAY, PAUSE, STOP, NEXT, PREVIOUS, RESTART, PLAY_NOW(itemId), SEEK(seconds), VOLUME(0–100 clamped), MUTE(boolean), SET_REPEAT(off/one/all), SET_AUTO_NEXT(boolean), SHUFFLE(upcoming only). Offline playback commands return 409 PLAYER_OFFLINE; queue/configuration edits remain available.

WebSocket uses transport websocket, same origin, no query credentials. Admin auth `{csrf}`; Player auth `{role:'player'}` with cookie. Server sends `room:snapshot` (consolidates queue/playback/device updates), `request:updated`, and targeted `player:command {commandId,roomId,epoch,itemId,sequence,type,payload}`. Player emits `player:state`, `player:ack`, `player:ended`, `player:error`, `player:heartbeat`, validated against sole socket, lease, epoch and item. Ack status ACKED/APPLIED/FAILED. No client room join authority.

Acknowledgements are protocol states in snapshots, not separate `command:ack` events. Live actual state comes from documented IFrame events and reads; controls may time out or be autoplay-blocked. Player errors stop for manual review rather than automatically skipping an unbounded number of items.
