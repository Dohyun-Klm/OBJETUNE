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

  it('edits a playlist in the library and restores the saved order after removing filtered selections', async () => {
    const list = { ...mockPlaylists[0], id: 'playlist-edits', name: '저녁 음악' };
    const other = { ...mockPlaylists[1], name: '보관할 음악' };
    let lists = [other];
    let tracks = mockTracks.slice(0, 2);
    jest.spyOn(tauriApi, 'getPlaylists').mockImplementation(async () => [...lists]);
    const create = jest.spyOn(tauriApi, 'createPlaylist').mockImplementation(async () => {
      lists = [...lists, list];
      return list.id;
    });
    const rename = jest.spyOn(tauriApi, 'renamePlaylist').mockImplementation(async (_, name) => {
      lists = lists.map(item => item.id === list.id ? { ...item, name } : item);
    });
    jest.spyOn(tauriApi, 'getPlaylistTracks').mockImplementation(async () => tracks);
    const move = jest.spyOn(tauriApi, 'movePlaylistTrack').mockImplementation(async () => {
      tracks = [tracks[1], tracks[0]];
    });
    const replace = jest.spyOn(tauriApi, 'replacePlaylistTracks').mockImplementation(async (_, previous, next) => {
      expect(previous).toEqual(tracks);
      tracks = next;
    });
    const copy = jest.spyOn(tauriApi, 'addTracksToPlaylist').mockResolvedValue(2);

    await act(async () => { render(<App />); });
    const toggle = screen.getByRole('button', { name: '내 플레이리스트' });
    fireEvent.click(toggle);
    const panel = within(screen.getByRole('region', { name: '내 플레이리스트' }));
    fireEvent.change(panel.getByRole('textbox', { name: '새 플레이리스트 이름' }), { target: { value: list.name } });
    fireEvent.click(panel.getByRole('button', { name: '만들기' }));
    const detail = within(await screen.findByRole('region', { name: '플레이리스트 상세' }));
    const first = await detail.findByRole('button', { name: /Blue Moon.*Billie Holiday/ });
    expect(create).toHaveBeenCalledWith(list.name);
    expect(detail.getByText(/2곡 · 총 재생 시간/)).toBeInTheDocument();
    fireEvent.keyDown(first, { altKey: true, key: 'ArrowDown' });
    await waitFor(() => expect(detail.getAllByRole('listitem')[0]).toHaveTextContent(mockTracks[1].title));
    expect(move).toHaveBeenCalledWith(list.id, mockTracks[0].id, mockTracks[1].id);
    const original = tracks;

    const filter = detail.getByRole('searchbox', { name: '수록곡 검색' });
    const sort = detail.getByRole('combobox', { name: '수록곡 정렬' });
    fireEvent.change(sort, { target: { value: 'title' } });
    expect(detail.getAllByRole('listitem')[0]).toHaveTextContent(mockTracks[0].title);
    fireEvent.change(filter, { target: { value: 'Billie' } });
    expect(detail.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(detail.getByRole('checkbox'));
    fireEvent.change(filter, { target: { value: mockTracks[1].title } });
    fireEvent.click(detail.getByRole('checkbox'));
    fireEvent.click(detail.getByRole('button', { name: '다른 목록에 복사' }));
    const addPanel = within(screen.getByRole('region', { name: '플레이리스트에 추가' }));
    const picker = await addPanel.findByRole('combobox');
    expect(picker).toHaveValue(other.id);
    expect(addPanel.getAllByRole('option')).toHaveLength(1);
    fireEvent.click(addPanel.getByRole('button', { name: '추가' }));
    await waitFor(() => expect(copy).toHaveBeenCalledWith(other.id, original));
    await waitFor(() => expect(screen.queryByRole('region', { name: '플레이리스트에 추가' })).not.toBeInTheDocument());

    fireEvent.click(detail.getByRole('button', { name: '선택 곡 제거' }));
    fireEvent.click(await detail.findByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(replace).toHaveBeenLastCalledWith(list.id, [], original));
    fireEvent.change(filter, { target: { value: '' } });
    fireEvent.change(sort, { target: { value: 'saved' } });
    expect(detail.getAllByRole('listitem')[0]).toHaveTextContent(mockTracks[1].title);
    fireEvent.click(detail.getByRole('button', { name: '플레이리스트 옵션' }));
    fireEvent.click(detail.getByRole('button', { name: '이름 변경' }));
    fireEvent.change(detail.getByRole('textbox', { name: '플레이리스트 이름' }), { target: { value: '밤 음악' } });
    fireEvent.click(detail.getByRole('button', { name: '저장' }));
    expect(await detail.findByRole('heading', { name: '밤 음악' })).toBeInTheDocument();
    expect(rename).toHaveBeenCalledWith(list.id, '밤 음악');

    fireEvent.click(detail.getByRole('button', { name: /라이브러리/ }));
    fireEvent.click(toggle);
    fireEvent.click(await screen.findByRole('button', { name: '밤 음악' }));
    const reopened = within(screen.getByRole('region', { name: '플레이리스트 상세' }));
    expect((await reopened.findAllByRole('listitem'))[0]).toHaveTextContent(mockTracks[1].title);
  });

  it('confirms playlist deletion in its detail menu and refreshes the list', async () => {
    let lists = mockPlaylists.slice(0, 2);
    const [first, second] = lists;
    jest.spyOn(tauriApi, 'getPlaylists').mockImplementation(async () => lists);
    jest.spyOn(tauriApi, 'getPlaylistTracks').mockResolvedValue([]);
    const remove = jest.spyOn(tauriApi, 'deletePlaylist')
      .mockResolvedValueOnce(false)
      .mockImplementation(async id => {
        lists = lists.filter(list => list.id !== id);
        return true;
      });

    await act(async () => { render(<App />); });
    fireEvent.click(screen.getByRole('button', { name: '내 플레이리스트' }));
    fireEvent.click(await screen.findByRole('button', { name: first.name }));
    const detail = within(screen.getByRole('region', { name: '플레이리스트 상세' }));
    const openDelete = () => {
      fireEvent.click(detail.getByRole('button', { name: '플레이리스트 옵션' }));
      fireEvent.click(detail.getByRole('button', { name: '목록 삭제' }));
    };
    openDelete();
    expect(detail.getByRole('group')).toHaveAccessibleName('“' + first.name + '” 플레이리스트를 삭제할까요?');
    fireEvent.click(detail.getByRole('button', { name: '취소' }));
    expect(detail.queryByRole('group')).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();

    openDelete();
    fireEvent.click(detail.getByRole('button', { name: '삭제' }));
    expect(await detail.findByRole('alert')).toHaveTextContent('변경을 저장하지 못했습니다');
    expect(detail.getByRole('heading', { name: first.name })).toBeInTheDocument();
    fireEvent.click(detail.getByRole('button', { name: '삭제' }));
    const panel = within(await screen.findByRole('region', { name: '내 플레이리스트' }));
    expect(await panel.findByRole('button', { name: second.name })).toBeInTheDocument();
    expect(remove.mock.calls).toEqual([[first.id], [first.id]]);
    expect(panel.queryByRole('button', { name: first.name })).not.toBeInTheDocument();
  });

  it('appends playlist tracks and saves the LP queue in its current order', async () => {
    const [first, second] = mockTracks;
    const list = mockPlaylists[0];
    jest.spyOn(tauriApi, 'getPlaylists').mockResolvedValue([list]);
    jest.spyOn(tauriApi, 'getPlaylistTracks').mockResolvedValue([first, second]);
    jest.spyOn(playerManager, 'load').mockResolvedValue(first);
    const play = jest.spyOn(playerManager, 'play').mockResolvedValue();
    const create = jest.spyOn(tauriApi, 'createPlaylist').mockResolvedValue('saved-queue');
    await act(async () => { render(<App />); });
    fireEvent.click(screen.getByRole('button', { name: '내 플레이리스트' }));
    fireEvent.click(await screen.findByRole('button', { name: list.name }));
    const playList = await screen.findByRole('button', { name: '목록 재생' });
    await waitFor(() => expect(playList).toBeEnabled());
    fireEvent.click(playList);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: '대기열 끝에 추가' }));
    expect(play).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'LP' }));
    const turntable = await screen.findByRole('region', { name: 'Turntable' });
    const queue = within(await within(turntable).findByRole('region', { name: '현재 재생목록' }));
    expect(queue.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.keyDown(queue.getByRole('button', { name: /Blue Moon.*Billie Holiday/ }), { altKey: true, key: 'ArrowDown' });
    fireEvent.click(queue.getByRole('button', { name: '플레이리스트로 저장' }));
    fireEvent.change(queue.getByRole('textbox', { name: '대기열 플레이리스트 이름' }), { target: { value: '오늘 재생' } });
    fireEvent.click(queue.getByRole('button', { name: '저장' }));
    expect(await queue.findByRole('status')).toHaveTextContent('오늘 재생 · 2곡 저장');
    expect(create).toHaveBeenCalledWith('오늘 재생', [second, first]);
    expect(play).toHaveBeenCalledTimes(1);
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
    const album = jest.spyOn(tauriApi, 'getYouTubeCollectionTracks').mockResolvedValue([first, second]);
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
      expect(await screen.findByRole('button', { name: 'RM - mono. 수록곡 보기' })).toBeInTheDocument();
      fireEvent.change(input, { target: { value: 'Tokyo' } });
      expect(screen.getByRole('button', { name: 'RM - mono. 수록곡 보기' })).toBeInTheDocument();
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

  it('keeps a failed SoundCloud song selected and lets the listener play the next queued song', async () => {
    const first = { ...mockTracks[0], id: 'sc-blocked', title: 'Unavailable song', platform: 'soundcloud' as const };
    const next = { ...first, id: 'sc-next', title: 'Playable song' };
    const message = 'SoundCloud 지역 제한으로 현재 지역에서 이 곡을 재생할 수 없습니다.';
    jest.spyOn(tauriApi, 'getAllTracks').mockResolvedValue([first, next]);
    const load = jest.spyOn(playerManager, 'load').mockImplementation(async track => {
      if (track.id === first.id) throw new Error(message);
      return track;
    });
    jest.spyOn(playerManager, 'play').mockResolvedValue();
    await act(async () => { render(<App />); });
    fireEvent.click(screen.getByRole('switch', { name: 'SoundCloud 모드' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Play Unavailable song' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    const mini = screen.getByRole('region', { name: 'Mini player' });
    expect(within(mini).getByText(first.title)).toBeVisible();
    fireEvent.click(within(mini).getByRole('button', { name: '재생' }));
    await waitFor(() => expect(load.mock.calls).toEqual([[first], [first]]));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    fireEvent.click(screen.getByRole('button', { name: 'Add Playable song to queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'LP' }));
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    fireEvent.click(screen.getByRole('button', { name: '다음 곡' }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(next));
    expect(await screen.findByRole('heading', { name: next.title })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens YouTube albums, YouTube playlists and stored SoundCloud collections without playing them', async () => {
    const first = { ...mockTracks[0], title: 'First release track' };
    const second = { ...mockTracks[1], title: 'Second release track' };
    const album = { id: 'MPREb_testAlbum', kind: 'album' as const, title: 'Test album', thumbnail: null };
    const playlist = { id: 'VLPL_testPlay', kind: 'playlist' as const, title: 'Test playlist', thumbnail: null };
    const soundCloud = {
      id: 'https://soundcloud.com/test/sets/night', kind: 'album' as const, title: 'Night listening',
      thumbnail: null, tracks: [{ ...first, id: 'soundcloud-sample', title: 'SoundCloud track', platform: 'soundcloud' as const }],
    };
    jest.spyOn(tauriApi, 'getSoundCloudCollections').mockResolvedValue([soundCloud]);
    jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({ tracks: [], catalog: [album, playlist], continuation: null });
    const browse = jest.spyOn(tauriApi, 'getYouTubeCollectionTracks')
      .mockRejectedValueOnce(new Error('수록곡 요청 실패'))
      .mockImplementation(async item => item.id === playlist.id ? [second, first] : [first, second]);
    const play = jest.spyOn(playerManager, 'play').mockResolvedValue();
    await act(async () => { render(<App />); });
    const search = screen.getByLabelText('Search music');
    fireEvent.change(search, { target: { value: 'test' } });
    fireEvent.submit(search.closest('form')!);

    fireEvent.click(await screen.findByRole('button', { name: 'Test album 수록곡 보기' }));
    let detail = within(screen.getByRole('region', { name: '수록곡' }));
    expect(await detail.findByRole('alert')).toHaveTextContent('수록곡 요청 실패');
    fireEvent.click(detail.getByRole('button', { name: '다시 시도' }));
    expect((await detail.findAllByRole('listitem'))[0]).toHaveTextContent(first.title);
    fireEvent.click(detail.getByRole('button', { name: /검색 결과/ }));
    expect(search).toHaveValue('test');

    fireEvent.click(screen.getByRole('button', { name: 'Test playlist 수록곡 보기' }));
    detail = within(screen.getByRole('region', { name: '수록곡' }));
    expect((await detail.findAllByRole('listitem'))[0]).toHaveTextContent(second.title);
    expect(browse.mock.calls).toEqual([[album], [album], [playlist]]);

    fireEvent.click(screen.getByRole('switch', { name: 'SoundCloud 모드' }));
    fireEvent.change(screen.getByLabelText('SoundCloud track URL'), { target: { value: 'Night' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Night listening 수록곡 보기' }));
    detail = within(screen.getByRole('region', { name: '수록곡' }));
    expect(await detail.findByRole('listitem')).toHaveTextContent('SoundCloud track');
    expect(browse).toHaveBeenCalledTimes(3);
    expect(play).not.toHaveBeenCalled();
  });

  it('shows the collection cover and applies each row action to just that track', async () => {
    const [first, second] = mockTracks;
    const album = { id: 'MPREb_actionAlbum', kind: 'album' as const, title: 'Collection with cover', thumbnail: '/collection-cover.jpg' };
    jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({ tracks: [], catalog: [album], continuation: null });
    jest.spyOn(tauriApi, 'getYouTubeCollectionTracks').mockResolvedValue([first, second]);
    jest.spyOn(tauriApi, 'getPlaylists').mockResolvedValue(mockPlaylists);
    const save = jest.spyOn(tauriApi, 'addTracksToPlaylist').mockResolvedValue(1);
    const load = jest.spyOn(playerManager, 'load').mockImplementation(async track => track);
    const play = jest.spyOn(playerManager, 'play').mockResolvedValue();
    await act(async () => { render(<App />); });
    const search = screen.getByLabelText('Search music');
    fireEvent.change(search, { target: { value: 'Collection' } });
    fireEvent.submit(search.closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: album.title + ' 수록곡 보기' }));

    const section = screen.getByRole('region', { name: '수록곡' });
    const detail = within(section);
    expect(section.querySelector('.vw-collection-detail__artwork img')).toHaveAttribute('src', album.thumbnail);
    const [firstRow, secondRow] = await detail.findAllByRole('listitem');
    fireEvent.click(within(firstRow).getByRole('button', { name: 'Play ' + first.title }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(first));
    expect(screen.getByRole('button', { name: '대기열 1' })).toBeInTheDocument();

    fireEvent.click(within(secondRow).getByRole('button', { name: 'Add ' + second.title + ' to queue' }));
    expect(screen.getByRole('button', { name: '대기열 2' })).toBeInTheDocument();
    expect(play).toHaveBeenCalledTimes(1);

    fireEvent.click(within(secondRow).getByRole('button', { name: second.title + ' 플레이리스트에 추가' }));
    const picker = within(screen.getByRole('region', { name: '플레이리스트에 추가' }));
    fireEvent.change(await picker.findByRole('combobox'), { target: { value: mockPlaylists[1].id } });
    fireEvent.click(picker.getByRole('button', { name: '추가' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(mockPlaylists[1].id, [second]));
    expect(play).toHaveBeenCalledTimes(1);

    fireEvent.click(within(secondRow).getByRole('button', { name: 'Play ' + second.title }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(second));
    expect(screen.getByRole('button', { name: '대기열 1' })).toBeInTheDocument();
  });

  it('adds a search song and an album to a chosen playlist without changing playback', async () => {
    const song = mockTracks[1];
    const album = { id: 'chosen-album', kind: 'album' as const, title: 'Test collection', thumbnail: null };
    const second = { ...song, id: 'album-second', title: 'Second song' };
    jest.spyOn(tauriApi, 'getPlaylists').mockResolvedValue(mockPlaylists);
    jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({ tracks: [song], continuation: null, catalog: [album] });
    const fetchAlbum = jest.spyOn(tauriApi, 'getYouTubeCollectionTracks').mockResolvedValue([song, second]);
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
      expect(within(panel).queryByRole('button', { name: '목록 삭제' })).not.toBeInTheDocument();
      const filter = within(panel).getByRole('searchbox', { name: '플레이리스트 이름 검색' });
      if (name.includes('앨범')) {
        expect(within(picker).getAllByRole('option')[0]).toHaveValue(mockPlaylists[1].id);
        fireEvent.change(filter, { target: { value: mockPlaylists[1].name } });
        expect(within(picker).getAllByRole('option')).toHaveLength(1);
      }
      fireEvent.change(picker, { target: { value: mockPlaylists[1].id } });
      fireEvent.click(within(panel).getByRole('button', { name: '추가' }));
      await waitFor(() => expect(screen.queryByRole('region', { name: '플레이리스트에 추가' })).not.toBeInTheDocument());
    };
    await chooseAndAdd(song.title + ' 플레이리스트에 추가');
    expect(save).toHaveBeenLastCalledWith(mockPlaylists[1].id, [song]);
    await chooseAndAdd(album.title + ' 앨범을 플레이리스트에 추가');
    expect(fetchAlbum).toHaveBeenCalledWith(album);
    expect(save).toHaveBeenLastCalledWith(mockPlaylists[1].id, [song, second]);
    expect(screen.getByText('1곡 추가 · 이미 있는 1곡 건너뜀')).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
  });

  it('uses playback shortcuts in library and LP only when focus is clear', async () => {
    const track = { ...mockTracks[0], duration: 60 };
    jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({ tracks: [track], continuation: null });
    jest.spyOn(playerManager, 'load').mockResolvedValue(track);
    jest.spyOn(playerManager, 'getCurrentTrack').mockReturnValue(track);
    jest.spyOn(playerManager, 'getCurrentTimeSync').mockReturnValue(30);
    jest.spyOn(playerManager, 'getDurationSync').mockReturnValue(60);
    jest.spyOn(playerManager, 'getVolume').mockReturnValue(98);
    const events = jest.spyOn(playerManager, 'on');
    const emit = (name: string) => events.mock.calls.find(([event]) => event === name)?.[1]({ state: name });
    const play = jest.spyOn(playerManager, 'play').mockImplementation(async () => { emit('play'); });
    const pause = jest.spyOn(playerManager, 'pause').mockImplementation(async () => { emit('pause'); });
    const seek = jest.spyOn(playerManager, 'seekTo').mockResolvedValue();
    const volume = jest.spyOn(playerManager, 'setVolume').mockResolvedValue();
    const press = (key: string) => fireEvent.keyDown(document.body, { key });
    const checkSeek = async (key: string, seconds: number) => {
      press(key);
      await waitFor(() => expect(screen.getByRole('slider', { name: '재생 위치' })).toHaveValue(String(seconds)));
      expect(seek).toHaveBeenLastCalledWith(seconds);
    };

    await act(async () => { render(<App />); });
    const search = screen.getByLabelText('Search music');
    fireEvent.change(search, { target: { value: track.title } });
    fireEvent.submit(search.closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: 'Play ' + track.title }));
    await screen.findByRole('button', { name: '일시정지' });
    await waitFor(() => expect(screen.getByRole('slider', { name: '재생 위치' })).toHaveValue('30'));

    search.focus();
    fireEvent.keyDown(search, { key: ' ' });
    fireEvent.keyDown(search, { key: 'ArrowRight' });
    fireEvent.keyDown(search, { key: 'ArrowUp' });
    expect(pause).not.toHaveBeenCalled();
    expect(seek).not.toHaveBeenCalled();
    expect(volume).not.toHaveBeenCalled();
    search.blur();

    await checkSeek('ArrowRight', 35);
    await checkSeek('ArrowLeft', 30);
    press('ArrowUp');
    expect(volume).toHaveBeenLastCalledWith(100);
    press('ArrowDown');
    expect(volume).toHaveBeenLastCalledWith(95);
    press(' ');
    expect(pause).toHaveBeenCalledTimes(1);
    press(' ');
    expect(play).toHaveBeenCalledTimes(2);
    await screen.findByRole('button', { name: '일시정지' });
    fireEvent.keyDown(document.body, { key: ' ', repeat: true });
    expect(pause).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'LP' }));
    await screen.findByRole('region', { name: 'Turntable' });
    const slider = screen.getByRole('slider', { name: '재생 위치' });
    slider.focus();
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(seek).toHaveBeenCalledTimes(2);
    slider.blur();
    await checkSeek('ArrowRight', 35);

    fireEvent.change(slider, { target: { value: '58' } });
    await waitFor(() => expect(slider).toHaveValue('58'));
    await checkSeek('ArrowRight', 60);
    fireEvent.change(slider, { target: { value: '2' } });
    await waitFor(() => expect(slider).toHaveValue('2'));
    await checkSeek('ArrowLeft', 0);
    press('ArrowDown');
    expect(volume).toHaveBeenLastCalledWith(90);
  });

  it('returns from a collection to the initial Library screen when the logo is clicked', async () => {
    const album = { id: 'MPREb_homeAlbum', kind: 'album' as const, title: 'A collection', thumbnail: null };
    const searchTracks = jest.spyOn(tauriApi, 'searchYouTubeTracks')
      .mockResolvedValueOnce({ tracks: [mockTracks[0]], catalog: [album], continuation: 'page-2' });
    jest.spyOn(tauriApi, 'getYouTubeCollectionTracks').mockResolvedValue([mockTracks[0]]);
    jest.spyOn(tauriApi, 'getPlaylists').mockResolvedValue(mockPlaylists);

    await act(async () => { render(<App />); });
    const logo = screen.getByRole('button', { name: 'OBJETUNE 홈' });
    const search = screen.getByLabelText('Search music');
    const mode = screen.getByRole('combobox', { name: 'YouTube 검색 범위' });
    expect(mode).toHaveValue('music');
    expect(screen.getByRole('heading', { name: 'Library' })).toBeVisible();
    expect(screen.getByText('No music found')).toBeVisible();
    fireEvent.change(mode, { target: { value: 'all' } });
    fireEvent.change(search, { target: { value: 'album' } });
    fireEvent.submit(search.closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: 'A collection 수록곡 보기' }));
    expect(await screen.findByRole('region', { name: '수록곡' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '내 플레이리스트' }));
    expect(await screen.findByRole('region', { name: '내 플레이리스트' })).toBeVisible();

    fireEvent.click(logo);
    expect(search).toHaveValue('');
    expect(mode).toHaveValue('music');
    expect(screen.getByText('No music found')).toBeVisible();
    expect(screen.queryByRole('region', { name: '수록곡' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '내 플레이리스트' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
    expect(searchTracks).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('switch', { name: 'SoundCloud 모드' }));
    fireEvent.change(screen.getByLabelText('SoundCloud track URL'), { target: { value: 'track' } });
    fireEvent.click(logo);
    expect(screen.getByRole('switch', { name: 'SoundCloud 모드' })).not.toBeChecked();
    expect(screen.getByLabelText('Search music')).toHaveValue('');
  });

  it('removes registered SoundCloud tracks and collections only from the SoundCloud screen', async () => {
    const track = { ...mockTracks[0], id: 'soundcloud-registered', title: 'Registered SoundCloud track', platform: 'soundcloud' as const };
    const collection = {
      id: 'https://soundcloud.com/test/sets/collection', kind: 'album' as const, title: 'Registered SoundCloud collection',
      thumbnail: null, tracks: [track],
    };
    jest.spyOn(tauriApi, 'getAllTracks').mockResolvedValue([track]);
    jest.spyOn(tauriApi, 'getSoundCloudCollections').mockResolvedValue([collection]);
    jest.spyOn(tauriApi, 'searchYouTubeTracks').mockResolvedValue({
      tracks: [mockTracks[0]], continuation: null,
      catalog: [{ id: 'MPREb_testAlbum', kind: 'album', title: 'YouTube album', thumbnail: null }],
    });
    const remove = jest.spyOn(tauriApi, 'removeSoundCloudRegistration').mockRejectedValueOnce(new Error()).mockResolvedValue();
    const play = jest.spyOn(playerManager, 'play');
    await act(async () => { render(<App />); });
    const query = screen.getByLabelText('Search music');
    fireEvent.change(query, { target: { value: 'album' } });
    fireEvent.submit(query.closest('form')!);
    expect(await screen.findByRole('button', { name: 'YouTube album 수록곡 보기' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /SoundCloud 목록에서 제거/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'SoundCloud 모드' }));
    const trackRemove = await screen.findByRole('button', { name: track.title + ' SoundCloud 목록에서 제거' });
    fireEvent.click(trackRemove);
    expect(await screen.findByText('SoundCloud 목록에서 항목을 제거하지 못했습니다.')).toBeVisible();
    expect(trackRemove).toBeVisible();
    fireEvent.click(trackRemove);
    await waitFor(() => expect(trackRemove).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: collection.title + ' SoundCloud 목록에서 제거' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: collection.title + ' 수록곡 보기' })).not.toBeInTheDocument());
    expect(remove.mock.calls).toEqual([[track.id, false], [track.id, false], [collection.id, true]]);
    expect(play).not.toHaveBeenCalled();
  });

  it('preserves the playing track and controls through LP fullscreen and mode changes', async () => {
    const fullscreen = jest.spyOn(tauriApi, 'setLpFullscreen').mockResolvedValue();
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
      expect(screen.queryByRole('button', { name: 'LP 전체화면' })).not.toBeInTheDocument();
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
      fireEvent.click(within(lp).getByRole('switch', { name: '커버를 앞에 표시' }));
      fireEvent.click(screen.getByRole('button', { name: 'LP 전체화면' }));
      await waitFor(() => expect(lp).toHaveAttribute('data-fullscreen', 'true'));
      expect(fullscreen).toHaveBeenCalledWith(true);
      expect(screen.queryByRole('button', { name: '라이브러리' })).not.toBeInTheDocument();
      expect(within(lp).queryByRole('switch')).not.toBeInTheDocument();
      expect(within(lp).queryByRole('slider')).not.toBeInTheDocument();
      expect(within(lp).queryByRole('group', { name: 'Playback controls' })).not.toBeInTheDocument();
      expect(within(lp).getByRole('heading', { name: first.title })).toBeVisible();
      expect(within(lp).getByText(first.artist)).toBeVisible();
      expect(mount.querySelector('iframe')).toBe(frame);
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(lp).toHaveAttribute('data-fullscreen', 'false'));
      expect(fullscreen.mock.calls).toEqual([[true], [false]]);
      expect(within(lp).getByRole('switch')).toBeChecked();
      expect(within(lp).getByRole('slider', { name: '볼륨' })).toHaveValue('37');
      expect(mount.querySelector('iframe')).toBe(frame);
      expect(play).toHaveBeenCalledTimes(1);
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
