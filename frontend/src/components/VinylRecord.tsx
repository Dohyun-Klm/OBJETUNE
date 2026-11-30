import React, { useState, useEffect, useRef, useId } from 'react';

interface VinylRecordProps {
  isPlaying: boolean;
  className?: string;
}

export const VinylRecord: React.FC<VinylRecordProps> = ({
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

  return (
    <div 
      className={`vw-vinyl ${className}`}
      style={{ 
        transform: `rotate(${rotation}deg)`
      }}
      role="img"
      aria-label="OBJETUNE 레코드"
      data-playing={isPlaying ? 'true' : 'false'}
      data-testid="vinyl-record"
    >
      <div className="vw-vinyl__label">
        <svg className="vw-vinyl__lettering" viewBox="0 0 350 350" aria-hidden="true">
          <defs>
            <path id={labelId + '-top'} d="M 38 175 A 137 137 0 0 1 312 175" />
            <path id={labelId + '-bottom'} d="M 28 175 A 147 147 0 0 0 322 175" />
          </defs>
          <circle cx="175" cy="175" r="169" fill="none" stroke="#a88c63" strokeWidth="7" />
          <circle cx="175" cy="175" r="161" fill="none" stroke="#675333" strokeWidth="3" />
          <path d="M 42 119 A 144 144 0 0 0 37 220 M 308 119 A 144 144 0 0 1 313 220"
            fill="none" stroke="currentColor" strokeWidth="1" />
          <text className="vw-vinyl__label-arc" textAnchor="middle">
            <textPath href={'#' + labelId + '-top'} startOffset="50%">MUSIC OBJECT &amp; PLAYER</textPath>
          </text>
          <text className="vw-vinyl__label-title" x="175" y="132" textAnchor="middle">OBJETUNE</text>
          <text className="vw-vinyl__label-info" x="81" y="180" textAnchor="middle">33 1/3 RPM</text>
          <text className="vw-vinyl__label-info" x="269" y="180" textAnchor="middle">STEREO</text>
          <circle cx="175" cy="175" r="44" fill="none" stroke="#a38d68" strokeWidth="1" />
          <circle cx="175" cy="175" r="13" fill="#c8c6bd" stroke="#635744" strokeWidth="1" />
          <text className="vw-vinyl__label-list" x="175" y="234" textAnchor="middle">
            <tspan x="175">1. Tanolrest Color Rrawlan Senwitnin</tspan>
            <tspan x="175" dy="12">2. Snnele Stansau; Taan Baatinat</tspan>
            <tspan x="175" dy="12">3. Mans Smucsten Praslr Slamed</tspan>
            <tspan x="175" dy="12">4. Carrduet in: Old Fashioned</tspan>
          </text>
          <text className="vw-vinyl__label-arc" textAnchor="middle">
            <textPath href={'#' + labelId + '-bottom'} startOffset="50%">ANALOG TUNE FOR YOUR LIFE</textPath>
          </text>
        </svg>
      </div>
    </div>
  );
};
