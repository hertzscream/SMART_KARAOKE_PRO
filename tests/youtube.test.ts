import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../apps/server/src/db.js';
import { YouTube } from '../apps/server/src/youtube.js';
import { configuration } from '../apps/server/src/config.js';
describe('official metadata adapter with mocked transport', () => {
  it('deduplicates concurrent searches and applies Pacific daily budget', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-yt-'));
    const store = new Store(dir);
    const youtube = new YouTube(
      configuration({
        YOUTUBE_PROVIDER: 'youtube',
        YOUTUBE_API_KEY: 'test-only-not-a-key',
        SEARCH_DAILY_BUDGET: '1',
      }),
      store,
    );
    const mock = vi.spyOn(youtube, 'call').mockImplementation(async (method) =>
      method === 'search'
        ? { items: [{ id: { videoId: 'AbcdefghI_1' } }] }
        : {
            items: [
              {
                id: 'AbcdefghI_1',
                snippet: { title: 'Fixture metadata', channelTitle: 'Test', thumbnails: {} },
                contentDetails: { duration: 'PT2M30S' },
                status: { embeddable: true, privacyStatus: 'public', madeForKids: true },
              },
            ],
          },
    );
    try {
      const [a, b] = await Promise.all([
        youtube.search('test', 'karaoke'),
        youtube.search('test', 'karaoke'),
      ]);
      expect(a).toEqual(b);
      expect(mock).toHaveBeenCalledTimes(2);
      expect(a.items[0].duration).toBe(150);
      expect(a.items[0].madeForKids).toBe(true);
      await expect(youtube.search('another', 'general')).rejects.toThrow('SEARCH_BUDGET_EXHAUSTED');
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('fails closed for untrusted LAN configuration', () => {
    expect(() => configuration({ HOST: '0.0.0.0' })).toThrow('LAN requires');
    expect(() => configuration({ YOUTUBE_PROVIDER: 'youtube' })).toThrow('Configure YOUTUBE_API_KEY');
    expect(() => configuration({ DATA_DIR: './dist/web/private' })).toThrow('outside the web root');
  });
  it('imports only explicitly requested playlist metadata pages in provider order', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-import-'));
    const store = new Store(dir);
    const youtube = new YouTube(
      configuration({ YOUTUBE_PROVIDER: 'youtube', YOUTUBE_API_KEY: 'test-only-not-a-key' }),
      store,
    );
    const mock = vi.spyOn(youtube, 'call').mockImplementation(async (method, query) =>
      method === 'playlistItems'
        ? {
            items: [
              { contentDetails: { videoId: 'AbcdefghI_2' } },
              { contentDetails: { videoId: 'AbcdefghI_1' } },
            ],
            nextPageToken: 'next-fixture',
          }
        : {
            items: [
              {
                id: 'AbcdefghI_1',
                snippet: { title: 'Fixture one', channelTitle: 'Test', thumbnails: {} },
                contentDetails: { duration: 'PT1M' },
                status: { embeddable: true },
              },
              {
                id: 'AbcdefghI_2',
                snippet: { title: 'Fixture two', channelTitle: 'Test', thumbnails: {} },
                contentDetails: { duration: 'PT1M' },
                status: { embeddable: true },
              },
            ],
            query,
          },
    );
    try {
      const result = await youtube.playlistPage('https://www.youtube.com/playlist?list=PL_fixture_12345');
      expect(result.items.map((m) => m.ref)).toEqual(['AbcdefghI_2', 'AbcdefghI_1']);
      expect(result.nextPageToken).toBe('next-fixture');
      expect(mock).toHaveBeenCalledTimes(2);
      await expect(youtube.playlistPage('https://evil.test/playlist?list=PL_fixture_12345')).rejects.toThrow(
        'INVALID_PLAYLIST_URL',
      );
      expect(mock).toHaveBeenCalledTimes(2);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
