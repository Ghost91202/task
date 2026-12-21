import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { loadAdaptiveData, recordShutdownRitual } from '../../repositories/adaptiveRepository';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { useToastStore } from '../../components/ui/Toast';

export default function ShutdownRitualScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id || 'guest_user';
  const { colors } = useSettingsStore();
  const showToast = useToastStore((s) => s.show);
  const todayKey = getCurrentLocalDate();

  const [completedOutcomes, setCompletedOutcomes] = useState(0);
  const [unfinishedOutcomes, setUnfinishedOutcomes] = useState(0);
  const [unresolvedThought, setUnresolvedThought] = useState('');
  const [tomorrow1, setTomorrow1] = useState('');
  const [tomorrow2, setTomorrow2] = useState('');
  const [tomorrow3, setTomorrow3] = useState('');

  useEffect(() => {
    void loadAdaptiveData(userId).then((data) => {
      const todayItems = data.bigThree.filter((b) => b.date === todayKey);
      setCompletedOutcomes(todayItems.filter((b) => b.completed).length);
      setUnfinishedOutcomes(todayItems.filter((b) => !b.completed).length);
    });
  }, [todayKey, userId]);

  const handleCloseDay = async () => {
    await recordShutdownRitual(userId, {
      id: `shutdown_${todayKey}`,
      userId,
      date: todayKey,
      completedOutcomesCount: completedOutcomes,
      unfinishedTasksCount: unfinishedOutcomes,
      unresolvedThought: unresolvedThought.trim(),
      tomorrowBigThree: [tomorrow1, tomorrow2, tomorrow3].map((s) => s.trim()).filter(Boolean),
      workDurationMinutes: 0,
      afterHoursShieldRecommended: true,
      completedAt: new Date().toISOString(),
    });
    showToast('Workday closed. Enjoy your evening.', 'success');
    router.back();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Shutdown Ritual</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Today’s Snapshot</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}>
            {completedOutcomes} Big 3 completed · {unfinishedOutcomes} unfinished
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Park unresolved thoughts</Text>
          <TextInput
            value={unresolvedThought}
            onChangeText={setUnresolvedThought}
            placeholder="Write anything still on your mind so you can disconnect..."
            placeholderTextColor={colors.textTertiary}
            multiline
            style={[styles.input, { minHeight: 72, color: colors.text, borderColor: colors.borderSubtle }]}
          />
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Draft tomorrow’s Big 3</Text>
          <TextInput value={tomorrow1} onChangeText={setTomorrow1} placeholder="1. Most valuable outcome" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
          <TextInput value={tomorrow2} onChangeText={setTomorrow2} placeholder="2. Second priority" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
          <TextInput value={tomorrow3} onChangeText={setTomorrow3} placeholder="3. Third priority" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
        </View>

        <Button title="Close Workday" onPress={() => void handleCloseDay()} size="lg" />
        <Text style={{ color: colors.textTertiary, fontSize: 11, textAlign: 'center' }}>
          After Hours Shield can be toggled inside Smart Shield — never activated silently.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: Spacing.base, gap: Spacing.sm },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '800' },
  body: { padding: Spacing.base, gap: Spacing.md, paddingBottom: 40 },
  card: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
});
