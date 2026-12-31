import { z } from 'zod';
export const videoRef = z.string().regex(/^(?:[a-zA-Z0-9_-]{11}|demo-[1-8])$/);
export const addSchema = z.object({
  ref: videoRef,
  singer: z.string().trim().max(60).default(''),
  next: z.boolean().default(false),
  allowDuplicate: z.boolean().default(false),
});
export const commandSchema = z.object({
  commandId: z.uuid(),
  type: z.enum([
    'PLAY',
    'PAUSE',
    'STOP',
    'NEXT',
    'PREVIOUS',
    'SEEK',
    'VOLUME',
    'MUTE',
    'RESTART',
    'PLAY_NOW',
    'SET_REPEAT',
    'SHUFFLE',
    'SET_AUTO_NEXT',
  ]),
  value: z.union([z.number().finite(), z.boolean(), z.string().max(80)]).optional(),
});
export const playerEventSchema = z.object({
  epoch: z.number().int().nonnegative(),
  itemId: z.string().nullable(),
  state: z
    .enum(['READY', 'PLAYING', 'PAUSED', 'STOPPED', 'BUFFERING', 'NEEDS_USER_ACTION', 'UNAVAILABLE'])
    .optional(),
  position: z.number().finite().min(0).max(604800).optional(),
  volume: z.number().int().min(0).max(100).optional(),
  muted: z.boolean().optional(),
  commandId: z.uuid().optional(),
  status: z.enum(['ACKED', 'APPLIED', 'FAILED']).optional(),
  error: z.number().int().optional(),
});
export type CommandInput = z.infer<typeof commandSchema>;
export type PlayerEvent = z.infer<typeof playerEventSchema>;
export type Metadata = {
  ref: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration: number;
  embeddable: boolean;
  madeForKids: boolean;
  eligibility: string;
  expiresAt: number;
};
export type QueueItem = {
  id: string;
  ref: string;
  singer: string;
  status: string;
  sort: number;
  metadata: Metadata | null;
};
export type Settings = {
  locale: 'th' | 'en';
  repeat: 'off' | 'one' | 'all';
  autoNext: boolean;
  guestEnabled: boolean;
  guestPin: string;
  volume: number;
  muted: boolean;
};
export type Snapshot = {
  roomId: string;
  revision: number;
  epoch: number;
  currentId: string | null;
  actual: string;
  desired: string;
  position: number;
  queue: QueueItem[];
  online: boolean;
  settings: Settings;
  provider: 'mock' | 'youtube';
  lastCommand: { commandId: string; type: string; status: string } | null;
};
export type PlayerCommand = {
  commandId: string;
  roomId: string;
  epoch: number;
  itemId: string | null;
  sequence: number;
  type: string;
  payload: {
    ref?: string;
    position?: number;
    value?: number | string | boolean;
    volume: number;
    muted: boolean;
  };
};
export const demoMetadata = (ref: string): Metadata => ({
  ref,
  title: `ทดสอบระบบ ${ref.slice(-1)} · Demo signal ${ref.slice(-1)}`,
  channel: 'SMART KARAOKE PRO · Silent simulation',
  thumbnail: '',
  duration: 120 + Number(ref.slice(-1)) * 15,
  embeddable: true,
  madeForKids: false,
  eligibility: 'DEMO — no audio or video',
  expiresAt: Date.now() + 86400000,
});
export function parseVideoId(input: string): string {
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return input;
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    throw new Error('INVALID_VIDEO_URL');
  }
  if (
    !['https:', 'http:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.port ||
    !['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(u.hostname)
  )
    throw new Error('INVALID_VIDEO_URL');
  const parts = u.pathname.split('/').filter(Boolean);
  const id =
    u.hostname === 'youtu.be'
      ? parts.length === 1
        ? parts[0]
        : ''
      : u.pathname === '/watch'
        ? u.searchParams.get('v')
        : ['shorts', 'live', 'embed', 'v'].includes(parts[0]) && parts.length === 2
          ? parts[1]
          : '';
  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) throw new Error('INVALID_VIDEO_URL');
  return id;
}
