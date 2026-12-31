import { randomUUID } from 'node:crypto';
import type { Config } from './config.js';
import type { Store } from './db.js';
import { passwordHash } from './auth.js';

// Enter hosting credentials in the provider's private Variables UI, never in source or logs.
export async function bootstrapAdmin(store: Store, config: Config) {
  if (store.get('SELECT id FROM users LIMIT 1')) return;
  const username = config.INITIAL_ADMIN_USERNAME;
  const password = config.INITIAL_ADMIN_PASSWORD;
  if (!username && !password) {
    if (config.NODE_ENV === 'production' && !config.localOrigin)
      throw new Error(
        'First hosted startup requires INITIAL_ADMIN_USERNAME and INITIAL_ADMIN_PASSWORD in hosting Variables',
      );
    return;
  }
  if (
    !username ||
    !/^[a-zA-Z0-9_.-]{3,40}$/.test(username) ||
    !password ||
    password.length < 12 ||
    password.length > 128
  )
    throw new Error(
      'Initial admin credentials must use a 3-40 character username and a 12-128 character password',
    );
  const encoded = await passwordHash(password);
  store.tx(() => {
    if (!store.get('SELECT id FROM users LIMIT 1'))
      store.run('INSERT INTO users VALUES(?,?,?,?)', randomUUID(), username, encoded, 'admin');
  });
}
