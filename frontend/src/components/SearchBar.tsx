import React, { useState } from 'react';
import './SearchBar.css';
import { MusicCardIcon } from './MusicCard';
import { PlatformFilter } from '../types';
import { parseSoundCloudUrl } from '../services/soundCloudLibrary';
import type { YouTubeSearchMode } from '../services/tauriApi';

const urlLike = /^(?:[a-z][a-z\d+.-]*:\/\/|(?:www\.)?soundcloud\.com\/)/i;

interface SearchBarProps {
  value: string;
  onSearch: (query: string) => void;
  platformFilter: PlatformFilter;
  onPlatformFilter: (platform: PlatformFilter) => void;
  placeholder?: string;
  className?: string;
  onYouTubeSearch?: (query: string) => void;
  youtubeMode: YouTubeSearchMode;
  onYouTubeModeChange: (mode: YouTubeSearchMode) => void;
  onSoundCloudUrlSubmit?: (url: string) => Promise<void>;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  value,
  onSearch,
  platformFilter,
  onPlatformFilter,
  placeholder = '검색...',
  className = '',
  onYouTubeSearch,
  youtubeMode,
  onYouTubeModeChange,
  onSoundCloudUrlSubmit,
}) => {
  const [soundcloudUrl, setSoundcloudUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Platform toggle handler
  const handlePlatformToggle = () => {
    const nextPlatform = platformFilter === 'youtube' ? 'soundcloud' : 'youtube';
    onPlatformFilter(nextPlatform);
    
    // Reset URL input when switching to SoundCloud
    if (nextPlatform === 'soundcloud') {
      setSoundcloudUrl('');
      setUrlError(null);
    }
  };

  const handleSoundCloudSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || !onSoundCloudUrlSubmit) return;
    const trimmedUrl = soundcloudUrl.trim();
    
    if (!trimmedUrl) {
      setUrlError('URL을 입력해주세요');
      return;
    }

    setSubmitting(true);
    setUrlError(null);

    try {
      await onSoundCloudUrlSubmit(parseSoundCloudUrl(trimmedUrl).url);
      setSoundcloudUrl('');
    } catch (err: any) {
      setUrlError(err.message || '트랙 조회에 실패했습니다');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`vw-search-bar ${className}`} role="search">
      {/* Platform toggle button - left side */}
      <button
        type="button"
        className="vw-toggle vw-search-bar__platform-switch"
        role="switch"
        aria-checked={platformFilter === 'soundcloud'}
        onClick={handlePlatformToggle}
        aria-label="SoundCloud 모드"
        title="YouTube / SoundCloud 전환"
      >
        <span aria-hidden="true"><span className="vw-search-bar__full-name">YouTube</span><span className="vw-search-bar__short-name">YT</span></span>
        <span className="vw-toggle__lever" aria-hidden="true" />
        <span aria-hidden="true"><span className="vw-search-bar__full-name">SoundCloud</span><span className="vw-search-bar__short-name">SC</span></span>
      </button>
      
      {/* Search input area - right side */}
      <div className="vw-search-bar__input-area">
        {platformFilter === 'soundcloud' ? (
          <>
            <form className="vw-search-bar__url-form" onSubmit={event => {
              if (urlLike.test(soundcloudUrl.trim())) void handleSoundCloudSubmit(event);
              else event.preventDefault();
            }}>
              <input
                type="text"
                className="vw-search-bar__input"
                value={soundcloudUrl}
                onChange={(e) => {
                  const next = e.target.value;
                  setSoundcloudUrl(next);
                  onSearch(urlLike.test(next.trim()) ? '' : next);
                  setUrlError(null);
                }}
                placeholder="SoundCloud 주소 또는 저장한 곡 검색"
                aria-label="SoundCloud track URL"
                disabled={submitting}
              />
              <button
                type="submit"
                className="vw-search-bar__submit"
                disabled={submitting || !urlLike.test(soundcloudUrl.trim()) || !onSoundCloudUrlSubmit}
                aria-label="Add SoundCloud track"
              >
                {submitting ? '등록 중…' : '등록'}
              </button>
            </form>
            {urlError && (
              <div className="vw-search-bar__error" role="alert">
                {urlError}
              </div>
            )}
          </>
        ) : (
          <form className="vw-search-bar__youtube-form" onSubmit={(event) => {
            event.preventDefault();
            if (value.trim()) onYouTubeSearch?.(value.trim());
          }}>
            <select className="vw-search-bar__filter" aria-label="YouTube 검색 범위" value={youtubeMode}
              onChange={(event) => onYouTubeModeChange(event.target.value === 'all' ? 'all' : 'music')}>
              <option value="music">음원 우선</option>
              <option value="all">관련도순</option>
            </select>
            <input
              type="search"
              className="vw-search-bar__input"
              value={value}
              onChange={(e) => onSearch(e.target.value)}
              placeholder={placeholder}
              aria-label="Search music"
            />
            <button type="submit" className="vw-search-bar__submit vw-search-bar__youtube-submit"
              disabled={!value.trim()} aria-label="검색" title="검색">
              <span className="vw-search-bar__full-name">검색</span>
              <span className="vw-search-bar__short-name"><MusicCardIcon name="search" size={16} /></span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
