import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useLayoutEffect } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { colors, EmptyState, SearchBar, styles as ui } from '@/components/ui';
import { searchStock, type StockItem } from '@/db/stock';
import { formatPrice } from '@/lib/format';
import { useFilteredQuery } from '@/lib/useFilteredQuery';

export default function StockScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const navigation = useNavigation();

  const query = useCallback((filter: string) => searchStock(db, filter), [db]);
  const { filter, setFilter, rows, loading, refresh } = useFilteredQuery<StockItem>(query);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: `Stock (${rows.length})`,
      headerRight: () => (
        <Pressable
          accessibilityLabel="Add stock item"
          onPress={() => router.push({ pathname: '/stock-edit', params: { mode: 'new' } })}
          hitSlop={12}
          style={{ marginRight: 16 }}
        >
          <Ionicons name="add-circle-outline" size={28} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, router, rows.length]);

  return (
    <View style={ui.screen}>
      <SearchBar value={filter} onChangeText={setFilter} placeholder="Filter by code or description" />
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
              <Text style={ui.subtitle}>{item.StockCode}</Text>
            </View>
            <Text style={ui.title}>{formatPrice(item.Price)}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}
      />
    </View>
  );
}
