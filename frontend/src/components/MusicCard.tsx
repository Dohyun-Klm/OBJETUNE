import React from 'react';
import { Track } from '../types';
import './MusicCard.css';

interface MusicCardProps {
  track: Track;
  onPlay?: (track: Track) => void;
  onFavoriteToggle?: (track: Track) => void;
  onAddToPlaylist?: (track: Track, trigger: HTMLButtonElement) => void;
  onAddToQueue?: (track: Track) => void;
  onRemoveRegistration?: (track: Track) => void;
  className?: string;
}

// SVG 아이콘 컴포넌트
export const MusicCardIcon: React.FC<{ name: string; className?: string; size?: number; isFavorite?: boolean }> = ({ name, className = '', size = 14, isFavorite = false }) => {
  const icons: Record<string, React.ReactNode> = {
    favorite: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={isFavorite ? 'currentColor' : 'none'} strokeWidth={2} stroke="currentColor">
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
      </svg>
    ),
    play: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor">
        <path d="m8 5 12 7-12 7Z" fill="currentColor" strokeLinejoin="round" />
      </svg>
    ),
    search: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" strokeLinecap="round">
        <circle cx="10.5" cy="10.5" r="5.5" />
        <path d="m15 15 5 5" />
      </svg>
    ),
    playlistAdd: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" strokeLinecap="round">
        <path d="M3 6h12M3 11h12M3 16h7m7-3v8m-4-4h8" />
      </svg>
    ),
    add: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor">
        <line x1="12" y1="7" x2="12" y2="17" />
        <line x1="3" y1="12" x2="21" y2="12" />
      </svg>
    ),
  };

  const IconComponent = icons[name];
  return IconComponent ? (
    <span className={`vw-card__icon ${className}`} aria-hidden="true">
      {IconComponent}
    </span>
  ) : null;
};

export function TrackActions({ track, onPlay, onAddToQueue, onAddToPlaylist }:
  Pick<MusicCardProps, 'track' | 'onPlay' | 'onAddToQueue' | 'onAddToPlaylist'>) {
  return (
    <>
      <button type="button" className="vw-card-action vw-card-action--play vw-music-card__play-btn" title="재생"
        aria-label={'Play ' + track.title} onClick={event => {
          event.stopPropagation();
          onPlay?.(track);
        }}>
        <MusicCardIcon name="play" size={16} />
      </button>
      {onAddToQueue && (
        <button type="button" className="vw-card-action vw-music-card__queue-btn" title="대기열에 추가"
          aria-label={'Add ' + track.title + ' to queue'} onClick={event => {
            event.stopPropagation();
            onAddToQueue(track);
          }}>
          <MusicCardIcon name="add" />
        </button>
      )}
      {onAddToPlaylist && (
        <button type="button" className="vw-card-action" title="플레이리스트에 추가"
          aria-label={track.title + ' 플레이리스트에 추가'} onClick={event => {
            event.stopPropagation();
            onAddToPlaylist(track, event.currentTarget);
          }}>
          <MusicCardIcon name="playlistAdd" size={17} />
        </button>
      )}
    </>
  );
}

export const MusicCard: React.FC<MusicCardProps> = ({
  track,
  onPlay,
  onFavoriteToggle,
  onAddToQueue,
  onAddToPlaylist,
  onRemoveRegistration,
  className = '',
}) => {
  const handleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onFavoriteToggle) {
      onFavoriteToggle(track);
    }
  };

  return (
    <article className={"vw-music-card " + className}>
      <div className="vw-music-card__image">
        {track.thumbnail && !track.thumbnail.startsWith('🎵') && (
          <img key={track.thumbnail} src={track.thumbnail} alt="" loading="lazy"
            onError={event => { event.currentTarget.hidden = true; }} />
        )}
      </div>
      <div className="vw-music-card__info">
        <h3 className="vw-music-card__title">{track.title}</h3>
        <p className="vw-music-card__artist">{track.artist}</p>
        <p className="vw-music-card__album">{track.album}</p>
        <div className="vw-music-card__actions">
          <TrackActions track={track} onPlay={onPlay} onAddToQueue={onAddToQueue} onAddToPlaylist={onAddToPlaylist} />
          {onRemoveRegistration && (
            <button type="button" className="vw-card-action" title="SoundCloud 목록에서 제거"
              aria-label={track.title + ' SoundCloud 목록에서 제거'} onClick={() => onRemoveRegistration(track)}>×</button>
          )}
          {onFavoriteToggle && (
            <button
              className="vw-card-action vw-music-card__favorite-btn"
              onClick={handleFavorite}
              aria-label="즐겨찾기"
              aria-pressed={track.isFavorite}
              title={track.isFavorite ? '즐겨찾기에서 제거' : '즐겨찾기에 추가'}
            >
              <MusicCardIcon name="favorite" size={14} isFavorite={track.isFavorite} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
