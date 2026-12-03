import React, { useEffect, useState } from 'react';
import type { Playlist, Track } from '../types';
import { addTrackToPlaylist, createPlaylist, createTrack, getPlaylists, getPlaylistTracks, movePlaylistTrack, removeTrackFromPlaylist } from '../services/tauriApi';
import { TrackOrderList } from './TrackOrderList';
import './LocalPlaylists.css';

export function LocalPlaylists({ tracks, onPlay, onClose }: { tracks: Track[]; onPlay: (tracks: Track[], first: Track) => void; onClose: () => void }) {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistId, setPlaylistId] = useState('');
  const [savedTracks, setSavedTracks] = useState<Track[]>([]);
  const [trackId, setTrackId] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [tracksLoaded, setTracksLoaded] = useState(false);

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
    if (selectedPlaylist) {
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
  }, [selectedPlaylist]);

  const candidates = Array.from(new Map(tracks.map(track => [track.id, track])).values());
  const selectedTrack = candidates.find(track => track.id === trackId) ?? candidates[0];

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
    <section id="local-playlists" className="vw-local-playlists" aria-label="내 플레이리스트"
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <header className="vw-local-playlists__row vw-local-playlists__heading">
        <h2>내 플레이리스트</h2>
        <button type="button" className="vw-card-action" aria-label="닫기" onClick={onClose}>×</button>
      </header>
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
            <button type="button" className="vw-search-bar__submit" disabled={!tracksLoaded || !savedTracks.length || busy}
              onClick={() => onPlay(savedTracks, savedTracks[0])}>목록 재생</button>
          </div>

          {selectedTrack && (
            <form onSubmit={event => {
              event.preventDefault();
              if (busy || !tracksLoaded) return;
              void save(async () => {
                const stored = await createTrack(selectedTrack);
                if (!stored || !await addTrackToPlaylist(selectedPlaylist, stored.id)) throw new Error();
                setSavedTracks(await getPlaylistTracks(selectedPlaylist));
              });
            }}>
              <select className="vw-search-bar__filter" aria-label="추가할 곡" value={selectedTrack.id}
                disabled={busy} onChange={event => setTrackId(event.target.value)}>
                {candidates.map(track => <option key={track.id} value={track.id}>{track.title} · {track.artist}</option>)}
              </select>
              <button type="submit" className="vw-search-bar__submit" disabled={!tracksLoaded || busy}>곡 추가</button>
            </form>
          )}

          {tracksLoaded && (savedTracks.length ? (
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
