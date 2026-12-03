import React, { useEffect, useRef, useState } from 'react';
import type { Track } from '../types';
import { deletePlaylist, getPlaylistTracks, movePlaylistTrack, renamePlaylist, replacePlaylistTracks } from '../services/tauriApi';
import { formatTime } from './PlaybackControls';
import { TrackOrderList } from './TrackOrderList';
import type { PlaylistLink } from './LocalPlaylists';

export function PlaylistDetail({ playlist, onClose, onRename, onDelete, onPlay, onQueue, onCopy }: {
  playlist: PlaylistLink;
  onClose: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  onPlay: (tracks: Track[], first: Track) => void;
  onQueue: (tracks: Track[]) => void;
  onCopy: (tracks: Track[], trigger: HTMLButtonElement) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('saved');
  const [selected, setSelected] = useState(new Set<string>());
  const [undo, setUndo] = useState<Track[]>();
  const [menu, setMenu] = useState<'menu' | 'rename' | 'delete'>();
  const [name, setName] = useState(playlist.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    heading.current?.focus();
    let active = true;
    getPlaylistTracks(playlist.id).then(items => {
      if (active) setTracks(items);
    }).catch(() => {
      if (active) setError('수록곡을 불러오지 못했습니다.');
    });
    return () => { active = false; };
  }, [playlist.id]);

  const all = tracks ?? [];
  const search = query.trim().toLocaleLowerCase();
  const visible = all.filter(track => [track.title, track.artist].some(value => (value || '').toLocaleLowerCase().includes(search)));
  if (sort === 'title') visible.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'artist') visible.sort((a, b) => a.artist.localeCompare(b.artist));
  const selectedTracks = all.filter(track => selected.has(track.id));
  const totalTime = all.reduce((seconds, track) => seconds + Math.max(Number(track.duration) || 0, 0), 0);

  async function save(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError((cause as { message?: string } | null)?.message || '변경을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const removeTracks = (ids: Set<string>) => void save(async () => {
    const remaining = all.filter(track => !ids.has(track.id));
    await replacePlaylistTracks(playlist.id, all, remaining);
    setUndo(all);
    setTracks(remaining);
    setSelected(previous => new Set(Array.from(previous).filter(id => !ids.has(id))));
  });

  return (
    <section className="vw-playlist-detail" aria-label="플레이리스트 상세">
      <button type="button" className="vw-playlist-detail__back" disabled={busy} onClick={onClose}>‹ 라이브러리</button>

      <header className="vw-playlist-detail__header">
        <div>
          <h1 ref={heading} tabIndex={-1}>{playlist.name}</h1>
          {tracks && <p>{all.length}곡 · 총 재생 시간 {formatTime(totalTime)}</p>}
        </div>
        <div className="vw-playlist-detail__actions">
          <button type="button" className="vw-search-bar__submit vw-playlist-detail__play" disabled={!all.length || busy}
            onClick={() => onPlay(all, all[0])}>목록 재생</button>
          <button type="button" className="vw-search-bar__submit" disabled={!all.length || busy}
            onClick={() => onQueue(all)}>대기열 끝에 추가</button>
          <button type="button" className="vw-card-action" aria-label="플레이리스트 옵션" title="플레이리스트 옵션"
            aria-expanded={Boolean(menu)} disabled={busy} onClick={() => setMenu(menu ? undefined : 'menu')}>⋯</button>
        </div>
      </header>

      {menu === 'menu' && <div className="vw-playlist-detail__actions" aria-label="플레이리스트 옵션">
        <button type="button" className="vw-search-bar__submit" onClick={() => { setName(playlist.name); setMenu('rename'); }}>이름 변경</button>
        <button type="button" className="vw-search-bar__submit" onClick={() => setMenu('delete')}>목록 삭제</button>
      </div>}
      {menu === 'rename' && <form className="vw-playlist-detail__actions" onSubmit={event => {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed || busy) return;
        void save(async () => {
          await renamePlaylist(playlist.id, trimmed);
          onRename(trimmed);
          setMenu(undefined);
        });
      }}>
        <input className="vw-search-bar__input" aria-label="플레이리스트 이름" value={name}
          disabled={busy} onChange={event => setName(event.target.value)} />
        <button type="submit" className="vw-search-bar__submit" disabled={!name.trim() || busy}>저장</button>
        <button type="button" className="vw-search-bar__submit" disabled={busy} onClick={() => setMenu(undefined)}>취소</button>
      </form>}
      {menu === 'delete' && <div className="vw-local-playlists__confirm" role="group" aria-labelledby="delete-playlist-question">
        <p id="delete-playlist-question">“{playlist.name}” 플레이리스트를 삭제할까요?</p>
        <div className="vw-playlist-detail__actions">
          <button type="button" className="vw-search-bar__submit" disabled={busy} onClick={() => setMenu(undefined)}>취소</button>
          <button type="button" className="vw-search-bar__submit" disabled={busy} onClick={() => void save(async () => {
            if (!await deletePlaylist(playlist.id)) throw new Error();
            onDelete();
          })}>삭제</button>
        </div>
      </div>}

      {error && <p role="alert">{error}</p>}
      {!tracks && !error && <p role="status">수록곡을 불러오는 중…</p>}
      {undo && <div className="vw-playlist-detail__actions" role="status">
        <span>{undo.length - all.length}곡을 목록에서 제거했습니다.</span>
        <button type="button" className="vw-search-bar__submit" disabled={busy} onClick={() => void save(async () => {
          await replacePlaylistTracks(playlist.id, all, undo);
          setTracks(undo);
          setUndo(undefined);
        })}>실행 취소</button>
      </div>}
      {tracks && (all.length > 0 ? (
        <>
          <div className="vw-playlist-detail__actions">
            <input type="search" className="vw-search-bar__input" aria-label="수록곡 검색" placeholder="곡명·아티스트 검색"
              value={query} onChange={event => setQuery(event.target.value)} />
            <select className="vw-search-bar__filter" aria-label="수록곡 정렬" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="saved">저장된 순서</option><option value="title">곡명순</option><option value="artist">아티스트순</option>
            </select>
          </div>
          {selected.size > 0 && <div className="vw-playlist-detail__actions">
            <span>{selected.size}곡 선택</span>
            <button type="button" className="vw-search-bar__submit" disabled={busy} onClick={() => removeTracks(selected)}>선택 곡 제거</button>
            <button type="button" className="vw-search-bar__submit" disabled={busy}
              onClick={event => onCopy(selectedTracks, event.currentTarget)}>다른 목록에 복사</button>
            <button type="button" className="vw-search-bar__submit" disabled={busy} onClick={() => setSelected(new Set())}>선택 해제</button>
          </div>}
          {visible.length > 0 ? (
            <TrackOrderList tracks={visible} busy={busy} removeLabel="플레이리스트에서 제거"
              selection={{ ids: selected, toggle: id => setSelected(previous => {
                const next = new Set(previous);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              }) }}
              onChoose={track => onPlay(all, track)}
              onMove={!search && sort === 'saved' ? (source, target) => void save(async () => {
                await movePlaylistTrack(playlist.id, source, target);
                setTracks(await getPlaylistTracks(playlist.id));
                setUndo(undefined);
              }) : undefined}
              onRemove={track => removeTracks(new Set([track.id]))} />
          ) : <p>일치하는 곡이 없습니다.</p>}
        </>
      ) : <p>저장된 곡이 없습니다.</p>)}
    </section>
  );
}
