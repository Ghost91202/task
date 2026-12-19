import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useTimerStore } from '../../stores/timerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

const QUICK_PROMPTS = [
  'I want to study Mathematics',
  'आज गणित पढ़ना है',
  'What did you learn about me?',
  'Aaj maths padhna hai',
  "Don't motivate me during study",
];

export default function TasklingChatScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const identity = useTasklingStore((s) => s.snapshot?.identity);
  const chatHistory = useTasklingStore((s) => s.intelligence.chatHistory);
  const sendChatMessage = useTasklingStore((s) => s.sendChatMessage);

  const [input, setInput] = useState('');
  const [pendingAction, setPendingAction] = useState<{
    label: string;
    onConfirm: () => void;
  } | null>(null);

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text) return;
    if (!rawText) setInput('');
    setPendingAction(null);
    const reply = await sendChatMessage(text);
    if (reply?.proposedAction?.type === 'prepare_focus_session') {
      const mins = typeof reply.proposedAction.params?.minutes === 'number' ? reply.proposedAction.params.minutes : 25;
      const subj = typeof reply.proposedAction.params?.subject === 'string' ? reply.proposedAction.params.subject : 'Study';
      setPendingAction({
        label: `Prepare ${mins}-min ${subj} timer`,
        onConfirm: () => {
          const timer = useTimerStore.getState();
          timer.selectMode('custom', mins);
          timer.setNotes(`Taskling: ${subj}`);
          setPendingAction(null);
          router.push('/(tabs)/timer' as never);
        },
      });
    } else if (reply?.proposedAction?.type === 'open_screen' && typeof reply.proposedAction.params?.screen === 'string') {
      const screen = reply.proposedAction.params.screen;
      setPendingAction({
        label: `Open ${screen.replace('/(tabs)/', '').replace('/taskling/', '')}`,
        onConfirm: () => {
          setPendingAction(null);
          router.push(screen as never);
        },
      });
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            Talk to {identity?.name ?? 'Taskling'}
          </Text>
          <Text style={{ fontSize: 10, color: colors.accent, fontWeight: '700' }}>
            100% LOCAL · OFFLINE NLP
          </Text>
        </View>
        <TouchableOpacity onPress={() => router.push('/taskling/inside' as never)} accessibilityLabel="Inside My Taskling">
          <Ionicons name="analytics-outline" size={22} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll}>
          {chatHistory.length === 0 && (
            <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>Local Conversation</Text>
              <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
                Ask in English or Hinglish. Replies come only from your local memory, patterns, and
                taught vocabulary — zero cloud AI calls.
              </Text>
            </View>
          )}

          {chatHistory.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubble,
                  {
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    backgroundColor: isUser ? colors.accent : colors.surface,
                    borderColor: isUser ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: isUser ? '#FFFFFF' : colors.text, fontSize: 14, lineHeight: 20 }}>
                  {msg.text}
                </Text>
                {!isUser && msg.intent && (
                  <Text style={{ color: colors.textTertiary, fontSize: 10, marginTop: 4 }}>
                    intent: {msg.intent} ({Math.round((msg.confidence ?? 0) * 100)}%)
                  </Text>
                )}
                {!isUser && msg.canTeach && (
                  <TouchableOpacity
                    onPress={() => router.push('/taskling/train' as never)}
                    style={{ marginTop: 6 }}
                  >
                    <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>
                      Teach me in Training Lab →
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}

          {pendingAction && (
            <View style={[styles.actionCard, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}>
              <Button title={pendingAction.label} onPress={pendingAction.onConfirm} style={{ width: '100%' }} />
            </View>
          )}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.chipsRow}
        >
          {QUICK_PROMPTS.map((q) => (
            <TouchableOpacity
              key={q}
              onPress={() => void handleSend(q)}
              style={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>{q}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={[styles.inputBar, { borderTopColor: colors.borderSubtle, backgroundColor: colors.surface }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Message your Taskling..."
            placeholderTextColor={colors.textTertiary}
            onSubmitEditing={() => void handleSend()}
            style={[
              styles.input,
              { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
            ]}
          />
          <Button size="sm" title="Send" onPress={() => void handleSend()} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
  },
  headerTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  scroll: { padding: Spacing.base, gap: Spacing.sm, paddingBottom: 16 },
  emptyCard: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base, gap: 6 },
  emptyTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  emptyBody: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  bubble: {
    maxWidth: '86%',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  actionCard: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.sm,
    marginTop: 4,
  },
  chipsRow: { paddingHorizontal: Spacing.base, paddingBottom: Spacing.xs, gap: 8, alignItems: 'center' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    fontSize: Typography.fontSize.sm,
  },
});
