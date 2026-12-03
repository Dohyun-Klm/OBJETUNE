import React from 'react';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { setMockData } from './services/tauriApi';
import * as tauriApi from './services/tauriApi';
import { playerManager } from './services/playerManager';
import * as soundCloudLibrary from './services/soundCloudLibrary';
import { mockTracks, mockPlaylists } from './setupTests';

// IMPORTANT: Import App AFTER all jest.mock calls
import App from './App';

describe('App', () => {
  beforeEach(() => {
    // window.__TAURI_INTEGRATION__ 모킹
    (window as any).__TAURI_INTEGRATION__ = true;
    
    // Set up mock data for tauriApi
    setMockData(mockTracks, mockPlaylists);
    jest.spyOn(tauriApi, 'getSoundCloudCollections').mockResolvedValue([]);
    
    // Mock localStorage
    const localStorageMock = (() => {
      let store: Record<string, string> = {};
      return {
        getItem: jest.fn((key: string) => store[key] || null),
        setItem: jest.fn((key: string, value: string) => { store[key] = value; }),
        removeItem: jest.fn((key: string) => { delete store[key]; }),
        clear: jest.fn(() => { store = {}; }),
      };
    })();
    Object.defineProperty(window, 'localStorage', { value: localStorageMock });
    
    // Mock matchMedia
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(query => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('renders the main title', async () => {
    await act(async () => {
      render(<App />);
    });
    expect(screen.getByRole('heading', { name: /library/i })).toBeInTheDocument();
  });

  it('renders search bar', async () => {
    await act(async () => {
      render(<App />);
    });
    expect(screen.getByLabelText('Search music')).toBeInTheDocument();
    const platform = screen.getByRole('switch', { name: 'SoundCloud 모드' });
    expect(platform).not.toBeChecked();
    fireEvent.click(platform);
    expect(platform).toBeChecked();
    expect(screen.getByPlaceholderText('SoundCloud 주소 또는 저장한 곡 검색')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add SoundCloud track' })).toBeInTheDocument();
  });

  it('sends YouTube searches only on submit, with Music as the default', async () => {
    const search = jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({ tracks: [], continuation: null });
    try {
      await act(async () => { render(<App />); });
      const input = screen.getByLabelText('Search music');
      const mode = screen.getByLabelText('YouTube 검색 범위');
      expect(mode).toHaveValue('music');
      fireEvent.change(input, { target: { value: '창모' } });
      expect(search).not.toHaveBeenCalled();
      fireEvent.submit(input.closest('form')!);
      await waitFor(() => expect(search).toHaveBeenCalledWith('창모', 'music', undefined));
      fireEvent.change(mode, { target: { value: 'all' } });
      expect(search).toHaveBeenCalledTimes(1);
      fireEvent.submit(input.closest('form')!);
      await waitFor(() => expect(search).toHaveBeenLastCalledWith('창모', 'all', undefined));
    } finally {
      search.mockRestore();
    }
  });


  it('keeps official audio above videos after loading the next page', async () => {
    const video = { ...mockTracks[0], id: 'youtube-video', title: 'Official music video', searchPriority: 1 };
    const audio = { ...mockTracks[0], id: 'youtube-audio', title: 'Official release audio', searchPriority: 0 };
    const search = jest.spyOn(tauriApi, 'searchYouTubeTracks')
      .mockResolvedValueOnce({ tracks: [video], continuation: 'page-2' })
      .mockResolvedValueOnce({ tracks: [video, audio], continuation: null });
    try {
      await act(async () => { render(<App />); });
      const input = screen.getByLabelText('Search music');
      fireEvent.change(input, { target: { value: 'Example' } });
      fireEvent.submit(input.closest('form')!);
      fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
      const audioTitle = await screen.findByText('Official release audio');
      const videoTitle = screen.getByText('Official music video');
      expect(audioTitle.compareDocumentPosition(videoTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(search).toHaveBeenLastCalledWith('Example', 'music', 'page-2');
      expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
    } finally {
      search.mockRestore();
    }
  });

  it('removes the old sidebar navigation', async () => {
    await act(async () => {
      render(<App />);
    });
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
    expect(screen.queryByText(/playlists|favorites|recently played/i)).not.toBeInTheDocument();
  });

  it('creates a playlist by name and saves track edits across reopening', async () => {
    const list = { ...mockPlaylists[0], id: 'playlist-edits', name: '저녁 음악' };
    let lists: typeof mockPlaylists = [];
    let tracks = mockTracks.slice(0, 2);
    jest.spyOn(tauriApi, 'getPlaylists').mockImplementation(async () => [...lists]);
    const create = jest.spyOn(tauriApi, 'createPlaylist').mockImplementation(async () => {
      lists = [list];
      return list.id;
    });
    jest.spyOn(tauriApi, 'getPlaylistTracks').mockImplementation(async () => [...tracks]);
    const move = jest.spyOn(tauriApi, 'movePlaylistTrack').mockImplementation(async () => {
      tracks = [tracks[1], tracks[0]];
    });
    const remove = jest.spyOn(tauriApi, 'removeTrackFromPlaylist').mockImplementation(async (_, id) => {
      tracks = tracks.filter(track => track.id !== id);
      return true;
    });
    await act(async () => { render(<App />); });
    const toggle = screen.getByRole('button', { name: '내 플레이리스트' });
    fireEvent.click(toggle);
    const panel = screen.getByRole('region', { name: '내 플레이리스트' });
    fireEvent.change(within(panel).getByRole('textbox', { name: '새 플레이리스트 이름' }), { target: { value: list.name } });
    fireEvent.click(within(panel).getByRole('button', { name: '만들기' }));
    await within(panel).findByRole('button', { name: /Blue Moon.*Billie Holiday/ });
    expect(create).toHaveBeenCalledWith(list.name);
    const first = within(panel).getByRole('button', { name: /Blue Moon.*Billie Holiday/ });
    fireEvent.keyDown(first, { altKey: true, key: 'ArrowDown' });
    await waitFor(() => expect(within(panel).getAllByRole('listitem')[0]).toHaveTextContent(mockTracks[1].title));
    expect(move).toHaveBeenCalledWith(list.id, mockTracks[0].id, mockTracks[1].id);
    fireEvent.click(within(panel).getByRole('button', { name: 'Blue Moon 플레이리스트에서 제거' }));
    await waitFor(() => expect(within(panel).getAllByRole('listitem')).toHaveLength(1));
    expect(remove).toHaveBeenCalledWith(list.id, mockTracks[0].id);
    fireEvent.click(toggle);
    expect(screen.queryByRole('region', { name: '내 플레이리스트' })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    const reopened = await screen.findByRole('region', { name: '내 플레이리스트' });
    expect(await within(reopened).findByRole('listitem')).toHaveTextContent(mockTracks[1].title);
  });

  it('keeps registered SoundCloud songs separate from the YouTube view', async () => {
    const tracks = jest.spyOn(tauriApi, 'getAllTracks').mockResolvedValue([mockTracks[0]]);
    await act(async () => { render(<App />); });
    expect(tracks).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('heading', { name: 'Blue Moon' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'SoundCloud 모드' }));
    expect(await screen.findByRole('heading', { name: 'Blue Moon' })).toBeInTheDocument();
  });

  it('renders mini player', async () => {
    await act(async () => {
      render(<App />);
    });
    expect(screen.getByRole('region', { name: 'Mini player' })).toBeInTheDocument();
  });

  it('shows only the destination mode and no LP settings button', async () => {
    await act(async () => { render(<App />); });
    expect(screen.queryByRole('button', { name: '라이브러리' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'LP' }));
    expect(await screen.findByRole('region', { name: 'Turntable' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'LP' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Turntable settings')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '라이브러리' }));
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'LP' })).toBeInTheDocument();
  });

  it('shows YouTube tracks only after submitting a search', async () => {
    await act(async () => {
      render(<App />);
    });
    await act(async () => {
      const searchInput = screen.getByLabelText('Search music');
      fireEvent.change(searchInput, { target: { value: 'Let It' } });
      expect(screen.queryByRole('heading', { name: 'Let It Be' })).not.toBeInTheDocument();
      fireEvent.submit(searchInput.closest('form')!);
    });
    await waitFor(() => {
      const blueMoonElements = screen.getAllByText('Let It Be');
      expect(blueMoonElements.length).toBeGreaterThan(0);
    });
  });

  it('shows empty state when no results', async () => {
    await act(async () => {
      render(<App />);
    });
    const searchInput = screen.getByLabelText('Search music');
    fireEvent.change(searchInput, { target: { value: 'nonexistent-song-xyz' } });
    await waitFor(() => {
      expect(screen.getByText(/No music found/)).toBeInTheDocument();
    });
  });

  it('starts a song added to an empty queue and keeps the queue across modes', async () => {
    const load = jest.spyOn(playerManager, 'load').mockImplementation(async track => track);
    const play = jest.spyOn(playerManager, 'play').mockResolvedValue();
    try {
      await act(async () => { render(<App />); });
      const searchInput = screen.getByLabelText('Search music');
      fireEvent.change(searchInput, { target: { value: 'Let It' } });
      fireEvent.submit(searchInput.closest('form')!);
      fireEvent.click(await screen.findByRole('button', { name: 'Add Let It Be to queue' }));
      await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
      expect(load).toHaveBeenCalledWith(expect.objectContaining({ title: 'Let It Be', artist: mockTracks[1].artist }));
      const mini = screen.getByRole('region', { name: 'Mini player' });
      fireEvent.click(within(mini).getByRole('button', { name: '대기열 1' }));
      expect(within(mini).getByRole('region', { name: '현재 재생목록' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'LP' }));
      expect(await screen.findByRole('region', { name: 'Turntable' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Let It Be 대기열에서 제거' }));
      expect(screen.getByText('대기 중인 곡이 없습니다.')).toBeInTheDocument();
    } finally {
      load.mockRestore();
      play.mockRestore();
    }
  });

  it('searches tracks, albums and artists together, then queues an album with artwork and compact controls', async () => {
    const first = { ...mockTracks[0], id: 'album-track-1', title: 'Album track one', coverArtUrl: '/album-cover.jpg' };
    const second = { ...first, id: 'album-track-2', title: 'Album track two', artist: 'Guest artist' };
    const search = jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({
      tracks: [mockTracks[0]], continuation: null,
      catalog: [
        { id: 'album-1', kind: 'album', title: 'Example album', thumbnail: null },
        { id: 'artist-1', kind: 'artist', title: 'Example artist', thumbnail: null },
      ],
    });
    const album = jest.spyOn(tauriApi, 'getYouTubeAlbumTracks').mockResolvedValue([first, second]);
    const load = jest.spyOn(playerManager, 'load').mockImplementation(async track => track);
    const play = jest.spyOn(playerManager, 'play').mockResolvedValue();
    try {
      await act(async () => { render(<App />); });
      const input = screen.getByLabelText('Search music');
      fireEvent.change(input, { target: { value: 'Example' } });
      fireEvent.submit(input.closest('form')!);
      expect(await screen.findByRole('heading', { name: '음원·영상' })).toBeInTheDocument();
      expect(within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).map(h => h.textContent))
        .toEqual(['아티스트', '앨범', '음원·영상']);
      expect(screen.getByRole('heading', { name: 'Example artist' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Example album 앨범 큐에 추가' }));
      await screen.findByText('Example album 수록곡을 순서대로 대기열에 추가했습니다.');
      await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
      expect(load).toHaveBeenCalledWith(first);
      fireEvent.click(screen.getByRole('button', { name: '대기열 2' }));
      const queue = screen.getByRole('region', { name: '현재 재생목록' });
      let rows = within(queue).getAllByRole('listitem');
      expect(within(rows[0]).getByText(first.title)).toHaveClass('vw-session-queue__title');
      expect(within(rows[0]).getByText(first.artist)).toHaveClass('vw-session-queue__artist');
      expect(rows[0].querySelector('img')).toHaveAttribute('src', first.coverArtUrl);
      expect(within(rows[0]).getAllByRole('button')).toHaveLength(2);
      expect(within(rows[1]).getByText(second.artist)).toBeInTheDocument();
      const trackButton = within(rows[1]).getByRole('button', { name: 'Album track two ' + second.artist });
      fireEvent.keyDown(trackButton, { key: 'ArrowUp', altKey: true });
      rows = within(queue).getAllByRole('listitem');
      expect(rows[0]).toHaveTextContent('Album track two');
      fireEvent.click(within(rows[0]).getByRole('button', { name: 'Album track two 대기열에서 제거' }));
      expect(within(queue).getAllByRole('listitem')).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Add ' + mockTracks[0].title + ' to queue' }));
      fireEvent.click(screen.getByRole('button', { name: 'Example album 앨범 재생' }));
      await waitFor(() => {
        expect(load).toHaveBeenCalledWith(first);
        expect(within(queue).getAllByRole('listitem').map(row => row.querySelector('.vw-session-queue__title')?.textContent))
          .toEqual([first.title, second.title]);
      });
    } finally {
      search.mockRestore();
      album.mockRestore();
      load.mockRestore();
      play.mockRestore();
    }
  });

  it('registers SoundCloud tracks and collections without touching playback or the queue', async () => {
    const trackUrl = 'https://soundcloud.com/bangtan/dear-my-friend';
    const setUrl = 'https://soundcloud.com/bangtan/sets/rm-mono-2018';
    const track = { ...mockTracks[0], id: 'sc-track', title: '어땠을까', artist: 'BTS', platform: 'soundcloud' as const, url: trackUrl };
    const first = { ...track, id: 'sc-album-1', title: 'tokyo', artist: 'RM' };
    const collections: soundCloudLibrary.SoundCloudCollection[] = [];
    const saveCollection = jest.spyOn(tauriApi, 'saveSoundCloudCollection').mockImplementation(async album => { collections.push(album); });
    const loadCollections = jest.spyOn(tauriApi, 'getSoundCloudCollections').mockImplementation(async () => [...collections]);
    const inspect = jest.spyOn(soundCloudLibrary, 'readSoundCloudItem')
      .mockResolvedValueOnce({ track })
      .mockResolvedValueOnce({ collection: { id: setUrl, kind: 'album', title: 'RM - mono.', thumbnail: null, tracks: [first] } });
    const save = jest.spyOn(tauriApi, 'createTrack').mockResolvedValue(track);
    const load = jest.spyOn(playerManager, 'load').mockImplementation(async item => item);
    const play = jest.spyOn(playerManager, 'play').mockResolvedValue();
    try {
      const app = render(<App />);
      fireEvent.click(screen.getByRole('switch', { name: 'SoundCloud 모드' }));
      const input = screen.getByRole('textbox', { name: 'SoundCloud track URL' });
      const submit = (url: string) => {
        fireEvent.change(input, { target: { value: url } });
        fireEvent.submit(input.closest('form')!);
      };
      submit('https://soundcloud.com/bangtan/tracks');
      expect(await screen.findByRole('alert')).toHaveTextContent('프로필의 전체 곡 목록');
      expect(inspect).not.toHaveBeenCalled();
      submit(trackUrl + '?in=bangtan/sets/d-2');
      expect(await screen.findByRole('heading', { name: track.title })).toBeInTheDocument();
      expect(inspect).toHaveBeenCalledWith(trackUrl);
      submit(setUrl);
      expect(await screen.findByRole('heading', { name: 'RM - mono.' })).toBeInTheDocument();
      fireEvent.change(input, { target: { value: 'Tokyo' } });
      expect(screen.getByRole('heading', { name: 'RM - mono.' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: track.title })).not.toBeInTheDocument();
      expect(inspect).toHaveBeenCalledTimes(2);
      expect(load).not.toHaveBeenCalled();
      expect(play).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: '대기열' })).toBeInTheDocument();
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ title: track.title }), true);
      expect(save).toHaveBeenCalledTimes(1);
      app.unmount();
      await act(async () => { render(<App />); });
      fireEvent.click(screen.getByRole('switch', { name: 'SoundCloud 모드' }));
      fireEvent.click(await screen.findByRole('button', { name: 'RM - mono. 앨범 큐에 추가' }));
      await waitFor(() => expect(load).toHaveBeenCalledWith(first));
    } finally {
      loadCollections.mockRestore();
      saveCollection.mockRestore();
      inspect.mockRestore();
      save.mockRestore();
      load.mockRestore();
      play.mockRestore();
    }
  });

  it('adds a search song and an album to a chosen playlist without changing playback', async () => {
    const song = mockTracks[1];
    const album = { id: 'chosen-album', kind: 'album' as const, title: 'Test collection', thumbnail: null };
    const second = { ...song, id: 'album-second', title: 'Second song' };
    jest.spyOn(tauriApi, 'getPlaylists').mockResolvedValue(mockPlaylists);
    jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({ tracks: [song], continuation: null, catalog: [album] });
    const fetchAlbum = jest.spyOn(tauriApi, 'getYouTubeAlbumTracks').mockResolvedValue([song, second]);
    const save = jest.spyOn(tauriApi, 'addTracksToPlaylist').mockResolvedValue(1);
    const play = jest.spyOn(playerManager, 'play');
    await act(async () => { render(<App />); });
    const search = screen.getByLabelText('Search music');
    fireEvent.change(search, { target: { value: 'test' } });
    fireEvent.submit(search.closest('form')!);
    const chooseAndAdd = async (name: string) => {
      const trigger = await screen.findByRole('button', { name });
      fireEvent.click(trigger);
      const panel = screen.getByRole('region', { name: '플레이리스트에 추가' });
      const picker = await within(panel).findByRole('combobox', { name: '플레이리스트 선택' });
      fireEvent.change(picker, { target: { value: mockPlaylists[1].id } });
      fireEvent.click(within(panel).getByRole('button', { name: '추가' }));
      await waitFor(() => expect(screen.queryByRole('region', { name: '플레이리스트에 추가' })).not.toBeInTheDocument());
    };
    await chooseAndAdd(song.title + ' 플레이리스트에 추가');
    expect(save).toHaveBeenLastCalledWith(mockPlaylists[1].id, [song]);
    await chooseAndAdd(album.title + ' 앨범을 플레이리스트에 추가');
    expect(fetchAlbum).toHaveBeenCalledWith(album);
    expect(save).toHaveBeenLastCalledWith(mockPlaylists[1].id, [song, second]);
    expect(play).not.toHaveBeenCalled();
  });

  it('reuses the same YouTube mount, volume and queue order when changing modes', async () => {
    const load = jest.spyOn(playerManager, 'load').mockImplementation(async track => {
      const mount = document.getElementById('youtube-player-container')!;
      mount.replaceChildren(document.createElement('iframe'));
      return track;
    });
    const play = jest.spyOn(playerManager, 'play').mockResolvedValue();
    const pause = jest.spyOn(playerManager, 'pause').mockResolvedValue();
    const setVolume = jest.spyOn(playerManager, 'setVolume').mockResolvedValue();
    const first = { ...mockTracks[0], id: 'queue-one', title: 'Queued one', coverArtUrl: '/queued-cover.jpg', platform: 'youtube' as const };
    const second = { ...first, id: 'queue-two', title: 'Queued two' };
    const search = jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({
      tracks: [first, second], continuation: null,
    });
    try {
      await act(async () => { render(<App />); });
      const input = screen.getByLabelText('Search music');
      fireEvent.change(input, { target: { value: 'Queued' } });
      fireEvent.submit(input.closest('form')!);
      fireEvent.click(await screen.findByRole('button', { name: 'Play Queued one' }));
      const mount = document.getElementById('youtube-player-container')!;
      await waitFor(() => expect(mount.querySelector('iframe')).toBeInTheDocument());
      const frame = mount.querySelector('iframe');
      expect(mount).not.toBeVisible();
      const mini = screen.getByRole('region', { name: 'Mini player' });
      expect(await within(mini).findByText(first.title)).toHaveClass('vw-mini-player__title');
      expect(within(mini).getByText(first.artist)).toHaveClass('vw-mini-player__artist');
      await waitFor(() => expect(within(mini).getByRole('button', { name: '대기열 1' })).toBeInTheDocument());
      expect(within(mini).getByRole('button', { name: '다음 곡' })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Add Queued two to queue' }));
      expect(play).toHaveBeenCalledTimes(1);
      fireEvent.change(screen.getByRole('slider', { name: '볼륨' }), { target: { value: '37' } });
      expect(setVolume).toHaveBeenCalledWith(37);
      fireEvent.click(screen.getByRole('button', { name: 'LP' }));
      const lp = await screen.findByRole('region', { name: 'Turntable' });
      expect(lp).toContainElement(mount);
      expect(mount).toHaveAttribute('aria-hidden', 'true');
      expect(mount.nextElementSibling?.querySelector('img')).toHaveAttribute('src', first.coverArtUrl);
      expect(mount.querySelector('iframe')).toBe(frame);
      expect(within(lp).getByRole('slider', { name: '볼륨' })).toHaveValue('37');
      expect(pause).not.toHaveBeenCalled();
      expect(load).toHaveBeenCalledTimes(1);
      expect(within(lp).getByRole('button', { name: 'Previous track' })).toBeDisabled();
      fireEvent.click(within(lp).getByRole('button', { name: 'Next track' }));
      await waitFor(() => expect(load).toHaveBeenLastCalledWith(second));
      expect(within(lp).queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    } finally {
      load.mockRestore();
      play.mockRestore();
      pause.mockRestore();
      setVolume.mockRestore();
      search.mockRestore();
    }
  });
});
