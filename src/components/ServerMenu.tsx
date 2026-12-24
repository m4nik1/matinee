import { Button, Divider, HStack, Host, Image, Menu, Text } from '@expo/ui/swift-ui';
import { accessibilityLabel, contentShape, font, foregroundStyle, frame, lineLimit, shapes } from '@expo/ui/swift-ui/modifiers';
import { router } from 'expo-router';

import { useSession } from '@/lib/session';
import { accountId } from '@/lib/storage';
import { colors, fonts } from '@/theme';

/** The server in use. Opens the system's own menu to switch to another or add one. */
export function ServerMenu() {
  const { api, sessions, switchTo } = useSession();
  if (!api) return null;
  const { serverName } = api.session;

  /** The person is only named when the server's name alone wouldn't tell two accounts apart. */
  const nameOf = (session: (typeof sessions)[number]) =>
    sessions.filter((other) => other.serverName === session.serverName).length > 1
      ? `${session.serverName} (${session.userName})`
      : session.serverName;

  return (
    <Host fitContents alignment="trailing" colorScheme="dark">
      <Menu
        modifiers={[accessibilityLabel(`Server, ${serverName}`)]}
        label={
          <HStack spacing={6} modifiers={[frame({ minHeight: 44 }), contentShape(shapes.rectangle())]}>
            <Text modifiers={[font({ family: fonts.body, size: 16 }), foregroundStyle(colors.blue), lineLimit(1)]}>{serverName}</Text>
            <Image systemName="chevron.up.chevron.down" size={13} color={colors.blue} />
          </HStack>
        }>
        {sessions.map((session) => {
          const current = accountId(session) === api.id;
          return (
            <Button
              key={accountId(session)}
              label={nameOf(session)}
              systemImage={current ? 'checkmark' : undefined}
              onPress={() => {
                if (current) return;
                switchTo(session);
                router.navigate('/');
              }}
            />
          );
        })}
        <Divider />
        <Button label="Add a server" systemImage="plus" onPress={() => router.push('/add-server')} />
      </Menu>
    </Host>
  );
}
