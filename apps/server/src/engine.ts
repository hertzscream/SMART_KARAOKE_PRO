import { randomUUID, randomInt } from 'node:crypto';
import type { Socket } from 'socket.io';
import { AppError } from './auth.js';
import type { Store } from './db.js';
import type {
  CommandInput,
  PlayerEvent,
  PlayerCommand,
  Settings,
  Snapshot,
  QueueItem,
} from '../../../packages/shared/src/schema.js';
export class Engine {
  player: { socket: Socket; deviceId: string; seen: number } | null = null;
  emit: (snapshot: Snapshot) => void = () => {};
  provider: 'mock' | 'youtube';
  position = 0;
  lastPersist = 0;
  playedEpoch = -1;
  constructor(
    public store: Store,
    provider: 'mock' | 'youtube',
  ) {
    this.provider = provider;
    this.position = this.room().position;
  }
  room() {
    return this.store.get('SELECT * FROM rooms WHERE id=?', 'main')!;
  }
  settings(): Settings {
    return JSON.parse(this.room().settings);
  }
  online() {
    return !!this.player?.socket.connected && Date.now() - this.player.seen < 12000;
  }
  snapshot(): Snapshot {
    const r = this.room();
    return {
      roomId: 'main',
      revision: r.revision,
      epoch: r.epoch,
      currentId: r.current_id,
      actual: r.actual,
      desired: r.desired,
      position: this.position,
      queue: this.store
        .all(
          "SELECT * FROM queue_items WHERE room_id=? AND status IN ('QUEUED','CURRENT') ORDER BY CASE WHEN status='CURRENT' THEN 0 ELSE 1 END,sort",
          'main',
        )
        .map((row) => this.item(row)),
      online: this.online(),
      settings: this.settings(),
      provider: this.provider,
      lastCommand:
        this.store.get(
          'SELECT id AS commandId,type,status FROM command_log ORDER BY sequence DESC LIMIT 1',
        ) ?? null,
    };
  }
  item(row: any): QueueItem {
    return {
      id: row.id,
      ref: row.ref,
      singer: row.singer,
      status: row.status,
      sort: row.sort,
      metadata: this.store.metadata(row.ref),
    };
  }
  publish() {
    this.emit(this.snapshot());
  }
  revision(expected: number) {
    if (this.room().revision !== expected) throw new AppError('REVISION_CONFLICT', 409);
  }
  bump() {
    this.store.run('UPDATE rooms SET revision=revision+1 WHERE id=?', 'main');
  }
  add(ref: string, singer = '', next = false, allowDuplicate = false) {
    return this.store.tx(() => {
      if (
        !allowDuplicate &&
        this.store.get(
          "SELECT id FROM queue_items WHERE room_id='main' AND ref=? AND status IN ('QUEUED','CURRENT')",
          ref,
        )
      )
        throw new AppError('DUPLICATE_CONFIRM_REQUIRED', 409);
      if (
        this.store.get("SELECT COUNT(*) AS n FROM queue_items WHERE status IN ('QUEUED','CURRENT')")!.n >= 500
      )
        throw new AppError('QUEUE_LIMIT', 409);
      const sort = next
        ? this.store.get("SELECT COALESCE(MIN(sort),0)-1 AS n FROM queue_items WHERE status='QUEUED'")!.n
        : this.store.get('SELECT COALESCE(MAX(sort),0)+1 AS n FROM queue_items')!.n;
      const id = randomUUID();
      this.store.run(
        'INSERT INTO queue_items VALUES(?,?,?,?,?,?,?)',
        id,
        'main',
        ref,
        singer,
        'QUEUED',
        sort,
        Date.now(),
      );
      this.bump();
      return id;
    });
  }
  reorder(expected: number, ids: string[]) {
    this.store.tx(() => {
      this.revision(expected);
      const current = this.store.all("SELECT id FROM queue_items WHERE status='QUEUED'").map((x) => x.id);
      if (
        new Set(ids).size !== ids.length ||
        ids.length !== current.length ||
        ids.some((id) => !current.includes(id))
      )
        throw new AppError('INVALID_ORDER');
      ids.forEach((id, i) => this.store.run('UPDATE queue_items SET sort=? WHERE id=?', i, id));
      this.bump();
    });
    this.publish();
  }
  remove(id: string, expected: number) {
    this.store.tx(() => {
      this.revision(expected);
      const r = this.store.run("UPDATE queue_items SET status='REMOVED' WHERE id=? AND status='QUEUED'", id);
      if (!r.changes) throw new AppError('ITEM_NOT_QUEUED', 409);
      this.bump();
    });
    this.publish();
  }
  clear(expected: number) {
    this.store.tx(() => {
      this.revision(expected);
      this.store.run("UPDATE queue_items SET status='REMOVED' WHERE status='QUEUED'");
      this.bump();
    });
    this.publish();
  }
  updateSettings(input: Partial<Settings>) {
    this.store.run(
      'UPDATE rooms SET settings=? WHERE id=?',
      JSON.stringify({ ...this.settings(), ...input }),
      'main',
    );
    this.publish();
  }
  finish(reason: string) {
    const r = this.room();
    if (!r.current_id) return;
    const item = this.store.get('SELECT * FROM queue_items WHERE id=?', r.current_id)!;
    this.store.run(
      'INSERT INTO history VALUES(?,?,?,?,?,?)',
      randomUUID(),
      item.id,
      item.ref,
      item.singer,
      reason,
      Date.now(),
    );
    this.store.run(
      'UPDATE queue_items SET status=? WHERE id=?',
      reason === 'ended' ? 'COMPLETED' : 'SKIPPED',
      item.id,
    );
    this.store.run('UPDATE rooms SET current_id=NULL WHERE id=?', 'main');
  }
  choose(id?: string) {
    let next = id
      ? this.store.get("SELECT * FROM queue_items WHERE id=? AND status='QUEUED'", id)
      : this.store.get("SELECT * FROM queue_items WHERE status='QUEUED' ORDER BY sort LIMIT 1");
    if (!next && this.settings().repeat === 'all' && !id) {
      this.store.run("UPDATE queue_items SET status='QUEUED' WHERE status='COMPLETED'");
      next = this.store.get("SELECT * FROM queue_items WHERE status='QUEUED' ORDER BY sort LIMIT 1");
    }
    if (id && !next) throw new AppError('ITEM_NOT_QUEUED', 409);
    if (next) {
      this.store.run("UPDATE queue_items SET status='CURRENT' WHERE id=?", next.id);
      this.store.run('UPDATE rooms SET current_id=? WHERE id=?', next.id, 'main');
    }
    this.position = 0;
    this.store.run(
      "UPDATE rooms SET epoch=epoch+1,position=0,actual=?,desired=? WHERE id='main'",
      next ? 'WAITING' : 'WAITING',
      next ? 'PLAYING' : 'PAUSED',
    );
    this.bump();
    return next;
  }
  command(input: CommandInput) {
    const old = this.store.get(
      'SELECT id AS commandId,type,status FROM command_log WHERE id=?',
      input.commandId,
    );
    if (old) return old;
    const control = ['SET_REPEAT', 'SET_AUTO_NEXT', 'SHUFFLE'].includes(input.type);
    if (!control && !this.online()) throw new AppError('PLAYER_OFFLINE', 409);
    let dispatchType: string = input.type;
    this.store.tx(() => {
      const r = this.room();
      const s = this.settings();
      switch (input.type) {
        case 'PLAY':
          if (!r.current_id) {
            if (!this.choose()) throw new AppError('QUEUE_EMPTY', 409);
            dispatchType = 'LOAD';
          } else {
            this.store.run("UPDATE rooms SET desired='PLAYING' WHERE id='main'");
            if (
              r.desired === 'STOPPED' ||
              ['WAITING', 'RESTORE_PAUSED', 'STOPPED', 'UNAVAILABLE'].includes(r.actual)
            )
              dispatchType = 'LOAD';
          }
          break;
        case 'PAUSE':
          this.store.run("UPDATE rooms SET desired='PAUSED' WHERE id='main'");
          break;
        case 'STOP':
          this.position = 0;
          this.store.run("UPDATE rooms SET desired='STOPPED',position=0,epoch=epoch+1 WHERE id='main'");
          break;
        case 'NEXT':
          this.finish('skipped');
          this.choose();
          dispatchType = this.room().current_id ? 'LOAD' : 'STOP';
          break;
        case 'PLAY_NOW':
          if (typeof input.value !== 'string') throw new AppError('INVALID_ITEM');
          this.finish('skipped');
          this.choose(input.value);
          dispatchType = 'LOAD';
          break;
        case 'PREVIOUS': {
          if (this.position > 3) {
            this.position = 0;
            dispatchType = 'RESTART';
            break;
          }
          const h = this.store.get('SELECT * FROM history ORDER BY ended_at DESC LIMIT 1');
          if (!h) {
            if (!r.current_id) throw new AppError('QUEUE_EMPTY', 409);
            this.position = 0;
            dispatchType = 'RESTART';
            break;
          }
          this.finish('previous');
          this.store.run("UPDATE queue_items SET status='QUEUED' WHERE id=?", h.item_id);
          this.choose(h.item_id);
          dispatchType = 'LOAD';
          break;
        }
        case 'RESTART':
          if (!r.current_id) throw new AppError('QUEUE_EMPTY', 409);
          this.position = 0;
          this.store.run("UPDATE rooms SET desired='PLAYING',position=0 WHERE id='main'");
          break;
        case 'SEEK': {
          if (typeof input.value !== 'number' || !r.current_id) throw new AppError('INVALID_SEEK');
          const q = this.store.get('SELECT ref FROM queue_items WHERE id=?', r.current_id)!;
          const duration = this.store.metadata(q.ref)?.duration ?? 604800;
          input.value = Math.max(0, Math.min(duration, input.value));
          break;
        }
        case 'VOLUME':
          if (typeof input.value !== 'number') throw new AppError('INVALID_VOLUME');
          input.value = Math.round(Math.max(0, Math.min(100, input.value)));
          break;
        case 'MUTE':
          if (typeof input.value !== 'boolean') throw new AppError('INVALID_MUTE');
          break;
        case 'SET_REPEAT':
          if (!['off', 'one', 'all'].includes(String(input.value))) throw new AppError('INVALID_REPEAT');
          s.repeat = input.value as Settings['repeat'];
          break;
        case 'SET_AUTO_NEXT':
          if (typeof input.value !== 'boolean') throw new AppError('INVALID_AUTO_NEXT');
          s.autoNext = input.value;
          break;
        case 'SHUFFLE': {
          const ids = this.store
            .all("SELECT id FROM queue_items WHERE status='QUEUED' ORDER BY sort")
            .map((x) => x.id);
          for (let i = ids.length - 1; i > 0; i--) {
            const j = randomInt(i + 1);
            [ids[i], ids[j]] = [ids[j], ids[i]];
          }
          ids.forEach((id, i) => this.store.run('UPDATE queue_items SET sort=? WHERE id=?', i, id));
          this.bump();
          break;
        }
      }
      if (dispatchType === 'RESTART')
        this.store.run(
          "UPDATE rooms SET epoch=epoch+1,desired='PLAYING',actual='WAITING',position=0 WHERE id='main'",
        );
      this.store.run('UPDATE rooms SET settings=? WHERE id=?', JSON.stringify(s), 'main');
      const state = this.room();
      this.store.run(
        "UPDATE command_log SET status='TIMEOUT' WHERE epoch<>? AND status IN ('ACKED','DISPATCHED')",
        state.epoch,
      );
      const seq = (this.store.get('SELECT MAX(sequence) AS n FROM command_log')?.n ?? 0) + 1;
      this.store.run(
        'INSERT INTO command_log VALUES(?,?,?,?,?,?,?,?)',
        input.commandId,
        'main',
        state.epoch,
        state.current_id,
        input.type,
        control ? 'APPLIED' : 'DISPATCHED',
        seq,
        Date.now(),
      );
    });
    if (!control) this.dispatch(input.commandId, dispatchType, input.value);
    this.publish();
    return this.store.get('SELECT id AS commandId,type,status FROM command_log WHERE id=?', input.commandId)!;
  }
  dispatch(id: string, type: string, value?: string | number | boolean) {
    const r = this.room();
    const q = r.current_id ? this.store.get('SELECT ref FROM queue_items WHERE id=?', r.current_id) : null;
    const s = this.settings();
    const log = this.store.get('SELECT sequence FROM command_log WHERE id=?', id)!;
    if (
      q &&
      ['LOAD', 'PLAY', 'RESTART'].includes(type) &&
      this.provider === 'youtube' &&
      !this.store.metadata(q.ref)
    ) {
      this.store.run("UPDATE command_log SET status='FAILED' WHERE id=?", id);
      this.store.run("UPDATE rooms SET actual='UNAVAILABLE',desired='PAUSED' WHERE id='main'");
      return;
    }
    const command: PlayerCommand = {
      commandId: id,
      roomId: 'main',
      epoch: r.epoch,
      itemId: r.current_id,
      sequence: log.sequence,
      type,
      payload: { ref: q?.ref, position: this.position, value, volume: s.volume, muted: s.muted },
    };
    this.player?.socket.emit('player:command', command);
  }
  connect(socket: Socket, deviceId: string) {
    if (this.online() && this.player?.socket.id !== socket.id)
      throw new AppError('PLAYER_ALREADY_ACTIVE', 409);
    this.player = { socket, deviceId, seen: Date.now() };
    this.store.run(
      "UPDATE rooms SET epoch=epoch+1,desired='PAUSED',actual=CASE WHEN current_id IS NULL THEN 'WAITING' ELSE 'RESTORE_PAUSED' END WHERE id='main'",
    );
    this.store.run("UPDATE command_log SET status='TIMEOUT' WHERE status IN ('DISPATCHED','ACKED')");
    socket.emit('room:snapshot', this.snapshot());
    this.publish();
  }
  valid(socketId: string, event: PlayerEvent) {
    const r = this.room();
    return (
      this.online() &&
      this.player?.socket.id === socketId &&
      r.epoch === event.epoch &&
      r.current_id === event.itemId
    );
  }
  event(socketId: string, kind: string, e: PlayerEvent) {
    if (!this.valid(socketId, e)) return false;
    this.player!.seen = Date.now();
    if (kind === 'heartbeat') return true;
    if (kind === 'ack') {
      const cmd = this.store.get(
        "SELECT * FROM command_log WHERE id=? AND epoch=? AND item_id IS ? AND status IN ('DISPATCHED','ACKED')",
        e.commandId ?? '',
        e.epoch,
        e.itemId,
      );
      if (!cmd || !e.status) return false;
      this.store.run('UPDATE command_log SET status=? WHERE id=?', e.status, e.commandId);
    } else if (kind === 'ended') {
      const room = this.room();
      if (
        !e.itemId ||
        room.desired !== 'PLAYING' ||
        this.playedEpoch !== e.epoch ||
        !['PLAYING', 'BUFFERING'].includes(room.actual)
      )
        return false;
      this.store.tx(() => {
        if (this.settings().repeat === 'one') {
          this.position = 0;
          this.store.run("UPDATE rooms SET epoch=epoch+1,position=0,actual='WAITING' WHERE id='main'");
        } else {
          this.finish('ended');
          if (this.settings().autoNext) this.choose();
          else {
            this.position = 0;
            this.store.run(
              "UPDATE rooms SET epoch=epoch+1,position=0,actual='WAITING',desired='PAUSED' WHERE id='main'",
            );
            this.bump();
          }
        }
      });
      if (this.room().current_id) this.command({ commandId: randomUUID(), type: 'PLAY' });
      else this.publish();
      return true;
    } else if (kind === 'error') {
      this.store.run("UPDATE rooms SET actual='UNAVAILABLE',desired='PAUSED' WHERE id='main'");
      this.store.run(
        "UPDATE command_log SET status='FAILED' WHERE epoch=? AND status IN ('ACKED','DISPATCHED')",
        e.epoch,
      );
    } else if (kind === 'state') {
      if (e.state === 'PLAYING') {
        this.playedEpoch = e.epoch;
        const pendingStop = this.store.get(
          "SELECT id FROM command_log WHERE epoch=? AND type IN ('STOP','PAUSE') AND status IN ('ACKED','DISPATCHED')",
          e.epoch,
        );
        if (!pendingStop && this.room().desired !== 'PLAYING')
          this.store.run("UPDATE rooms SET desired='PLAYING' WHERE id='main'");
      }
      if (
        e.state === 'PAUSED' &&
        !this.store.get(
          "SELECT id FROM command_log WHERE epoch=? AND type IN ('PLAY','PLAY_NOW','RESTART','NEXT','PREVIOUS') AND status IN ('ACKED','DISPATCHED')",
          e.epoch,
        ) &&
        this.room().desired === 'PLAYING'
      )
        this.store.run("UPDATE rooms SET desired='PAUSED' WHERE id='main'");
      if (e.state && this.room().actual !== e.state)
        this.store.run('UPDATE rooms SET actual=? WHERE id=?', e.state, 'main');
      if (e.position !== undefined) this.position = this.room().desired === 'STOPPED' ? 0 : e.position;
      const oldSettings = this.settings();
      if (
        (e.volume !== undefined && e.volume !== oldSettings.volume) ||
        (e.muted !== undefined && e.muted !== oldSettings.muted)
      )
        this.store.run(
          'UPDATE rooms SET settings=? WHERE id=?',
          JSON.stringify({
            ...oldSettings,
            ...(e.volume !== undefined ? { volume: e.volume } : {}),
            ...(e.muted !== undefined ? { muted: e.muted } : {}),
          }),
          'main',
        );
    }
    this.persistPosition();
    this.publish();
    return true;
  }
  persistPosition(force = false) {
    if (force || Date.now() - this.lastPersist > 10000) {
      this.store.run('UPDATE rooms SET position=? WHERE id=?', this.position, 'main');
      this.lastPersist = Date.now();
    }
  }
  disconnect(socketId?: string) {
    if (this.player && (!socketId || this.player.socket.id === socketId)) {
      const p = this.player;
      this.player = null;
      p.socket.disconnect(true);
      this.persistPosition(true);
      this.store.run("UPDATE rooms SET actual='OFFLINE',desired='PAUSED' WHERE id='main'");
      this.publish();
    }
  }
  tick() {
    if (this.player && !this.online()) this.disconnect();
    const r = this.store.run(
      "UPDATE command_log SET status='TIMEOUT' WHERE status IN ('DISPATCHED','ACKED') AND created_at<?",
      Date.now() - 8000,
    );
    if (r.changes) this.publish();
  }
}
