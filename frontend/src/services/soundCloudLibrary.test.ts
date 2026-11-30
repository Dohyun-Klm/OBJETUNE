import { readSoundCloudItem } from './soundCloudLibrary';

it('completes SoundCloud playlist stubs in order without starting the metadata widget', async () => {
  const playlist = 'https://soundcloud.com/owner/sets/example';
  const oldSdk = window.SC;
  const oldFetch = global.fetch;
  const play = jest.fn();
  const Widget = jest.fn((frame: HTMLIFrameElement) => {
    const params = new URL(frame.src).searchParams;
    expect(params.get('auto_play')).toBe('false');
    expect(params.get('single_active')).toBe('false');
    const makeSong = (title: string, artist: string, path: string) => ({
      title, duration: 120000, permalink_url: 'https://soundcloud.com/owner/' + path, user: { username: artist },
    });
    return {
      play,
      bind(event: string, callback: () => void) {
        if (event === 'ready') Promise.resolve().then(callback);
      },
      getSounds: (callback: (sounds: unknown[]) => void) => callback([
        makeSong('First', 'First artist', 'first'),
        { id: 42 },
        makeSong('Last', 'Last artist', 'last'),
      ]),
      getCurrentSound: (callback: (sound: unknown) => void) => {
        expect(params.get('url')).toBe('https://api.soundcloud.com/tracks/42');
        callback({
          ...makeSong('Middle', 'Uploader', 'middle'),
          publisher_metadata: { artist: 'Middle artist' },
        });
      },
    };
  });
  window.SC = { Widget: Object.assign(Widget, { Events: { READY: 'ready', ERROR: 'error' } }) } as unknown as typeof window.SC;
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ title: 'Example by Owner', author_name: 'Owner' }) });

  try {
    const result = await readSoundCloudItem(playlist);
    expect(result).toHaveProperty('collection.title', 'Example');
    expect(result).toHaveProperty('collection.unavailable', 0);
    if (!('collection' in result)) throw new Error('Expected a collection');
    expect(result.collection.tracks.map(track => [track.title, track.artist])).toEqual([
      ['First', 'First artist'], ['Middle', 'Middle artist'], ['Last', 'Last artist'],
    ]);
    expect(play).not.toHaveBeenCalled();
    expect(Widget).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  } finally {
    window.SC = oldSdk;
    global.fetch = oldFetch;
  }
});
