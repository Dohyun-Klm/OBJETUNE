import React, { useState } from 'react';
import { VinylRecord } from './VinylRecord';
import { NowPlaying, PlaybackState, Track } from '../types';
import { PlaybackIcon, PlaybackProgress, VolumeControl } from './PlaybackControls';
import { Tonearm } from './Tonearm';

interface TurntableProps {
  nowPlaying: NowPlaying | null;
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
  return <img key={url} src={url} alt=""
    onError={() => setIndex(index + 1)}
    onLoad={event => {
      if (url === larger && url !== original && event.currentTarget.naturalWidth < 300) setIndex(index + 1);
    }} />;
}

export const Turntable: React.FC<TurntableProps> = ({
  nowPlaying,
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
  const isPlaying = playbackState === 'playing';
  const hasTrack = Boolean(nowPlaying?.track?.id && nowPlaying.track.title);
  const track = hasTrack ? nowPlaying?.track : undefined;
  const groovePosition = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const isTracking = hasTrack && isPlaying;
  // In the arm SVG, these angles put the stylus at the outer groove and the inner matte boundary.
  const tonearmAngle = isTracking ? 18 * groovePosition : -12;

  return (
    <section className={'vw-turntable-container ' + className} aria-label="Turntable">
      <div className="vw-player-screen__art">
        {videoSleeve}
        <div className="vw-player-screen__sleeve">
          {track?.id && <SleeveArtwork key={track.id + (track.coverArtUrl || track.thumbnail)} track={track} />}
        </div>
        <div className="vw-turntable" data-playback-state={playbackState}>
          <div className="vw-turntable__body">
            <VinylRecord isPlaying={isTracking} />
            <Tonearm angle={tonearmAngle} />
          </div>
        </div>
      </div>

      <div className="vw-player-screen__details">
        <header className="vw-player-screen__metadata" aria-live="polite">
          <p className="vw-player-screen__eyebrow">NOW SPINNING</p>
          <h1 className="vw-player-screen__title">{track?.title || 'Choose a record'}</h1>
          <p className="vw-player-screen__artist">{track?.artist || 'Select a track from your Library'}</p>
        </header>
        <div className="vw-player-screen__transport">
          {onSeek && <PlaybackProgress key={track?.id} position={position} duration={duration} onSeek={onSeek} />}
          <div className="vw-player-controls" role="group" aria-label="Playback controls">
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
          </div>
          {queueControl}
        </div>
      </div>
    </section>
  );
};
