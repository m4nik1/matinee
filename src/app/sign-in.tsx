import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { serverScanner, type DiscoveredServer } from 'server-scanner';

import { Button } from '@/components/Status';
import { Text } from '@/components/Text';
import { findServer, quickConnect, signIn as requestSignIn, type ServerInfo } from '@/lib/api';
import { useSession } from '@/lib/session';
import { accountId, storage } from '@/lib/storage';
import type { Session } from '@/lib/types';
import { colors, fonts } from '@/theme';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.');

/** The first screen when signed out, and the sheet for adding a server when signed in. */
export default function SignIn() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const [server, setServer] = useState<ServerInfo | null>(null);
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: api ? 24 : insets.top + 8, paddingBottom: insets.bottom + 24 }]}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.mark} accessible={false} />
        {server ? <Account server={server} onBack={() => setServer(null)} /> : <Address onFound={setServer} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Address({ onFound }: { onFound: (server: ServerInfo) => void }) {
  const { api, sessions, expired, switchTo } = useSession();
  const adding = !!api;
  const [address, setAddress] = useState(() => (adding ? '' : (storage.getString('lastServer') ?? '')));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? 'The server ended your session. Sign in again to keep watching.' : '');

  const connect = async (to: string) => {
    setBusy(true);
    setError('');
    try {
      onFound(await findServer(to));
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <Text variant="display">{adding ? 'Add a server' : 'Find your Jellyfin server'}</Text>
      <Text color={colors.haze}>Enter the address you use to open Jellyfin in a browser.</Text>
      <Field
        label="Server address"
        testID="server-address"
        value={address}
        onChangeText={setAddress}
        placeholder="192.168.1.20 or media.example.com"
        keyboardType="url"
        returnKeyType="go"
        onSubmitEditing={() => connect(address)}
      />
      <Problem message={error} />
      <Button label="Connect" busy={busy} disabled={!address.trim()} onPress={() => connect(address)} />
      <Scan onSelect={(found) => connect(found.url)} />
      {adding ? (
        <Button quiet label="Cancel" onPress={() => router.back()} />
      ) : (
        sessions.map((session) => (
          <Choice key={accountId(session)} name={session.serverName} detail={`Signed in as ${session.userName}`} onPress={() => switchTo(session)} />
        ))
      )}
    </View>
  );
}

function Scan({ onSelect }: { onSelect: (server: DiscoveredServer) => void }) {
  const [state, setState] = useState<'idle' | 'scanning' | 'done'>('idle');
  const [servers, setServers] = useState<DiscoveredServer[]>([]);

  const scan = async () => {
    setServers([]);
    setState('scanning');
    try {
      await serverScanner.scan((server) => setServers((known) => [...known, server]));
    } finally {
      setState('done');
    }
  };

  return (
    <View style={styles.scan}>
      {state === 'scanning' ? (
        <View style={styles.scanning}>
          <ActivityIndicator color={colors.blue} />
          <Text color={colors.haze}>Looking for servers on your Wi-Fi</Text>
        </View>
      ) : (
        <Button quiet label={state === 'idle' ? 'Scan for servers' : 'Scan again'} onPress={scan} />
      )}
      {servers.map((server) => (
        <Choice
          key={server.id}
          name={server.name}
          detail={server.url.replace(/^https?:\/\//, '')}
          onPress={() => onSelect(server)}
        />
      ))}
      {state === 'done' && !servers.length && (
        <Text color={colors.haze}>
          No servers found. Check that you’re on the same Wi-Fi as the server and that Local Network is on for Matinee
          in the Settings app, or enter the address above.
        </Text>
      )}
    </View>
  );
}

function Choice({ name, detail, onPress }: { name: string; detail: string; onPress: () => void }) {
  return (
    <Pressable
      testID={`server-${name}`}
      accessibilityRole="button"
      accessibilityLabel={`Connect to ${name}, ${detail}`}
      onPress={onPress}
      style={({ pressed }) => [styles.server, pressed && { opacity: 0.7 }]}>
      <View style={styles.serverText}>
        <Text variant="strong">{name}</Text>
        <Text variant="small" color={colors.haze} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <SymbolView name="chevron.right" size={14} weight="semibold" tintColor={colors.blue} />
    </Pressable>
  );
}

function Account({ server, onBack }: { server: ServerInfo; onBack: () => void }) {
  const { api, signIn } = useSession();
  const adding = !!api;
  const finish = useCallback(
    (session: Session) => {
      signIn(session);
      if (adding) router.dismissTo('/');
    },
    [adding, signIn],
  );
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [canQuickConnect, setCanQuickConnect] = useState(false);
  const [code, setCode] = useState<{ Code: string; Secret: string } | null>(null);
  const passwordField = useRef<TextInputInstance>(null);

  useEffect(() => {
    quickConnect.enabled(server).then(setCanQuickConnect, () => {});
  }, [server]);

  // Wait for the code to be approved on another device.
  useEffect(() => {
    if (!code) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        if (!(await quickConnect.approved(server, code.Secret)) || !active) return;
        active = false;
        clearInterval(timer);
        finish(await quickConnect.finish(server, code.Secret));
      } catch {
        if (!active) return;
        active = false;
        clearInterval(timer);
        setCode(null);
        setError('That code expired. Get a new one to try again.');
      }
    }, 2_500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [code, server, finish]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      finish(await requestSignIn(server, name.trim(), password));
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
    }
  };

  if (code) {
    return (
      <View style={styles.form}>
        <Text variant="display">Enter this code in Jellyfin</Text>
        <Text style={styles.code} accessibilityLabel={code.Code.split('').join(' ')} selectable>
          {code.Code}
        </Text>
        <Text color={colors.haze}>
          On a device where you’re signed in, open your profile, choose Quick Connect and type the code. This screen
          continues by itself.
        </Text>
        <Button quiet label="Use a password instead" onPress={() => setCode(null)} />
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <Text variant="display">Sign in to {server.name}</Text>
      <Field
        label="Username"
        testID="username"
        value={name}
        onChangeText={setName}
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordField.current?.focus()}
        submitBehavior="submit"
        autoFocus
      />
      <Field
        ref={passwordField}
        label="Password"
        testID="password"
        value={password}
        onChangeText={setPassword}
        textContentType="password"
        secureTextEntry
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Problem message={error} />
      <Button label="Sign in" busy={busy} disabled={!name.trim()} onPress={submit} />
      {canQuickConnect && (
        <Button
          quiet
          label="Use Quick Connect"
          onPress={() => quickConnect.start(server).then(setCode, (problem) => setError(messageOf(problem)))}
        />
      )}
      <Button quiet label="Choose another server" onPress={onBack} />
    </View>
  );
}

function Field({ label, ref, ...props }: TextInputProps & { label: string; ref?: React.Ref<TextInputInstance> }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text variant="strong">{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor="#8592BC"
        selectionColor={colors.blue}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, focused && styles.inputFocused]}
        {...props}
      />
    </View>
  );
}

function Problem({ message }: { message: string }) {
  return message ? (
    <Text variant="strong" color={colors.lilac} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {message}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 12 },
  mark: { width: 72, height: 72, marginLeft: -6 },
  form: { gap: 16 },
  field: { gap: 7 },
  scan: { gap: 12 },
  scanning: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12 },
  server: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderRadius: 9, backgroundColor: colors.dusk },
  serverText: { flex: 1 },
  input: {
    height: 52,
    borderRadius: 9,
    paddingHorizontal: 15,
    backgroundColor: '#0A1636',
    borderWidth: 2,
    borderColor: colors.dusk,
    color: colors.light,
    fontFamily: fonts.body,
    fontSize: 16,
  },
  inputFocused: { borderColor: colors.blue },
  code: { fontFamily: fonts.title, fontSize: 56, lineHeight: 72, letterSpacing: 6, color: colors.blue },
});
