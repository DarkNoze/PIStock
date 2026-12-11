import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text } from 'react-native';

import { Button, Card, Field, styles as ui } from '@/components/ui';
import { findCategoryByDescription, getCategory, insertCategory, updateCategory } from '@/db/categories';
import { MAX_DESCRIPTION_LENGTH } from '@/lib/format';

export default function CategoryEditScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; mode?: 'new' | 'edit' }>();
  const isNew = params.mode !== 'edit';
  const categoryId = params.id ? Number(params.id) : null;

  const [description, setDescription] = useState('');
  const [itemCount, setItemCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew || categoryId === null) return;
    let cancelled = false;
    getCategory(db, categoryId).then((row) => {
      if (cancelled) return;
      if (row) {
        setDescription(row.Description);
        setItemCount(row.ItemCount);
      } else {
        setError('This category no longer exists.');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [db, isNew, categoryId]);

  async function save() {
    const text = description.trim();
    if (!text) return setError('Description is required.');
    if (text.length > MAX_DESCRIPTION_LENGTH)
      return setError(`Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`);

    setSaving(true);
    setError(null);
    try {
      const existing = await findCategoryByDescription(db, text);
      if (existing && existing.ID !== categoryId) {
        setError(`A category called "${existing.Description}" already exists.`);
        return;
      }
      if (isNew || categoryId === null) {
        await insertCategory(db, text);
      } else {
        await updateCategory(db, categoryId, text);
      }
      router.back();
    } catch (e) {
      setError(`Could not save: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'Add category' : 'Edit category' }} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <Card>
          <Field
            label="Description"
            value={description}
            onChangeText={setDescription}
            maxLength={MAX_DESCRIPTION_LENGTH}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={save}
          />
          {itemCount !== null && (
            <Text style={ui.subtitle}>
              {itemCount} stock item{itemCount === 1 ? '' : 's'} in this category.
            </Text>
          )}
          {error && <Text style={ui.error}>{error}</Text>}
          <Button title={isNew ? 'Add category' : 'Save changes'} icon="save-outline" onPress={save} busy={saving} />
        </Card>
      )}
    </ScrollView>
  );
}
