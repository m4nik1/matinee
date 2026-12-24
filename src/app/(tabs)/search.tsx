import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/Artwork';
import { openItem } from '@/components/Cards';
import { SearchField } from '@/components/SearchField';
import { Loading, Notice } from '@/components/Status';
import { Text } from '@/components/Text';
import { heading, subtitle } from '@/lib/format';
import { poster } from '@/lib/images';
import { useApi } from '@/lib/session';
import { useDebounced } from '@/lib/useDebounced';
import { GUTTER, colors } from '@/theme';

export default function Search() {
  const api = useApi();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const term = useDeferredValue(useDebounced(text.trim(), 250));
  const results = useQuery({
    queryKey: [api.id, 'search', term],
    queryFn: () => api.search(term),
    enabled: term.length > 0,
    placeholderData: keepPreviousData,
  });

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12 }]}>
      <SearchField
        testID="search"
        accessibilityLabel="Search your library"
        value={text}
        onChangeText={setText}
        placeholder="Films, shows and episodes"
      />
      {!term ? (
        <Notice title="What are you looking for?" message={`Search everything on ${api.session.serverName} by title.`} />
      ) : results.isPending ? (
        <Loading />
      ) : results.isError ? (
        <Notice title="Search didn’t work" message={results.error.message} action="Try again" onAction={() => results.refetch()} />
      ) : (
        <FlatList
          data={results.data}
          keyExtractor={(item) => item.Id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Notice title={`No matches for “${term}”`} message="Check the spelling, or try part of the title." />}
          renderItem={({ item }) => (
            <Pressable
              testID={`result-${item.Name}`}
              accessibilityRole="button"
              accessibilityLabel={`${heading(item)}, ${subtitle(item)}`}
              onPress={() => openItem(item)}
              style={({ pressed }) => [styles.result, pressed && { opacity: 0.7 }]}>
              <Artwork source={poster(api.session.serverUrl, item, 200)} name="" style={styles.thumb} />
              <View style={styles.resultText}>
                <Text variant="section" numberOfLines={2}>
                  {heading(item)}
                </Text>
                <Text variant="small" color={colors.haze} numberOfLines={1}>
                  {subtitle(item)}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  list: { flexGrow: 1, padding: GUTTER, paddingBottom: 120, gap: 14 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 58, height: 87, borderRadius: 4 },
  resultText: { flex: 1, gap: 3 },
});
