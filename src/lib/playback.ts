import { deviceCodecs } from 'device-codecs';

import { APP_VERSION, TICKS, authHeader, type Api } from './api';
import { QUALITIES } from './quality';
import { deviceId } from './storage';
import type { Item, MediaSource, MediaStream } from './types';

export interface PlaybackOptions {
  audioIndex?: number;
  /** -1 turns subtitles off. */
  subtitleIndex?: number;
  /** Bits per second. Undefined plays the original quality. */
  maxBitrate?: number;
  /** Set after a failed attempt: re-encode instead of sending the file as it is. */
  forceTranscode?: boolean;
}

export interface Playback {
  itemId: string;
  url: string;
  headers: Record<string, string>;
  method: 'DirectPlay' | 'DirectStream' | 'Transcode';
  playSessionId: string;
  source: MediaSource;
  audioIndex?: number;
  subtitleIndex: number;
}

const UNLIMITED = 200_000_000;

/** Tells the server what this iPhone plays by itself, so it only converts what it must. */
function deviceProfile(maxBitrate: number) {
  const videoCodecs = ['h264', deviceCodecs.hevc && 'hevc', deviceCodecs.av1 && 'av1'].filter(Boolean).join(',');
  const hlsCodecs = deviceCodecs.hevc ? 'hevc,h264' : 'h264';
  const ranges = deviceCodecs.hdr
    ? 'SDR|HDR10|HDR10Plus|HLG|DOVI|DOVIWithHDR10|DOVIWithHDR10Plus|DOVIWithHLG|DOVIWithSDR|DOVIWithEL|DOVIWithELHDR10Plus'
    : 'SDR|DOVIWithSDR';
  const condition = (Condition: string, Property: string, Value: string) => ({
    Condition,
    Property,
    Value,
    IsRequired: false,
  });
  const maxWidth = QUALITIES.find((quality) => quality.bitrate === maxBitrate)?.width;
  return {
    Name: 'Matinee',
    MaxStreamingBitrate: maxBitrate,
    MaxStaticBitrate: maxBitrate,
    DirectPlayProfiles: [
      {
        Type: 'Video',
        Container: 'mp4,m4v,mov',
        VideoCodec: videoCodecs,
        AudioCodec: 'aac,ac3,eac3,alac,mp3,flac',
      },
    ],
    TranscodingProfiles: [
      {
        Type: 'Video',
        Context: 'Streaming',
        Protocol: 'hls',
        Container: 'mp4',
        VideoCodec: hlsCodecs,
        AudioCodec: 'aac,ac3,eac3,alac,flac',
        MaxAudioChannels: '6',
        MinSegments: 2,
        BreakOnNonKeyFrames: true,
      },
    ],
    ContainerProfiles: [],
    CodecProfiles: [
      // A bitrate alone leaves the picture at its full size, so a chosen quality also limits the width.
      ...(maxWidth ? [{ Type: 'Video', Conditions: [condition('LessThanEqual', 'Width', String(maxWidth))] }] : []),
      {
        Type: 'Video',
        Codec: 'h264',
        Conditions: [
          condition('NotEquals', 'IsAnamorphic', 'true'),
          condition('EqualsAny', 'VideoProfile', 'high|main|baseline|constrained baseline|constrained high'),
          condition('EqualsAny', 'VideoRangeType', 'SDR'),
          condition('LessThanEqual', 'VideoLevel', '52'),
          condition('NotEquals', 'IsInterlaced', 'true'),
        ],
      },
      {
        Type: 'Video',
        Codec: 'hevc',
        Conditions: [
          condition('NotEquals', 'IsAnamorphic', 'true'),
          condition('EqualsAny', 'VideoProfile', 'main|main 10'),
          condition('EqualsAny', 'VideoRangeType', ranges),
          condition('LessThanEqual', 'VideoLevel', '183'),
          condition('NotEquals', 'IsInterlaced', 'true'),
        ],
      },
      // AVPlayer refuses HEVC in MP4 files that carry the hev1 tag.
      {
        Type: 'Video',
        Codec: 'hevc',
        Container: 'mp4,m4v,mov',
        Conditions: [condition('EqualsAny', 'VideoCodecTag', 'hvc1|dvh1')],
      },
    ],
    // Text subtitles come as separate files, see externalSubtitles. The server's own subtitle playlists are
    // not used: they run 10 seconds late with the MP4 segments that HEVC needs.
    // Picture formats (PGS, VobSub) are burned in by the server.
    SubtitleProfiles: [
      { Format: 'vtt', Method: 'External' },
      { Format: 'mov_text', Method: 'Embed' },
    ],
  };
}

const PROBLEMS: Record<string, string> = {
  NotAllowed: 'Your account isn’t allowed to play this. Ask the server’s owner for access.',
  NoCompatibleStream: 'The server can’t convert this file for iPhone. Check that transcoding is allowed for your account.',
  RateLimitExceeded: 'The server has reached its limit of simultaneous streams. Stop one and try again.',
};

export async function negotiate(api: Api, itemId: string, options: PlaybackOptions = {}): Promise<Playback> {
  const { audioIndex, subtitleIndex, maxBitrate = UNLIMITED, forceTranscode } = options;
  const { userId, token } = api.session;

  const ask = (directPlay: boolean) =>
    api.call<{ MediaSources: MediaSource[]; PlaySessionId: string; ErrorCode?: string }>(
      `/Items/${itemId}/PlaybackInfo`,
      {
        method: 'POST',
        query: { userId },
        timeout: 30_000,
        body: {
          UserId: userId,
          DeviceProfile: deviceProfile(maxBitrate),
          MaxStreamingBitrate: maxBitrate,
          AudioStreamIndex: audioIndex,
          SubtitleStreamIndex: subtitleIndex,
          EnableDirectPlay: directPlay,
          EnableDirectStream: directPlay,
          EnableTranscoding: true,
          AllowVideoStreamCopy: !forceTranscode,
          AllowAudioStreamCopy: !forceTranscode,
          AutoOpenLiveStream: true,
        },
      },
    );

  let info = await ask(!forceTranscode);
  const first = info.MediaSources?.[0];
  if (first?.SupportsDirectPlay) {
    // A file played as it is starts with its first audio track and shows only the subtitles inside it.
    // For anything else the server repackages it, which leaves picture and sound untouched.
    const firstAudio = first.MediaStreams.find((stream) => stream.Type === 'Audio');
    const wanted = audioIndex ?? first.DefaultAudioStreamIndex;
    const wantsOtherAudio = !!firstAudio && wanted != null && wanted !== firstAudio.Index;
    const hasOuterSubtitles = first.MediaStreams.some(
      (stream) => stream.IsTextSubtitleStream && (stream.IsExternal || stream.Codec !== 'mov_text'),
    );
    if (wantsOtherAudio || hasOuterSubtitles) info = await ask(false);
  }

  const source = info.MediaSources?.[0];
  if (info.ErrorCode || !source) {
    throw new Error(PROBLEMS[info.ErrorCode ?? ''] ?? 'The server has no playable file for this title.');
  }

  let url: string;
  let method: Playback['method'];
  if (source.SupportsDirectPlay && !forceTranscode) {
    const container = source.Container?.split(',').includes('mp4') ? 'mp4' : (source.Container?.split(',')[0] ?? 'mp4');
    url = `${api.session.serverUrl}/Videos/${itemId}/stream.${container}?static=true&mediaSourceId=${source.Id}&deviceId=${deviceId()}&playSessionId=${info.PlaySessionId}&ApiKey=${token}`;
    method = 'DirectPlay';
  } else if (source.TranscodingUrl) {
    url = api.absolute(source.TranscodingUrl);
    // Only the wrapper changes when the file was refused for its container, or by us above.
    const reasons = decodeURIComponent(/TranscodeReasons=([^&]*)/.exec(source.TranscodingUrl)?.[1] ?? '').split(',');
    const repackaged = reasons.every((reason) => reason === 'ContainerNotSupported' || reason === 'DirectPlayError');
    method = !forceTranscode && repackaged ? 'DirectStream' : 'Transcode';
  } else {
    throw new Error(PROBLEMS.NoCompatibleStream);
  }

  return {
    itemId,
    url,
    headers: { Authorization: authHeader(token), 'User-Agent': `Matinee/${APP_VERSION}` },
    method,
    playSessionId: info.PlaySessionId,
    source,
    audioIndex: audioIndex ?? source.DefaultAudioStreamIndex ?? undefined,
    subtitleIndex: subtitleIndex ?? source.DefaultSubtitleStreamIndex ?? -1,
  };
}

/** Formats made of pictures (PGS, VobSub) can only be shown by drawing them into the video. */
export const isPicture = (stream: MediaStream) => stream.Type === 'Subtitle' && !stream.IsTextSubtitleStream;

/** The subtitles Apple's player lists, in the server's order. */
export const textSubtitles = (playback: Playback) =>
  playback.source.MediaStreams.filter((stream) => stream.Type === 'Subtitle' && stream.IsTextSubtitleStream);

/** Text subtitles as files, which the player adds to the stream so they appear in Apple's menu. */
export function externalSubtitles(api: Api, playback: Playback) {
  if (playback.method === 'DirectPlay') return undefined;
  const { itemId, source } = playback;
  return textSubtitles(playback).map((stream) => ({
    uri: `${api.session.serverUrl}/Videos/${itemId}/${source.Id}/Subtitles/${stream.Index}/0/Stream.vtt?ApiKey=${api.session.token}`,
    label: subtitleLabel(stream),
    type: 'vtt' as const,
    language: stream.Language ?? 'und',
  }));
}

/** Quotes would end the name early in the playlist. */
export const subtitleLabel = (stream: MediaStream) =>
  (stream.DisplayTitle ?? stream.Language ?? `Track ${stream.Index}`).replaceAll('"', '’');

export const streamsOf = (item: Item) => item.MediaSources?.[0]?.MediaStreams ?? [];

/** The next episode's track in the same language as the one chosen for this episode. */
export function sameTrack(item: Item, next: Item, index?: number) {
  if (index === undefined || index < 0) return index;
  const chosen = streamsOf(item).find((stream) => stream.Index === index);
  const alike = (stream: MediaStream) => stream.Type === chosen?.Type && stream.Language === chosen?.Language;
  const options = streamsOf(next).filter(alike);
  return (options.find((stream) => stream.DisplayTitle === chosen?.DisplayTitle) ?? options[0])?.Index;
}

/* ---------- Telling the server where we are ---------- */

function state(playback: Playback, position: number, isPaused: boolean) {
  return {
    ItemId: playback.itemId,
    MediaSourceId: playback.source.Id,
    PlaySessionId: playback.playSessionId,
    AudioStreamIndex: playback.audioIndex,
    SubtitleStreamIndex: playback.subtitleIndex,
    PlayMethod: playback.method,
    PositionTicks: Math.round(position * TICKS),
    IsPaused: isPaused,
    CanSeek: true,
  };
}

// The server keeps one "now playing" per device, so a late "stopped" from the previous stream would
// erase the new one. Reports therefore go out one at a time, in the order they were made.
let lastReport: Promise<unknown> = Promise.resolve();

function inOrder<T>(send: () => Promise<T>): Promise<T> {
  const result = lastReport.then(send, send);
  lastReport = result.catch(() => {});
  return result;
}

export const report = {
  started: (api: Api, playback: Playback, position: number) =>
    inOrder(() => api.call('/Sessions/Playing', { method: 'POST', body: state(playback, position, false) })),
  progress: (api: Api, playback: Playback, position: number, isPaused: boolean) =>
    inOrder(() => api.call('/Sessions/Playing/Progress', { method: 'POST', body: state(playback, position, isPaused) })),
  stopped: async (api: Api, playback: Playback, position: number) => {
    await inOrder(() => api.call('/Sessions/Playing/Stopped', { method: 'POST', body: state(playback, position, true) }));
    if (playback.method !== 'DirectPlay') {
      await api.call('/Videos/ActiveEncodings', {
        method: 'DELETE',
        query: { deviceId: deviceId(), playSessionId: playback.playSessionId },
      });
    }
  },
};
