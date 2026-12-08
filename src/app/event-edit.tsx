import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text } from 'react-native';

import { DateTimeField } from '@/components/DateTimeField';
import { Button, Card, Field, styles as ui } from '@/components/ui';
import {
  AD_HOC_EVENT_ID,
  countCustomerSalesForEvent,
  deleteEvent,
  getEvent,
  insertEvent,
  updateEvent,
  type EventRow,
} from '@/db/events';
import { exportSalesCsv, searchSales } from '@/db/sales';
import { useCurrentEvent } from '@/lib/currentEvent';
import { formatPrice, fromSqlDateTime, MAX_DESCRIPTION_LENGTH, toSqlDateTime } from '@/lib/format';

const MAX_EVENT_NAME_LENGTH = MAX_DESCRIPTION_LENGTH; // VARCHAR(255)

export default function EventEditScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { currentEvent, setCurrentEventId, refreshCurrentEvent } = useCurrentEvent();
  const params = useLocalSearchParams<{ id?: string; mode?: 'new' | 'edit' }>();
  const isNew = params.mode !== 'edit';
  const eventId = params.id ? Number(params.id) : null;
  const isAdHoc = eventId === AD_HOC_EVENT_ID;

  const [event, setEvent] = useState<EventRow | null>(null);
  const [name, setName] = useState('');
  const [date, setDate] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (isNew || eventId === null) return;
    let cancelled = false;
    getEvent(db, eventId).then((row) => {
      if (cancelled) return;
      if (row) {
        setEvent(row);
        setName(row.EventName);
        setDate(fromSqlDateTime(row.EventDate));
      } else {
        setError('This event no longer exists.');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [db, isNew, eventId]);

  async function save(makeCurrent = false) {
    const eventName = name.trim();
    if (!eventName) return setError('Event name is required.');
    if (eventName.length > MAX_EVENT_NAME_LENGTH)
      return setError(`Event name must be ${MAX_EVENT_NAME_LENGTH} characters or fewer.`);

    setSaving(true);
    setError(null);
    try {
      const values = { name: eventName, date: toSqlDateTime(date) };
      let id = eventId;
      if (isNew || id === null) {
        id = await insertEvent(db, values);
      } else {
        await updateEvent(db, id, values);
      }
      if (makeCurrent) await setCurrentEventId(id);
      else await refreshCurrentEvent();
      router.back();
    } catch (e) {
      setError(`Could not save: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  async function exportEventSales() {
    if (eventId === null) return;
    setExporting(true);
    try {
      const rows = await searchSales(db, '', eventId);
      if (rows.length === 0) {
        Alert.alert('Nothing to export', `No completed sales have been recorded for "${name}".`);
        return;
      }
      await exportSalesCsv(rows, name);
    } catch (e) {
      Alert.alert('Export failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  async function confirmDelete() {
    if (eventId === null) return;
    const sales = await countCustomerSalesForEvent(db, eventId);
    if (sales > 0) {
      Alert.alert(
        'Cannot delete',
        `"${name}" has ${sales} sale${sales === 1 ? '' : 's'} recorded against it and cannot be deleted.`,
      );
      return;
    }
    Alert.alert('Delete event?', `Delete "${name}" permanently?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteEvent(db, eventId);
            if (currentEvent?.ID === eventId) await setCurrentEventId(null);
            router.back();
          } catch (e) {
            Alert.alert('Cannot delete', (e as Error).message);
          }
        },
      },
    ]);
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'Add event' : 'Edit event' }} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <Card>
          {isAdHoc && (
            <Text style={ui.subtitle}>
              The Ad-Hoc sale event records sales made outside events. It cannot be renamed or deleted.
            </Text>
          )}
          <Field
            label="Event name"
            value={name}
            onChangeText={setName}
            maxLength={MAX_EVENT_NAME_LENGTH}
            editable={!isAdHoc}
            autoFocus={isNew}
          />
          {!isAdHoc && <DateTimeField label="Event date" value={date} onChange={setDate} />}
          {event && (
            <Text style={ui.title}>
              Total sales: {formatPrice(event.TotalSales)} ({event.SaleCount} sale{event.SaleCount === 1 ? '' : 's'})
            </Text>
          )}
          {error && <Text style={ui.error}>{error}</Text>}

          {!isAdHoc && (
            <Button title={isNew ? 'Add event' : 'Save changes'} icon="save-outline" onPress={() => save()} busy={saving} />
          )}
          {currentEvent?.ID !== eventId || isNew ? (
            <Button
              title={isNew ? 'Add and make current' : isAdHoc ? 'Make current' : 'Save and make current'}
              variant="secondary"
              icon="radio-button-on"
              onPress={() => (isAdHoc ? setCurrentEventId(AD_HOC_EVENT_ID).then(() => router.back()) : save(true))}
              disabled={saving}
            />
          ) : (
            <Text style={ui.subtitle}>This is the current event.</Text>
          )}
          {!isNew && (
            <Button
              title="Export this event's sales"
              variant="secondary"
              icon="share-outline"
              onPress={exportEventSales}
              busy={exporting}
            />
          )}
          {!isNew && !isAdHoc && (
            <Button title="Delete event" variant="danger" icon="trash-outline" onPress={confirmDelete} />
          )}
        </Card>
      )}
    </ScrollView>
  );
}
