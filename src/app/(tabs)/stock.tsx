import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useLayoutEffect } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { colors, EmptyState, HeaderButton, SearchBar, styles as ui } from '@/components/ui';
import { searchStock, type StockListItem } from '@/db/stock';
import { formatPrice } from '@/lib/format';
import { useFilteredQuery } from '@/lib/useFilteredQuery';

export default function StockScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const navigation = useNavigation();

  const query = useCallback((filter: string) => searchStock(db, filter), [db]);
  const { filter, setFilter, rows, loading, refresh } = useFilteredQuery<StockListItem>(query);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: `Stock (${rows.length})`,
      headerRight: () => (
        <HeaderButton
          title="Add Item"
          onPress={() => router.push({ pathname: '/stock-edit', params: { mode: 'new' } })}
        />
      ),
    });
  }, [navigation, router, rows.length]);

  return (
    <View style={ui.screen}>
      <SearchBar value={filter} onChangeText={setFilter} placeholder="Filter by code, description or category" />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.StockCode}
        ItemSeparatorComponent={() => <View style={ui.separator} />}
        refreshing={false}
        onRefresh={refresh}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? undefined : (
            <EmptyState
              text={filter ? 'No stock items match the filter.' : 'No stock items yet. Add one or import a CSV.'}
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/stock-edit', params: { code: item.StockCode, mode: 'edit' } })}
            style={({ pressed }) => [ui.row, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.title} numberOfLines={2}>
                {item.StockDescription || '(no description)'}
              </Text>
              <Text style={ui.subtitle} numberOfLines={1}>
                {item.StockCode}
                {item.CategoryDescription ? ` · ${item.CategoryDescription}` : ''}
              </Text>
            </View>
            <Text style={ui.title}>{formatPrice(item.Price)}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}
      />
    </View>
  );
}
