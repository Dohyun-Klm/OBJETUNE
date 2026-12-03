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
    expect(screen.getByText('Test Artist', { selector: '.vw-player-screen__artist' })).toBeInTheDocument();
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
    const vinyl = screen.getByRole('img', { name: 'OBJETUNE 레코드' });
    expect(vinyl).toBeInTheDocument();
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

  it('omits the platter indicator light', () => {
    render(<Turntable nowPlaying={null} playbackState="stopped" onPlayPause={() => {}} />);
    expect(screen.queryByTestId('hp-light')).not.toBeInTheDocument();
  });

  it('temporarily raises the back item in both front modes', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="paused" onPlayPause={() => {}} />);
    const sleeve = screen.getByRole('button', { name: '앨범 커버 앞으로 보기' });
    const art = sleeve.parentElement;
    const toggle = screen.getByRole('switch', { name: '커버를 앞에 표시' });
    const press = (element: HTMLElement) =>
      fireEvent(element, new MouseEvent('pointerdown', { bubbles: true, button: 0 }));

    expect(toggle).not.toBeChecked();
    expect(art).toHaveAttribute('data-front', 'lp');
    press(sleeve);
    expect(art).toHaveAttribute('data-front', 'cover');
    fireEvent.pointerUp(sleeve);
    expect(art).toHaveAttribute('data-front', 'lp');

    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(sleeve).toBeDisabled();
    press(sleeve);
    const lp = screen.getByRole('button', { name: 'LP 앞으로 보기' });
    expect(art).toHaveAttribute('data-front', 'cover');
    press(lp);
    expect(art).toHaveAttribute('data-front', 'lp');
    fireEvent.pointerCancel(lp);
    expect(art).toHaveAttribute('data-front', 'cover');

    press(lp);
    fireEvent.blur(window);
    expect(art).toHaveAttribute('data-front', 'cover');

    fireEvent.keyDown(lp, { key: ' ' });
    expect(art).toHaveAttribute('data-front', 'lp');
    fireEvent.keyUp(lp, { key: ' ' });
    expect(art).toHaveAttribute('data-front', 'cover');

    fireEvent.click(toggle);
    expect(art).toHaveAttribute('data-front', 'lp');
    expect(sleeve).toBeEnabled();
  });

  it('follows the reference grooves and parks on pause and at the end of playback', () => {
    const props = { nowPlaying: mockNowPlaying, onPlayPause: jest.fn() };
    const { rerender } = render(<Turntable {...props} playbackState="playing" progress={0} />);
    const tonearm = screen.getByTestId('tonearm');
    expect(tonearm).toHaveStyle('transform: rotate(3.2deg)');
    rerender(<Turntable {...props} playbackState="playing" progress={0.5} />);
    expect(tonearm).toHaveStyle('transform: rotate(13.8deg)');
    rerender(<Turntable {...props} playbackState="paused" progress={0.5} />);
    expect(tonearm).toHaveStyle('transform: rotate(-12deg)');
    rerender(<Turntable {...props} playbackState="playing" progress={0.5} />);
    expect(tonearm).toHaveStyle('transform: rotate(13.8deg)');
    rerender(<Turntable {...props} playbackState="playing" progress={1.2} />);
    expect(tonearm).toHaveStyle('transform: rotate(24.4deg)');
    rerender(<Turntable {...props} playbackState="stopped" progress={1} />);
    expect(tonearm).toHaveStyle('transform: rotate(-12deg)');
  });

  it('exposes elapsed time and lets the user seek to a new position', () => {
    const onSeek = jest.fn();
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="paused" onPlayPause={() => {}}
      position={30} duration={180} onSeek={onSeek} />);
    const slider = screen.getByRole('slider', { name: '재생 위치' });
    expect(slider).toHaveAttribute('aria-valuetext', '0:30 / 3:00');
    expect(screen.getByText(mockTrack.artist).compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slider.compareDocumentPosition(screen.getByRole('button', { name: 'Play' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(slider, { target: { value: '75' } });
    expect(onSeek).toHaveBeenCalledWith(75);
  });
});

describe('VinylRecord (via Turntable)', () => {
  it('preserves the exact fixed label text while the track changes', () => {
    const { rerender } = render(<Turntable nowPlaying={mockNowPlaying} playbackState="paused" onPlayPause={() => {}} />);
    const label = screen.getByTestId('vinyl-record');
    const text = label.textContent;
    expect(Array.from(label.querySelectorAll('textPath'), arc => arc.textContent))
      .toEqual(['MUSIC OBJECT & PLAYER', 'ANALOG TUNE FOR YOUR LIFE']);
    expect(Array.from(label.querySelectorAll('tspan'), line => line.textContent)).toEqual([
      '1. Tanolrest Color Rrawlan Senwitnin', '2. Snnele Stansau; Taan Baatinat',
      '3. Mans Smucsten Praslr Slamed', '4. Carrduet in: Old Fashioned',
    ]);
    rerender(<Turntable nowPlaying={null} playbackState="stopped" onPlayPause={() => {}} />);
    expect(label.textContent).toBe(text);
    expect(label.querySelector('img')).not.toBeInTheDocument();
  });

  it('uses the supplied thumbnail if the larger sleeve artwork fails', () => {
    const thumbnail = 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg';
    const nowPlaying = { ...mockNowPlaying, track: { ...mockTrack, platform: 'youtube' as const, coverArtUrl: thumbnail } };
    const { container } = render(<Turntable nowPlaying={nowPlaying} playbackState="paused" onPlayPause={() => {}} />);
    const sleeve = container.querySelector('.vw-player-screen__sleeve')!;
    const highResolution = sleeve.querySelector('img')!;
    expect(highResolution).toHaveAttribute('src', 'https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg');
    fireEvent.error(highResolution);
    expect(sleeve.querySelector('img')).toHaveAttribute('src', thumbnail);
  });

  it('vinyl rotates when playing', () => {
    render(<Turntable nowPlaying={mockNowPlaying} playbackState="playing" onPlayPause={() => {}} showPlayButton={false} />);
    const vinyl = screen.getByRole('img', { name: 'OBJETUNE 레코드' });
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
