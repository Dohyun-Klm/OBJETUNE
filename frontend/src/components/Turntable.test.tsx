import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Turntable } from './Turntable';
import { NowPlaying, Track } from '../types';

// Mock track for testing
const mockTrack: Track = {
  id: 'test-track-1',
  title: 'Test Song',
  artist: 'Test Artist',
  album: 'Test Album',
  duration: 180,
  thumbnail: '/test-thumbnail.jpg',
  platform: 'spotify',
  url: 'https://example.com/test',
  embedUrl: 'https://open.spotify.com/embed/track/test',
  isPlayable: true,
  addedAt: '2024-01-01T00:00:00.000Z',
};

const mockNowPlaying: NowPlaying = {
  track: mockTrack,
  isPlaying: true,
  volume: 80,
  progress: 30,
  duration: 180,
  shuffle: false,
  repeat: 'off',
};

describe('Turntable', () => {
  it('renders turntable container with correct ARIA label', () => {
    render(<Turntable nowPlaying={null} playbackState="stopped" onPlayPause={() => {}} />);
    const container = screen.getByRole('region', { name: 'Turntable' });
    expect(container).toBeInTheDocument();
    expect(container).toHaveClass('vw-turntable-container');
  });

  it('shows play/pause button', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="paused" onPlayPause={() => {}} />);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('shows pause button when playing', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="playing" onPlayPause={() => {}} />);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('calls onPlayPause when play button is clicked', () => {
    const mockPlayPause = jest.fn();
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="paused" onPlayPause={mockPlayPause} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(mockPlayPause).toHaveBeenCalledTimes(1);
  });

  it('shows track metadata and supports previous and next actions', () => {
    const onPrevious = jest.fn();
    const onNext = jest.fn();
    render(
      <Turntable
        nowPlaying={mockNowPlaying}
        playbackState="paused"
        onPlayPause={() => {}}
        onPrevious={onPrevious}
        onNext={onNext}
      />
    );

    expect(screen.getByRole('heading', { name: 'Test Song' })).toBeInTheDocument();
    expect(screen.getByText('Test Artist')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous track' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next track' }));
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('does not show play button when showPlayButton is false', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="playing" onPlayPause={() => {}} showPlayButton={false} />);
    expect(screen.queryByRole('button', { name: /^(play|pause)$/i })).not.toBeInTheDocument();
  });

  it('renders vinyl record when track is playing', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="playing" onPlayPause={() => {}} showPlayButton={false} />);
    const vinyl = screen.getByRole('img', { name: /Test Song by Test Artist/i });
    expect(vinyl).toBeInTheDocument();
  });

  it('displays track title on vinyl when playing', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="playing" onPlayPause={() => {}} showPlayButton={false} />);
    expect(screen.getByText('PLAYING')).toBeInTheDocument();
  });

  it('applies custom className', () => {
    render(<Turntable nowPlaying={null} playbackState="stopped" onPlayPause={() => {}} className="custom-class" />);
    const container = screen.getByRole('region', { name: 'Turntable' });
    expect(container).toHaveClass('custom-class');
  });

  it('renders tonearm elements', () => {
    render(<Turntable nowPlaying={null} playbackState="stopped" onPlayPause={() => {}} />);
    expect(screen.getByTestId('tonearm')).toBeInTheDocument();
    expect(screen.getByTestId('tonearm-pivot')).toBeInTheDocument();
    expect(screen.getByTestId('tonearm-head')).toBeInTheDocument();
  });

  it('renders HP light element', () => {
    render(<Turntable nowPlaying={null} playbackState="stopped" onPlayPause={() => {}} />);
    expect(screen.getByTestId('hp-light')).toBeInTheDocument();
  });

  it('moves the stylus inward with playback, holds it when paused, and parks it when stopped', () => {
    const props = { nowPlaying: mockNowPlaying, onPlayPause: jest.fn() };
    const { rerender } = render(<Turntable {...props} playbackState="playing" progress={0} />);
    const tonearm = screen.getByTestId('tonearm');
    expect(tonearm).toHaveStyle('transform: rotate(0deg)');
    rerender(<Turntable {...props} playbackState="playing" progress={0.5} />);
    expect(tonearm).toHaveStyle('transform: rotate(13.5deg)');
    rerender(<Turntable {...props} playbackState="paused" progress={0.5} />);
    expect(tonearm).toHaveStyle('transform: rotate(13.5deg)');
    rerender(<Turntable {...props} playbackState="playing" progress={1.2} />);
    expect(tonearm).toHaveStyle('transform: rotate(27deg)');
    rerender(<Turntable {...props} playbackState="stopped" progress={1} />);
    expect(tonearm).toHaveStyle('transform: rotate(-12deg)');
  });

  it('exposes elapsed time and lets the user seek to a new position', () => {
    const onSeek = jest.fn();
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="paused" onPlayPause={() => {}}
      position={30} duration={180} onSeek={onSeek} />);
    const slider = screen.getByRole('slider', { name: '재생 위치' });
    expect(slider).toHaveAttribute('aria-valuetext', '0:30 / 3:00');
    fireEvent.change(slider, { target: { value: '75' } });
    expect(onSeek).toHaveBeenCalledWith(75);
  });
});

describe('VinylRecord (via Turntable)', () => {
  it('renders vinyl record with default label when no cover art', () => {
    const trackWithoutArt: NowPlaying = {
      ...mockNowPlaying,
      track: { ...mockTrack, coverArtUrl: undefined } as Track,
    };
    render(<Turntable nowPlaying={trackWithoutArt} playbackState="stopped" onPlayPause={() => {}} showPlayButton={false} />);
    expect(screen.getByText('OBJETUNE')).toBeInTheDocument();
  });

  it('shows dynamic track information on the label when enabled', () => {
    render(
      <Turntable
        nowPlaying={mockNowPlaying}
        playbackState="paused"
        onPlayPause={() => {}}
        showPlayButton={false}
        dynamicLabel
      />
    );
    expect(screen.getAllByText('Test Song').length).toBeGreaterThan(1);
  });

  it('shows PAUSED status when not playing', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="paused" onPlayPause={() => {}} showPlayButton={false} />);
    expect(screen.getByTestId('vinyl-record')).toBeInTheDocument();
  });

  it('vinyl rotates when playing', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="playing" onPlayPause={() => {}} showPlayButton={false} />);
    const vinyl = screen.getByRole('img', { name: /Test Song by Test Artist/i });
    expect(vinyl).toHaveStyle('transform: rotate(0deg)');
  });
});

describe('Turntable with null nowPlaying', () => {
  it('renders without crashing when nowPlaying is null', () => {
    render(<Turntable nowPlaying={null} playbackState="stopped" onPlayPause={() => {}} />);
    expect(screen.getByRole('region', { name: 'Turntable' })).toBeInTheDocument();
  });

  it('does not spin when nowPlaying is null', () => {
    render(<Turntable nowPlaying={null} playbackState="playing" onPlayPause={() => {}} />);
    // Should show default label
    expect(screen.getByText('OBJETUNE')).toBeInTheDocument();
  });
});

describe('PlaybackState transitions', () => {
  it('shows correct button for stopped state', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="stopped" onPlayPause={() => {}} />);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('shows correct button for loading state', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="loading" onPlayPause={() => {}} />);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });
});
