import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  Mic2,
  Search,
  ListMusic,
  Monitor,
  Heart,
  History,
  Settings,
  Users,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  Square,
  Plus,
  ChevronUp,
  ChevronDown,
  Trash2,
  ArrowUpRight,
  Check,
  X,
  Radio,
  Link as LinkIcon,
  Shuffle,
  Repeat,
  LogOut,
  Headphones,
  Music2,
  RotateCcw,
  GripVertical,
  Wifi,
} from 'lucide-react';
import type { Metadata, Snapshot } from '../../../packages/shared/src/schema';
import { api, ApiError, csrf, setCsrf, time } from './api';
import { Player } from './player';
import './styles.css';

const Locale = createContext<'th' | 'en'>('th');
const useT = () => {
  const locale = useContext(Locale);
  return (th: string, en: string) => (locale === 'th' ? th : en);
};
const notices: Record<string, string> = {
  PLAYER_OFFLINE: 'Player ยังไม่เชื่อมต่อ · Connect the Player first',
  REVISION_CONFLICT: 'คิวเปลี่ยนแล้ว กรุณาลองอีกครั้ง · Queue changed, retry',
  DUPLICATE_CONFIRM_REQUIRED: 'มีรายการนี้ในคิวแล้ว · Duplicate in queue',
  YOUTUBE_QUOTA_EXHAUSTED: 'โควตา YouTube หมด · Quota exhausted',
  SEARCH_BUDGET_EXHAUSTED: 'ถึงงบค้นหารายวัน · Daily search budget reached',
  INVALID_CREDENTIALS: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง · Invalid credentials',
  INVALID_PAIR_CODE: 'รหัสไม่ถูกต้องหรือหมดอายุ · Invalid or expired code',
  INVALID_VIDEO_URL: 'ลิงก์ YouTube ไม่ถูกต้อง · Invalid YouTube link',
  DEMO_REFERENCES_ONLY: 'Demo ใช้ได้เฉพาะรายการทดสอบ · Switch server provider for YouTube',
  UNAUTHORIZED: 'กรุณาเข้าสู่ระบบใหม่ · Sign in again',
  CSRF: 'เซสชันเปลี่ยน กรุณาโหลดหน้าใหม่ · Reload to renew session',
};
export const errorText = (e: unknown) =>
  e instanceof ApiError ? (notices[e.code] ?? e.code) : 'เชื่อมต่อไม่สำเร็จ · Connection failed';
function IconButton({
  label,
  children,
  ...props
}: { label: string; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="icon-btn" title={label} aria-label={label} {...props}>
      {children}
    </button>
  );
}
function Brand() {
  return (
    <div className="brand">
      <span className="brand-icon">
        <Mic2 size={23} />
      </span>
      <span>
        SMART KARAOKE<small>PRO · YOUR ROOM, YOUR STAGE</small>
      </span>
    </div>
  );
}
function Footer() {
  return (
    <footer>
      <span>SMART KARAOKE PRO</span>
      <a href="/privacy">ความเป็นส่วนตัว / Privacy</a>
      <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
        YouTube Terms
      </a>
    </footer>
  );
}
function AuthScreen({ setup, allowed, onDone }: { setup: boolean; allowed: boolean; onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <main className="auth-page">
      <div className="auth-card">
        <Brand />
        <div className="eyebrow">WELCOME TO YOUR STAGE</div>
        <h1>{setup ? 'สร้างบัญชีผู้ดูแล' : 'กลับเข้าห้องร้องเพลง'}</h1>
        <p className="muted">
          {setup ? 'ตั้งค่าครั้งแรกบนเครื่อง Server · ไม่มีรหัสผ่านเริ่มต้น' : 'เข้าสู่ระบบเพื่อควบคุมคิวและเชื่อมต่อจอ Player'}
        </p>
        {setup && !allowed ? (
          <p role="alert">เปิดหน้านี้จาก localhost บนเครื่อง Server เพื่อสร้างบัญชี</p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              const f = new FormData(e.currentTarget);
              try {
                const data = await api(`/auth/${setup ? 'setup' : 'login'}`, 'POST', {
                  username: f.get('username'),
                  password: f.get('password'),
                });
                setCsrf(data.csrf);
                onDone();
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              ชื่อผู้ใช้ / Username
              <input
                name="username"
                autoComplete="username"
                required
                minLength={3}
                maxLength={40}
                pattern="[a-zA-Z0-9_.\-]+"
                placeholder="your.name"
              />
            </label>
            <label>
              รหัสผ่าน / Password
              <input
                name="password"
                type="password"
                autoComplete={setup ? 'new-password' : 'current-password'}
                required
                minLength={12}
                maxLength={128}
                placeholder="อย่างน้อย 12 ตัวอักษร"
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="primary wide" disabled={busy}>
              {busy ? 'กำลังดำเนินการ…' : setup ? 'สร้างบัญชีและเริ่มใช้งาน' : 'เข้าสู่ระบบ'}
              <ArrowUpRight size={18} />
            </button>
          </form>
        )}
        <div className="local-note">
          <Wifi size={16} /> Local server · ข้อมูลเก็บบนเครื่องนี้
        </div>
      </div>
      <Footer />
    </main>
  );
}
function Art({ m, small = false }: { m: Metadata | null; small?: boolean }) {
  return m?.thumbnail ? (
    <img className={small ? 'thumb small' : 'thumb'} src={m.thumbnail} alt="" loading="lazy" />
  ) : (
    <div className={`demo-art ${small ? 'small' : ''}`}>
      <span className="art-ring" />
      <Mic2 size={small ? 24 : 44} />
      {!small && <span className="art-label">SILENT DEMO · {m?.ref.slice(-1) ?? '♪'}</span>}
    </div>
  );
}
function SearchPanel({
  onAdd,
  onFavorite,
  onSave,
}: {
  onAdd: (m: Metadata, next?: boolean) => void;
  onFavorite?: (m: Metadata) => void;
  onSave?: (m: Metadata) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState('karaoke');
  const [suffix, setSuffix] = useState('คาราโอเกะ');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Metadata[]>([]);
  const [label, setLabel] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [source, setSource] = useState(false);
  const search = async (page = '', refresh = false) => {
    if (!query.trim()) return;
    setBusy(true);
    setError('');
    try {
      if (/^https?:\/\//.test(query)) {
        const m = await api<Metadata>('/youtube/resolve', 'POST', { url: query });
        setResults([m]);
        setLabel(t('จากลิงก์ที่คุณระบุ', 'Your supplied URL'));
        setNext('');
      } else {
        const data = await api(
          `/youtube/search?q=${encodeURIComponent(query)}&mode=${mode}&pageToken=${encodeURIComponent(page)}&refresh=${refresh}&suffix=${encodeURIComponent(suffix)}`,
        );
        setResults(page ? (x) => [...x, ...data.items] : data.items);
        setLabel(data.actualQuery);
        setSource(data.demo);
        setNext(data.nextPageToken ?? '');
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="search-section">
      <form
        className="search-box"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <Search size={22} />
        <input
          aria-label={t('ค้นหาเพลงหรือลิงก์ YouTube', 'Search or paste YouTube URL')}
          placeholder={t('ชื่อเพลง ศิลปิน หรือลิงก์ YouTube…', 'Song, artist or YouTube URL…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={500}
          required
        />
        <button className="primary" disabled={busy}>
          {busy ? t('กำลังค้นหา…', 'Searching…') : t('ค้นหา', 'Search')}
        </button>
      </form>
      <div className="search-modes" role="group" aria-label="Search mode">
        {[
          ['karaoke', t('คาราโอเกะก่อน', 'Karaoke first')],
          ['general', t('เพลงทั่วไป', 'General')],
          ['instrumental', t('ดนตรีเปล่า', 'Instrumental')],
        ].map(([key, name]) => (
          <button key={key} className={mode === key ? 'pill active' : 'pill'} onClick={() => setMode(key)}>
            {key === 'karaoke' && <Mic2 size={15} />} {name}
          </button>
        ))}
        {mode === 'karaoke' && (
          <select
            className="suffix-select"
            aria-label="Karaoke query suffix"
            value={suffix}
            onChange={(e) => setSuffix(e.target.value)}
          >
            <option value="คาราโอเกะ">คาราโอเกะ</option>
            <option value="karaoke">karaoke</option>
            <option value="no vocal">no vocal</option>
          </select>
        )}
        <span className="muted mode-note">{t('ค้นหาเมื่อกดปุ่มเท่านั้น', 'Search runs on submit')}</span>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {label ? (
        <div className="section-heading">
          <h2>
            {t('ผลการค้นหา', 'Search results')}
            <span className="count">{results.length}</span>
          </h2>
          <button className="text-btn" onClick={() => void search('', true)} disabled={busy}>
            <RotateCcw size={14} />
            {t('รีเฟรช', 'Refresh')}
          </button>
          <p className="query-label">
            {source ? 'DEMO · ' : 'YouTube · '}
            {label}
          </p>
        </div>
      ) : (
        <div className="browse-intro">
          <span className="eyebrow">FIND YOUR NEXT MOMENT</span>
          <h2>{t('ทุกคนมีเพลงโปรดของตัวเอง', 'Everyone has a song.')}</h2>
          <p>
            {t(
              'เริ่มจากชื่อเพลงหรือศิลปิน แล้วเพิ่มเพลงที่อยากร้องลงคิว',
              'Find a song or artist, then make it part of your night.',
            )}
          </p>
          <div className="intro-tiles">
            <div>
              <Mic2 />
              <strong>{t('คาราโอเกะก่อน', 'Karaoke first')}</strong>
              <span>{t('เติมคำค้นอย่างชัดเจน', 'Clearly labeled search queries')}</span>
            </div>
            <div>
              <ListMusic />
              <strong>{t('คิวเดียว ทั้งห้อง', 'One queue, one room')}</strong>
              <span>{t('ควบคุมจากหน้าจอนี้', 'Stay in control from here')}</span>
            </div>
            <div>
              <Monitor />
              <strong>{t('จอร้องแยกอิสระ', 'A dedicated stage')}</strong>
              <span>{t('ไม่มีเสียงซ้อนในหน้า Admin', 'No extra player in Admin')}</span>
            </div>
          </div>
        </div>
      )}
      <div className="results-grid">
        {results.map((m) => (
          <article className="song-card" key={m.ref}>
            <div className="cover">
              <Art m={m} />
              <span className="duration">{time(m.duration)}</span>
            </div>
            <div className="song-body">
              <span className="source">{m.ref.startsWith('demo-') ? 'SILENT DEMO' : 'YouTube'}</span>
              <h3>{m.title}</h3>
              <p className="muted">{m.channel}</p>
              <div className="song-actions">
                <button className="add-btn" disabled={!m.embeddable} onClick={() => onAdd(m)}>
                  <Plus size={17} />
                  {t('เพิ่มลงคิว', 'Add to queue')}
                </button>
                <IconButton label={t('เล่นถัดไป', 'Play next')} onClick={() => onAdd(m, true)}>
                  <SkipForward size={16} />
                </IconButton>
                {onFavorite && (
                  <IconButton label={t('เก็บรายการโปรด', 'Favorite')} onClick={() => onFavorite(m)}>
                    <Heart size={16} />
                  </IconButton>
                )}
                {onSave && (
                  <IconButton label={t('บันทึกในเพลย์ลิสต์', 'Save to playlist')} onClick={() => onSave(m)}>
                    <ListMusic size={16} />
                  </IconButton>
                )}
              </div>
              {!m.embeddable && <p className="error">{m.eligibility}</p>}
              {m.madeForKids && <small>Made for Kids · no personalized tracking</small>}
              {!m.ref.startsWith('demo-') && (
                <a
                  className="source-link"
                  href={`https://www.youtube.com/watch?v=${m.ref}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('เปิดต้นฉบับบน YouTube', 'Open on YouTube')} ↗
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
      {next && (
        <button className="secondary wide" disabled={busy} onClick={() => void search(next)}>
          {t('โหลดเพิ่มเติม (ใช้โควตา)', 'Load more (uses quota)')}
        </button>
      )}
      {label && !results.length && !busy && (
        <div className="empty">
          <Search />
          <p>
            {t('ไม่พบรายการ ลองเปลี่ยนคำค้นหรือเลือกเพลงทั่วไป', 'No results. Try another query or General mode.')}
          </p>
        </div>
      )}
      <p className="fineprint">
        {t(
          'คำค้นคาราโอเกะไม่รับประกันว่าไม่มีเสียงร้อง · โปรดเลือกเนื้อหาที่คุณมีสิทธิ์ใช้งาน',
          'Karaoke queries do not guarantee no vocals. Choose content you are authorized to use.',
        )}
      </p>
    </section>
  );
}
function Queue({
  snapshot: s,
  command,
  act,
}: {
  snapshot: Snapshot;
  command: (type: string, value?: any) => void;
  act: (task: () => Promise<any>) => void;
}) {
  const t = useT();
  const upcoming = s.queue.filter((x) => x.status === 'QUEUED');
  const [drag, setDrag] = useState<string | null>(null);
  const move = (id: string, target: number) => {
    const ids = upcoming.map((x) => x.id);
    const start = ids.indexOf(id);
    if (target < 0 || target >= ids.length || start < 0) return;
    ids.splice(start, 1);
    ids.splice(target, 0, id);
    act(() => api('/rooms/main/queue/reorder', 'PATCH', { expectedRevision: s.revision, ids }));
  };
  return (
    <section className="queue-section">
      <div className="section-heading">
        <h2>
          {t('คิวเพลง', 'Up next')}
          <span className="count">{upcoming.length}</span>
        </h2>
        <span className="muted">≈ {time(upcoming.reduce((n, q) => n + (q.metadata?.duration ?? 0), 0))}</span>
        {!!upcoming.length && (
          <IconButton
            label={t('ล้างเพลงที่รอ', 'Clear upcoming')}
            onClick={() => {
              if (
                confirm(t('ล้างคิวที่รอทั้งหมด? เพลงปัจจุบันจะเล่นต่อ', 'Clear upcoming? Current playback continues.'))
              )
                act(() => api('/rooms/main/queue/clear', 'POST', { expectedRevision: s.revision }));
            }}
          >
            <Trash2 size={16} />
          </IconButton>
        )}
      </div>
      <div className="queue-list">
        {upcoming.map((q, i) => (
          <div
            className="queue-row"
            key={q.id}
            draggable
            onDragStart={() => setDrag(q.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (drag) move(drag, i);
              setDrag(null);
            }}
          >
            <span className="queue-number">{String(i + 1).padStart(2, '0')}</span>
            <GripVertical className="grip" size={14} />
            <Art m={q.metadata} small />
            <div className="queue-title">
              <strong>{q.metadata?.title ?? q.ref}</strong>
              <span>
                {q.singer || t('ไม่ระบุผู้ร้อง', 'Open mic')} · {time(q.metadata?.duration)}
              </span>
            </div>
            <div className="queue-actions">
              <IconButton
                label={t('เล่นตอนนี้ (ข้ามเพลงปัจจุบัน)', 'Play now (skip current)')}
                onClick={() => {
                  if (
                    !s.currentId ||
                    confirm(
                      t('ข้ามเพลงปัจจุบันไปประวัติแล้วเล่นรายการนี้?', 'Skip current to history and play this item?'),
                    )
                  )
                    command('PLAY_NOW', q.id);
                }}
              >
                <Play size={14} />
              </IconButton>
              <IconButton label={t('เลื่อนขึ้น', 'Move up')} disabled={i === 0} onClick={() => move(q.id, i - 1)}>
                <ChevronUp size={14} />
              </IconButton>
              <IconButton
                label={t('เลื่อนลง', 'Move down')}
                disabled={i === upcoming.length - 1}
                onClick={() => move(q.id, i + 1)}
              >
                <ChevronDown size={14} />
              </IconButton>
              <IconButton
                label={t('นำออก', 'Remove')}
                onClick={() =>
                  act(() => api(`/rooms/main/queue/${q.id}`, 'DELETE', { expectedRevision: s.revision }))
                }
              >
                <X size={14} />
              </IconButton>
            </div>
          </div>
        ))}
      </div>
      {!upcoming.length && (
        <div className="empty compact">
          <ListMusic size={30} />
          <strong>{t('เวทีพร้อม คิวของคุณล่ะ?', 'The stage is ready.')}</strong>
          <p>{t('เพิ่มเพลงจากการค้นหาหรือเพลย์ลิสต์', 'Add a song from search or a playlist.')}</p>
        </div>
      )}
      <p className="fineprint">
        {t(
          'ลากเพื่อจัดคิว หรือใช้ปุ่มขึ้น/ลง · เวลาโดยประมาณไม่รวมโฆษณา',
          'Drag to reorder or use arrow buttons. Estimate excludes ads.',
        )}
      </p>
    </section>
  );
}
function NowPlaying({ s, command }: { s: Snapshot; command: (type: string, value?: any) => void }) {
  const t = useT();
  const q = s.queue.find((x) => x.id === s.currentId);
  const [seek, setSeek] = useState<number | null>(null);
  const [vol, setVol] = useState<number | null>(null);
  return (
    <section className="now-playing">
      <div className="section-heading">
        <span className="eyebrow">NOW ON STAGE</span>
        <span className={s.online ? 'live-dot' : 'offline-dot'}>{s.online ? 'CONNECTED' : 'OFFLINE'}</span>
      </div>
      <div className="now-art">
        <div className="vinyl">
          <div className="vinyl-label">
            <Mic2 size={28} />
          </div>
        </div>
        <span className="mini-spark spark-one" />
        <span className="mini-spark spark-two" />
      </div>
      <h2>{q?.metadata?.title ?? (q ? q.ref : t('ค่ำคืนนี้ เริ่มที่เพลงแรก', 'Your night starts here'))}</h2>
      <p className="muted">
        {q
          ? q.singer || q.metadata?.channel
          : t('เลือกเพลง แล้วกดเล่นเมื่อ Player พร้อม', 'Choose a song. Connect your Player.')}
      </p>
      <span className="state-tag" aria-live="polite">
        {s.actual}
      </span>
      <div className="seek-control">
        <input
          aria-label={t('ตำแหน่งเล่น', 'Seek')}
          type="range"
          min={0}
          max={Math.max(1, q?.metadata?.duration ?? 1)}
          value={seek ?? Math.min(s.position, q?.metadata?.duration ?? 1)}
          disabled={!q || !s.online}
          onChange={(e) => setSeek(Number(e.target.value))}
          onPointerUp={(e) => {
            command('SEEK', Number(e.currentTarget.value));
            setSeek(null);
          }}
          onKeyUp={(e) => {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
              command('SEEK', Number(e.currentTarget.value));
              setSeek(null);
            }
          }}
        />
        <div className="time-labels">
          <span>{time(seek ?? s.position)}</span>
          <span>{time(q?.metadata?.duration)}</span>
        </div>
      </div>
      <div className="transport">
        <IconButton
          label="Previous / restart after 3s"
          disabled={!s.online}
          onClick={() => command('PREVIOUS')}
        >
          <SkipBack size={20} />
        </IconButton>
        <IconButton label="Stop" disabled={!s.online} onClick={() => command('STOP')}>
          <Square size={16} />
        </IconButton>
        <button
          className="play-main"
          aria-label={s.actual === 'PLAYING' ? 'Pause' : 'Play'}
          disabled={!s.online || !s.queue.length}
          onClick={() => command(s.actual === 'PLAYING' ? 'PAUSE' : 'PLAY')}
        >
          {s.actual === 'PLAYING' ? <Pause size={23} /> : <Play size={23} />}
        </button>
        <IconButton label="Restart" disabled={!s.online || !q} onClick={() => command('RESTART')}>
          <RotateCcw size={18} />
        </IconButton>
        <IconButton label="Next" disabled={!s.online} onClick={() => command('NEXT')}>
          <SkipForward size={20} />
        </IconButton>
      </div>
      <div className="volume-row">
        <IconButton
          label={s.settings.muted ? 'Unmute' : 'Mute'}
          disabled={!s.online}
          onClick={() => command('MUTE', !s.settings.muted)}
        >
          <Volume2 size={18} />
        </IconButton>
        <input
          aria-label="Volume"
          type="range"
          min={0}
          max={100}
          disabled={!s.online}
          value={vol ?? s.settings.volume}
          onChange={(e) => setVol(Number(e.target.value))}
          onPointerUp={(e) => {
            command('VOLUME', Number(e.currentTarget.value));
            setVol(null);
          }}
          onKeyUp={(e) => {
            if (e.key.startsWith('Arrow') || ['Home', 'End'].includes(e.key)) {
              command('VOLUME', Number(e.currentTarget.value));
              setVol(null);
            }
          }}
        />
        <span>{s.settings.muted ? 'MUTE' : `${vol ?? s.settings.volume}%`}</span>
      </div>
      <div className="play-options">
        <button
          className={`pill ${s.settings.repeat !== 'off' ? 'active' : ''}`}
          onClick={() =>
            command(
              'SET_REPEAT',
              s.settings.repeat === 'off' ? 'one' : s.settings.repeat === 'one' ? 'all' : 'off',
            )
          }
        >
          <Repeat size={15} /> {t('วนซ้ำ', 'Repeat')} {s.settings.repeat}
        </button>
        <button className="pill" onClick={() => command('SHUFFLE')}>
          <Shuffle size={15} />
          {t('สุ่มคิว', 'Shuffle')}
        </button>
        <label className="check-label">
          <input
            type="checkbox"
            checked={s.settings.autoNext}
            onChange={(e) => command('SET_AUTO_NEXT', e.target.checked)}
          />
          {t('เล่นต่ออัตโนมัติ', 'Auto next')}
        </label>
      </div>
      {s.lastCommand && (
        <p className="command-status" aria-live="polite">
          {s.lastCommand.type} · <strong>{s.lastCommand.status}</strong>
        </p>
      )}
    </section>
  );
}
function PlaylistImport({ row, run }: { row: any; run: (f: () => Promise<any>) => void }) {
  const t = useT();
  const [url, setUrl] = useState('');
  const [pageToken, setPageToken] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="playlist-import"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        run(async () => {
          try {
            const result = await api(`/playlists/${row.id}/import-youtube`, 'POST', {
              url,
              pageToken,
              expectedRevision: row.revision,
            });
            setPageToken(result.nextPageToken ?? '');
            setMessage(
              `${t('นำเข้าแล้ว', 'Imported')} ${result.count} · ${t('ไม่พร้อมใช้งาน', 'Unavailable')} ${result.unavailable}${result.nextPageToken ? ' · มีหน้าถัดไป / More available' : ' · ครบแล้ว / Complete'}`,
            );
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      <label>
        {t(
          'นำเข้าจาก YouTube playlist ที่คุณระบุ (เฉพาะ metadata)',
          'Import your selected YouTube playlist (metadata only)',
        )}
        <input
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setPageToken('');
            setMessage('');
          }}
          maxLength={500}
          placeholder="https://www.youtube.com/playlist?list=…"
          required
        />
      </label>
      <button className="secondary" disabled={busy}>
        {busy
          ? t('กำลังนำเข้า…', 'Importing…')
          : pageToken
            ? t('นำเข้าหน้าถัดไป ≤50 รายการ', 'Import next page ≤50 items')
            : t('นำเข้าหน้าแรก ≤50 รายการ', 'Import first page ≤50 items')}
      </button>
      {message && (
        <p className="fineprint" role="status">
          {message}
        </p>
      )}
      <p className="fineprint">
        {t(
          'ต้องเปิดโหมด YouTube · แต่ละหน้ามีค่าโควตา · จำกัด 500 รายการต่อเพลย์ลิสต์',
          'Requires YouTube mode. Each page uses quota. Maximum 500 items per playlist.',
        )}
      </p>
    </form>
  );
}
function Library({
  page,
  onAdd,
  refreshKey,
  act,
}: {
  page: string;
  onAdd: (m: Metadata) => void;
  refreshKey: number;
  act: (f: () => Promise<any>) => void;
}) {
  const t = useT();
  const [rows, setRows] = useState<any[]>([]);
  const [version, setVersion] = useState(0);
  const endpoint = page === 'requests' ? '/rooms/main/requests' : `/${page}`;
  useEffect(() => {
    let alive = true;
    api<any[]>(endpoint)
      .then((x) => {
        if (alive) setRows(x);
      })
      .catch(() => {
        if (alive) setRows([]);
      });
    return () => {
      alive = false;
    };
  }, [endpoint, version, refreshKey]);
  const run = (f: () => Promise<any>) =>
    act(async () => {
      const r = await f();
      setVersion((x) => x + 1);
      return r;
    });
  return (
    <section className="library">
      <div className="section-heading">
        <h2>
          {
            (
              {
                playlists: t('เพลย์ลิสต์ของคุณ', 'Your playlists'),
                favorites: t('รายการโปรด', 'Favorites'),
                history: t('ร้องไปแล้ว', 'Recently played'),
                requests: t('คำขอเพลง', 'Guest requests'),
              } as any
            )[page]
          }
        </h2>
        {page === 'history' && (
          <button
            className="text-btn"
            onClick={() => {
              if (confirm(t('ลบประวัติทั้งหมด?', 'Delete all history?'))) run(() => api('/history', 'DELETE'));
            }}
          >
            <Trash2 size={16} />
            {t('ล้างประวัติ', 'Clear history')}
          </button>
        )}
      </div>
      {page === 'playlists' && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const name = new FormData(form).get('name');
            run(async () => {
              await api('/playlists', 'POST', { name });
              form.reset();
            });
          }}
        >
          <input name="name" placeholder={t('ชื่อเพลย์ลิสต์ใหม่', 'New playlist name')} required maxLength={80} />
          <button className="primary">
            <Plus size={17} />
            {t('สร้าง', 'Create')}
          </button>
        </form>
      )}
      {!rows.length && (
        <div className="empty">
          <ListMusic size={40} />
          <h3>{t('ยังไม่มีรายการ', 'Nothing here yet')}</h3>
          <p>{t('รายการของคุณจะปรากฏที่นี่', 'Your saved items will appear here.')}</p>
        </div>
      )}
      {rows.map((row) =>
        page === 'playlists' ? (
          <article className="playlist-card" key={row.id}>
            <div className="section-heading">
              <ListMusic className="accent" />
              <h3>{row.name}</h3>
              <span className="count">{row.items.length}</span>
              <button
                className="secondary"
                onClick={() =>
                  run(async () => {
                    try {
                      return await api(`/playlists/${row.id}/enqueue`, 'POST', {});
                    } catch (e) {
                      if (
                        e instanceof ApiError &&
                        e.code === 'DUPLICATE_CONFIRM_REQUIRED' &&
                        confirm(t('มีเพลงซ้ำ เพิ่มทั้งหมดหรือไม่?', 'Duplicates found. Add all anyway?'))
                      )
                        return api(`/playlists/${row.id}/enqueue`, 'POST', { allowDuplicate: true });
                      throw e;
                    }
                  })
                }
              >
                <Plus size={16} />
                {t('เพิ่มทั้งชุด', 'Queue all')}
              </button>
              <IconButton
                label={t('เปลี่ยนชื่อ', 'Rename')}
                onClick={() => {
                  const name = prompt(t('ชื่อใหม่', 'New name'), row.name);
                  if (name) run(() => api(`/playlists/${row.id}`, 'PATCH', { name }));
                }}
              >
                <Settings size={16} />
              </IconButton>
              <IconButton
                label={t('ลบเพลย์ลิสต์', 'Delete playlist')}
                onClick={() => {
                  if (confirm(t('ลบเพลย์ลิสต์นี้?', 'Delete this playlist?')))
                    run(() => api(`/playlists/${row.id}`, 'DELETE'));
                }}
              >
                <Trash2 size={16} />
              </IconButton>
            </div>
            <PlaylistImport row={row} run={run} />
            {row.items.map((item: any, i: number) => (
              <div className="library-row" key={item.id}>
                <span className="queue-number">{i + 1}</span>
                <Art m={item.metadata} small />
                <div className="queue-title">
                  <strong>{item.metadata?.title ?? item.ref}</strong>
                  <span>
                    {t('ป้ายกำกับของคุณ', 'Your label')}: {item.label}
                  </span>
                </div>
                <select
                  aria-label={t('ประเภทที่คุณกำหนด', 'Your category')}
                  defaultValue={item.label}
                  onChange={(e) => {
                    const label = e.target.value;
                    run(() =>
                      api(`/playlists/${row.id}/items/${item.id}`, 'PATCH', {
                        label,
                        expectedRevision: row.revision,
                      }),
                    );
                  }}
                >
                  {['unknown', 'karaoke', 'original', 'instrumental'].map((label) => (
                    <option key={label} value={label}>
                      {label}
                    </option>
                  ))}
                </select>
                <IconButton
                  label="Add to queue"
                  onClick={() => onAdd(item.metadata ?? ({ ref: item.ref } as Metadata))}
                >
                  <Plus size={16} />
                </IconButton>
                {[-1, 1].map((delta) => (
                  <IconButton
                    key={delta}
                    label={delta < 0 ? 'Move up' : 'Move down'}
                    disabled={i + delta < 0 || i + delta >= row.items.length}
                    onClick={() => {
                      const ids = row.items.map((x: any) => x.id);
                      [ids[i], ids[i + delta]] = [ids[i + delta], ids[i]];
                      run(() =>
                        api(`/playlists/${row.id}/order`, 'PATCH', { expectedRevision: row.revision, ids }),
                      );
                    }}
                  >
                    {delta < 0 ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </IconButton>
                ))}
                <IconButton
                  label="Remove"
                  onClick={() => run(() => api(`/playlists/${row.id}/items/${item.id}`, 'DELETE'))}
                >
                  <X size={15} />
                </IconButton>
              </div>
            ))}
          </article>
        ) : (
          <article className="library-row" key={row.id ?? row.ref}>
            <Art m={row.metadata} small />
            <div className="queue-title">
              <strong>{row.metadata?.title ?? row.ref}</strong>
              <span>
                {row.singer ?? row.metadata?.channel} {row.reason ? `· ${row.reason}` : ''}
                {row.status ? `· ${row.status}` : ''}
              </span>
            </div>
            {page === 'requests' && row.status === 'PENDING' ? (
              <>
                <IconButton
                  label="Approve"
                  onClick={() =>
                    run(async () => {
                      try {
                        return await api(`/rooms/main/requests/${row.id}/approve`, 'POST', {});
                      } catch (e) {
                        if (
                          e instanceof ApiError &&
                          e.code === 'DUPLICATE_CONFIRM_REQUIRED' &&
                          confirm(t('เพิ่มเพลงซ้ำหรือไม่?', 'Allow duplicate?'))
                        )
                          return api(`/rooms/main/requests/${row.id}/approve`, 'POST', {
                            allowDuplicate: true,
                          });
                        throw e;
                      }
                    })
                  }
                >
                  <Check size={18} />
                </IconButton>
                <IconButton
                  label="Reject"
                  onClick={() => run(() => api(`/rooms/main/requests/${row.id}/reject`, 'POST', {}))}
                >
                  <X size={18} />
                </IconButton>
              </>
            ) : (
              <IconButton
                label="Add to queue"
                onClick={() => onAdd(row.metadata ?? ({ ref: row.ref } as Metadata))}
              >
                <Plus size={18} />
              </IconButton>
            )}
            {page === 'favorites' && (
              <IconButton
                label="Remove favorite"
                onClick={() => run(() => api(`/favorites/${row.ref}`, 'DELETE'))}
              >
                <Trash2 size={16} />
              </IconButton>
            )}
          </article>
        ),
      )}
    </section>
  );
}
function SettingsPanel({
  s,
  act,
  refresh,
}: {
  s: Snapshot;
  act: (f: () => Promise<any>) => void;
  refresh: () => void;
}) {
  const t = useT();
  const [pin, setPin] = useState(s.settings.guestPin);
  const [guestEnabled, setGuestEnabled] = useState(s.settings.guestEnabled);
  const [savingGuest, setSavingGuest] = useState(false);
  useEffect(() => setGuestEnabled(s.settings.guestEnabled), [s.settings.guestEnabled]);
  const [qr, setQr] = useState('');
  const [guestUrl, setGuestUrl] = useState('');
  useEffect(() => {
    let alive = true;
    api('/settings')
      .then(async (config) => {
        const url = new URL('/request/main', config.baseUrl);
        if (url.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
          const data = await QRCode.toDataURL(url.href, { width: 200, margin: 2 });
          if (alive) {
            setQr(data);
            setGuestUrl(url.href);
          }
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return (
    <section className="settings-panel">
      <div className="panel">
        <h2>{t('ห้องและการเชื่อมต่อ', 'Room & connection')}</h2>
        <div className="setting-row">
          <span>{t('แหล่งข้อมูล', 'Provider')}</span>
          <strong>{s.provider === 'mock' ? 'DEMO · silent simulation' : 'YouTube · official API'}</strong>
        </div>
        <p className="muted">
          {t(
            'API key ตั้งค่าใน .env ฝั่ง Server เท่านั้น แล้ว restart แอป',
            'Configure API key in server .env, then restart the app.',
          )}
        </p>
        <div className="setting-row">
          <label htmlFor="lang">{t('ภาษา', 'Language')}</label>
          <select
            id="lang"
            value={s.settings.locale}
            onChange={(e) => act(() => api('/settings', 'PATCH', { locale: e.target.value }))}
          >
            <option value="th">ไทย</option>
            <option value="en">English</option>
          </select>
        </div>
        <button
          className="secondary"
          onClick={() => {
            if (confirm(t('ยกเลิกการจับคู่ Player ทุกจอ?', 'Revoke all paired Players?')))
              act(() => api('/rooms/main/player/revoke', 'POST', {}));
          }}
        >
          {t('ยกเลิกการจับคู่ Player', 'Revoke Player')}
        </button>
      </div>
      <div className="panel">
        <h2>{t('คำขอเพลงจากแขก', 'Guest requests')}</h2>
        <label className="check-label">
          <input
            type="checkbox"
            checked={guestEnabled}
            disabled={savingGuest}
            onChange={(e) => {
              const value = e.target.checked;
              setGuestEnabled(value);
              setSavingGuest(true);
              act(async () => {
                try {
                  await api('/settings', 'PATCH', { guestEnabled: value });
                } catch (err) {
                  setGuestEnabled(!value);
                  throw err;
                } finally {
                  setSavingGuest(false);
                }
              });
            }}
          />
          {t('เปิดให้แขกส่งคำขอ (ต้องอนุมัติก่อน)', 'Enable guest requests (moderated)')}
        </label>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => api('/settings', 'PATCH', { guestPin: pin }));
          }}
        >
          <label>
            Guest PIN
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              inputMode="numeric"
              pattern="[0-9]{4,12}|"
              maxLength={12}
              placeholder="4–12 digits (optional)"
            />
          </label>
          <button className="secondary">{t('บันทึก PIN', 'Save PIN')}</button>
        </form>
        <a className="source-link" href="/request/main" target="_blank" rel="noreferrer">
          {t('เปิดหน้าขอเพลง', 'Open request page')} ↗
        </a>
        <p className="fineprint">
          {t(
            'ลิงก์ localhost ใช้ได้เฉพาะเครื่องนี้ · แชร์ LAN หลังตั้ง HTTPS ที่เชื่อถือได้',
            'Localhost links work on this PC only. Configure trusted HTTPS before LAN sharing.',
          )}
        </p>
      </div>
      <div className="panel">
        <h2>{t('เปลี่ยนรหัสผ่าน', 'Change password')}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            act(async () => {
              const r = await api('/auth/change-password', 'POST', {
                current: f.get('current'),
                password: f.get('password'),
              });
              setCsrf(r.csrf);
              form.reset();
              refresh();
            });
          }}
        >
          <label>
            {t('รหัสผ่านเดิม', 'Current password')}
            <input type="password" name="current" autoComplete="current-password" required maxLength={128} />
          </label>
          <label>
            {t('รหัสผ่านใหม่ (อย่างน้อย 12 ตัว)', 'New password (12+ characters)')}
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
            />
          </label>
          <button className="secondary">{t('บันทึกรหัสผ่านใหม่', 'Change password')}</button>
        </form>
      </div>
      {qr && s.settings.guestEnabled && (
        <div className="panel">
          <h2>{t('QR ขอเพลง', 'Guest request QR')}</h2>
          <img src={qr} width={200} height={200} alt="Guest request QR code" />
          <a className="source-link" href={guestUrl}>
            {guestUrl}
          </a>
        </div>
      )}
      <div className="panel">
        <h2>{t('จัดการข้อมูลส่วนตัว', 'Personal data')}</h2>
        <p className="muted">
          {t(
            'ลบชื่อผู้ร้อง ประวัติ และคำขอในแอปนี้ ไม่กระทบข้อมูลบน YouTube',
            'Delete singer names, history and requests from this app. YouTube data is unaffected.',
          )}
        </p>
        <button
          className="danger"
          onClick={() => {
            if (confirm(t('ลบข้อมูลส่วนตัวทั้งหมดในแอปนี้?', 'Delete personal data from this app?')))
              act(() => api('/personal-data', 'DELETE'));
          }}
        >
          {t('ลบข้อมูลส่วนตัว', 'Delete personal data')}
        </button>
      </div>
    </section>
  );
}
function Admin({ user, reload }: { user: { username: string }; reload: () => void }) {
  const [s, setSnapshot] = useState<Snapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [toast, setToast] = useState('');
  const [pair, setPair] = useState<{ code: string; until: number } | null>(null);
  const [singer, setSinger] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [save, setSave] = useState<Metadata | null>(null);
  const [playlists, setPlaylists] = useState<any[]>([]);
  const page = location.pathname.split('/')[2] ?? 'search';
  const t = (th: string, en: string) => (s?.settings.locale === 'en' ? en : th);
  useEffect(() => {
    const socket = io({ auth: { csrf }, transports: ['websocket'] });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (e) => {
      setConnected(false);
      setToast(e.message);
    });
    socket.on('room:snapshot', setSnapshot);
    socket.on('request:updated', () => setRefreshKey((x) => x + 1));
    api<Snapshot>('/rooms/main/snapshot')
      .then(setSnapshot)
      .catch((e) => setToast(errorText(e)));
    return () => {
      socket.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 7000);
    return () => clearTimeout(timer);
  }, [toast]);
  const act = async (task: () => Promise<any>) => {
    try {
      await task();
      setRefreshKey((x) => x + 1);
    } catch (e) {
      setToast(errorText(e));
      if (e instanceof ApiError && e.code === 'REVISION_CONFLICT')
        api<Snapshot>('/rooms/main/snapshot')
          .then(setSnapshot)
          .catch(() => {});
    }
  };
  const add = (m: Metadata, next = false) =>
    void act(async () => {
      try {
        return await api('/rooms/main/queue', 'POST', { ref: m.ref, singer, next });
      } catch (e) {
        if (
          e instanceof ApiError &&
          e.code === 'DUPLICATE_CONFIRM_REQUIRED' &&
          confirm(t('มีเพลงนี้อยู่แล้ว เพิ่มซ้ำหรือไม่?', 'Already queued. Add duplicate?'))
        )
          return api('/rooms/main/queue', 'POST', { ref: m.ref, singer, next, allowDuplicate: true });
        throw e;
      }
    });
  const command = (type: string, value?: any) =>
    void act(() => api('/rooms/main/commands', 'POST', { commandId: crypto.randomUUID(), type, value }));
  const nav = [
    ['search', Search, t('ค้นหาเพลง', 'Discover')],
    ['queue', ListMusic, t('คิวเพลง', 'Song queue')],
    ['playlists', Headphones, t('เพลย์ลิสต์', 'Playlists')],
    ['favorites', Heart, t('รายการโปรด', 'Favorites')],
    ['history', History, t('ประวัติ', 'History')],
    ['requests', Users, t('คำขอเพลง', 'Requests')],
    ['settings', Settings, t('ตั้งค่า', 'Settings')],
  ] as const;
  return (
    <Locale value={s?.settings.locale ?? 'th'}>
      <div className="app-shell">
        <aside className="sidebar">
          <Brand />
          <div className="nav-caption">YOUR CONTROL ROOM</div>
          <nav>
            {nav.map(([key, Icon, label]) => (
              <a
                key={key}
                href={key === 'search' ? '/admin' : `/admin/${key}`}
                className={page === key ? 'nav-item selected' : 'nav-item'}
              >
                <Icon size={20} />
                <span>{label}</span>
                {key === 'queue' && !!s?.queue.length && <span className="nav-count">{s.queue.length}</span>}
              </a>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="room-card">
              <div className="room-mark">
                <Radio size={19} />
              </div>
              <div>
                <strong>Studio 01</strong>
                <span>
                  {connected ? t('เซิร์ฟเวอร์เชื่อมต่อแล้ว', 'Server connected') : t('ขาดการเชื่อมต่อ', 'Disconnected')}
                </span>
              </div>
              <span className={connected ? 'status-led' : 'status-led offline'} />
            </div>
            <div className="user-row">
              <div className="avatar">{user.username.slice(0, 1).toUpperCase()}</div>
              <div>
                <strong>{user.username}</strong>
                <span>Administrator</span>
              </div>
              <IconButton
                label="Sign out"
                onClick={() =>
                  void act(async () => {
                    await api('/auth/logout', 'POST', {});
                    reload();
                  })
                }
              >
                <LogOut size={17} />
              </IconButton>
            </div>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <div className="breadcrumb">
              Studio 01 <span>/</span>
              <strong>{nav.find((x) => x[0] === page)?.[2] ?? 'Discover'}</strong>
            </div>
            <div className="header-actions">
              <span className="provider-badge">{s?.provider === 'mock' ? 'DEMO MODE' : 'YouTube API'}</span>
              <button
                className="secondary"
                onClick={() =>
                  void act(async () => {
                    const takeover = s?.online
                      ? confirm(
                          t(
                            'มี Player ใช้งานอยู่ สร้างรหัสเพื่อเปลี่ยนจอหรือไม่?',
                            'Player active. Generate takeover pairing code?',
                          ),
                        )
                      : false;
                    if (s?.online && !takeover) return;
                    setPair(await api('/rooms/main/pair/start', 'POST', { takeover }));
                  })
                }
              >
                <LinkIcon size={16} />
                <span>{t('จับคู่จอ', 'Pair screen')}</span>
              </button>
              <a className="primary" href="/player/main" target="_blank" rel="noreferrer">
                <Monitor size={17} />
                <span>{t('เปิด Player', 'Open Player')}</span>
                <ArrowUpRight size={15} />
              </a>
            </div>
          </header>
          <main className="main-layout">
            <div className="main-column">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">MAKE IT A GOOD NIGHT</div>
                  <h1>
                    {page === 'search'
                      ? t('คืนนี้ อยากร้องเพลงอะไร?', 'What are we singing tonight?')
                      : nav.find((x) => x[0] === page)?.[2]}
                  </h1>
                  <p className="muted">
                    {t(
                      'เลือกเพลงของคุณ แล้วให้ทุกคนมีช่วงเวลาบนเวที',
                      'Your favorites. Your people. Your moment on stage.',
                    )}
                  </p>
                </div>
                <div className="heading-icon">
                  <Music2 size={25} />
                </div>
              </div>
              {s?.provider === 'mock' && (
                <div className="demo-banner">
                  <span className="demo-dot" />
                  <div>
                    <strong>{t('โหมดทดสอบเงียบ', 'Silent demo mode')}</strong>
                    <span>
                      {t(
                        'จำลองคิวและการควบคุม ไม่มีเพลงหรือวิดีโอจริง',
                        'Queue and controls simulation. No real music or video.',
                      )}
                    </span>
                  </div>
                </div>
              )}
              <label className="singer-field">
                <Mic2 size={17} />
                <span>{t('ผู้ร้องสำหรับเพลงที่เพิ่ม', 'Singer for new songs')}</span>
                <input
                  value={singer}
                  onChange={(e) => setSinger(e.target.value)}
                  placeholder={t('ไม่ระบุชื่อก็ได้', 'Name is optional')}
                  maxLength={60}
                />
              </label>
              {page === 'search' && (
                <SearchPanel
                  onAdd={add}
                  onFavorite={(m) => void act(() => api('/favorites', 'POST', { ref: m.ref }))}
                  onSave={(m) =>
                    void act(async () => {
                      setPlaylists(await api('/playlists'));
                      setSave(m);
                    })
                  }
                />
              )}
              {page === 'queue' && s && <Queue snapshot={s} command={command} act={act} />}
              {['playlists', 'favorites', 'history', 'requests'].includes(page) && (
                <Library page={page} onAdd={add} refreshKey={refreshKey} act={act} />
              )}
              {page === 'settings' && s && <SettingsPanel s={s} act={act} refresh={reload} />}
              <Footer />
            </div>
            <aside className="right-rail">
              {s ? (
                <>
                  <NowPlaying s={s} command={command} />
                  {page !== 'queue' && <Queue snapshot={s} command={command} act={act} />}
                </>
              ) : (
                <div className="empty" role="status">
                  {t('กำลังเชื่อมต่อห้อง…', 'Connecting to room…')}
                </div>
              )}
            </aside>
          </main>
        </div>
        {toast && (
          <div className="toast" role="alert">
            {toast}
            <IconButton label="Dismiss" onClick={() => setToast('')}>
              <X size={16} />
            </IconButton>
          </div>
        )}
        {pair && (
          <div className="modal-backdrop">
            <section className="modal" role="dialog" aria-modal="true" aria-label="Pair screen">
              <IconButton label="Close" onClick={() => setPair(null)}>
                <X />
              </IconButton>
              <Monitor className="accent" size={36} />
              <h2>{t('เชื่อมต่อจอของคุณ', 'Connect your screen')}</h2>
              <p className="muted">
                {t(
                  'เปิด Player แล้วกรอกรหัสนี้ รหัสใช้ได้ครั้งเดียวภายใน 2 นาที',
                  'Open Player and enter this single-use code within 2 minutes.',
                )}
              </p>
              <strong className="pair-code">{pair.code}</strong>
              <a className="primary wide" href="/player/main" target="_blank" rel="noreferrer">
                {t('เปิดหน้าจอ Player', 'Open Player')}
                <ArrowUpRight size={17} />
              </a>
              <p className="fineprint">
                {t('ต้องกดเริ่มใช้งานบนจอ Player ด้วยตนเอง', 'Click Start on the Player screen.')}
              </p>
            </section>
          </div>
        )}
        {save && (
          <div className="modal-backdrop">
            <section className="modal" role="dialog" aria-modal="true" aria-label="Save to playlist">
              <IconButton label="Close" onClick={() => setSave(null)}>
                <X />
              </IconButton>
              <h2>{t('บันทึกในเพลย์ลิสต์', 'Save to playlist')}</h2>
              <p>{save.title}</p>
              {!playlists.length && (
                <p>
                  <a href="/admin/playlists">{t('สร้างเพลย์ลิสต์ก่อน', 'Create a playlist first')}</a>
                </p>
              )}
              {playlists.map((p) => (
                <button
                  key={p.id}
                  className="secondary wide"
                  onClick={() =>
                    void act(async () => {
                      await api(`/playlists/${p.id}/items`, 'POST', { ref: save.ref, label: 'unknown' });
                      setSave(null);
                    })
                  }
                >
                  <ListMusic size={17} />
                  {p.name}
                </button>
              ))}
            </section>
          </div>
        )}
      </div>
    </Locale>
  );
}
function Guest() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [joined, setJoined] = useState(false);
  const [singer, setSinger] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/rooms/main/guest')
      .then((x) => setEnabled(x.enabled))
      .catch((e) => setError(errorText(e)));
  }, []);
  useEffect(() => {
    if (!joined) return;
    const load = () =>
      api<any[]>('/rooms/main/requests')
        .then(setRows)
        .catch((e) => setError(errorText(e)));
    void load();
    const clock = setInterval(load, 7000);
    return () => clearInterval(clock);
  }, [joined]);
  return (
    <Locale value="th">
      <main className="guest-page">
        <Brand />
        <div className="page-heading">
          <div>
            <span className="eyebrow">PASS THE MIC</span>
            <h1>ขอเพลงให้ค่ำคืนนี้</h1>
            <p className="muted">ส่งเพลงที่อยากร้อง ผู้ดูแลจะตรวจสอบก่อนเพิ่มลงคิว</p>
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {enabled === false ? (
          <div className="empty">
            <Users />
            <h2>ห้องนี้ยังไม่เปิดรับคำขอ</h2>
            <p>ติดต่อผู้ดูแลห้องเพื่อเปิดใช้งาน</p>
          </div>
        ) : !joined ? (
          <form
            className="panel"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/rooms/main/guest', 'POST', { pin: new FormData(e.currentTarget).get('pin') });
                setJoined(true);
                setError('');
              } catch (e) {
                setError(errorText(e));
              }
            }}
          >
            <label>
              PIN ของห้อง (ถ้ามี)
              <input name="pin" inputMode="numeric" maxLength={12} />
            </label>
            <button className="primary">เข้าร่วมห้อง</button>
          </form>
        ) : (
          <>
            <label>
              ชื่อผู้ร้อง (ไม่บังคับ)
              <input value={singer} onChange={(e) => setSinger(e.target.value)} maxLength={60} />
            </label>
            <SearchPanel
              onAdd={async (m) => {
                try {
                  await api('/rooms/main/requests', 'POST', { ref: m.ref, singer });
                  setRows(await api('/rooms/main/requests'));
                  setError('');
                } catch (e) {
                  setError(errorText(e));
                }
              }}
            />
            <h2>คำขอของคุณ</h2>
            {rows.map((row) => (
              <div className="library-row" key={row.id}>
                <div className="queue-title">
                  <strong>{row.metadata?.title ?? row.ref}</strong>
                  <span>{row.singer}</span>
                </div>
                <span className="state-tag">{row.status}</span>
              </div>
            ))}
          </>
        )}
        <Footer />
      </main>
    </Locale>
  );
}
function App() {
  const [auth, setAuth] = useState<any>(null);
  const [error, setError] = useState('');
  const player = location.pathname.startsWith('/player');
  const guest = location.pathname.startsWith('/request');
  const privacy = location.pathname === '/privacy';
  const reload = () => {
    api('/auth/me')
      .then((data) => {
        setCsrf(data.csrf ?? '');
        setAuth(data);
      })
      .catch((e) => setError(errorText(e)));
  };
  useEffect(() => {
    if (!player && !guest && !privacy) reload();
  }, [player, guest, privacy]);
  if (privacy)
    return (
      <main className="guest-page">
        <Brand />
        <h1>ความเป็นส่วนตัว / Privacy</h1>
        <p>
          ระบบนี้เก็บบัญชีผู้ดูแลแบบแฮชรหัสผ่าน เซสชัน คิว เพลย์ลิสต์ รายการโปรด ชื่อผู้ร้องที่ระบุเอง และประวัติไว้บน Server
          ของเจ้าของห้อง คำขอเพลงลบอัตโนมัติภายใน 7 วัน metadata YouTube หมดอายุภายใน 1 ชั่วโมง
          ผู้ดูแลลบประวัติและข้อมูลส่วนตัวได้ในหน้าตั้งค่า
        </p>
        <p>
          Demo ไม่ส่งข้อมูลไป YouTube เมื่อเปิดโหมด YouTube การค้นหาเรียก Google YouTube Data API ผ่าน Server และ Player
          ใช้ YouTube IFrame ที่มองเห็นได้ ข้อมูลอุปกรณ์และการใช้งานอาจถูกประมวลผลโดย YouTube ตามนโยบายของ Google ไม่มี
          analytics หรือโฆษณาที่ระบบนี้เพิ่มเอง ไม่มีการดาวน์โหลดหรือเก็บไฟล์สื่อ
        </p>
        <p>
          This local application stores admin credentials as password hashes, sessions, queues, playlists,
          favorites and optional singer names. Requests expire after 7 days. YouTube metadata expires after
          one hour. The administrator can delete app data in Settings. Live mode uses Google APIs and the
          visible YouTube IFrame. Demo contacts no media provider.
        </p>
        <p>
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
            Google Privacy Policy
          </a>{' '}
          · <a href="https://www.youtube.com/t/terms">YouTube Terms</a>
        </p>
        <a href="/admin">กลับ / Back</a>
      </main>
    );
  if (player) return <Player />;
  if (guest) return <Guest />;
  if (error)
    return (
      <main className="auth-page">
        <p role="alert">{error}</p>
        <button className="primary" onClick={reload}>
          ลองใหม่ / Retry
        </button>
      </main>
    );
  if (!auth)
    return (
      <main className="auth-page">
        <Brand />
        <p>กำลังเชื่อมต่อ…</p>
      </main>
    );
  if (!auth.user)
    return <AuthScreen setup={auth.setupRequired} allowed={auth.setupAllowed} onDone={reload} />;
  return <Admin key={csrf} user={auth.user} reload={reload} />;
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
