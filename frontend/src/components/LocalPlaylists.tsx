import React, { useEffect, useRef, useState } from 'react';
import type { Playlist, Track } from '../types';
import { createPlaylist, getPlaylists, getPlaylistTracks, movePlaylistTrack, removeTrackFromPlaylist } from '../services/tauriApi';
import { TrackOrderList } from './TrackOrderList';
import './LocalPlaylists.css';

export function LocalPlaylists({ addition, onPlay, onClose }: {
  addition?: { title: string; onAdd: (playlistId: string) => Promise<void> };
  onPlay: (tracks: Track[], first: Track) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const choosing = Boolean(addition);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistId, setPlaylistId] = useState('');
  const [savedTracks, setSavedTracks] = useState<Track[]>([]);
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [tracksLoaded, setTracksLoaded] = useState(false);

  useEffect(() => {
    panel.current?.focus();
  }, [choosing, addition?.title]);

  useEffect(() => {
    let active = true;
    getPlaylists().then(items => {
      if (active) setPlaylists(items);
    }).catch(() => {
      if (active) setStatus('플레이리스트를 불러오지 못했습니다.');
    });
    return () => { active = false; };
  }, []);

  const selectedPlaylist = playlistId || playlists[0]?.id || '';
  useEffect(() => {
    let active = true;
    setTracksLoaded(false);
    if (selectedPlaylist && !choosing) {
      getPlaylistTracks(selectedPlaylist).then(items => {
        if (active) {
          setSavedTracks(items);
          setTracksLoaded(true);
        }
      }).catch(() => {
        if (active) setStatus('수록곡을 불러오지 못했습니다.');
      });
    }
    return () => { active = false; };
  }, [selectedPlaylist, choosing]);

  async function save(action: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try {
      await action();
    } catch {
      setStatus('변경을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={panel} tabIndex={-1} id="local-playlists" className="vw-local-playlists"
      aria-label={choosing ? '플레이리스트에 추가' : '내 플레이리스트'}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <header className="vw-local-playlists__row vw-local-playlists__heading">
        <h2>{choosing ? '플레이리스트에 추가' : '내 플레이리스트'}</h2>
        <button type="button" className="vw-card-action" aria-label="닫기" onClick={onClose}>×</button>
      </header>
      {addition && <p className="vw-local-playlists__selection">{addition.title}</p>}
      <form onSubmit={event => {
        event.preventDefault();
        if (!name.trim() || busy) return;
        void save(async () => {
          const id = await createPlaylist(name.trim());
          setName('');
          setPlaylists(await getPlaylists());
          setTracksLoaded(false);
          setPlaylistId(id);
        });
      }}>
        <input className="vw-search-bar__input" value={name} onChange={event => setName(event.target.value)}
          aria-label="새 플레이리스트 이름" placeholder="새 플레이리스트 이름" />
        <button type="submit" className="vw-search-bar__submit" disabled={!name.trim() || busy}>만들기</button>
      </form>

      {selectedPlaylist && (
        <>
          <div className="vw-local-playlists__row">
            <select className="vw-search-bar__filter" aria-label="플레이리스트 선택" value={selectedPlaylist} disabled={busy}
              onChange={event => { setTracksLoaded(false); setPlaylistId(event.target.value); }}>
              {playlists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
            </select>
            {addition ? (
              <button type="button" className="vw-search-bar__submit" disabled={busy}
                onClick={() => void save(() => addition.onAdd(selectedPlaylist))}>
                {busy ? '추가 중…' : '추가'}
              </button>
            ) : (
              <button type="button" className="vw-search-bar__submit" disabled={!tracksLoaded || !savedTracks.length || busy}
                onClick={() => onPlay(savedTracks, savedTracks[0])}>목록 재생</button>
            )}
          </div>

          {!choosing && tracksLoaded && (savedTracks.length ? (
            <TrackOrderList tracks={savedTracks} busy={busy} removeLabel="플레이리스트에서 제거"
              onChoose={track => onPlay(savedTracks, track)}
              onMove={(source, target) => void save(async () => {
                await movePlaylistTrack(selectedPlaylist, source, target);
                setSavedTracks(await getPlaylistTracks(selectedPlaylist));
              })}
              onRemove={track => void save(async () => {
                if (!await removeTrackFromPlaylist(selectedPlaylist, track.id)) throw new Error();
                setSavedTracks(await getPlaylistTracks(selectedPlaylist));
              })} />
          ) : <p>저장된 곡이 없습니다.</p>)}
        </>
      )}
      {status && <p role="alert">{status}</p>}
    </section>
  );
}
