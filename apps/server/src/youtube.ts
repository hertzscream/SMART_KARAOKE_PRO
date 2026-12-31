import { demoMetadata, parseVideoId, type Metadata } from '../../../packages/shared/src/schema.js';
import { AppError } from './auth.js';
import type { Config } from './config.js';
import type { Store } from './db.js';
export class YouTube {
  searches = new Map<string, { until: number; value: any }>();
  inflight = new Map<string, Promise<any>>();
  constructor(
    public config: Config,
    public store: Store,
  ) {}
  async call(method: string, query: Record<string, string>) {
    const url = new URL(`https://www.googleapis.com/youtube/v3/${method}`);
    Object.entries({ ...query, key: this.config.YOUTUBE_API_KEY }).forEach(([k, v]) =>
      url.searchParams.set(k, v),
    );
    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
    } catch {
      throw new AppError('YOUTUBE_UNREACHABLE', 503);
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as any;
      const reason = data.error?.errors?.[0]?.reason;
      throw new AppError(
        reason === 'quotaExceeded' || res.status === 429 ? 'YOUTUBE_QUOTA_EXHAUSTED' : 'YOUTUBE_API_ERROR',
        res.status === 429 || reason === 'quotaExceeded' ? 429 : 502,
      );
    }
    return res.json() as Promise<any>;
  }
  async metadata(ref: string, refresh = false): Promise<Metadata> {
    if (this.config.YOUTUBE_PROVIDER === 'mock') {
      if (!/^demo-[1-8]$/.test(ref)) throw new AppError('DEMO_REFERENCES_ONLY');
      const m = demoMetadata(ref);
      this.store.saveMetadata(m);
      return m;
    }
    if (!/^[\w-]{11}$/.test(ref)) throw new AppError('INVALID_VIDEO_ID');
    const cached = this.store.metadata(ref);
    if (cached && !refresh) return cached;
    const data = await this.call('videos', { part: 'snippet,contentDetails,status', id: ref });
    const v = data.items?.[0];
    if (!v) throw new AppError('VIDEO_UNAVAILABLE', 404);
    return this.saveVideo(v);
  }
  saveVideo(v: any): Metadata {
    const d = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(v.contentDetails?.duration ?? '');
    const restricted = v.contentDetails?.regionRestriction;
    const regionOK =
      !restricted ||
      (!(restricted.blocked ?? []).includes('TH') &&
        (!restricted.allowed || restricted.allowed.includes('TH')));
    const m: Metadata = {
      ref: v.id,
      title: v.snippet.title,
      channel: v.snippet.channelTitle,
      thumbnail: v.snippet.thumbnails?.medium?.url ?? '',
      duration: d
        ? Number(d[1] ?? 0) * 86400 + Number(d[2] ?? 0) * 3600 + Number(d[3] ?? 0) * 60 + Number(d[4] ?? 0)
        : 0,
      embeddable: v.status?.embeddable === true && regionOK && v.status?.privacyStatus !== 'private',
      madeForKids: v.status?.madeForKids === true,
      eligibility: !regionOK
        ? 'RESTRICTED_IN_TH'
        : v.status?.embeddable === true
          ? 'EMBEDDABLE — playback not guaranteed'
          : 'UNAVAILABLE',
      expiresAt: Date.now() + 3600000,
    };
    this.store.saveMetadata(m);
    return m;
  }
  async resolve(url: string) {
    let ref: string;
    try {
      ref = parseVideoId(url);
    } catch {
      throw new AppError('INVALID_VIDEO_URL');
    }
    return this.metadata(ref, true);
  }
  async playlistPage(input: string, pageToken = '') {
    if (this.config.YOUTUBE_PROVIDER !== 'youtube') throw new AppError('YOUTUBE_MODE_REQUIRED', 409);
    let url: URL;
    try {
      url = new URL(input);
    } catch {
      throw new AppError('INVALID_PLAYLIST_URL');
    }
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname) ||
      url.pathname !== '/playlist'
    )
      throw new AppError('INVALID_PLAYLIST_URL');
    const id = url.searchParams.get('list');
    if (!id || !/^[A-Za-z0-9_-]{10,80}$/.test(id)) throw new AppError('INVALID_PLAYLIST_URL');
    const data = await this.call('playlistItems', {
      part: 'contentDetails',
      playlistId: id,
      maxResults: '50',
      ...(pageToken ? { pageToken } : {}),
    });
    const refs: string[] = data.items
      .map((item: any) => item.contentDetails?.videoId)
      .filter((ref: unknown) => typeof ref === 'string' && /^[\w-]{11}$/.test(ref));
    const videos = refs.length
      ? await this.call('videos', { part: 'snippet,contentDetails,status', id: refs.join(',') })
      : { items: [] };
    const lookup = new Map<string, Metadata>(videos.items.map((v: any) => [v.id, this.saveVideo(v)]));
    return {
      items: refs.map((ref) => lookup.get(ref)).filter((m): m is Metadata => !!m),
      nextPageToken: data.nextPageToken ?? null,
      unavailable: refs.filter((ref) => !lookup.has(ref)).length,
    };
  }
  async search(q: string, mode: string, pageToken = '', refresh = false, suffix = 'คาราโอเกะ') {
    const actualQuery = `${q.normalize('NFC').trim()}${mode === 'karaoke' ? ` ${suffix}` : mode === 'instrumental' ? ' instrumental' : ''}`;
    if (this.config.YOUTUBE_PROVIDER === 'mock') {
      const items = Array.from({ length: 8 }, (_, i) => demoMetadata(`demo-${i + 1}`));
      items.forEach((x) => this.store.saveMetadata(x));
      return { actualQuery, items, nextPageToken: null, demo: true };
    }
    const key = `${actualQuery}|${pageToken}`;
    const cached = this.searches.get(key);
    if (cached && cached.until > Date.now() && !refresh) return cached.value;
    if (this.inflight.has(key)) return this.inflight.get(key);
    const promise = this.searchReal(actualQuery, pageToken)
      .then((value) => {
        if (this.searches.size >= 100) this.searches.clear();
        this.searches.set(key, { value, until: Date.now() + 60000 });
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
  async searchReal(actualQuery: string, pageToken: string) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
    this.store.tx(() => {
      this.store.run('INSERT OR IGNORE INTO quota(day) VALUES(?)', day);
      const n = this.store.get('SELECT searches FROM quota WHERE day=?', day)!.searches;
      if (n >= this.config.SEARCH_DAILY_BUDGET) throw new AppError('SEARCH_BUDGET_EXHAUSTED', 429);
      this.store.run('UPDATE quota SET searches=searches+1 WHERE day=?', day);
    });
    const search = await this.call('search', {
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: '12',
      q: actualQuery,
      regionCode: 'TH',
      relevanceLanguage: 'th',
      ...(pageToken ? { pageToken } : {}),
    });
    const ids = search.items.map((x: any) => x.id.videoId).filter((id: string) => /^[\w-]{11}$/.test(id));
    if (!ids.length) return { actualQuery, items: [], nextPageToken: null, demo: false };
    const videos = await this.call('videos', { part: 'snippet,status,contentDetails', id: ids.join(',') });
    const lookup = new Map<string, Metadata>(videos.items.map((v: any) => [v.id, this.saveVideo(v)]));
    return {
      actualQuery,
      items: ids.map((id: string) => lookup.get(id)).filter(Boolean),
      nextPageToken: search.nextPageToken ?? null,
      demo: false,
    };
  }
}
