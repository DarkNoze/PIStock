import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useLayoutEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, EmptyState, styles as ui } from '@/components/ui';
import { AD_HOC_EVENT_ID, listEvents, type EventRow } from '@/db/events';
import { useCurrentEvent } from '@/lib/currentEvent';
import { formatDateTime, formatPrice } from '@/lib/format';

export default function EventsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const navigation = useNavigation();
  const { currentEvent, setCurrentEventId, refreshCurrentEvent } = useCurrentEvent();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setEvents(await listEvents(db));
    setLoading(false);
    await refreshCurrentEvent();
  }, [db, refreshCurrentEvent]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityLabel="Add event"
          onPress={() => router.push({ pathname: '/event-edit', params: { mode: 'new' } })}
          hitSlop={12}
          style={{ marginRight: 16 }}
        >
          <Ionicons name="add-circle-outline" size={28} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, router]);

  const currentId = currentEvent?.ID ?? null;

  return (
    <View style={ui.screen}>
      <Text style={s.hint}>
        {currentEvent
          ? `Current event: ${currentEvent.EventName}. Tap the circle to change it.`
          : 'No current event selected. Tap the circle next to an event to make it current.'}
      </Text>
      <FlatList
        data={events}
        keyExtractor={(e) => String(e.ID)}
        ItemSeparatorComponent={() => <View style={ui.separator} />}
        refreshing={false}
        onRefresh={load}
        ListEmptyComponent={loading ? undefined : <EmptyState text="No events yet." />}
        renderItem={({ item }) => {
          const isCurrent = item.ID === currentId;
          const isAdHoc = item.ID === AD_HOC_EVENT_ID;
          return (
            <View style={[ui.row, isCurrent && s.currentRow]}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: isCurrent }}
                accessibilityLabel={isCurrent ? `Deselect ${item.EventName}` : `Make ${item.EventName} the current event`}
                onPress={() => setCurrentEventId(isCurrent ? null : item.ID)}
                hitSlop={12}
              >
                <Ionicons
                  name={isCurrent ? 'radio-button-on' : 'radio-button-off'}
                  size={26}
                  color={isCurrent ? colors.primary : colors.muted}
                />
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/event-edit', params: { id: String(item.ID), mode: 'edit' } })
                }
                style={({ pressed }) => [s.rowBody, pressed && { opacity: 0.6 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={ui.title} numberOfLines={2}>
                    {item.EventName}
                  </Text>
                  <Text style={ui.subtitle}>
                    {isAdHoc ? 'Sales outside events' : formatDateTime(item.EventDate)} · {item.SaleCount} sale
                    {item.SaleCount === 1 ? '' : 's'}
                  </Text>
                </View>
                <Text style={ui.title}>{formatPrice(item.TotalSales)}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  hint: { marginHorizontal: 16, marginVertical: 10, color: colors.muted, fontSize: 13 },
  currentRow: { backgroundColor: '#E3EEFB' },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
