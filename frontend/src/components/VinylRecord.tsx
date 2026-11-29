import React, { useState, useEffect, useRef, useId } from 'react';
import { Track } from '../types';

interface VinylRecordProps {
  track: Track | null;
  isPlaying: boolean;
  className?: string;
}

function labelText(value: string) {
  const characters = Array.from(value);
  const text = characters.length > 26 ? characters.slice(0, 25).join('') + '…' : value;
  const width = Array.from(text).reduce((sum, char) => sum + (char.charCodeAt(0) > 255 ? 9 : 6), 0);
  return { text, length: width > 98 ? 98 : undefined };
}

export const VinylRecord: React.FC<VinylRecordProps> = ({
  track,
  isPlaying,
  className = '',
}) => {
  const [rotation, setRotation] = useState(0);
  const rotationRef = useRef(0);
  const labelId = useId();
  const animationRef = useRef<number | null>(null);

  // 회전 애니메이션 처리 (reduced-motion 준수)
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }

    if (isPlaying && !prefersReducedMotion) {
      const startTime = performance.now();
      const startingRotation = rotationRef.current;
      const rpm = 33.3; // 레코드 회전 속도 (레코드 표준 33⅓ RPM)
      
      const animate = (currentTime: number) => {
        const elapsed = (currentTime - startTime) / 1000; // 초
        const degrees = (startingRotation + elapsed * rpm * 6) % 360; // RPM을 도/분으로 변환
        rotationRef.current = degrees;
        setRotation(degrees);
        animationRef.current = requestAnimationFrame(animate);
      };
      
      animationRef.current = requestAnimationFrame(animate);
    } else {
      // 일시정지/정지 시 회전 유지 (다음 재생 시 시작)
      setRotation(rotationRef.current);
    }

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isPlaying]);

  const title = labelText(track?.title || 'OBJETUNE');
  const artist = labelText(track?.artist || '');

  return (
    <div 
      className={`vw-vinyl ${className}`}
      style={{ 
        transform: `rotate(${rotation}deg)`
      }}
      role="img"
      aria-label={track ? `${track.title} by ${track.artist}` : 'Turntable'}
      data-playing={isPlaying ? 'true' : 'false'}
      data-testid="vinyl-record"
    >
      <div className="vw-vinyl__label">
        <svg className="vw-vinyl__lettering" viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <path id={labelId + '-title'} d="M 12 50 A 38 38 0 0 1 88 50" />
            <path id={labelId + '-artist'} d="M 17 50 A 33 33 0 0 0 83 50" />
          </defs>
          <text className="vw-vinyl__label-title" textLength={title.length} lengthAdjust="spacingAndGlyphs" textAnchor="middle">
            <textPath href={'#' + labelId + '-title'} startOffset="50%">{title.text}</textPath>
          </text>
          <text className="vw-vinyl__label-artist" textLength={artist.length} lengthAdjust="spacingAndGlyphs" textAnchor="middle">
            <textPath href={'#' + labelId + '-artist'} startOffset="50%">{artist.text}</textPath>
          </text>
        </svg>
      </div>
    </div>
  );
};
