import React, { useEffect, useRef, useState } from 'react';
import type { Track } from '../types';
import type { CatalogCollection } from './SearchCatalog';
import { TrackActions } from './MusicCard';
import { TrackOrderList } from './TrackOrderList';

export function CollectionDetail({ collection, loadTracks, onBack, onPlay, onQueue, onTrackQueue, onAddToPlaylist }: {
  collection: CatalogCollection;
  loadTracks: (collection: CatalogCollection) => Promise<Track[]>;
  onBack: () => void;
  onPlay: (tracks: Track[], first: Track) => void;
  onQueue: (tracks: Track[]) => void;
  onTrackQueue: (track: Track) => void;
  onAddToPlaylist: (track: Track, trigger: HTMLButtonElement) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [tracks, setTracks] = useState<Track[]>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    let active = true;
    loadTracks(collection).then(items => {
      if (active) setTracks(items);
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : '수록곡을 불러오지 못했습니다.');
    });
    return () => { active = false; };
  }, [collection, loadTracks, attempt]);

  return (
    <section className="vw-playlist-detail vw-collection-detail" aria-label="수록곡">
      <button type="button" className="vw-playlist-detail__back" onClick={onBack}>‹ 검색 결과</button>
      <div className="vw-collection-detail__artwork">
        {collection.thumbnail && (
          <img src={collection.thumbnail} alt="" onError={event => { event.currentTarget.hidden = true; }} />
        )}
      </div>
      <header className="vw-playlist-detail__header">
        <div>
          <h1 ref={heading} tabIndex={-1}>{collection.title}</h1>
          {tracks && <p>수록곡 {tracks.length}곡</p>}
        </div>
        {tracks && tracks.length > 0 && <div className="vw-playlist-detail__actions">
          <button type="button" className="vw-search-bar__submit vw-playlist-detail__play"
            onClick={() => onPlay(tracks, tracks[0])}>목록 재생</button>
          <button type="button" className="vw-search-bar__submit"
            onClick={() => onQueue(tracks)}>대기열 끝에 추가</button>
        </div>}
      </header>
      <div className="vw-collection-detail__tracks">
        {error && <>
          <p role="alert">{error}</p>
          <div className="vw-playlist-detail__actions">
            <button type="button" className="vw-search-bar__submit" onClick={() => {
              setError('');
              setAttempt(previous => previous + 1);
            }}>다시 시도</button>
          </div>
        </>}
        {!tracks && !error && <p role="status">수록곡을 불러오는 중…</p>}
        {'tracks' in collection && Boolean(collection.unavailable) &&
          <p>불러올 수 없는 곡 {collection.unavailable}개가 제외되었습니다.</p>}
        {tracks && (tracks.length > 0
          ? <TrackOrderList tracks={tracks} onChoose={track => onPlay(tracks, track)}
              renderActions={track => <div className="vw-collection-detail__track-actions">
                <TrackActions track={track} onPlay={item => onPlay([item], item)}
                  onAddToQueue={onTrackQueue} onAddToPlaylist={onAddToPlaylist} />
              </div>} />
          : <p>표시할 수 있는 수록곡이 없습니다.</p>)}
      </div>
    </section>
  );
}
