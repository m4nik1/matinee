import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActionSheetIOS, ScrollView, StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { Grid } from '@/components/Grid';
import { SearchField } from '@/components/SearchField';
import { Loading, Notice } from '@/components/Status';
import { Text } from '@/components/Text';
import { ViewMenu } from '@/components/ViewMenu';
import { useApi } from '@/lib/session';
import { useDebounced } from '@/lib/useDebounced';
import { useShowsView } from '@/lib/view';
import { GUTTER, colors } from '@/theme';

const SORTS = [
  { label: 'Name', sortBy: 'SortName', sortOrder: 'Ascending' },
  { label: 'Recently added', sortBy: 'DateCreated,SortName', sortOrder: 'Descending' },
  { label: 'Newest release', sortBy: 'PremiereDate,ProductionYear,SortName', sortOrder: 'Descending' },
  { label: 'Highest rated', sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' },
] as const;

export default function Library() {
  const api = useApi();
  const libraries = useQuery({ queryKey: [api.id, 'libraries'], queryFn: api.libraries });
  const [selectedId, setSelectedId] = useState<string>();
  const [sort, setSort] = useState<(typeof SORTS)[number]>(SORTS[0]);
  const [unwatched, setUnwatched] = useState(false);
  const { view } = useShowsView();
  const [text, setText] = useState('');
  const term = useDebounced(text.trim(), 250);

  if (libraries.isPending) return <Loading />;
  if (libraries.isError) {
    return (
      <Notice title="Can’t load your libraries" message={libraries.error.message} action="Try again" onAction={() => libraries.refetch()} />
    );
  }
  const library = libraries.data.find(({ Id }) => Id === selectedId) ?? libraries.data[0];
  if (!library) {
    return <Notice title="No video libraries" message="Add a film or show library in Jellyfin and it will appear here." />;
  }

  const hasViews = library.CollectionType === 'tvshows';

  const chooseSort = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Sort by', options: [...SORTS.map(({ label }) => label), 'Cancel'], cancelButtonIndex: SORTS.length, userInterfaceStyle: 'dark' },
      (index) => SORTS[index] && setSort(SORTS[index]),
    );

  return (
    <Grid
      parentId={library.Id}
      collectionType={library.CollectionType}
      sortBy={sort.sortBy}
      sortOrder={sort.sortOrder}
      unwatched={unwatched}
      searchTerm={term}
      view={hasViews ? view.id : 'posters'}
      emptyTitle={term ? `No matches for “${term}”` : undefined}
      emptyMessage={
        term
          ? unwatched
            ? 'Only unwatched titles are shown. Turn off Unwatched to search everything in this library.'
            : 'Check the spelling, or try part of the title.'
          : unwatched
            ? 'You’ve watched everything in this library.'
            : 'This library has no videos yet.'
      }
      header={
        <View style={styles.header}>
          <View style={styles.title}>
            <Text variant="display" numberOfLines={1} style={styles.name}>
              {library.Name}
            </Text>
            {hasViews && <ViewMenu />}
          </View>
          <SearchField
            testID="library-search"
            accessibilityLabel={`Search ${library.Name}`}
            value={text}
            onChangeText={setText}
            placeholder={`Search ${library.Name}`}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {libraries.data.length > 1 &&
              libraries.data.map((option) => (
                <Chip key={option.Id} label={option.Name} selected={option.Id === library.Id} onPress={() => setSelectedId(option.Id)} />
              ))}
          </ScrollView>
          <View style={[styles.chips, styles.tools]}>
            <Chip label={sort.label} icon="arrow.up.arrow.down" onPress={chooseSort} />
            <Chip label="Unwatched" icon={unwatched ? 'checkmark' : 'eye.slash'} selected={unwatched} onPress={() => setUnwatched(!unwatched)} />
          </View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: 10, backgroundColor: colors.navy },
  title: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER },
  name: { flex: 1 },
  chips: { paddingHorizontal: GUTTER, gap: 8 },
  tools: { flexDirection: 'row' },
});
