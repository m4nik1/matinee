import { useLocalSearchParams } from 'expo-router';

import { Grid } from '@/components/Grid';
import { Text } from '@/components/Text';
import { GUTTER } from '@/theme';

export default function Folder() {
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  return (
    <Grid
      parentId={id}
      emptyMessage="This folder has no videos yet."
      header={
        <Text variant="display" style={{ paddingHorizontal: GUTTER }}>
          {name}
        </Text>
      }
    />
  );
}
