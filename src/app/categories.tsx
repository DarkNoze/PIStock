import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useLayoutEffect } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { colors, EmptyState, HeaderButton, SearchBar, styles as ui } from '@/components/ui';
import { searchCategories, type StockCategory } from '@/db/categories';
import { useFilteredQuery } from '@/lib/useFilteredQuery';

export default function CategoriesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const navigation = useNavigation();

  const query = useCallback((filter: string) => searchCategories(db, filter), [db]);
  const { filter, setFilter, rows, loading, refresh } = useFilteredQuery<StockCategory>(query);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: `Stock categories (${rows.length})`,
      headerRight: () => (
        <HeaderButton
          title="Add Category"
          onPress={() => router.push({ pathname: '/category-edit', params: { mode: 'new' } })}
        />
      ),
    });
  }, [navigation, router, rows.length]);

  return (
    <View style={ui.screen}>
      <SearchBar value={filter} onChangeText={setFilter} placeholder="Filter by description" />
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.ID)}
        ItemSeparatorComponent={() => <View style={ui.separator} />}
        refreshing={false}
        onRefresh={refresh}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? undefined : <EmptyState text={filter ? 'No categories match the filter.' : 'No categories yet.'} />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/category-edit', params: { id: String(item.ID), mode: 'edit' } })}
            style={({ pressed }) => [ui.row, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.title} numberOfLines={2}>
                {item.Description}
              </Text>
              <Text style={ui.subtitle}>
                {item.ItemCount} stock item{item.ItemCount === 1 ? '' : 's'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}
      />
    </View>
  );
}
