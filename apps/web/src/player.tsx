import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Mic2, Monitor, Maximize, RotateCcw, Play, Wifi } from 'lucide-react';
import { api, ApiError, setCsrf, time } from './api';
import type { Snapshot, PlayerCommand } from '../../../packages/shared/src/schema';
declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}
export function Player() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [paired, setPaired] = useState(false);
  const [connected, setConnected] = useState(false);
  const [started, setStarted] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [error, setError] = useState('');
  const [wakeStatus, setWakeStatus] = useState('');
  const [tick, setTick] = useState(0);
  const socket = useRef<Socket | null>(null);
  const latest = useRef<Snapshot | null>(null);
  const yt = useRef<any>(null);
  const ready = useRef(false);
  const model = useRef({ state: 'PAUSED', position: 0, volume: 70, muted: false });
  const seen = useRef(new Set<string>());
  const pending = useRef(new Map<string, PlayerCommand>());
  const sequence = useRef(0);
  const playingEpoch = useRef(-1);
  const fault = useRef<string | null>(null);
  const commandBusy = useRef(false);
  const current = snapshot?.queue.find((x) => x.id === snapshot.currentId);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        let data;
        try {
          data = await api('/rooms/main/player');
        } catch (err) {
          if (!(err instanceof ApiError) || err.status !== 401) throw err;
          const auth = await api('/auth/me');
          if (!alive) return;
          setCsrf(auth.csrf ?? '');
          data = await api('/rooms/main/player/connect', 'POST', {});
        }
        if (!alive) return;
        latest.current = data.snapshot;
        setSnapshot(data.snapshot);
        setPaired(true);
        setStarted(true);
      } catch (err) {
        if (alive)
          setError(
            err instanceof ApiError && err.code === 'PLAYER_ALREADY_ACTIVE'
              ? 'PLAYER_ALREADY_ACTIVE'
              : 'เปิดจากเครื่อง Server หรือเข้าสู่ระบบผู้ดูแลก่อน / Open on the server or sign in as admin',
          );
      } finally {
        if (alive) setConnecting(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  const takeover = async () => {
    try {
      const auth = await api('/auth/me');
      setCsrf(auth.csrf ?? '');
      await api('/rooms/main/player/connect', 'POST', { takeover: true });
      location.reload();
    } catch {
      setError('ไม่สามารถเปลี่ยนจอได้ / Could not switch screens');
    }
  };
  const emit = (kind: string, data: any = {}) => {
    const s = latest.current;
    if (s && socket.current?.connected)
      socket.current.emit(`player:${kind}`, { epoch: s.epoch, itemId: s.currentId, ...data });
  };
  const report = () => {
    const s = latest.current;
    if (!s || !ready.current) return;
    let actual = model.current;
    if (s.provider === 'youtube' && yt.current) {
      const states: Record<number, string> = {
        '-1': 'READY',
        '0': 'PAUSED',
        '1': 'PLAYING',
        '2': 'PAUSED',
        '3': 'BUFFERING',
        '5': 'READY',
      };
      actual = {
        state: fault.current ?? states[yt.current.getPlayerState()] ?? 'READY',
        position: yt.current.getCurrentTime() || 0,
        volume: Math.round(yt.current.getVolume()),
        muted: yt.current.isMuted(),
      };
      model.current = actual;
    }
    emit('state', actual);
    for (const [id, cmd] of pending.current) {
      const type = cmd.type;
      const value = cmd.payload.value;
      const applied = ['PLAY', 'LOAD', 'RESTART'].includes(type)
        ? actual.state === 'PLAYING'
        : type === 'PAUSE'
          ? actual.state === 'PAUSED'
          : type === 'STOP'
            ? actual.state !== 'PLAYING' && actual.position < 1
            : type === 'SEEK'
              ? Math.abs(actual.position - Number(value)) < 2
              : type === 'VOLUME'
                ? actual.volume === value
                : type === 'MUTE'
                  ? actual.muted === value
                  : false;
      if (applied && cmd.epoch === s.epoch && cmd.itemId === s.currentId) {
        emit('ack', { commandId: id, status: 'APPLIED' });
        pending.current.delete(id);
      }
    }
  };
  const cue = (s: Snapshot) => {
    if (!ready.current) return;
    const q = s.queue.find((x) => x.id === s.currentId);
    model.current = {
      state: q ? 'PAUSED' : 'READY',
      position: s.position,
      volume: s.settings.volume,
      muted: s.settings.muted,
    };
    playingEpoch.current = -1;
    fault.current = null;
    if (s.provider === 'youtube' && yt.current) {
      if (q) yt.current.cueVideoById({ videoId: q.ref, startSeconds: s.position });
      else yt.current.stopVideo();
      yt.current.setVolume(s.settings.volume);
      if (s.settings.muted) yt.current.mute();
      else yt.current.unMute();
    }
  };
  const runCommand = (c: PlayerCommand) => {
    const s = latest.current;
    if (
      !s ||
      !ready.current ||
      !socket.current?.connected ||
      c.epoch < s.epoch ||
      c.sequence <= sequence.current ||
      seen.current.has(c.commandId)
    )
      return;
    if (document.visibilityState !== 'visible' && ['LOAD', 'PLAY', 'RESTART'].includes(c.type)) {
      latest.current = { ...s, epoch: c.epoch, currentId: c.itemId };
      emit('ack', { commandId: c.commandId, status: 'FAILED' });
      emit('state', { state: 'NEEDS_USER_ACTION' });
      return;
    }
    sequence.current = c.sequence;
    if (seen.current.size > 1000) seen.current.clear();
    seen.current.add(c.commandId);
    latest.current = { ...s, epoch: c.epoch, currentId: c.itemId };
    pending.current.clear();
    pending.current.set(c.commandId, c);
    emit('ack', { commandId: c.commandId, status: 'ACKED' });
    try {
      commandBusy.current = true;
      if (['LOAD', 'PLAY', 'RESTART', 'STOP'].includes(c.type)) {
        fault.current = null;
        setError('');
      }
      if (s.provider === 'mock') {
        if (['PLAY', 'LOAD', 'RESTART'].includes(c.type)) {
          model.current.state = 'PLAYING';
          if (c.type !== 'PLAY')
            model.current.position = c.type === 'RESTART' ? 0 : (c.payload.position ?? 0);
          playingEpoch.current = c.epoch;
        }
        if (c.type === 'PAUSE') model.current.state = 'PAUSED';
        if (c.type === 'STOP') {
          model.current.state = 'STOPPED';
          model.current.position = 0;
        }
        if (c.type === 'SEEK') model.current.position = Number(c.payload.value);
        if (c.type === 'VOLUME') model.current.volume = Number(c.payload.value);
        if (c.type === 'MUTE') model.current.muted = Boolean(c.payload.value);
      } else {
        const p = yt.current;
        switch (c.type) {
          case 'LOAD':
            playingEpoch.current = -1;
            p.loadVideoById({ videoId: c.payload.ref, startSeconds: c.payload.position ?? 0 });
            break;
          case 'PLAY':
            p.playVideo();
            break;
          case 'PAUSE':
            p.pauseVideo();
            break;
          case 'STOP':
            p.stopVideo();
            break;
          case 'RESTART':
            p.seekTo(0, true);
            p.playVideo();
            break;
          case 'SEEK':
            p.seekTo(Number(c.payload.value), true);
            break;
          case 'VOLUME':
            p.setVolume(Number(c.payload.value));
            break;
          case 'MUTE':
            if (c.payload.value) p.mute();
            else p.unMute();
            break;
        }
      }
      commandBusy.current = false;
      report();
      setTick((x) => x + 1);
    } catch {
      commandBusy.current = false;
      emit('ack', { commandId: c.commandId, status: 'FAILED' });
      setError('Playback command failed · ลองเริ่มใหม่บนจอนี้');
    }
  };
  useEffect(() => {
    if (!started || !paired) return;
    let alive = true;
    let wake: any = null;
    const connect = () => {
      if (!alive) return;
      ready.current = true;
      const sk = io({
        auth: { role: 'player' },
        transports: ['websocket'],
        autoConnect: false,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 8000,
        randomizationFactor: 0.5,
      });
      socket.current = sk;
      sk.on('connect', () => {
        setConnected(true);
        setError('');
        sequence.current = 0;
        pending.current.clear();
      });
      sk.on('disconnect', () => {
        setConnected(false);
        model.current.state = 'PAUSED';
        yt.current?.pauseVideo();
        pending.current.clear();
      });
      sk.on('connect_error', (e) => {
        setConnected(false);
        setError(e.message);
        if (e.message === 'PAIR_REQUIRED') setPaired(false);
      });
      sk.on('room:snapshot', (s: Snapshot) => {
        const changed = latest.current?.epoch !== s.epoch;
        latest.current = s;
        setSnapshot(s);
        if (changed) {
          pending.current.clear();
          cue(s);
          report();
        }
      });
      sk.on('player:command', runCommand);
      sk.connect();
    };
    const initializeYouTube = () => {
      if (!alive) return;
      yt.current = new window.YT.Player('youtube-player', {
        width: '100%',
        height: '100%',
        playerVars: { origin: location.origin, playsinline: 1, controls: 1 },
        events: {
          onReady: connect,
          onStateChange: (event: any) => {
            const s = latest.current;
            if (!s) return;
            let videoId: string | null = null;
            try {
              videoId = new URL(yt.current.getVideoUrl()).searchParams.get('v');
            } catch {
              /* IFrame may not have a cued video yet. */
            }
            const expected = s.queue.find((q) => q.id === s.currentId)?.ref;
            if (videoId && expected && videoId !== expected) return;
            if (event.data === 1) {
              playingEpoch.current = s.epoch;
              fault.current = null;
            }
            if (event.data === 0 && playingEpoch.current === s.epoch && s.currentId) {
              playingEpoch.current = -1;
              emit('ended');
            }
            if (!commandBusy.current) report();
          },
          onError: (event: any) => {
            fault.current = 'UNAVAILABLE';
            pending.current.clear();
            emit('error', { error: event.data });
            setError(
              `YouTube error ${event.data}${event.data === 153 ? ' · ตรวจ origin/referrer ของ deployment' : ' · ผู้ดูแลเลือกลองใหม่หรือข้ามเพลง'}`,
            );
          },
          onAutoplayBlocked: () => {
            fault.current = 'NEEDS_USER_ACTION';
            for (const id of pending.current.keys()) emit('ack', { commandId: id, status: 'FAILED' });
            pending.current.clear();
            emit('state', { state: 'NEEDS_USER_ACTION' });
            setError('Autoplay blocked · กดเริ่มเล่นบนจอนี้');
          },
        },
      });
    };
    if (latest.current?.provider === 'mock') connect();
    else if (window.YT?.Player) initializeYouTube();
    else {
      window.onYouTubeIframeAPIReady = initializeYouTube;
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.id = 'youtube-api';
      script.onerror = () => setError('โหลด YouTube IFrame API ไม่สำเร็จ · ตรวจเครือข่ายแล้วลองใหม่');
      document.head.appendChild(script);
    }
    if ('wakeLock' in navigator)
      (navigator as any).wakeLock
        .request('screen')
        .then((lock: any) => {
          if (!alive) {
            void lock.release();
            return;
          }
          wake = lock;
          setWakeStatus('Wake Lock active');
        })
        .catch(() => setWakeStatus('Wake Lock unavailable'));
    const hidden = () => {
      if (document.visibilityState !== 'visible') {
        model.current.state = 'PAUSED';
        yt.current?.pauseVideo();
        report();
      }
    };
    document.addEventListener('visibilitychange', hidden);
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - previous) / 1000;
      previous = now;
      const s = latest.current;
      if (!s || !socket.current?.connected || !ready.current) return;
      if (
        s.provider === 'mock' &&
        model.current.state === 'PLAYING' &&
        document.visibilityState === 'visible'
      ) {
        model.current.position += elapsed;
        const duration = s.queue.find((q) => q.id === s.currentId)?.metadata?.duration ?? Infinity;
        if (model.current.position >= duration && playingEpoch.current === s.epoch) {
          playingEpoch.current = -1;
          emit('ended');
          model.current.state = 'PAUSED';
        }
      }
      emit('heartbeat');
      report();
      setTick((x) => x + 1);
    }, 1500);
    return () => {
      alive = false;
      clearInterval(timer);
      ready.current = false;
      socket.current?.disconnect();
      socket.current = null;
      yt.current?.destroy();
      yt.current = null;
      document.getElementById('youtube-api')?.remove();
      document.removeEventListener('visibilitychange', hidden);
      void wake?.release();
    };
    // Adapter lifetime follows the explicit Start action; callbacks read current server state through refs.
  }, [started, paired]);
  const resume = () => {
    if (!ready.current) return;
    setError('');
    fault.current = null;
    if (latest.current?.provider === 'mock') {
      model.current.state = 'PLAYING';
      playingEpoch.current = latest.current.epoch;
      report();
    } else yt.current?.playVideo();
  };
  return (
    <main className="player-page">
      <header className="player-header">
        <a className="brand" href="/admin">
          <span className="brand-icon">
            <Mic2 size={24} />
          </span>
          <span>
            SMART KARAOKE<small>PRO · YOUR ROOM, YOUR STAGE</small>
          </span>
        </a>
        <span className="player-room">
          <RadioIcon /> Studio 01
        </span>
        <span className={connected ? 'live-dot' : 'offline-dot'}>{connected ? 'CONNECTED' : 'OFFLINE'}</span>
        <button
          className="secondary"
          onClick={() =>
            document.documentElement.requestFullscreen().catch(() => setError('Fullscreen unavailable'))
          }
        >
          <Maximize size={18} /> Fullscreen
        </button>
      </header>
      {!paired ? (
        <section className="pair-stage">
          <Monitor size={52} />
          <span className="eyebrow">YOUR STAGE IS WAITING</span>
          <h1>{connecting ? 'กำลังเชื่อมต่อ Player…' : 'เชื่อมต่อหน้าจอ Player'}</h1>
          <p className="muted">เชื่อมต่ออัตโนมัติ ไม่ต้องกรอกรหัสจับคู่ / Automatic connection, no pairing code</p>
          {!connecting && (
            <>
              <a className="primary wide" href="/login">
                เข้าสู่ระบบผู้ดูแล / Admin sign in
              </a>
              <button className="secondary wide" onClick={() => location.reload()}>
                ลองเชื่อมต่อใหม่ / Retry
              </button>
            </>
          )}
        </section>
      ) : (
        <>
          {!started && (
            <section className="player-start">
              <Monitor size={44} />
              <h1>พร้อมสำหรับค่ำคืนนี้</h1>
              <p className="muted">กดเริ่มเพื่อเชื่อมต่อ Player · ยังไม่เล่นเพลงอัตโนมัติ</p>
              <button className="primary" onClick={() => setStarted(true)}>
                <Play size={19} /> เริ่มใช้งาน / Connect Player
              </button>
            </section>
          )}
          <div className={`video-stage ${snapshot?.provider === 'mock' ? 'is-demo' : ''}`}>
            {snapshot?.provider === 'youtube' ? (
              <div className="iframe-container">
                <div id="youtube-player" />
              </div>
            ) : (
              <div className="demo-stage">
                <div className="stage-orbit orbit-a" />
                <div className="stage-orbit orbit-b" />
                <div className="stage-mic">
                  <Mic2 size={72} />
                </div>
                <span className="eyebrow">SILENT DEMO · NO AUDIO / VIDEO</span>
                <h1>{current ? 'เวทีของคุณ พร้อมแล้ว' : 'เพลงต่อไป อาจเป็นเพลงโปรดของคุณ'}</h1>
                <p>{current?.metadata?.title ?? 'เพิ่มเพลงจากหน้า Admin เพื่อทดสอบระบบคิว'}</p>
                {started && (
                  <div className="demo-time" key={tick}>
                    {time(model.current.position)} <span>/ {time(current?.metadata?.duration)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
          <section className="player-information">
            <div>
              <span className="eyebrow">NOW ON STAGE</span>
              <h2>{current?.metadata?.title ?? current?.ref ?? 'กำลังรอเพลง · Waiting for a song'}</h2>
              <p className="muted">
                {current?.singer ? `ผู้ร้อง · ${current.singer}` : 'Studio 01 · Your room, your stage'}
              </p>
            </div>
            <span className="state-tag">{connected ? model.current.state : 'OFFLINE'}</span>
            <div className="next-song">
              <span className="eyebrow">UP NEXT</span>
              <strong>
                {snapshot?.queue.find((q) => q.status === 'QUEUED')?.metadata?.title ?? 'ยังไม่มีเพลงถัดไป'}
              </strong>
            </div>
          </section>
          <div className="player-tools">
            {started && (
              <>
                <button className="secondary" disabled={!connected || !current} onClick={resume}>
                  <Play size={17} /> เริ่มเล่นบนจอนี้ / Resume
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    setStarted(false);
                    setTimeout(() => setStarted(true), 100);
                  }}
                >
                  <RotateCcw size={17} /> เชื่อมต่อใหม่ / Reconnect
                </button>
                {snapshot?.provider === 'mock' && (
                  <button
                    className="text-btn"
                    disabled={!current || model.current.state !== 'PLAYING'}
                    onClick={() => {
                      if (latest.current && playingEpoch.current === latest.current.epoch) {
                        playingEpoch.current = -1;
                        emit('ended');
                        model.current.state = 'PAUSED';
                      }
                    }}
                  >
                    จำลองจบเพลง / Simulate ended
                  </button>
                )}
                <small className="muted">{wakeStatus}</small>
              </>
            )}
          </div>
        </>
      )}
      {error === 'PLAYER_ALREADY_ACTIVE' && (
        <div className="player-tools">
          <button className="primary" onClick={() => void takeover()}>
            ใช้จอนี้แทน / Use this screen
          </button>
        </div>
      )}
      {error && (
        <p className="player-error" role="alert">
          {error === 'PLAYER_ALREADY_ACTIVE'
            ? 'มี Player เชื่อมต่ออยู่แล้ว กด “ใช้จอนี้แทน” เพื่อเปลี่ยนจอ / Another Player is active'
            : error}
        </p>
      )}
      <footer>
        <span>STUDIO 01 · SMART KARAOKE PRO</span>
        <a href="/privacy">Privacy</a>
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
          YouTube Terms
        </a>
      </footer>
    </main>
  );
}
function RadioIcon() {
  return <Wifi size={15} />;
}
