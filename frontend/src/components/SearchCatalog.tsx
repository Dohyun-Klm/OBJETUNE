import React from 'react';
import { MusicCardIcon } from './MusicCard';
import type { YouTubeCatalogItem } from '../services/tauriApi';
import type { SoundCloudCollection } from '../services/soundCloudLibrary';

type CatalogItem = YouTubeCatalogItem | SoundCloudCollection;

export function SearchCatalog({ items, busyAlbum, onAlbum, onArtist, onAddToPlaylist }: {
  items: CatalogItem[];
  busyAlbum: string | null;
  onAlbum: (item: CatalogItem, play: boolean) => void;
  onArtist: (item: CatalogItem) => void;
  onAddToPlaylist: (item: CatalogItem, trigger: HTMLButtonElement) => void;
}) {
  return (
    <>
      {(['artist', 'album'] as const).map(kind => {
        const results = items.filter(item => item.kind === kind);
        if (!results.length) return null;
        return (
          <section className="vw-catalog" aria-labelledby={'catalog-' + kind} key={kind}>
            <h2 id={'catalog-' + kind}>{kind === 'artist' ? '아티스트' : results.some(item => 'tracks' in item) ? '앨범·플레이리스트' : '앨범'}</h2>
            <ul>
              {results.map(item => (
                <li className={'vw-catalog__item vw-catalog__item--' + kind} key={item.id}>
                  <div className="vw-catalog__art">
                    {item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"
                      onError={event => { event.currentTarget.hidden = true; }} />}
                  </div>
                  <h3 title={item.title}>{item.title}</h3>
                  {kind === 'album'
                    ? <div className="vw-catalog__actions" aria-busy={busyAlbum === item.id}>
                        <button type="button" className="vw-card-action vw-card-action--play" disabled={busyAlbum !== null}
                          onClick={() => onAlbum(item, true)} aria-label={item.title + ' 앨범 재생'} title="앨범 재생">
                          <MusicCardIcon name="play" size={16} />
                        </button>
                        <button type="button" className="vw-card-action" disabled={busyAlbum !== null}
                          onClick={() => onAlbum(item, false)} aria-label={item.title + ' 앨범 큐에 추가'} title="앨범 큐에 추가">
                          <MusicCardIcon name="add" />
                        </button>
                        <button type="button" className="vw-card-action" title="플레이리스트에 추가"
                          aria-label={item.title + ' 앨범을 플레이리스트에 추가'} onClick={event => onAddToPlaylist(item, event.currentTarget)}>
                          <MusicCardIcon name="playlistAdd" size={17} />
                        </button>
                      </div>
                    : <button type="button" className="vw-card-action" onClick={() => onArtist(item)}
                        aria-label={item.title + ' 검색'} title="아티스트 검색">
                        <MusicCardIcon name="search" size={16} />
                      </button>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
