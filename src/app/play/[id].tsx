import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { VideoPlayer, VideoView, useEvent, useVideoPlayer, type VideoViewRef } from 'react-native-video';

import { Button } from '@/components/Status';
import { Text } from '@/components/Text';
import type { Api } from '@/lib/api';
import { refreshAfterPlayback } from '@/lib/cache';
import { episodeCode, heading, progress, seconds } from '@/lib/format';
import { still } from '@/lib/images';
import { externalSubtitles, negotiate, report, sameTrack, subtitleLabel, textSubtitles, type Playback, type PlaybackOptions } from '@/lib/playback';
import { useQuality } from '@/lib/quality';
import { useApi } from '@/lib/session';
import type { Item } from '@/lib/types';
import { colors } from '@/theme';

const REPORT_EVERY = 10;
/** How long after loading iOS may still change the subtitles by itself. */
const SETTLE_MS = 4_000;
/** Start preparing the next episode once this many seconds remain. */
const PRELOAD_WINDOW = 60;

/** One title, ready to be handed to the player. */
interface Showing {
  item: Item;
  playback: Playback;
  options: PlaybackOptions;
  startAt: number;
}

/** Preloaded next episode. Holds a paused player only for DirectPlay so HLS never starts encoding early. */
interface Ahead {
  key: string;
  ready: Promise<{ showing: Showing; player: VideoPlayer | null } | 'none' | null>;
  player: VideoPlayer | null;
  cancelled: boolean;
}

const preloadKey = ({ item, options }: Pick<Showing, 'item' | 'options'>) =>
  `${item.Id}|${options.maxBitrate ?? ''}|${options.audioIndex ?? ''}|${options.subtitleIndex ?? ''}`;

async function prepare(api: Api, item: Item, options: PlaybackOptions, from?: number): Promise<Showing> {
  const playback = await negotiate(api, item.Id, options);
  const saved = progress(item) > 0.97 ? 0 : seconds(item.UserData?.PlaybackPositionTicks);
  return { item, playback, options, startAt: from ?? saved };
}

const toSource = (api: Api, { item, playback, startAt }: Showing) => ({
  uri: playback.url,
  headers: playback.headers,
  externalSubtitles: externalSubtitles(api, playback),
  startPosition: Math.round(startAt * 1000),
  metadata: {
    title: heading(item),
    subtitle: item.Type === 'Episode' ? `${episodeCode(item)} ${item.Name}` : undefined,
    imageUri: still(api.session.serverUrl, item)?.uri,
  },
});

const explain = (error: unknown) => (error instanceof Error ? error.message : 'This title can’t be played right now.');

export default function Play() {
  const { id, audio, subtitle } = useLocalSearchParams<{ id: string; audio?: string; subtitle?: string }>();
  const api = useApi();
  const { bitrate } = useQuality();
  const [first, setFirst] = useState<Showing | null>(null);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const options = {
      maxBitrate: bitrate || undefined,
      audioIndex: audio ? Number(audio) : undefined,
      subtitleIndex: subtitle ? Number(subtitle) : undefined,
    };
    api
      .item(id)
      .then((item) => prepare(api, item, options))
      .then((showing) => active && setFirst(showing))
      .catch((error) => active && setProblem(explain(error)));
    return () => {
      active = false;
    };
  }, [api, id, audio, subtitle, bitrate, attempt]);

  if (problem) {
    return (
      <View style={[styles.stage, styles.problem]}>
        <Text variant="title">Can’t play this title</Text>
        <Text color={colors.haze}>{problem}</Text>
        <View style={styles.problemActions}>
          <Button
            label="Try again"
            onPress={() => {
              setProblem('');
              setFirst(null);
              setAttempt((count) => count + 1);
            }}
          />
          <Button quiet label="Close" onPress={() => router.back()} />
        </View>
      </View>
    );
  }
  if (!first) {
    return (
      <View style={[styles.stage, styles.center]}>
        <ActivityIndicator size="large" color={colors.blue} accessibilityLabel="Loading video" />
        <Close />
      </View>
    );
  }
  return <Theater first={first} onProblem={setProblem} />;
}

/**
 * Apple's full-screen player. It stays up from one episode to the next: only its source changes.
 * Leaving full screen closes the title.
 */
function Theater({ first, onProblem }: { first: Showing; onProblem: (message: string) => void }) {
  const api = useApi();
  const client = useQueryClient();
  const view = useRef<VideoViewRef>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const showingRef = useRef(first);
  const positionRef = useRef(first.startAt);
  const pausedRef = useRef(false);
  // False while a source loads, when progress events can still belong to the previous one.
  const loadedRef = useRef(false);
  const startedRef = useRef(false);
  const lastReportRef = useRef(0);
  const leftRef = useRef(false);
  const fullscreenRef = useRef(false);
  const closingRef = useRef<(() => void) | null>(null);
  const settledAtRef = useRef(0);
  const aheadRef = useRef<Ahead | null>(null);

  const releaseAhead = (ahead: Ahead | null) => {
    if (!ahead) return;
    ahead.cancelled = true;
    const warm = ahead.player;
    ahead.player = null;
    warm?.release();
  };

  const clearAhead = () => {
    const current = aheadRef.current;
    aheadRef.current = null;
    releaseAhead(current);
  };

  // Fixed for the life of the player: useVideoPlayer builds a new one whenever this changes.
  const [source] = useState(() => toSource(api, first));
  const player = useVideoPlayer(source, (instance) => {
    instance.progressUpdateInterval = 500;
    instance.ignoreSilentSwitchMode = 'ignore';
    instance.showNotificationControls = true;
    instance.play();
  });

  // The native view appears a little after this component, so ask until it goes full screen.
  useEffect(() => {
    if (fullscreen || leftRef.current || closingRef.current) return;
    const enter = () => {
      try {
        view.current?.enterFullscreen();
      } catch {
        // Not on screen yet.
      }
    };
    const timer = setInterval(enter, 250);
    return () => clearInterval(timer);
  }, [fullscreen]);

  const leave = () => {
    if (leftRef.current) return;
    leftRef.current = true;
    clearAhead();
    player.pause();
    router.back();
  };

  // Apple's player has to be gone before this screen is, or it stays behind as a black screen.
  const exitThen = (action: () => void) => {
    if (closingRef.current) return;
    if (!fullscreenRef.current) return action();
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      action();
    };
    closingRef.current = once;
    try {
      view.current?.exitFullscreen();
    } catch {
      once();
    }
    setTimeout(once, 2_000);
  };
  const fail = (message: string) => exitThen(() => !leftRef.current && onProblem(message));

  /* ---------- Telling the server ---------- */

  const tell = () => {
    if (!startedRef.current) return;
    lastReportRef.current = positionRef.current;
    report.progress(api, showingRef.current.playback, positionRef.current, pausedRef.current).catch(() => {});
  };

  const stop = () => {
    loadedRef.current = false;
    if (!startedRef.current) return;
    startedRef.current = false;
    const { item, playback } = showingRef.current;
    report
      .stopped(api, playback, positionRef.current)
      .catch(() => {})
      .finally(() => void refreshAfterPlayback(client, api, item));
  };
  const stopRef = useRef(stop);
  const clearAheadRef = useRef(clearAhead);
  useEffect(() => {
    stopRef.current = stop;
    clearAheadRef.current = clearAhead;
  });
  useEffect(
    () => () => {
      leftRef.current = true;
      clearAheadRef.current();
      stopRef.current();
    },
    [],
  );

  /* ---------- Changing what plays ---------- */

  const startAhead = (current: Showing) => {
    if (current.item.Type !== 'Episode' || !current.item.SeriesId) return;
    const key = preloadKey(current);
    if (aheadRef.current?.key === key) return;
    clearAhead();

    const ahead: Ahead = { key, player: null, cancelled: false, ready: Promise.resolve(null) };
    ahead.ready = (async () => {
      try {
        const following = await api.episodeAfter(current.item);
        if (ahead.cancelled || leftRef.current) return null;
        if (!following) return 'none';
        const nextItem = await api.item(following.Id);
        if (ahead.cancelled || leftRef.current) return null;
        const next = await prepare(
          api,
          nextItem,
          {
            maxBitrate: current.options.maxBitrate,
            audioIndex: sameTrack(current.item, nextItem, current.options.audioIndex),
            subtitleIndex: sameTrack(current.item, nextItem, current.options.subtitleIndex),
          },
          0,
        );
        if (ahead.cancelled || leftRef.current) return null;
        let warm: VideoPlayer | null = null;
        // Only buffer DirectPlay early: opening an HLS stream makes Jellyfin start transcoding
        // and replace the active encoding for this device.
        if (next.playback.method === 'DirectPlay') {
          warm = new VideoPlayer(toSource(api, next));
          warm.muted = true;
          if (ahead.cancelled || leftRef.current) {
            warm.release();
            return null;
          }
          ahead.player = warm;
        }
        return { showing: next, player: warm };
      } catch {
        return null;
      }
    })();
    aheadRef.current = ahead;
  };

  const show = async (upcoming: Promise<Showing>) => {
    clearAhead();
    try {
      const next = await upcoming;
      if (leftRef.current) return;
      showingRef.current = next;
      positionRef.current = next.startAt;
      // A failed load also arrives as onError, which handles it.
      await player.replaceSourceAsync(toSource(api, next)).then(
        () => {
          if (!leftRef.current) player.play();
        },
        () => {},
      );
    } catch (error) {
      if (!leftRef.current) fail(explain(error));
    }
  };

  const finished = async () => {
    const { item, options, playback } = showingRef.current;
    const ahead = aheadRef.current;
    aheadRef.current = null;
    positionRef.current = seconds(playback.source.RunTimeTicks ?? item.RunTimeTicks);
    stop();

    if (ahead && ahead.key === preloadKey({ item, options })) {
      const prepared = await ahead.ready;
      if (leftRef.current) {
        releaseAhead(ahead);
        return;
      }
      if (prepared === 'none') {
        releaseAhead(ahead);
        return exitThen(leave);
      }
      if (prepared) {
        showingRef.current = prepared.showing;
        positionRef.current = prepared.showing.startAt;
        const source = prepared.player ? prepared.player.source : toSource(api, prepared.showing);
        try {
          // Wait for replaceSourceAsync to finish using ahead.source before releasing the extra player.
          await player.replaceSourceAsync(source).then(
            () => {
              if (!leftRef.current) player.play();
            },
            () => {},
          );
        } finally {
          releaseAhead(ahead);
        }
        return;
      }
    }
    releaseAhead(ahead);

    const following = await api.episodeAfter(item).catch(() => null);
    if (leftRef.current) return;
    if (!following) return exitThen(leave);
    await show(
      api.item(following.Id).then((next) =>
        prepare(api, next, {
          maxBitrate: options.maxBitrate,
          audioIndex: sameTrack(item, next, options.audioIndex),
          subtitleIndex: sameTrack(item, next, options.subtitleIndex),
        }, 0),
      ),
    );
  };

  /* ---------- Player events ---------- */

  // Turns on the subtitles the server picked for this person. iOS leaves them off, and changes them
  // again by itself while it starts and goes full screen, so this repeats until that is over.
  const holdSubtitles = () => {
    const { playback } = showingRef.current;
    const subtitles = textSubtitles(playback);
    const position = subtitles.findIndex((stream) => stream.Index === playback.subtitleIndex);
    if (position < 0) return;
    const tracks = player.getAvailableTextTracks();
    const track = tracks.find(({ label }) => label === subtitleLabel(subtitles[position])) ?? tracks[position];
    if (track && !track.selected) player.selectTextTrack(track);
  };

  useEvent(player, 'onLoad', () => {
    loadedRef.current = true;
    settledAtRef.current = Date.now() + SETTLE_MS;
    holdSubtitles();
  });

  // A choice made in Apple's menu is told to the server, and carries over to the next episode.
  useEvent(player, 'onTrackChange', (track) => {
    if (!loadedRef.current || leftRef.current || Date.now() < settledAtRef.current) return;
    const { playback, options } = showingRef.current;
    const subtitles = textSubtitles(playback);
    const position = track ? player.getAvailableTextTracks().findIndex(({ id }) => id === track.id) : -1;
    const chosen = track && (subtitles.find((stream) => subtitleLabel(stream) === track.label) ?? subtitles[position]);
    const subtitleIndex = chosen?.Index ?? -1;
    if (subtitleIndex === playback.subtitleIndex) return;
    showingRef.current = {
      ...showingRef.current,
      playback: { ...playback, subtitleIndex },
      options: { ...options, subtitleIndex },
    };
    clearAhead();
    tell();
  });

  useEvent(player, 'onProgress', ({ currentTime }) => {
    if (!loadedRef.current || leftRef.current) return;
    positionRef.current = currentTime;
    if (Date.now() < settledAtRef.current) holdSubtitles();
    if (!startedRef.current) {
      startedRef.current = true;
      lastReportRef.current = currentTime;
      report.started(api, showingRef.current.playback, currentTime).catch(() => {});
    } else if (Math.abs(currentTime - lastReportRef.current) >= REPORT_EVERY) {
      tell();
    }
    const current = showingRef.current;
    const length = seconds(current.playback.source.RunTimeTicks ?? current.item.RunTimeTicks);
    if (length > 0 && length - currentTime <= PRELOAD_WINDOW) startAhead(current);
  });

  useEvent(player, 'onPlaybackStateChange', ({ isPlaying, isBuffering }) => {
    const isPaused = !isPlaying && !isBuffering;
    if (isPaused === pausedRef.current) return;
    pausedRef.current = isPaused;
    tell();
  });

  useEvent(player, 'onEnd', () => void finished());

  useEvent(player, 'onError', (error) => {
    if (leftRef.current) return;
    clearAhead();
    const { item, options } = showingRef.current;
    stop();
    // One more try with a full conversion before giving up.
    if (options.forceTranscode) fail(`The video stopped: ${error.message}`);
    else void show(prepare(api, item, { ...options, forceTranscode: true }, positionRef.current));
  });

  return (
    <View style={styles.stage}>
      <VideoView
        ref={view}
        player={player}
        controls
        resizeMode="contain"
        pictureInPicture
        autoEnterPictureInPicture
        fullscreenOrientation="landscape"
        onFullscreenChange={(on) => {
          fullscreenRef.current = on;
          setFullscreen(on);
          if (!on) (closingRef.current ?? leave)();
        }}
        style={StyleSheet.absoluteFill}
      />
      {!fullscreen && <Close />}
    </View>
  );
}

function Close() {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Close player" onPress={() => router.back()} style={styles.close}>
      <SymbolView name="xmark" size={20} weight="semibold" tintColor={colors.light} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  problem: { justifyContent: 'center', paddingHorizontal: 80, gap: 12, backgroundColor: colors.navy },
  problemActions: { flexDirection: 'column', gap: 10, maxWidth: 320, paddingTop: 8 },
  close: { position: 'absolute', left: 60, top: 16, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
