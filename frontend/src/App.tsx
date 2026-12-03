import React, { useState, useEffect, useCallback, useRef } from 'react';
import './App.css';
import './styles/vintage-walnut.css';
import './components/Turntable.css';
import './components/VinylRecord.css';
import objetuneLogo from './objetune-logo.png';
import { SearchBar } from './components/SearchBar';
import { SearchCatalog } from './components/SearchCatalog';
import type { CatalogCollection } from './components/SearchCatalog';
import { CollectionDetail } from './components/CollectionDetail';
import { LocalPlaylists, playlistAddSummary, rememberPlaylist } from './components/LocalPlaylists';
import type { PlaylistLink } from './components/LocalPlaylists';
import { PlaylistDetail } from './components/PlaylistDetail';
import { TrackOrderList } from './components/TrackOrderList';
import { MusicCard } from './components/MusicCard';
import { MiniPlayer } from './components/MiniPlayer';
import { EmptyState } from './components/EmptyState';
import { Turntable } from './components/Turntable';
import { PlaybackIcon } from './components/PlaybackControls';
import {
  Track,
  AppMode,
  PlatformFilter,
  PlaybackState,
  NowPlaying,
} from './types';
import { parseSoundCloudUrl, readSoundCloudItem } from './services/soundCloudLibrary';
import type { SoundCloudCollection } from './services/soundCloudLibrary';
import { setMode as setTauriMode } from './services/tauriApi';
import { playerManager } from './services/playerManager';
import {
  createTrack,
  createPlaylist,
  addTracksToPlaylist,
  getSoundCloudCollections,
  saveSoundCloudCollection,
  removeSoundCloudRegistration,
  getAllTracks,
  checkTauri,
  getCurrentMode,
  setLpFullscreen,
  registerMediaShortcuts,
  unregisterMediaShortcuts
} from './services/tauriApi';
import { getYouTubeCollectionTracks, searchYouTubeTracks } from './services/tauriApi';
import type { YouTubeCatalogItem, YouTubeSearchMode } from './services/tauriApi';

// Tauri API는 동적으로 가져오기 (테스트 환경에서 모킹 가능)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const tauriWindow = typeof window !== 'undefined' && (window as any).__TAURI_INTEGRATION__
  ? require('@tauri-apps/api/window')
  : null;

type PlaylistSource = Track | CatalogCollection;
type PlaylistAddition = { trigger: HTMLButtonElement } & ({ source: PlaylistSource } | { tracks: Track[]; excludeId: string });

function loadCollectionTracks(collection: CatalogCollection) {
  return 'tracks' in collection ? Promise.resolve(collection.tracks) : getYouTubeCollectionTracks(collection);
}

function App() {
  // 앱 상태
  const [currentMode, setCurrentMode] = useState<AppMode>('shell');
  const [lpFullscreen, setFullscreen] = useState(false);
  const [fullscreenPending, setFullscreenPending] = useState(false);
  const fullscreenButton = useRef<HTMLButtonElement>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [youtubeMode, setYouTubeMode] = useState<YouTubeSearchMode>('music');
  const [youtubeResults, setYouTubeResults] = useState<Track[] | null>(null);
  const [youtubeContinuation, setYouTubeContinuation] = useState<string | null>(null);
  const [youtubeSearching, setYouTubeSearching] = useState(false);
  const [catalog, setCatalog] = useState<YouTubeCatalogItem[]>([]);
  const [catalogUnavailable, setCatalogUnavailable] = useState(false);
  const [addingAlbum, setAddingAlbum] = useState<string | null>(null);
  const [albumStatus, setAlbumStatus] = useState('');
  const youtubeSearchRequest = useRef(0);
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('youtube');

  // 로딩 및 오류 상태
  const [error, setError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // 현재 재생 상태 - 빈 상태에서 시작
  const [nowPlaying, setNowPlaying] = useState<NowPlaying>({
    track: {
      id: '',
      platform: 'youtube',
      title: '',
      artist: '',
      album: '',
      duration: 0,
      thumbnail: '',
      url: '',
      embedUrl: '',
      isPlayable: true,
      addedAt: new Date().toISOString(),
    },
    isPlaying: false,
    volume: 75,
    progress: 0,
    duration: 0,
    shuffle: false,
    repeat: 'off',
  });

  // 턴테이블 모드 재생 상태
  const [turntablePlaybackState, setTurntablePlaybackState] = useState<PlaybackState>('stopped');

  // 로컬 트랙 및 플레이리스트
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [soundCloudCollections, setSoundCloudCollections] = useState<SoundCloudCollection[]>([]);
  const [playlistPanel, setPlaylistPanel] = useState<'manage' | PlaylistAddition | null>(null);
  const [openPlaylist, setOpenPlaylist] = useState<PlaylistLink | null>(null);
  const [openCollection, setOpenCollection] = useState<CatalogCollection | null>(null);
  const collectionTrigger = useRef('');
  const playlistsToggle = useRef<HTMLButtonElement>(null);
  const libraryContent = useRef<HTMLElement>(null);
  const addition = typeof playlistPanel === 'object' ? playlistPanel : null;
  const additionTitle = addition && ('source' in addition ? addition.source.title : addition.tracks.length + '곡 복사');

  // 큐 패널 상태
  const [queuePanelOpen, setQueuePanelOpen] = useState(false);
  const [queueName, setQueueName] = useState<string | null>(null);
  const [savingQueue, setSavingQueue] = useState(false);
  const [queueSaveStatus, setQueueSaveStatus] = useState('');
  const [queue, setQueue] = useState<Track[]>([]);
  const queueRef = useRef<Track[]>([]);
  const updateQueue = useCallback((update: (previous: Track[]) => Track[]) => {
    const next = update(queueRef.current);
    queueRef.current = next;
    setQueue(next);
  }, []);
  const albumRequest = useRef(false);
  const playbackIntent = useRef(0);
  const playbackPending = useRef(Promise.resolve());
  const [volume, setVolume] = useState(() => playerManager.getVolume());

  // Tauri API 확인 및 초기 데이터 로드
  useEffect(() => {
    const loadAppData = async () => {
      try {
        // Tauri 환경 확인
        if (await checkTauri()) {
          const mode = await getCurrentMode();
          setCurrentMode(mode);

          const registeredTracks = await getAllTracks(true);
          setLocalTracks(previous => Array.from(new Map([...registeredTracks, ...previous].map(track => [track.id, track])).values()));
          try {
            const collections = await getSoundCloudCollections();
            setSoundCloudCollections(previous => Array.from(new Map([...collections, ...previous]
              .map(collection => [collection.id, collection])).values()));
          } catch {
            setAlbumStatus('저장된 SoundCloud 목록을 불러오지 못했습니다.');
          }
        } else {
          // 개발 모드: 빈 상태
          setCurrentMode('shell');
          setLocalTracks([]);
        }
      } catch (err) {
        console.error('Failed to load app data:', err);
        setError('앱 정보를 로드하는 중 오류가 발생했습니다.');
        // 오류 시 빈 상태 사용
        setCurrentMode('shell');
        setLocalTracks([]);
      }
    };
    loadAppData();

    // 글로벌 미디어 단축키 등록
    const shortcutsPromise = registerMediaShortcuts();
    if (shortcutsPromise && typeof shortcutsPromise.catch === 'function') {
      shortcutsPromise.catch(err => {
        console.error('Failed to register media shortcuts:', err);
      });
    }

    return () => {
      const unregPromise = unregisterMediaShortcuts();
      if (unregPromise && typeof unregPromise.catch === 'function') {
        unregPromise.catch(err => {
          console.error('Failed to unregister media shortcuts:', err);
        });
      }
    };
  }, []);

  // 필터링된 트랙 목록
  const query = searchQuery.trim().toLowerCase();
  const matchesTrack = (track: Track) => [track.title, track.artist, track.album].some(value =>
    value.toLowerCase().includes(query));
  const visibleCatalog = platformFilter === 'soundcloud'
    ? soundCloudCollections.filter(collection => collection.title.toLowerCase().includes(query)
      || collection.tracks.some(matchesTrack))
    : catalog;
  const filteredTracks: Track[] = platformFilter === 'soundcloud' ? localTracks.filter(matchesTrack) : (youtubeResults ?? []);

  const isTurntableMode = currentMode === 'turntable';
  const turntableTrack = nowPlaying.track;
  const [timeline, setTimeline] = useState<{ track: Track; position: number; duration: number } | null>(null);
  const seekGraceUntil = useRef(0);
  const position = timeline?.track === turntableTrack ? timeline.position : 0;
  const duration = timeline?.track === turntableTrack ? timeline.duration : nowPlaying.duration;

  useEffect(() => {
    if (!turntableTrack.id || turntablePlaybackState === 'stopped') return;

    const updatePosition = () => {
      if (playerManager.getCurrentTrack()?.id !== turntableTrack.id || Date.now() < seekGraceUntil.current) return;
      const elapsed = playerManager.getCurrentTimeSync();
      const duration = playerManager.getDurationSync();
      if (Number.isFinite(elapsed) && Number.isFinite(duration) && duration > 0) {
        setTimeline(previous => previous?.track === turntableTrack && previous.position === elapsed && previous.duration === duration
          ? previous : { track: turntableTrack, position: elapsed, duration });
      }
    };

    updatePosition();
    const timer = window.setInterval(updatePosition, turntablePlaybackState === 'playing' ? 250 : 500);
    return () => window.clearInterval(timer);
  }, [turntableTrack, turntablePlaybackState]);

  // PlayerManager 상태 구독
  useEffect(() => {
    const subscriptions: Array<() => void> = [];

    const playSub = playerManager.on('play', (event) => {
      setPlaybackError(null);
      setTurntablePlaybackState('playing');
      setNowPlaying(prev => ({ ...prev, isPlaying: true }));
    });
    if (playSub && typeof playSub.unsubscribe === 'function') {
      subscriptions.push(playSub.unsubscribe);
    }

    const pauseSub = playerManager.on('pause', (event) => {
      setTurntablePlaybackState(prev => prev === 'stopped' ? prev : 'paused');
      setNowPlaying(prev => ({ ...prev, isPlaying: false }));
    });
    if (pauseSub && typeof pauseSub.unsubscribe === 'function') {
      subscriptions.push(pauseSub.unsubscribe);
    }

    const endSub = playerManager.on('end', (event) => {
      setTurntablePlaybackState('stopped');
      setNowPlaying(prev => ({ ...prev, isPlaying: false }));
    });
    if (endSub && typeof endSub.unsubscribe === 'function') {
      subscriptions.push(endSub.unsubscribe);
    }

    const errorSub = playerManager.on('error', (event) => {
      const errMsg = (event as any)?.message || '재생 오류가 발생했습니다';
      setPlaybackError(errMsg);
      setTurntablePlaybackState('stopped');
      setNowPlaying(prev => ({ ...prev, isPlaying: false }));
    });
    if (errorSub && typeof errorSub.unsubscribe === 'function') {
      subscriptions.push(errorSub.unsubscribe);
    }

    return () => {
      subscriptions.forEach(unsub => unsub());
    };
  }, []);

  // Tauri 모드 변경 이벤트 리스너
  useEffect(() => {
    if (!tauriWindow || !(window as any).__TAURI_INTEGRATION__) return;

    const handleModeChange = (_event: any, mode: string) => {
      if (mode === 'library' || mode === 'turntable') {
        setCurrentMode(mode);
      }
    };

    if (tauriWindow && typeof tauriWindow.on === 'function') {
      tauriWindow.on('mode_change', handleModeChange);
    }

    return () => {
      // 이벤트 구독 해제는 자동으로 처리됨
    };
  }, []);

  const playTrack = useCallback(async (track: Track, intent: number) => {
    setError(null);
    setPlaybackError(null);
    setTurntablePlaybackState('loading');
    const loadedTrack = await playerManager.load(track);
    if (intent !== playbackIntent.current) return;
    setNowPlaying(prev => ({
      ...prev,
      track: loadedTrack,
      isPlaying: false,
      progress: 0,
      duration: loadedTrack.duration,
    }));
    setTurntablePlaybackState('paused');
    seekGraceUntil.current = 0;
    setTimeline(null);
    updateQueue(previous => previous.map(item => item.id === loadedTrack.id ? loadedTrack : item));
    await playerManager.play();
  }, [updateQueue]);

  const handlePlay = useCallback(async (track: Track, replacementQueue?: Track[]) => {
    const intent = ++playbackIntent.current;
    if (replacementQueue) updateQueue(() => replacementQueue);
    const request = playbackPending.current.then(() => (
      intent === playbackIntent.current ? playTrack(track, intent) : undefined
    ));
    playbackPending.current = request.catch(() => {});
    try {
      await request;
    } catch (err) {
      if (intent !== playbackIntent.current) return;
      setPlaybackError(err instanceof Error ? err.message : '재생 중 오류가 발생했습니다');
      setTurntablePlaybackState('stopped');
      if (track.platform === 'soundcloud') setTimeline(null);
      setNowPlaying(previous => track.platform === 'soundcloud' && previous.track.id !== track.id
        ? { ...previous, track, progress: 0, duration: track.duration, isPlaying: false }
        : { ...previous, isPlaying: false });
    }
  }, [playTrack, updateQueue]);

  const handleYouTubeSearch = async (query: string, continuation?: string) => {
    if (!query.trim()) return;
    if (!continuation) {
      setOpenPlaylist(null);
      setOpenCollection(null);
    }
    const request = ++youtubeSearchRequest.current;
    setError(null);
    setYouTubeSearching(true);
    if (!continuation) {
      setYouTubeResults([]);
      setYouTubeContinuation(null);
      setCatalog([]);
      setCatalogUnavailable(false);
      setAlbumStatus('');
    }
    try {
      const page = await searchYouTubeTracks(query, youtubeMode, continuation);
      if (request !== youtubeSearchRequest.current) return;
      setYouTubeResults(previous => {
        const tracks = new Map((continuation ? previous ?? [] : []).map(track => [track.id, track]));
        for (const track of page.tracks) {
          const existing = tracks.get(track.id);
          if (!existing || (track.searchPriority ?? 2) < (existing.searchPriority ?? 2)) tracks.set(track.id, track);
        }
        const results = Array.from(tracks.values());
        return youtubeMode === 'music'
          ? results.sort((a, b) => (a.searchPriority ?? 2) - (b.searchPriority ?? 2))
          : results;
      });
      setYouTubeContinuation(page.continuation === continuation ? null : page.continuation);
      if (!continuation) {
        setCatalog(page.catalog ?? []);
        setCatalogUnavailable(Boolean(page.catalogUnavailable));
      }
      if (!continuation && page.tracks.length === 0 && !page.continuation && !page.catalog?.length) {
        setError('검색 결과가 없습니다.');
      }
    } catch (err) {
      if (request === youtubeSearchRequest.current) {
        setError(err instanceof Error ? err.message : '검색 중 오류가 발생했습니다');
      }
    } finally {
      if (request === youtubeSearchRequest.current) setYouTubeSearching(false);
    }
  };

  const clearYouTubeResults = () => {
    youtubeSearchRequest.current += 1;
    setYouTubeResults(null);
    setYouTubeContinuation(null);
    setYouTubeSearching(false);
    setCatalog([]);
    setCatalogUnavailable(false);
    setAlbumStatus('');
    setError(null);
  };

  const goHome = () => {
    setPlatformFilter('youtube');
    setYouTubeMode('music');
    setSearchQuery('');
    setOpenCollection(null);
    setOpenPlaylist(null);
    setPlaylistPanel(null);
    setQueuePanelOpen(false);
    clearYouTubeResults();
    if (libraryContent.current) libraryContent.current.scrollTop = 0;
  };

  const removeSoundCloudItem = async (item: Track | SoundCloudCollection) => {
    try {
      const collection = 'tracks' in item;
      await removeSoundCloudRegistration(item.id, collection);
      if (collection) setSoundCloudCollections(items => items.filter(entry => entry.id !== item.id));
      else setLocalTracks(items => items.filter(entry => entry.id !== item.id));
      setAlbumStatus(item.title + '을(를) SoundCloud 목록에서 제거했습니다.');
    } catch {
      setAlbumStatus('SoundCloud 목록에서 항목을 제거하지 못했습니다.');
    }
  };

  const handleSoundCloudUrlSubmit = async (url: string) => {
    setOpenPlaylist(null);
    setOpenCollection(null);
    const item = await readSoundCloudItem(url);
    if ('collection' in item) {
      const collection = item.collection;
      await saveSoundCloudCollection(collection);
      setSoundCloudCollections(previous => [...previous.filter(entry => entry.id !== collection.id), collection]);
      const warning = item.collection.unavailable
        ? ' 불러올 수 없는 곡 ' + item.collection.unavailable + '개를 제외했습니다.' : '';
      setAlbumStatus(item.collection.title + '을(를) 라이브러리에 등록했습니다.' + warning);
      return;
    }

    const existing = localTracks.find(track => {
      if (track.platform !== 'soundcloud') return false;
      try {
        return parseSoundCloudUrl(track.url).url === item.track.url;
      } catch {
        return false;
      }
    });
    const saved = await createTrack({
      ...item.track,
      platformId: existing?.platformId || item.track.platformId,
    }, true);
    if (!saved) throw new Error('SoundCloud 트랙을 라이브러리에 저장하지 못했습니다.');
    setLocalTracks(previous => existing
      ? previous.map(track => track.id === existing.id ? { ...saved, isFavorite: track.isFavorite } : track)
      : [...previous.filter(track => track.id !== saved.id), saved]);
    setAlbumStatus(saved.title + '을(를) 라이브러리에 등록했습니다.');
  };

  // 재생/일시정지 토글
  const handlePlayPause = useCallback(async () => {
    try {
      if (!nowPlaying.track.id || turntablePlaybackState === 'loading') return;
      if (nowPlaying.isPlaying) {
        await playerManager.pause();
      } else if (nowPlaying.track.platform === 'soundcloud' && playbackError) {
        await handlePlay(nowPlaying.track);
      } else {
        await playerManager.play();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '재생 제어 중 오류가 발생했습니다';
      setPlaybackError(message);
    }
  }, [handlePlay, nowPlaying.track, nowPlaying.isPlaying, playbackError, turntablePlaybackState]);

  const handleSeek = useCallback(async (seconds: number) => {
    if (!turntableTrack.id || duration <= 0 || !Number.isFinite(seconds)) return;
    const target = Math.max(0, Math.min(seconds, duration));
    try {
      await playerManager.seekTo(target);
      seekGraceUntil.current = Date.now() + 450;
      setTimeline({ track: turntableTrack, position: target, duration });
    } catch {
      setError('재생 위치를 이동하지 못했습니다.');
    }
  }, [turntableTrack, duration]);

  const handleVolumeChange = useCallback((value: number) => {
    setVolume(value);
    void playerManager.setVolume(value).catch(() => setError('볼륨을 조절하지 못했습니다.'));
  }, []);

  useEffect(() => {
    const handlePlaybackKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const focused = document.activeElement;
      if (focused !== document.body && focused !== document.documentElement) return;
      if (window.getSelection()?.isCollapsed === false) return;

      switch (event.key) {
        case ' ':
          if (!turntableTrack.id) return;
          event.preventDefault();
          if (!event.repeat) void handlePlayPause();
          break;
        case 'ArrowLeft':
        case 'ArrowRight': {
          if (!turntableTrack.id || duration <= 0) return;
          event.preventDefault();
          const elapsed = Date.now() >= seekGraceUntil.current && playerManager.getCurrentTrack()?.id === turntableTrack.id
            ? playerManager.getCurrentTimeSync() : position;
          void handleSeek(elapsed + (event.key === 'ArrowLeft' ? -5 : 5));
          break;
        }
        case 'ArrowUp':
        case 'ArrowDown': {
          event.preventDefault();
          const next = Math.max(0, Math.min(100, volume + (event.key === 'ArrowUp' ? 5 : -5)));
          handleVolumeChange(next);
          break;
        }
      }
    };
    window.addEventListener('keydown', handlePlaybackKey);
    return () => window.removeEventListener('keydown', handlePlaybackKey);
  }, [duration, handlePlayPause, handleSeek, handleVolumeChange, position, turntableTrack.id, volume]);

  const currentQueueIndex = queue.findIndex(track => track.id === nowPlaying.track.id);
  const upcoming = queue.slice(currentQueueIndex + 1);
  const previousTrack = queue[currentQueueIndex - 1];
  const nextTrack = upcoming[0];
  const handleNext = useCallback(() => {
    if (nextTrack) void handlePlay(nextTrack);
  }, [nextTrack, handlePlay]);

  useEffect(() => {
    const end = playerManager.on('end', handleNext);
    return () => end.unsubscribe();
  }, [handleNext]);

  const addTracksToQueue = (tracks: Track[]) => {
    const wasEmpty = queueRef.current.length === 0;
    updateQueue(previous => {
      const combined = new Map(previous.map(track => [track.id, track]));
      for (const track of tracks) {
        if (!combined.has(track.id)) combined.set(track.id, track);
      }
      return Array.from(combined.values());
    });
    if (wasEmpty && queueRef.current[0]) void handlePlay(queueRef.current[0]);
  };
  const handleAddToQueue = (track: Track) => addTracksToQueue([track]);

  const handleAlbum = async (album: CatalogCollection, play: boolean) => {
    if (albumRequest.current) return;
    albumRequest.current = true;
    const intent = play ? ++playbackIntent.current : playbackIntent.current;
    setAddingAlbum(album.id);
    setAlbumStatus('');
    try {
      const tracks = await loadCollectionTracks(album);
      if (!tracks.length) {
        setAlbumStatus(album.title + '의 재생 가능한 수록곡이 없습니다.');
        return;
      }
      if (play) {
        if (intent === playbackIntent.current) await handlePlay(tracks[0], tracks);
      } else {
        addTracksToQueue(tracks);
        setAlbumStatus(album.title + ' 수록곡을 순서대로 대기열에 추가했습니다.');
      }
    } catch (error) {
      setAlbumStatus(error instanceof Error ? error.message : '수록곡을 불러오지 못했습니다.');
    } finally {
      albumRequest.current = false;
      setAddingAlbum(null);
    }
  };

  const openPlaylistPicker = (source: PlaylistSource, trigger: HTMLButtonElement) => {
    setPlaylistPanel({ source, trigger });
  };

  const closePlaylistPanel = () => {
    setPlaylistPanel(current => current === playlistPanel ? null : current);
    (addition?.trigger ?? playlistsToggle.current)?.focus();
  };

  const showCollection = (collection: CatalogCollection, trigger: HTMLButtonElement) => {
    collectionTrigger.current = trigger.id;
    setAlbumStatus('');
    setOpenPlaylist(null);
    setPlaylistPanel(null);
    setOpenCollection(collection);
  };

  const showPlaylist = (playlist: PlaylistLink) => {
    setAlbumStatus('');
    setOpenCollection(null);
    setOpenPlaylist(playlist);
    setPlaylistPanel(null);
    rememberPlaylist(playlist.id);
  };

  const addSelectionToPlaylist = async (playlistId: string) => {
    if (!addition) return;
    let tracks: Track[];
    if ('source' in addition) {
      const source = addition.source;
      tracks = 'platform' in source ? [source] : await loadCollectionTracks(source);
    } else {
      tracks = addition.tracks;
    }
    if (!tracks.length) throw new Error('목록에 추가할 수 있는 곡을 찾지 못했습니다.');
    const added = await addTracksToPlaylist(playlistId, tracks);
    setAlbumStatus(playlistAddSummary(tracks.length, added));
    closePlaylistPanel();
  };

  const saveQueue = async () => {
    const name = queueName?.trim();
    const tracks = queueRef.current;
    if (!name || !tracks.length || savingQueue) return;
    setSavingQueue(true);
    setQueueSaveStatus('');
    try {
      const id = await createPlaylist(name, tracks);
      rememberPlaylist(id);
      setQueueName(null);
      setQueueSaveStatus(name + ' · ' + tracks.length + '곡 저장');
    } catch {
      setQueueSaveStatus('대기열을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSavingQueue(false);
    }
  };

  const moveQueueTrack = (trackId: string, targetId: string) => {
    if (trackId === targetId) return;
    updateQueue(previous => {
      const source = previous.findIndex(track => track.id === trackId);
      const target = previous.findIndex(track => track.id === targetId);
      if (source < 0 || target < 0) return previous;
      const next = [...previous];
      const [track] = next.splice(source, 1);
      next.splice(target, 0, track);
      return next;
    });
  };
  // 턴테이블 모드 핸들러
  const handleModeChange = async (mode: 'library' | 'turntable') => {
    try {
      const success = await setTauriMode(mode);
      if (success) {
        setCurrentMode(mode);
      } else {
        console.error('Failed to change mode:', mode);
      }
    } catch (err) {
      console.error('Error changing mode:', err);
    }
  };

  const changeFullscreen = useCallback(async (enabled: boolean) => {
    if (fullscreenPending) return;
    setFullscreenPending(true);
    try {
      await setLpFullscreen(enabled);
      setFullscreen(enabled);
      if (!enabled) requestAnimationFrame(() => fullscreenButton.current?.focus());
    } catch {
      setError(enabled ? '전체화면으로 전환하지 못했습니다.' : '전체화면을 종료하지 못했습니다.');
    } finally {
      setFullscreenPending(false);
    }
  }, [fullscreenPending]);

  useEffect(() => {
    if (!lpFullscreen) return;
    const exitFullscreen = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) void changeFullscreen(false);
    };
    window.addEventListener('keydown', exitFullscreen, true);
    return () => window.removeEventListener('keydown', exitFullscreen, true);
  }, [lpFullscreen, changeFullscreen]);

  // 컴포넌트 언마운트 시 플레이어 정리
  useEffect(() => {
    return () => {
      playbackIntent.current += 1;
      playerManager.destroy();
    };
  }, []);

  const sessionQueue = (
    <div className="vw-session-queue">
      {queuePanelOpen && (
        <section id="session-queue" className="vw-session-queue__panel" aria-label="현재 재생목록">
          <div className="vw-session-queue__heading">
            <h2>현재 재생목록</h2>
            {queueName === null && queue.length > 0 && <button type="button" className="vw-search-bar__submit"
              onClick={() => { setQueueName(''); setQueueSaveStatus(''); }}>플레이리스트로 저장</button>}
          </div>
          {queueName !== null && <form className="vw-session-queue__save" onSubmit={event => {
            event.preventDefault();
            void saveQueue();
          }}>
            <input className="vw-search-bar__input" aria-label="대기열 플레이리스트 이름" placeholder="새 플레이리스트 이름"
              value={queueName} onChange={event => setQueueName(event.target.value)} disabled={savingQueue} />
            <button type="submit" className="vw-search-bar__submit" disabled={!queueName.trim() || !queue.length || savingQueue}>저장</button>
            <button type="button" className="vw-card-action" aria-label="저장 취소" disabled={savingQueue}
              onClick={() => setQueueName(null)}>×</button>
          </form>}
          {queueSaveStatus && <p role="status">{queueSaveStatus}</p>}
          {queue.length === 0 ? <p>대기 중인 곡이 없습니다.</p> : (
            <TrackOrderList tracks={queue} activeTrackId={nowPlaying.track.id} removeLabel="대기열에서 제거"
              onChoose={track => void handlePlay(track)} onMove={moveQueueTrack}
              onRemove={track => updateQueue(previous => previous.filter(item => item.id !== track.id))} />
          )}
        </section>
      )}
      <button type="button" className="vw-session-queue__toggle" aria-expanded={queuePanelOpen}
        aria-controls={queuePanelOpen ? 'session-queue' : undefined}
        aria-label={'대기열' + (queue.length ? ' ' + queue.length : '')}
        title={queuePanelOpen ? '대기열 닫기' : '대기열 열기'}
        onClick={() => setQueuePanelOpen(prev => !prev)}>
        <PlaybackIcon name="queue" />
        <span>대기열</span>
      </button>
    </div>
  );

  return (
    <div className="vw-root">
      {/* SoundCloud Player Container (위젯용) */}
      <div id="soundcloud-player-container" style={{ position: 'absolute', width: '100%', height: '0', visibility: 'hidden' }} />

      {/* 메인 컨텐츠 */}
      <div className="vw-main">
        <header hidden={lpFullscreen} className={isTurntableMode ? "vw-turntable-toolbar vw-turntable-toolbar--lp" : "vw-turntable-toolbar"}>
          {!isTurntableMode && (
            <>
              <button type="button" className="vw-turntable-toolbar__home" aria-label="OBJETUNE 홈" onClick={goHome}>
                <img className="vw-turntable-toolbar__brand" src={objetuneLogo} alt="" width={1666} height={376} />
              </button>
              <SearchBar
                value={searchQuery}
                onSearch={(query) => {
                  setOpenCollection(null);
                  setOpenPlaylist(null);
                  setSearchQuery(query);
                  clearYouTubeResults();
                }}
                platformFilter={platformFilter}
                onPlatformFilter={(platform) => {
                  setOpenCollection(null);
                  setOpenPlaylist(null);
                  setPlatformFilter(platform);
                  setSearchQuery('');
                  clearYouTubeResults();
                }}
                youtubeMode={youtubeMode}
                onYouTubeModeChange={(mode) => {
                  setOpenCollection(null);
                  setOpenPlaylist(null);
                  setYouTubeMode(mode);
                  clearYouTubeResults();
                }}
                onYouTubeSearch={handleYouTubeSearch}
                onSoundCloudUrlSubmit={handleSoundCloudUrlSubmit}
              />
              <button type="button" ref={playlistsToggle} className="vw-search-bar__submit vw-playlists-toggle"
                aria-label="내 플레이리스트" title="내 플레이리스트"
                aria-expanded={playlistPanel === 'manage'} aria-controls={playlistPanel === 'manage' ? 'local-playlists' : undefined}
                onClick={() => playlistPanel === 'manage' ? closePlaylistPanel() : setPlaylistPanel('manage')}>
                <PlaybackIcon name="playlists" /><span>내 플레이리스트</span>
              </button>
              {playlistPanel && (
                <LocalPlaylists key={addition ? 'addition' : 'manage'}
                  addition={addition && additionTitle ? { title: additionTitle, onAdd: addSelectionToPlaylist,
                    excludeId: 'excludeId' in addition ? addition.excludeId : undefined } : undefined}
                  onOpen={addition ? undefined : showPlaylist} onClose={closePlaylistPanel} />
              )}
            </>
          )}
          <div className="vw-mode-switch" role="group" aria-label="화면 모드">
            {isTurntableMode && <button type="button" ref={fullscreenButton} className="vw-fullscreen-button"
              aria-label="LP 전체화면" title="전체화면 (Esc로 나가기)" disabled={fullscreenPending}
              onClick={() => void changeFullscreen(true)}>
              <PlaybackIcon name="fullscreen" />
            </button>}
            <button type="button" disabled={fullscreenPending} onClick={() => handleModeChange(isTurntableMode ? 'library' : 'turntable')}>
              {isTurntableMode ? '라이브러리' : 'LP'}
            </button>
          </div>
        </header>
        <div className="vw-playback-workspace">
          <div className="vw-playback-screen">
            <div className="vw-turntable-view" hidden={!isTurntableMode}>
              <Turntable
                  nowPlaying={nowPlaying}
                  fullscreen={lpFullscreen}
                  playbackState={turntablePlaybackState}
                  progress={duration > 0 ? position / duration : 0}
                  position={position}
                  duration={duration}
                  onSeek={handleSeek}
                  queueControl={isTurntableMode ? sessionQueue : undefined}
                  videoSleeve={<div id="youtube-player-container" aria-hidden="true" />}
                  volume={volume}
                  onVolumeChange={handleVolumeChange}
                  onPlayPause={handlePlayPause}
                  onPrevious={previousTrack ? () => handlePlay(previousTrack) : undefined}
                  onNext={nextTrack ? handleNext : undefined}
                  className="vw-turntable--mode"
                />
                {(playbackError || (error && !lpFullscreen)) && isTurntableMode && (
                  <p className="vw-error vw-lp-error" role="alert">{playbackError || error}</p>
                )}
            </div>

            {/* 라이브러리 모드 뷰 */}
            {!isTurntableMode && (
              <>
                {/* 컨텐츠 영역 */}
                <main ref={libraryContent} className="vw-content">
                  {/* 오류 상태 */}
                  {(playbackError || error) && (
                    <div className="vw-error" role="alert">
                      <p>{playbackError || error}</p>
                    </div>
                  )}

                  {albumStatus && <p className="vw-library-status" role="status">{albumStatus}</p>}
                  {openPlaylist ? (
                    <PlaylistDetail key={openPlaylist.id} playlist={openPlaylist}
                      onClose={() => { setOpenPlaylist(null); setAlbumStatus(''); playlistsToggle.current?.focus(); }}
                      onRename={name => setOpenPlaylist({ ...openPlaylist, name })}
                      onDelete={() => { setOpenPlaylist(null); setPlaylistPanel('manage'); }}
                      onPlay={(tracks, first) => void handlePlay(first, tracks)}
                      onQueue={tracks => { addTracksToQueue(tracks); setQueuePanelOpen(true); }}
                      onCopy={(tracks, trigger) => setPlaylistPanel({ tracks, trigger, excludeId: openPlaylist.id })} />
                  ) : openCollection ? (
                    <CollectionDetail key={openCollection.id} collection={openCollection} loadTracks={loadCollectionTracks}
                      onBack={() => {
                        setOpenCollection(null);
                        requestAnimationFrame(() => document.getElementById(collectionTrigger.current)?.focus());
                      }}
                      onPlay={(tracks, first) => void handlePlay(first, tracks)}
                      onQueue={tracks => { addTracksToQueue(tracks); setQueuePanelOpen(true); }}
                      onTrackQueue={handleAddToQueue} onAddToPlaylist={openPlaylistPicker} />
                  ) : (
                    <>
                      <div className="vw-content__header">
                        <h1 className="vw-content__title">Library</h1>
                      </div>
                      {/* 빈 상태 */}
                      {!youtubeSearching && !error && filteredTracks.length === 0 && visibleCatalog.length === 0 && (
                        <EmptyState
                          title="No music found"
                          description="Try adjusting your search or filter criteria"
                        />
                      )}

                      <SearchCatalog items={visibleCatalog} busyAlbum={addingAlbum} onOpen={showCollection} onAlbum={handleAlbum} onAddToPlaylist={openPlaylistPicker}
                        onRemoveRegistration={platformFilter === 'soundcloud' ? removeSoundCloudItem : undefined}
                        onArtist={artist => {
                          setSearchQuery(artist.title);
                          void handleYouTubeSearch(artist.title);
                        }} />
                      {/* 결과 목록 */}
                      {filteredTracks.length > 0 && (
                        <>
                          {youtubeResults && <h2 className="vw-track-results-title">음원·영상</h2>}
                          <div className="vw-library-grid">
                            {filteredTracks.map(track => (
                              <MusicCard
                                key={track.id}
                                track={track}
                                onPlay={track => void handlePlay(track, [track])}
                                onAddToQueue={handleAddToQueue}
                                onAddToPlaylist={openPlaylistPicker}
                                onRemoveRegistration={platformFilter === 'soundcloud' ? removeSoundCloudItem : undefined}
                              />
                            ))}
                          </div>
                        </>
                      )}
                      {catalogUnavailable && <p role="status">앨범·아티스트 결과를 불러오지 못했습니다.</p>}
                      {youtubeSearching && <p role="status">검색 중…</p>}
                      {youtubeContinuation && (
                        <button type="button" className="vw-search-bar__submit vw-search-more" disabled={youtubeSearching}
                          onClick={() => void handleYouTubeSearch(searchQuery.trim(), youtubeContinuation)}>
                          더 보기
                        </button>
                      )}
                    </>
                  )}
                </main>

                {/* 미니 플레이어 */}
                <MiniPlayer
                  nowPlaying={nowPlaying}
                  position={position}
                  duration={duration}
                  onSeek={handleSeek}
                  volume={volume}
                  onVolumeChange={handleVolumeChange}
                  onPlayPause={handlePlayPause}
                  queueControl={sessionQueue}
                  onNext={nextTrack ? handleNext : undefined}
                  onPrevious={previousTrack ? () => handlePlay(previousTrack) : undefined}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
