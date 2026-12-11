import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text } from 'react-native';

import { Markdown } from '@/components/Markdown';
import { colors, styles as ui } from '@/components/ui';
import termsAsset from '../../assets/tcsandcs.md';

async function loadTerms() {
  const asset = Asset.fromModule(termsAsset);
  await asset.downloadAsync();
  return new File(asset.localUri ?? asset.uri).text();
}

export default function TermsScreen() {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadTerms()
      .then(setText)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      {error ? (
        <Text style={ui.error}>Could not load the terms and conditions: {error}</Text>
      ) : text === null ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <Markdown source={text} />
      )}
    </ScrollView>
  );
}
