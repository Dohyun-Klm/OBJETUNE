import { Track } from '../types';
import { loadSoundCloudAPI } from './platformAdapter';

export interface SoundCloudSound {
  id?: string | number;
  streamable?: boolean;
  title?: string;
  permalink?: string;
  permalink_url?: string;
  artwork_url?: string | null;
  duration?: number;
  publisher_metadata?: { artist?: string };
  user?: { username?: string; permalink?: string };
}

export interface SoundCloudCollection {
  id: string;
  kind: 'album';
  title: string;
  thumbnail: string | null;
  tracks: Track[];
  unavailable?: number;
}

export function parseSoundCloudUrl(input: string) {
  const invalid = new Error('SoundCloud의 개별 곡 또는 앨범·플레이리스트 주소를 입력해 주세요.');
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw invalid;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !['soundcloud.com', 'www.soundcloud.com'].includes(url.hostname)
    || url.username || url.password || url.port) throw invalid;

  const parts = url.pathname.replace(/\/$/, '').slice(1).split('/');
  const [user, name, set] = parts;
  if (parts.some(part => !/^[\w-]+$/.test(part))) throw invalid;
  if (parts.length === 2 && name === 'tracks') {
    throw new Error('이 주소는 프로필의 전체 곡 목록입니다. 목록에서 개별 곡을 열어 주소를 복사해 주세요.');
  }
  if (parts.length === 2 && !['sets', 'albums', 'likes', 'popular-tracks', 'reposts', 'comments'].includes(name)) {
    return { url: 'https://soundcloud.com/' + user + '/' + name, collection: false };
  }
  if (parts.length === 3 && name === 'sets') {
    return { url: 'https://soundcloud.com/' + user + '/sets/' + set, collection: true };
  }
  throw invalid;
}

export function soundCloudArtist(sound: SoundCloudSound | null, fallback: string) {
  return sound?.publisher_metadata?.artist?.trim() || sound?.user?.username?.trim() || fallback;
}

async function widgetSounds(url: string, collection: boolean): Promise<SoundCloudSound[]> {
  const iframe = document.createElement('iframe');
  iframe.hidden = true;
  iframe.src = 'https://w.soundcloud.com/player/?' + new URLSearchParams({
    url, auto_play: 'false', single_active: 'false',
  });
  let timeout: number | undefined;
  try {
    return await new Promise((resolve, reject) => {
      const fail = (message: string) => reject(new Error(message));
      timeout = window.setTimeout(() => fail('SoundCloud 곡 정보를 가져오는 데 시간이 너무 오래 걸렸습니다.'), 15000);
      document.body.appendChild(iframe);
      const sc = (window as any).SC.Widget;
      const widget = sc(iframe);
      widget.bind(sc.Events.ERROR, () => fail('SoundCloud에서 공개 항목을 불러올 수 없습니다.'));
      widget.bind(sc.Events.READY, () => {
        if (collection) {
          widget.getSounds((sounds: SoundCloudSound[]) => resolve(Array.isArray(sounds) ? sounds : []));
        } else {
          widget.getCurrentSound((sound: SoundCloudSound | null) => resolve(sound ? [sound] : []));
        }
      });
    });
  } finally {
    window.clearTimeout(timeout);
    iframe.remove();
  }
}

function publicTrackUrl(sound: SoundCloudSound): string | undefined {
  const permalink = sound.permalink_url || (sound.user?.permalink && sound.permalink
    ? 'https://soundcloud.com/' + sound.user.permalink + '/' + sound.permalink : '');
  try {
    const parsed = parseSoundCloudUrl(permalink);
    if (!parsed.collection) return parsed.url;
  } catch {
    return undefined;
  }
}

async function completePlaylist(sounds: SoundCloudSound[]) {
  // The widget can provide only a numeric ID for items after the initial tracks.
  const missing = sounds.map((sound, index) => ({ sound, index }))
    .filter(({ sound }) => sound && (!sound.title || !publicTrackUrl(sound)) && /^\d+$/.test(String(sound.id)));
  for (let offset = 0; offset < missing.length; offset += 4) {
    await Promise.all(missing.slice(offset, offset + 4).map(async ({ sound, index }) => {
      const [full] = await widgetSounds('https://api.soundcloud.com/tracks/' + sound.id, false).catch(() => []);
      if (full) sounds[index] = full;
    }));
  }
}

async function collectionMetadata(url: string) {
  const abort = new AbortController();
  const timeout = window.setTimeout(() => abort.abort(), 8000);
  try {
    const response = await fetch('https://soundcloud.com/oembed?' + new URLSearchParams({ format: 'json', url }),
      { signal: abort.signal });
    return response.ok ? await response.json() as { title?: string; author_name?: string; thumbnail_url?: string } : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function readSoundCloudItem(input: string): Promise<{ track: Track } | { collection: SoundCloudCollection }> {
  const link = parseSoundCloudUrl(input);
  await loadSoundCloudAPI();
  const metadata = link.collection ? collectionMetadata(link.url) : Promise.resolve(null);
  const [sounds, embed] = await Promise.all([widgetSounds(link.url, link.collection), metadata]);
  if (link.collection) await completePlaylist(sounds);
  const title = embed?.title?.trim() || decodeURIComponent(new URL(link.url).pathname.split('/').pop()!).replace(/-/g, ' ');
  const suffix = embed?.author_name ? ' by ' + embed.author_name : '';
  const album = link.collection ? (suffix && title.endsWith(suffix) ? title.slice(0, -suffix.length) : title) : '';
  const tracks: Track[] = [];
  for (const sound of sounds) {
    const trackTitle = sound?.title?.trim();
    if (!trackTitle || sound.streamable === false) continue;
    const url = link.collection ? publicTrackUrl(sound) : link.url;
    if (!url) continue;
    const platformId = url.slice('https://'.length);
    const duration = sound.duration ?? 0;
    tracks.push({
      id: 'soundcloud-' + platformId, platform: 'soundcloud', platformId, title: trackTitle,
      artist: soundCloudArtist(sound, '아티스트 정보 없음'), album,
      duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration / 1000) : 0,
      thumbnail: sound.artwork_url || '', coverArtUrl: sound.artwork_url || undefined,
      url, embedUrl: 'https://w.soundcloud.com/player/?' + new URLSearchParams({ url }),
      isPlayable: true, addedAt: new Date().toISOString(),
    });
  }
  if (!tracks.length) throw new Error('SoundCloud에서 등록할 수 있는 공개 곡을 찾지 못했습니다.');
  if (!link.collection) return { track: tracks[0] };
  return {
    collection: {
      id: link.url,
      kind: 'album',
      title: album,
      thumbnail: embed?.thumbnail_url || tracks[0].thumbnail || null,
      tracks,
      unavailable: sounds.length - tracks.length,
    },
  };
}
