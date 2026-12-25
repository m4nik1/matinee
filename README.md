# Matinee

An iPhone client for [Jellyfin](https://jellyfin.org) servers, built with Expo and Nitro Modules.

## Run it on your iPhone

1. `npm install`
2. `npx expo prebuild --platform ios && (cd ios && pod install)`
3. Open `ios/Matinee.xcworkspace` in Xcode. Under Signing & Capabilities, choose your team
   (a free Apple ID works) and, if Xcode asks, a bundle identifier of your own.
4. Set the scheme's build configuration to Release, pick your iPhone and press Run.

`ios/` is generated, so to keep a changed bundle identifier, set it in `app.json`.

For development, run `npm run ios` once, then `npm start`. Expo Go can't run this app because of its native modules.

## What uses Nitro

- `react-native-video` 7 (release candidate) plays the video.
- `react-native-mmkv` stores settings. The access token is kept in the Keychain.
- `modules/device-codecs` reports the formats this iPhone decodes, so the server converts only what it must.
- `modules/server-scanner` finds servers on the local network.

After editing a `*.nitro.ts` file, run `npm run codegen`, then `pod install`.

## How playback works

Videos always play in Apple's full-screen player (`AVPlayerViewController`), opened by `src/app/play/[id].tsx`.
The next episode loads into the same player.

`src/lib/playback.ts` sends the server a device profile. MP4 and MOV files with supported codecs are played as they are.
MKV files, files with separate subtitles and files whose first audio track isn't the wanted one are repackaged without
re-encoding. Other codecs are converted. If a stream fails, the app asks once for a full conversion.

- Text subtitles are added to the stream by the app, so they appear in Apple's subtitle menu. The server's own subtitle
  playlists run 10 seconds late with MP4 segments, so they aren't used.
- Picture subtitles (PGS, VobSub) are burned in by the server and are chosen on the title's page.
- Audio is chosen on the title's page, because a repackaged stream carries one audio track.
- Streaming quality is set in Settings.

`patches/` holds three small package fixes, applied automatically by `npm install`:

- `react-native-video` 7.0.0-rc.0: fixes stream addresses containing a `?`.
- `react-native-worklets` 0.13.3: requests native animation frames only while work is queued, instead of spinning at 60 Hz while idle.
- `react-native-reanimated` 4.7.1: schedules native mapper runs on demand instead of every frame, and raises the settled-props cleanup interval from 500 ms to 2000 ms so React Native's timer display link can sleep.

Check whether each patch is still needed when updating its package, and drop it once the upstream release includes the fix.

## Credits

The icon is the Jellyfin symbol recoloured pink. The Jellyfin logo belongs to the Jellyfin project (CC BY-SA 4.0).
Matinee is not affiliated with it. Check the project's branding rules before publishing the app.
