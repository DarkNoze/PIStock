import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, Text, View } from 'react-native';

import { colors, styles as ui } from '@/components/ui';
import { toSqlDateTime } from '@/lib/format';

/**
 * Date and time input. iOS shows the compact inline picker; Android opens the
 * system date and time dialogs from two buttons.
 */
export function DateTimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Date;
  onChange: (date: Date) => void;
}) {
  if (Platform.OS === 'ios') {
    return (
      <View style={[ui.field, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={ui.label}>{label}</Text>
        <DateTimePicker value={value} mode="datetime" display="compact" onValueChange={(_, date) => onChange(date)} />
      </View>
    );
  }

  const open = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      value,
      mode,
      is24Hour: true,
      onValueChange: (_, date) => onChange(date),
    });

  const [datePart, timePart] = toSqlDateTime(value).split(' ');
  return (
    <View style={ui.field}>
      <Text style={ui.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable accessibilityRole="button" onPress={() => open('date')} style={[ui.input, { flex: 2 }]}>
          <Text style={{ fontSize: 16, color: colors.text }}>{datePart}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => open('time')} style={[ui.input, { flex: 1 }]}>
          <Text style={{ fontSize: 16, color: colors.text }}>{timePart.slice(0, 5)}</Text>
        </Pressable>
      </View>
    </View>
  );
}
