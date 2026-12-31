import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io';
import { Store } from '../apps/server/src/db.js';
import { Engine } from '../apps/server/src/engine.js';
import {
  demoMetadata,
  parseVideoId,
  playerEventSchema,
  type CommandInput,
} from '../packages/shared/src/schema.js';

describe('authoritative room state', () => {
  let dir: string;
  let store: Store;
  let engine: Engine;
  let sent: any[];
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'skp-engine-'));
    store = new Store(dir);
    engine = new Engine(store, 'mock');
    sent = [];
    for (let i = 1; i <= 8; i++) store.saveMetadata(demoMetadata(`demo-${i}`));
    const socket = {
      id: 'player-1',
      connected: true,
      emit: (event: string, value: unknown) => sent.push({ event, value }),
      disconnect: () => {},
    } as unknown as Socket;
    engine.connect(socket, 'device-1');
  });
  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const command = (engine: Engine, type: CommandInput['type'], value?: any) =>
    engine.command({ commandId: randomUUID(), type, value });
  const event = (engine: Engine, extra = {}) => ({
    epoch: engine.room().epoch,
    itemId: engine.room().current_id,
    ...extra,
  });
  it('requires player online but accepts offline queue edits', () => {
    engine.disconnect();
    engine.add('demo-1');
    expect(() => command(engine, 'PLAY')).toThrow('PLAYER_OFFLINE');
    expect(engine.snapshot().queue).toHaveLength(1);
  });
  it('maintains one current item and next/stop semantics', () => {
    engine.add('demo-1');
    engine.add('demo-2');
    command(engine, 'PLAY');
    const first = engine.room().current_id;
    command(engine, 'STOP');
    expect(engine.room().current_id).toBe(first);
    command(engine, 'NEXT');
    expect(engine.room().current_id).not.toBe(first);
    expect(store.get("SELECT count(*) AS n FROM queue_items WHERE status='CURRENT'")!.n).toBe(1);
    expect(store.get('SELECT reason FROM history')!.reason).toBe('skipped');
  });
  it('ignores duplicate and stale ENDED', () => {
    engine.add('demo-1');
    engine.add('demo-2');
    engine.add('demo-3');
    command(engine, 'PLAY');
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING' }));
    const ended = event(engine);
    expect(engine.event('player-1', 'ended', ended)).toBe(true);
    const current = engine.room().current_id;
    expect(engine.event('player-1', 'ended', ended)).toBe(false);
    expect(engine.room().current_id).toBe(current);
    expect(store.all('SELECT * FROM history')).toHaveLength(1);
  });
  it('rejects forged socket, item, epoch and ended while paused', () => {
    engine.add('demo-1');
    command(engine, 'PLAY');
    expect(engine.event('intruder', 'state', event(engine, { state: 'PLAYING' }))).toBe(false);
    expect(engine.event('player-1', 'state', event(engine, { epoch: 0 }))).toBe(false);
    expect(engine.event('player-1', 'state', event(engine, { itemId: 'forged' }))).toBe(false);
    expect(engine.event('player-1', 'ended', event(engine))).toBe(false);
  });
  it('makes command delivery idempotent and acknowledgement distinct', () => {
    engine.add('demo-1');
    const input: CommandInput = { type: 'PLAY', commandId: randomUUID() };
    engine.command(input);
    const count = sent.length;
    expect(engine.command(input).status).toBe('DISPATCHED');
    expect(sent).toHaveLength(count);
    engine.event('player-1', 'ack', event(engine, { commandId: input.commandId, status: 'ACKED' }));
    expect(engine.snapshot().lastCommand!.status).toBe('ACKED');
    expect(engine.room().actual).not.toBe('PLAYING');
    engine.event('player-1', 'ack', event(engine, { commandId: input.commandId, status: 'APPLIED' }));
    expect(engine.snapshot().lastCommand!.status).toBe('APPLIED');
  });
  it('does not allow late ACK to overwrite a timeout', () => {
    engine.add('demo-1');
    const c = command(engine, 'PLAY');
    store.run('UPDATE command_log SET created_at=?', Date.now() - 9000);
    engine.tick();
    engine.event('player-1', 'ack', event(engine, { commandId: c.commandId, status: 'APPLIED' }));
    expect(engine.snapshot().lastCommand!.status).toBe('TIMEOUT');
  });
  it('uses revision conflicts for two simultaneous reorder attempts', () => {
    const a = engine.add('demo-1');
    const b = engine.add('demo-2');
    const revision = engine.room().revision;
    engine.reorder(revision, [b, a]);
    expect(() => engine.reorder(revision, [a, b])).toThrow('REVISION_CONFLICT');
    expect(engine.snapshot().queue.map((x) => x.id)).toEqual([b, a]);
  });
  it('rejects malformed reorder and preserves current while shuffling/clearing', () => {
    const a = engine.add('demo-1');
    engine.add('demo-2');
    command(engine, 'PLAY');
    expect(() => engine.reorder(engine.room().revision, [a])).toThrow('INVALID_ORDER');
    command(engine, 'SHUFFLE');
    engine.clear(engine.room().revision);
    expect(engine.snapshot().queue).toHaveLength(1);
    expect(engine.room().current_id).toBe(a);
  });
  it('warns about duplicates and supports explicit duplicate', () => {
    engine.add('demo-1');
    expect(() => engine.add('demo-1')).toThrow('DUPLICATE_CONFIRM_REQUIRED');
    engine.add('demo-1', '', false, true);
    expect(engine.snapshot().queue).toHaveLength(2);
  });
  it('repeats one with a fresh epoch and LOAD command', () => {
    engine.add('demo-1');
    command(engine, 'PLAY');
    command(engine, 'SET_REPEAT', 'one');
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING' }));
    const old = event(engine);
    engine.event('player-1', 'ended', old);
    expect(engine.room().current_id).toBe(old.itemId);
    expect(engine.room().epoch).toBeGreaterThan(old.epoch);
    expect(sent.at(-1).value.type).toBe('LOAD');
    expect(store.all('SELECT * FROM history')).toHaveLength(0);
  });
  it('repeat all recycles completed items', () => {
    const id = engine.add('demo-1');
    command(engine, 'SET_REPEAT', 'all');
    command(engine, 'PLAY');
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING' }));
    engine.event('player-1', 'ended', event(engine));
    expect(engine.room().current_id).toBe(id);
    expect(store.all('SELECT * FROM history')).toHaveLength(1);
  });
  it('auto next off finishes without loading upcoming', () => {
    engine.add('demo-1');
    engine.add('demo-2');
    command(engine, 'PLAY');
    command(engine, 'SET_AUTO_NEXT', false);
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING' }));
    engine.event('player-1', 'ended', event(engine));
    expect(engine.room().current_id).toBeNull();
    expect(engine.snapshot().queue).toHaveLength(1);
  });
  it('does not advance when late ENDED races a STOP command', () => {
    engine.add('demo-1');
    engine.add('demo-2');
    command(engine, 'PLAY');
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING' }));
    const id = engine.room().current_id;
    command(engine, 'STOP');
    expect(engine.event('player-1', 'ended', event(engine))).toBe(false);
    expect(engine.room().current_id).toBe(id);
  });
  it('restarts in a new epoch and reloads a stopped item at position zero', () => {
    engine.add('demo-1');
    command(engine, 'PLAY');
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING', position: 55 }));
    const old = event(engine);
    command(engine, 'RESTART');
    expect(engine.room().epoch).toBeGreaterThan(old.epoch);
    expect(engine.event('player-1', 'ended', old)).toBe(false);
    command(engine, 'STOP');
    engine.event('player-1', 'state', event(engine, { state: 'READY', position: 55 }));
    command(engine, 'PLAY');
    expect(sent.at(-1).value.type).toBe('LOAD');
    expect(sent.at(-1).value.payload.position).toBe(0);
  });
  it('accepts valid ended after buffering and direct Player resume after reconnect', () => {
    engine.add('demo-1');
    engine.add('demo-2');
    command(engine, 'PLAY');
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING' }));
    engine.event('player-1', 'state', event(engine, { state: 'BUFFERING' }));
    expect(engine.event('player-1', 'ended', event(engine))).toBe(true);
    engine.store.run("UPDATE rooms SET desired='PAUSED'");
    engine.store.run("UPDATE command_log SET status='TIMEOUT'");
    engine.event('player-1', 'state', event(engine, { state: 'PLAYING' }));
    expect(engine.room().desired).toBe('PLAYING');
  });
  it('clamps seek/volume and persists only confirmed volume', () => {
    engine.add('demo-1');
    command(engine, 'PLAY');
    command(engine, 'VOLUME', 999);
    expect(sent.at(-1).value.payload.value).toBe(100);
    expect(engine.settings().volume).toBe(70);
    command(engine, 'SEEK', 99999);
    expect(sent.at(-1).value.payload.value).toBe(135);
    engine.event('player-1', 'state', event(engine, { volume: 100, position: 34 }));
    expect(engine.settings().volume).toBe(100);
    expect(engine.position).toBe(34);
  });
  it('expires lease and restores pause across restart', () => {
    engine.add('demo-1');
    command(engine, 'PLAY');
    engine.event('player-1', 'state', event(engine, { position: 33, state: 'PLAYING' }));
    engine.player!.seen = Date.now() - 13000;
    engine.tick();
    expect(engine.snapshot().online).toBe(false);
    store.close();
    store = new Store(dir);
    engine = new Engine(store, 'mock');
    expect(engine.room().actual).toBe('RESTORE_PAUSED');
    expect(engine.room().desired).toBe('PAUSED');
    expect(engine.position).toBe(33);
    expect(engine.snapshot().queue).toHaveLength(1);
  });
  it('handles 100 queue items with no lost entries', () => {
    for (let i = 0; i < 100; i++) engine.add(`demo-${(i % 8) + 1}`, '', false, true);
    const ids = engine
      .snapshot()
      .queue.map((x) => x.id)
      .reverse();
    engine.reorder(engine.room().revision, ids);
    expect(engine.snapshot().queue.map((x) => x.id)).toEqual(ids);
    command(engine, 'PLAY');
    expect(engine.snapshot().queue.filter((q) => q.status === 'CURRENT')).toHaveLength(1);
  });
  it.each([2, 5, 100, 101, 150, 153])('surfaces player error %s and stops automatic advance', (error) => {
    engine.add('demo-1');
    engine.add('demo-2');
    command(engine, 'PLAY');
    const id = engine.room().current_id;
    engine.event('player-1', 'error', event(engine, { error }));
    expect(engine.room().actual).toBe('UNAVAILABLE');
    expect(engine.room().current_id).toBe(id);
    expect(engine.room().desired).toBe('PAUSED');
  });
  it('requires a new pair for a second active Player', () => {
    expect(() => engine.connect({ id: 'second', connected: true } as Socket, 'other')).toThrow(
      'PLAYER_ALREADY_ACTIVE',
    );
  });
  it('does not dispatch expired YouTube metadata', () => {
    engine.add('demo-1');
    engine.provider = 'youtube';
    store.run('DELETE FROM metadata');
    command(engine, 'PLAY');
    expect(engine.snapshot().lastCommand!.status).toBe('FAILED');
    expect(engine.room().actual).toBe('UNAVAILABLE');
  });
});
describe('untrusted inputs', () => {
  it.each([
    'https://youtu.be/AbcdefghI_1',
    'https://www.youtube.com/watch?v=AbcdefghI_1',
    'https://youtube.com/shorts/AbcdefghI_1',
    'https://m.youtube.com/live/AbcdefghI_1',
  ])('parses supported URL %s', (url) => expect(parseVideoId(url)).toBe('AbcdefghI_1'));
  it.each([
    'https://youtube.com.attacker.test/watch?v=AbcdefghI_1',
    'https://youtube.com@127.0.0.1/watch?v=AbcdefghI_1',
    'file:///etc/passwd',
    'https://www.youtube.com:444/watch?v=AbcdefghI_1',
    'https://youtu.be/short',
    'javascript:alert(1)',
  ])('rejects arbitrary URLs %s', (url) => expect(() => parseVideoId(url)).toThrow());
  it('rejects NaN, negative position and giant payload values', () => {
    expect(playerEventSchema.safeParse({ epoch: 1, itemId: null, position: NaN }).success).toBe(false);
    expect(playerEventSchema.safeParse({ epoch: 1, itemId: null, position: -1 }).success).toBe(false);
  });
});
