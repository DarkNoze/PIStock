import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';

import { DATABASE_NAME, migrateDbIfNeeded } from '@/db/schema';
import { CurrentEventProvider } from '@/lib/currentEvent';

export default function RootLayout() {
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDbIfNeeded}>
      <CurrentEventProvider>
        <StatusBar style="dark" />
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="stock-edit" options={{ title: 'Stock item', presentation: 'modal' }} />
          <Stack.Screen name="event-edit" options={{ title: 'Event', presentation: 'modal' }} />
          <Stack.Screen name="categories" options={{ title: 'Stock categories' }} />
          <Stack.Screen name="category-edit" options={{ title: 'Category', presentation: 'modal' }} />
          <Stack.Screen name="sale-detail" options={{ title: 'Sale' }} />
          <Stack.Screen name="terms" options={{ title: 'Terms and Conditions' }} />
        </Stack>
      </CurrentEventProvider>
    </SQLiteProvider>
  );
}
