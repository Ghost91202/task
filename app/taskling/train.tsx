import React, { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { AvatarRig } from '../../components/taskling/AvatarRig';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useTimerStore } from '../../stores/timerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import type { TasklingAnimationState } from '../../types/taskling';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type LabMode = 'vocab' | 'rules' | 'routines' | 'quiz';

export default function TasklingTrainScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const snapshot = useTasklingStore((s) => s.snapshot);
  const vocabulary = useTasklingStore((s) => s.intelligence.vocabulary);
  const teachInstruction = useTasklingStore((s) => s.teachInstruction);
  const teachWord = useTasklingStore((s) => s.teachWord);
  const saveRoutine = useTasklingStore((s) => s.saveRoutine);
  const markRoutineUsed = useTasklingStore((s) => s.markRoutineUsed);
  const deleteRoutine = useTasklingStore((s) => s.deleteRoutine);
  const forgetPreference = useTasklingStore((s) => s.forgetPreference);
  const undoLastTraining = useTasklingStore((s) => s.undoLastTraining);

  const [mode, setMode] = useState<LabMode>('vocab');
  const [avatarAnim, setAvatarAnim] = useState<TasklingAnimationState>('listening');
  const [avatarBubble, setAvatarBubble] = useState('Ready to learn with you!');

  const [vocabTerm, setVocabTerm] = useState('');
  const [vocabMeaning, setVocabMeaning] = useState('');
  const [instruction, setInstruction] = useState('');
  const [routineName, setRoutineName] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [focusMins, setFocusMins] = useState('45');
  const [quizQuery, setQuizQuery] = useState('');

  const identity = snapshot?.identity;

  const handleTeachWord = async () => {
    if (!vocabTerm.trim() || !vocabMeaning.trim()) return;
    setAvatarAnim('writing');
    await teachWord(vocabTerm, vocabMeaning);
    setAvatarBubble(`Wrote "${vocabTerm.trim()}" into my notebook!`);
    setVocabTerm('');
    setVocabMeaning('');
    setTimeout(() => setAvatarAnim('celebrating'), 500);
  };

  const handleTeachRule = async () => {
    if (!instruction.trim()) return;
    setAvatarAnim('thinking');
    const session = await teachInstruction(instruction);
    if (session) {
      setAvatarBubble(session.confirmationResponse);
      setInstruction('');
      setAvatarAnim('celebrating');
    }
  };

  const handleSaveRoutine = async () => {
    const cleanName = routineName.trim() || `${subject} Practice`;
    const mins = Math.max(5, Math.min(180, Number(focusMins) || 45));
    await saveRoutine({
      name: cleanName,
      triggerPhrase: `Let's do ${cleanName}`,
      category: 'study',
      steps: [
        { id: 's1', actionType: 'select_subject', label: `Select ${subject}`, params: { subject } },
        { id: 's2', actionType: 'start_focus_timer', label: `${mins}-minute focus`, params: { minutes: mins } },
      ],
    });
    setRoutineName('');
    setAvatarAnim('celebrating');
    setAvatarBubble(`Saved routine "${cleanName}"!`);
  };

  const handleQuiz = () => {
    const q = quizQuery.trim().toLowerCase();
    if (!q) return;
    setAvatarAnim('thinking');
    const wordHit = Object.entries(vocabulary).find(([k]) => k.toLowerCase().includes(q));
    if (wordHit) {
      setAvatarBubble(`"${wordHit[0]}" means: ${wordHit[1]}`);
      setAvatarAnim('celebrating');
      return;
    }
    const rtnHit = (snapshot?.routines ?? []).find((r) => r.name.toLowerCase().includes(q));
    if (rtnHit) {
      setAvatarBubble(`I know routine "${rtnHit.name}" (${rtnHit.steps.length} steps)!`);
      setAvatarAnim('celebrating');
      return;
    }
    const prefHit = (snapshot?.preferences ?? []).find((p) => p.value.toLowerCase().includes(q));
    if (prefHit) {
      setAvatarBubble(`You taught me: "${prefHit.value}"`);
      setAvatarAnim('celebrating');
      return;
    }
    setAvatarBubble("I don't remember that yet — teach me in Vocabulary or Rules!");
    setAvatarAnim('curious');
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Training Classroom</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Interactive Classroom Stage */}
      <View style={[styles.stage, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        {identity && <AvatarRig appearance={identity.appearance} animation={avatarAnim} size={110} />}
        <View style={[styles.speech, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{avatarBubble}</Text>
        </View>
      </View>

      {/* Activity Switcher */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.tabRow}>
        {(
          [
            { id: 'vocab', label: 'Words', icon: 'book-outline' },
            { id: 'rules', label: 'Rules', icon: 'sparkles-outline' },
            { id: 'routines', label: 'Routines', icon: 'layers-outline' },
            { id: 'quiz', label: 'Quiz', icon: 'help-circle-outline' },
          ] as const
        ).map((t) => {
          const active = mode === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              onPress={() => setMode(t.id)}
              style={[
                styles.tabChip,
                { backgroundColor: active ? colors.accent : colors.surface, borderColor: active ? colors.accent : colors.borderSubtle },
              ]}
            >
              <Ionicons name={t.icon} size={15} color={active ? '#FFFFFF' : colors.textSecondary} />
              <Text style={{ color: active ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {mode === 'vocab' && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.title, { color: colors.text }]}>
              Vocabulary Notebook ({Object.keys(vocabulary).length})
            </Text>
            <TextInput
              value={vocabTerm}
              onChangeText={setVocabTerm}
              placeholder="Word or nickname (e.g. Pomodoro)"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            />
            <TextInput
              value={vocabMeaning}
              onChangeText={setVocabMeaning}
              placeholder="Meaning (e.g. 25 minutes of deep study)"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            />
            <Button title="Write in Notebook" onPress={() => void handleTeachWord()} style={{ width: '100%' }} />
          </View>
        )}

        {mode === 'rules' && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.title, { color: colors.text }]}>Teach a Rule or Command</Text>
            <TextInput
              value={instruction}
              onChangeText={setInstruction}
              placeholder='e.g. "When I say deep work, start a 50-minute timer."'
              placeholderTextColor={colors.textTertiary}
              multiline
              style={[styles.input, { minHeight: 70, color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            />
            <Button title="Teach Rule" onPress={() => void handleTeachRule()} style={{ width: '100%' }} />
            {(snapshot?.trainingSessions.length ?? 0) > 0 && (
              <Button variant="ghost" title="Undo Recent Training" onPress={() => void undoLastTraining()} />
            )}
            {(snapshot?.preferences ?? []).map((p) => (
              <View key={p.id} style={[styles.itemBox, { backgroundColor: colors.surfaceSecondary }]}>
                <Text style={{ flex: 1, color: colors.text, fontSize: 13 }}>{p.value}</Text>
                <TouchableOpacity onPress={() => void forgetPreference(p.id)}>
                  <Ionicons name="close-circle-outline" size={18} color={colors.textTertiary} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {mode === 'routines' && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.title, { color: colors.text }]}>Routine Workshop</Text>
            <TextInput
              value={routineName}
              onChangeText={setRoutineName}
              placeholder="Routine name (e.g. Math Practice)"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={subject}
                onChangeText={setSubject}
                placeholder="Subject"
                placeholderTextColor={colors.textTertiary}
                style={[styles.input, { flex: 1, color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
              />
              <TextInput
                value={focusMins}
                onChangeText={setFocusMins}
                keyboardType="number-pad"
                placeholder="Mins"
                placeholderTextColor={colors.textTertiary}
                style={[styles.input, { width: 80, color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
              />
            </View>
            <Button title="Save Routine" onPress={() => void handleSaveRoutine()} style={{ width: '100%' }} />
            {(snapshot?.routines ?? []).map((r) => (
              <View key={r.id} style={[styles.itemBox, { backgroundColor: colors.surfaceSecondary }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{r.name}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{r.triggerPhrase}</Text>
                </View>
                <TouchableOpacity
                  onPress={async () => {
                    await markRoutineUsed(r.id);
                    const timer = useTimerStore.getState();
                    timer.selectMode('custom', Number(r.steps[1]?.params?.minutes ?? 45));
                    timer.setNotes(r.name);
                    router.push('/(tabs)/timer' as never);
                  }}
                >
                  <Ionicons name="play-circle" size={24} color={colors.accent} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => void deleteRoutine(r.id)}>
                  <Ionicons name="trash-outline" size={18} color={colors.textTertiary} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {mode === 'quiz' && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.title, { color: colors.text }]}>Knowledge Challenge</Text>
            <TextInput
              value={quizQuery}
              onChangeText={setQuizQuery}
              placeholder="Test a keyword, word, or routine..."
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            />
            <Button title="Test Recall" onPress={handleQuiz} style={{ width: '100%' }} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '800' },
  stage: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: Spacing.base, marginBottom: Spacing.sm, padding: Spacing.sm, borderRadius: BorderRadius.xl, borderWidth: 1 },
  speech: { flex: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
  tabRow: { paddingHorizontal: Spacing.base, paddingBottom: Spacing.sm, gap: 8, alignItems: 'center' },
  tabChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: BorderRadius.full, borderWidth: 1, alignSelf: 'flex-start' },
  scroll: { padding: Spacing.base, gap: Spacing.md, paddingBottom: 48 },
  card: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base, gap: Spacing.sm },
  title: { fontSize: Typography.fontSize.base, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: 10, fontSize: Typography.fontSize.sm },
  itemBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: Spacing.md, borderRadius: BorderRadius.lg },
});
