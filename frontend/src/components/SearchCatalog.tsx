import React from 'react';
import { MusicCardIcon } from './MusicCard';
import type { YouTubeCatalogItem } from '../services/tauriApi';
import type { SoundCloudCollection } from '../services/soundCloudLibrary';

type CatalogItem = YouTubeCatalogItem | SoundCloudCollection;
export type CatalogCollection = Exclude<CatalogItem, { kind: 'artist' }>;

export function SearchCatalog({ items, busyAlbum, onOpen, onAlbum, onArtist, onAddToPlaylist, onRemoveRegistration }: {
  items: CatalogItem[];
  busyAlbum: string | null;
  onOpen: (item: CatalogCollection, trigger: HTMLButtonElement) => void;
  onAlbum: (item: CatalogCollection, play: boolean) => void;
  onArtist: (item: YouTubeCatalogItem) => void;
  onAddToPlaylist: (item: CatalogCollection, trigger: HTMLButtonElement) => void;
  onRemoveRegistration?: (item: SoundCloudCollection) => void;
}) {
  const sections = [
    { id: 'artist', label: '아티스트', results: items.filter(item => item.kind === 'artist') },
    { id: 'album', label: items.some(item => item.kind === 'playlist' || 'tracks' in item) ? '앨범·플레이리스트' : '앨범',
      results: [...items.filter(item => item.kind === 'album'), ...items.filter(item => item.kind === 'playlist')] },
  ];
  return (
    <>
      {sections.filter(section => section.results.length > 0).map(({ id, label, results }) => (
        <section className="vw-catalog" aria-labelledby={'catalog-' + id} key={id}>
          <h2 id={'catalog-' + id}>{label}</h2>
          <ul>
            {results.map(item => {
              const art = <span className="vw-catalog__art">
                {item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"
                  onError={event => { event.currentTarget.hidden = true; }} />}
              </span>;
              return (
                <li className={'vw-catalog__item vw-catalog__item--' + id} key={item.id}>
                  {item.kind === 'artist' ? (
                    <>
                      {art}
                      <h3 title={item.title}>{item.title}</h3>
                      <button type="button" className="vw-card-action" onClick={() => onArtist(item)}
                        aria-label={item.title + ' 검색'} title="아티스트 검색">
                        <MusicCardIcon name="search" size={16} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button id={'collection-' + item.id} type="button" className="vw-catalog__open"
                        title="수록곡 보기" aria-label={item.title + ' 수록곡 보기'} onClick={event => onOpen(item, event.currentTarget)}>
                        {art}
                        <span className="vw-catalog__title">{item.title}</span>
                      </button>
                      <div className="vw-catalog__actions" aria-busy={busyAlbum === item.id}>
                        <button type="button" className="vw-card-action vw-card-action--play" disabled={busyAlbum !== null}
                          onClick={() => onAlbum(item, true)}
                          aria-label={item.title + (item.kind === 'playlist' ? ' 플레이리스트 재생' : ' 앨범 재생')} title="목록 재생">
                          <MusicCardIcon name="play" size={16} />
                        </button>
                        <button type="button" className="vw-card-action" disabled={busyAlbum !== null}
                          onClick={() => onAlbum(item, false)}
                          aria-label={item.title + (item.kind === 'playlist' ? ' 플레이리스트 큐에 추가' : ' 앨범 큐에 추가')} title="대기열에 추가">
                          <MusicCardIcon name="add" />
                        </button>
                        <button type="button" className="vw-card-action" title="플레이리스트에 추가"
                          aria-label={item.title + (item.kind === 'playlist' ? ' 목록을 플레이리스트에 추가' : ' 앨범을 플레이리스트에 추가')}
                          onClick={event => onAddToPlaylist(item, event.currentTarget)}>
                          <MusicCardIcon name="playlistAdd" size={17} />
                        </button>
                        {onRemoveRegistration && 'tracks' in item && (
                          <button type="button" className="vw-card-action" title="SoundCloud 목록에서 제거"
                            aria-label={item.title + ' SoundCloud 목록에서 제거'} onClick={() => onRemoveRegistration(item)}>×</button>
                        )}
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
