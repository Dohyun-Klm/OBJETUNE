import React, { useEffect, useState } from 'react';
import { VinylRecord } from './VinylRecord';
import { NowPlaying, PlaybackState, Track } from '../types';
import { PlaybackIcon, PlaybackProgress, VolumeControl } from './PlaybackControls';
import { Tonearm } from './Tonearm';

interface TurntableProps {
  nowPlaying: NowPlaying | null;
  fullscreen?: boolean;
  playbackState: PlaybackState;
  progress?: number;
  position?: number;
  duration?: number;
  onSeek?: (seconds: number) => void;
  queueControl?: React.ReactNode;
  videoSleeve?: React.ReactNode;
  volume?: number;
  onVolumeChange?: (value: number) => void;
  onPlayPause: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  showPlayButton?: boolean;
  className?: string;
}

function SleeveArtwork({ track }: { track: Track }) {
  const [index, setIndex] = useState(0);
  const original = track.coverArtUrl || track.thumbnail;
  let larger: string | undefined;
  if (/^https:\/\/(?:lh3\.googleusercontent|yt3\.googleusercontent|yt3\.ggpht)\.com\//.test(original)) {
    larger = original.replace(/=w(\d+)-h(\d+)(?=-|$)/, (size, width, height) =>
      Math.min(Number(width), Number(height)) < 1200 ? '=w1200-h1200' : size);
  } else if (track.platform === 'youtube') {
    const videoId = original.match(/^https:\/\/i9?\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
    if (videoId) larger = 'https://i.ytimg.com/vi/' + videoId + '/maxresdefault.jpg';
  } else if (/^https:\/\/i\d+\.sndcdn\.com\//.test(original)) {
    larger = original.replace(/-(?:tiny|small|badge|large|t\d+x\d+)(?=\.(?:jpe?g|png|webp)(?:[?#]|$))/i, '-original');
  }
  const sources = Array.from(new Set([larger, original, track.thumbnail].filter(
    (url): url is string => Boolean(url && !url.startsWith('🎵')),
  )));
  const url = sources[index];
  if (!url) return null;
  return <img key={url} src={url} alt="" draggable={false}
    onError={() => setIndex(index + 1)}
    onLoad={event => {
      if (url === larger && url !== original && event.currentTarget.naturalWidth < 300) setIndex(index + 1);
    }} />;
}

export const Turntable: React.FC<TurntableProps> = ({
  nowPlaying,
  fullscreen = false,
  playbackState,
  progress = 0,
  position = 0,
  duration = 0,
  onSeek,
  queueControl,
  videoSleeve,
  volume = 100,
  onVolumeChange,
  onPlayPause,
  onPrevious,
  onNext,
  showPlayButton = true,
  className = '',
}) => {
  const [coverFirst, setCoverFirst] = useState(false);
  const [backHeld, setBackHeld] = useState(false);
  const coverOnTop = coverFirst !== backHeld;

  useEffect(() => {
    if (!backHeld) return;
    const release = () => setBackHeld(false);
    window.addEventListener('blur', release);
    return () => window.removeEventListener('blur', release);
  }, [backHeld]);

  const toggleFront = () => {
    setBackHeld(false);
    setCoverFirst(previous => !previous);
  };

  const releaseBack = () => setBackHeld(false);
  const holdBack = {
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || event.isPrimary === false) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setBackHeld(true);
    },
    onPointerUp: releaseBack,
    onPointerCancel: releaseBack,
    onLostPointerCapture: releaseBack,
    onContextMenu: (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault(),
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      setBackHeld(true);
    },
    onKeyUp: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      releaseBack();
    },
    onBlur: releaseBack,
  };

  const isPlaying = playbackState === 'playing';
  const hasTrack = Boolean(nowPlaying?.track?.id && nowPlaying.track.title);
  const track = hasTrack ? nowPlaying?.track : undefined;
  const groovePosition = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const isTracking = hasTrack && isPlaying;
  // Match the reference images at 85% and 42% of the record radius.
  const tonearmAngle = isTracking ? 3.2 + 21.2 * groovePosition : -12;

  return (
    <section className={'vw-turntable-container ' + className} aria-label="Turntable" data-fullscreen={fullscreen}>
      {!fullscreen && <button type="button" className="vw-toggle vw-player-screen__front-mode" role="switch"
        aria-label="커버를 앞에 표시" aria-checked={coverFirst} onClick={toggleFront}>
        <span aria-hidden="true">LP 앞</span>
        <span className="vw-toggle__lever" aria-hidden="true" />
        <span aria-hidden="true">커버 앞</span>
      </button>}
      <div className="vw-player-screen__art" data-front={coverOnTop ? 'cover' : 'lp'}>
        {videoSleeve}
        <button type="button" className="vw-player-screen__sleeve" disabled={coverFirst || !track}
          aria-label="앨범 커버 앞으로 보기" title={!fullscreen && !coverFirst ? '누르고 있는 동안 앨범 커버를 앞으로 표시' : undefined}
          {...(!coverFirst && track ? holdBack : {})}>
          {track && <SleeveArtwork key={track.id + (track.coverArtUrl || track.thumbnail)} track={track} />}
        </button>
        <div className="vw-turntable" data-playback-state={playbackState}>
          <div className="vw-turntable__body">
            <VinylRecord isPlaying={isTracking} />
            {coverFirst && <button type="button" className="vw-turntable__peek"
              aria-label="LP 앞으로 보기" title={!fullscreen ? '누르고 있는 동안 LP를 앞으로 표시' : undefined} {...holdBack} />}
            <Tonearm angle={tonearmAngle} />
          </div>
        </div>
      </div>

      <div className="vw-player-screen__details">
        {(!fullscreen || track) && <header className="vw-player-screen__metadata" aria-live="polite">
          {!fullscreen && <p className="vw-player-screen__eyebrow">NOW SPINNING</p>}
          <h1 className="vw-player-screen__title">{track?.title || 'Choose a record'}</h1>
          {(track?.artist || !fullscreen) && <p className="vw-player-screen__artist">{track?.artist || 'Select a track from your Library'}</p>}
        </header>}
        {!fullscreen && <div className="vw-player-controls" role="group" aria-label="Playback controls">
          <button
            className="vw-player-controls__secondary"
            type="button"
            onClick={onPrevious}
            disabled={!onPrevious}
            aria-label="Previous track"
            title="이전 곡"
          >
            <PlaybackIcon name="previous" />
          </button>
          {showPlayButton && (
            <button
              className="vw-player-controls__primary"
              type="button"
              onClick={onPlayPause}
              disabled={!hasTrack}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? '일시정지' : '재생'}
            >
              <PlaybackIcon name={isPlaying ? 'pause' : 'play'} />
            </button>
          )}
          <button
            className="vw-player-controls__secondary"
            type="button"
            onClick={onNext}
            disabled={!onNext}
            aria-label="Next track"
            title="다음 곡"
          >
            <PlaybackIcon name="next" />
          </button>
          {onVolumeChange && <VolumeControl volume={volume} onChange={onVolumeChange} />}
        </div>}
      </div>
      {!fullscreen && (onSeek || queueControl) && (
        <div className="vw-player-screen__transport">
          {onSeek && <PlaybackProgress key={track?.id} position={position} duration={duration} onSeek={onSeek} />}
          {queueControl}
        </div>
      )}
    </section>
  );
};
