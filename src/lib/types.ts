export interface UserData {
  PlaybackPositionTicks: number;
  PlayedPercentage?: number;
  UnplayedItemCount?: number;
  IsFavorite: boolean;
  Played: boolean;
}

export interface MediaStream {
  Type: 'Video' | 'Audio' | 'Subtitle' | string;
  Index: number;
  Codec?: string;
  Language?: string;
  DisplayTitle?: string;
  Title?: string;
  IsDefault?: boolean;
  IsForced?: boolean;
  IsTextSubtitleStream?: boolean;
  IsExternal?: boolean;
  DeliveryMethod?: 'Encode' | 'Embed' | 'External' | 'Hls' | 'Drop';
  DeliveryUrl?: string;
  Height?: number;
  VideoRangeType?: string;
}

export interface MediaSource {
  Id: string;
  Name?: string;
  Container?: string;
  Bitrate?: number;
  RunTimeTicks?: number;
  SupportsDirectPlay: boolean;
  SupportsDirectStream: boolean;
  SupportsTranscoding: boolean;
  TranscodingUrl?: string | null;
  DefaultAudioStreamIndex?: number | null;
  DefaultSubtitleStreamIndex?: number | null;
  MediaStreams: MediaStream[];
}

export interface Person {
  Id: string;
  Name: string;
  Role?: string;
  Type: string;
  PrimaryImageTag?: string;
}

export interface Item {
  Id: string;
  Name: string;
  Type: 'Movie' | 'Series' | 'Season' | 'Episode' | 'BoxSet' | 'Video' | 'MusicVideo' | 'Folder' | string;
  IsFolder?: boolean;
  CollectionType?: string;
  Overview?: string;
  ProductionYear?: number;
  OfficialRating?: string;
  CommunityRating?: number;
  RunTimeTicks?: number;
  Genres?: string[];
  People?: Person[];
  IndexNumber?: number;
  ParentIndexNumber?: number;
  SeriesId?: string;
  SeriesName?: string;
  SeriesPrimaryImageTag?: string;
  SeasonId?: string;
  ChildCount?: number;
  UserData?: UserData;
  ImageTags?: Record<string, string>;
  BackdropImageTags?: string[];
  ParentBackdropItemId?: string;
  ParentBackdropImageTags?: string[];
  ImageBlurHashes?: Record<string, Record<string, string>>;
  MediaSources?: MediaSource[];
}

export interface ItemList {
  Items: Item[];
  TotalRecordCount: number;
}

export interface Session {
  serverUrl: string;
  serverName: string;
  userId: string;
  userName: string;
  token: string;
}
