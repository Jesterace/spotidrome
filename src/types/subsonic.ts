// Subsonic / Navidrome API response types (subset used by this app)

export interface SubsonicError {
  code: number;
  message: string;
}

export interface SubsonicResponseEnvelope<T = Record<string, never>> {
  "subsonic-response": {
    status: "ok" | "failed";
    version: string;
    type?: string;
    serverVersion?: string;
    error?: SubsonicError;
  } & T;
}

export interface SubsonicArtistIndexEntry {
  id: string;
  name: string;
  albumCount?: number;
  coverArt?: string;
}

export interface SubsonicArtistIndex {
  name: string;
  artist: SubsonicArtistIndexEntry[];
}

export interface SubsonicArtists {
  ignoredArticles: string;
  index: SubsonicArtistIndex[];
}

export interface SubsonicAlbum {
  id: string;
  name: string;
  title?: string;
  artist: string;
  artistId?: string;
  coverArt?: string;
  songCount: number;
  duration: number;
  created: string;
  year?: number;
  genre?: string;
  starred?: string;
  playCount?: number;
}

/** getArtistInfo2: biography and similar artists (Navidrome gets these from Last.fm). */
export interface SubsonicArtistInfo2 {
  biography?: string;
  musicBrainzId?: string;
  lastFmUrl?: string;
  smallImageUrl?: string;
  mediumImageUrl?: string;
  largeImageUrl?: string;
  similarArtist?: SubsonicArtistIndexEntry[];
}

export interface SubsonicArtistDetail extends SubsonicArtistIndexEntry {
  album?: SubsonicAlbum[];
  biography?: string;
}

export interface SubsonicSong {
  id: string;
  parent?: string;
  title: string;
  album?: string;
  albumId?: string;
  artist?: string;
  artistId?: string;
  track?: number;
  year?: number;
  genre?: string;
  coverArt?: string;
  size?: number;
  contentType?: string;
  suffix?: string;
  duration?: number;
  bitRate?: number;
  path?: string;
  playCount?: number;
  discNumber?: number;
  created?: string;
  starred?: string;
  albumArtist?: string;
  type?: string;
}

export interface SubsonicAlbumWithSongs extends SubsonicAlbum {
  song: SubsonicSong[];
}

export interface SubsonicAlbumList2 {
  album: SubsonicAlbum[];
}

export interface SubsonicSearchResult3 {
  artist?: SubsonicArtistIndexEntry[];
  album?: SubsonicAlbum[];
  song?: SubsonicSong[];
}

export interface SubsonicPlaylist {
  id: string;
  name: string;
  comment?: string;
  owner?: string;
  public?: boolean;
  songCount: number;
  duration: number;
  created: string;
  changed?: string;
  coverArt?: string;
}

export interface SubsonicPlaylistWithSongs extends SubsonicPlaylist {
  entry?: SubsonicSong[];
}

export interface SubsonicStarred2 {
  artist?: SubsonicArtistIndexEntry[];
  album?: SubsonicAlbum[];
  song?: SubsonicSong[];
}

export interface SubsonicLyricsLine {
  start?: number;
  value: string;
}

export interface SubsonicStructuredLyrics {
  displayArtist?: string;
  displayTitle?: string;
  lang?: string;
  offset?: number;
  synced?: boolean;
  line: SubsonicLyricsLine[];
}

export type AlbumListType =
  | "random"
  | "newest"
  | "highest"
  | "frequent"
  | "recent"
  | "alphabeticalByName"
  | "alphabeticalByArtist"
  | "starred";
