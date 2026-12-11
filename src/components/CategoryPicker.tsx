import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, EmptyState, SearchBar, styles as ui } from '@/components/ui';
import { getCategory, searchCategories, type StockCategory } from '@/db/categories';

/**
 * A form field showing the selected stock category. Tapping it opens a
 * searchable list of categories to choose from.
 */
export function CategoryPicker({
  label,
  value,
  onChange,
  disabled,
}: {
  label?: string;
  value: number | null;
  onChange: (category: { ID: number; Description: string }) => void;
  disabled?: boolean;
}) {
  const db = useSQLiteContext();
  const [open, setOpen] = useState(false);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [rows, setRows] = useState<StockCategory[]>([]);

  // Reloaded on focus too, so a category renamed on another screen shows its new name.
  useFocusEffect(
    useCallback(() => {
      if (value === null) {
        setSelectedName(null);
        return;
      }
      let cancelled = false;
      void getCategory(db, value).then((c) => !cancelled && setSelectedName(c?.Description ?? null));
      return () => {
        cancelled = true;
      };
    }, [db, value]),
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchCategories(db, filter).then((r) => !cancelled && setRows(r));
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [db, filter, open]);

  function choose(category: StockCategory) {
    setSelectedName(category.Description);
    setOpen(false);
    onChange(category);
  }

  return (
    <View style={ui.field}>
      {label && <Text style={ui.label}>{label}</Text>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label ?? 'Category'}: ${selectedName ?? 'none'}. Tap to change.`}
        onPress={() => {
          setFilter('');
          setOpen(true);
        }}
        disabled={disabled}
        style={({ pressed }) => [ui.input, s.picker, (pressed || disabled) && { opacity: 0.6 }]}
      >
        <Text style={[s.value, !selectedName && { color: colors.muted }]} numberOfLines={1}>
          {selectedName ?? 'Choose a category'}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={ui.screen} edges={['top', 'bottom']}>
          <View style={s.header}>
            <Text style={s.headerTitle}>Choose category</Text>
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} hitSlop={12}>
              <Text style={s.cancel}>Cancel</Text>
            </Pressable>
          </View>
          <SearchBar value={filter} onChangeText={setFilter} placeholder="Filter by description" />
          <FlatList
            data={rows}
            keyExtractor={(r) => String(r.ID)}
            ItemSeparatorComponent={() => <View style={ui.separator} />}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<EmptyState text="No categories match the filter." />}
            renderItem={({ item }) => {
              const selected = item.ID === value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => choose(item)}
                  style={({ pressed }) => [ui.row, pressed && { opacity: 0.6 }]}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={selected ? colors.primary : colors.muted}
                  />
                  <Text style={[ui.title, { flex: 1 }]} numberOfLines={2}>
                    {item.Description}
                  </Text>
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  picker: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  value: { flex: 1, fontSize: 16, color: colors.text },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  cancel: { fontSize: 16, fontWeight: '600', color: colors.primary },
});
