import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { ProgressBar } from '../../components/ui/ProgressBar';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  addMistakeRecord,
  addMockExam,
  addQuestionPracticeLog,
  loadAdaptiveData,
  toggleMistakeResolved,
  updateSyllabusNodeState,
  upsertSyllabusNodes,
  type AdaptiveWorkspaceData,
} from '../../repositories/adaptiveRepository';
import {
  EXAM_TEMPLATES,
  MISTAKE_CATEGORY_LABELS,
  analyzeMistakePatterns,
  analyzeMockExams,
  computeSyllabusStats,
  generateDeterministicStudyPlan,
  instantiateTemplateNodes,
  summarizeQuestionPractice,
} from '../../utils/adaptiveStudentEngine';
import type { MistakeCategory, SyllabusNodeState } from '../../types/adaptive';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { useToastStore } from '../../components/ui/Toast';

type TabId = 'syllabus' | 'plan' | 'mocks' | 'mistakes' | 'pyq';

export default function StudentAdaptiveWorkspace() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id || 'guest_user';
  const { colors } = useSettingsStore();
  const showToast = useToastStore((s) => s.show);

  const [tab, setTab] = useState<TabId>('syllabus');
  const [data, setData] = useState<AdaptiveWorkspaceData | null>(null);
  const [examDateDraft, setExamDateDraft] = useState('');
  const [dailyHoursDraft, setDailyHoursDraft] = useState('3');

  // Mock exam form
  const [mockName, setMockName] = useState('');
  const [mockTotal, setMockTotal] = useState('300');
  const [mockObtained, setMockObtained] = useState('');
  const [mockCorrect, setMockCorrect] = useState('');
  const [mockIncorrect, setMockIncorrect] = useState('');

  // Mistake form
  const [mistakeSubject, setMistakeSubject] = useState('');
  const [mistakeSummary, setMistakeSummary] = useState('');
  const [mistakeCategory, setMistakeCategory] = useState<MistakeCategory>('conceptual');

  // Question / PYQ form
  const [pyqSubject, setPyqSubject] = useState('');
  const [pyqAttempted, setPyqAttempted] = useState('20');
  const [pyqCorrect, setPyqCorrect] = useState('15');
  const [pyqYear, setPyqYear] = useState('2025');

  useEffect(() => {
    let active = true;
    void loadAdaptiveData(userId).then((loaded) => {
      if (!active) return;
      setData(loaded);
      if (loaded.activeExamDate) {
        setExamDateDraft((prev) => prev || loaded.activeExamDate || '');
      }
    });
    return () => { active = false; };
  }, [userId]);

  const chapters = useMemo(
    () => (data?.syllabusNodes ?? []).filter((n) => n.type === 'chapter' || n.type === 'topic'),
    [data?.syllabusNodes]
  );

  const syllabusStats = useMemo(
    () => computeSyllabusStats(data?.syllabusNodes ?? []),
    [data?.syllabusNodes]
  );

  const studyPlan = useMemo(() => {
    if (!data?.activeExamId || chapters.length === 0) return null;
    const hours = Math.max(0.5, Number(dailyHoursDraft) || 3);
    return generateDeterministicStudyPlan({
      examId: data.activeExamId,
      examName: data.activeExamName ?? 'Target Exam',
      examDate: examDateDraft || data.activeExamDate,
      todayDate: getCurrentLocalDate(),
      dailyAvailableMinutes: Math.round(hours * 60),
      nodes: data.syllabusNodes,
    });
  }, [chapters.length, dailyHoursDraft, data, examDateDraft]);

  const mockAnalytics = useMemo(
    () => analyzeMockExams(data?.mockExams ?? []),
    [data?.mockExams]
  );

  const mistakeAnalysis = useMemo(
    () => analyzeMistakePatterns(data?.mistakes ?? []),
    [data?.mistakes]
  );

  const pyqSummary = useMemo(
    () => summarizeQuestionPractice(data?.questionLogs ?? []),
    [data?.questionLogs]
  );

  const handleLoadTemplate = async (templateId: string) => {
    const tpl = EXAM_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const examId = `exam_${tpl.id}`;
    const nodes = instantiateTemplateNodes(tpl.id, userId, examId);
    const defaultDate = examDateDraft || getCurrentLocalDate();
    const next = await upsertSyllabusNodes(userId, examId, tpl.name, defaultDate, nodes);
    setData(next);
    setExamDateDraft(defaultDate);
    showToast(`Loaded ${tpl.shortName} starter template`, 'success');
  };

  const handleCycleChapterState = async (nodeId: string, current: SyllabusNodeState) => {
    const order: SyllabusNodeState[] = ['not_started', 'learning', 'completed', 'revision_needed'];
    const nextState = order[(order.indexOf(current) + 1) % order.length];
    const next = await updateSyllabusNodeState(userId, nodeId, { state: nextState });
    setData(next);
  };

  const handleAddMock = async () => {
    const obtained = Number(mockObtained);
    const total = Number(mockTotal);
    if (!mockName.trim() || !Number.isFinite(obtained) || !Number.isFinite(total) || total <= 0) {
      showToast('Enter mock name, total marks, and obtained marks', 'warning');
      return;
    }
    const next = await addMockExam(userId, {
      id: `mock_${Date.now()}`,
      userId,
      examName: mockName.trim(),
      takenAt: getCurrentLocalDate(),
      totalMarks: total,
      obtainedMarks: obtained,
      correct: Math.max(0, Number(mockCorrect) || 0),
      incorrect: Math.max(0, Number(mockIncorrect) || 0),
      unattempted: 0,
      timeTakenMinutes: 180,
      subjectScores: [],
      notes: '',
      createdAt: new Date().toISOString(),
    });
    setData(next);
    setMockName('');
    setMockObtained('');
    showToast('Mock exam logged', 'success');
  };

  const handleAddMistake = async () => {
    if (!mistakeSummary.trim()) {
      showToast('Enter a brief summary of the mistake', 'warning');
      return;
    }
    const next = await addMistakeRecord(userId, {
      id: `mistake_${Date.now()}`,
      userId,
      topicNodeId: null,
      subjectName: mistakeSubject.trim() || 'General',
      category: mistakeCategory,
      questionRef: '',
      summary: mistakeSummary.trim(),
      correctionNote: '',
      resolved: false,
      occurrences: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setData(next);
    setMistakeSummary('');
    showToast('Added to Mistake Notebook', 'success');
  };

  const handleAddPyq = async () => {
    const attempted = Math.max(1, Number(pyqAttempted) || 0);
    const correct = Math.min(attempted, Math.max(0, Number(pyqCorrect) || 0));
    const next = await addQuestionPracticeLog(userId, {
      id: `pyq_${Date.now()}`,
      userId,
      date: getCurrentLocalDate(),
      subjectName: pyqSubject.trim() || 'General',
      topicName: 'Practice Set',
      sourceType: 'pyq',
      pyqYear: Number(pyqYear) || null,
      attempted,
      correct,
      incorrect: attempted - correct,
      timeMinutes: Math.max(10, attempted * 2),
      createdAt: new Date().toISOString(),
    });
    setData(next);
    showToast(`Logged ${attempted} PYQ questions`, 'success');
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>Student Prep OS</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {data?.activeExamName ?? 'Choose an exam template to begin'}
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabRow}
        style={styles.tabScroll}
      >
        {(
          [
            ['syllabus', 'Syllabus'],
            ['plan', 'Study Plan'],
            ['mocks', 'Mocks'],
            ['mistakes', 'Mistakes'],
            ['pyq', 'PYQs'],
          ] as [TabId, string][]
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <TouchableOpacity
              key={id}
              onPress={() => setTab(id)}
              style={[
                styles.tabChip,
                {
                  backgroundColor: active ? colors.accent : colors.surfaceSecondary,
                  borderColor: active ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {tab === 'syllabus' && (
          <>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Syllabus completion: {syllabusStats.completionPercent}%
              </Text>
              <ProgressBar
                progress={syllabusStats.completionPercent / 100}
                color={colors.accent}
                height={8}
              />
              <Text style={[styles.muted, { color: colors.textSecondary, marginTop: 6 }]}>
                {syllabusStats.completedLeafNodes}/{syllabusStats.totalLeafNodes} completed ·{' '}
                {syllabusStats.revisionNeededLeafNodes} need revision
              </Text>
            </View>

            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
              EXAM TEMPLATES (EDITABLE STARTER OUTLINES)
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
              {EXAM_TEMPLATES.map((tpl) => (
                <TouchableOpacity
                  key={tpl.id}
                  onPress={() => void handleLoadTemplate(tpl.id)}
                  style={[styles.tplCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13 }}>{tpl.shortName}</Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 10 }}>
                    v{tpl.templateVersion} · {tpl.isVerifiedOfficial ? 'Official' : 'Unverified starter'}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {chapters.length > 0 && (
              <View style={{ gap: 6, marginTop: Spacing.sm }}>
                <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
                  CHAPTERS (TAP TO CYCLE STATUS)
                </Text>
                {chapters.map((node) => {
                  const badgeColor =
                    node.state === 'completed'
                      ? '#34A853'
                      : node.state === 'revision_needed'
                        ? '#E07A5F'
                        : node.state === 'learning'
                          ? '#5B8DEF'
                          : colors.textTertiary;
                  return (
                    <TouchableOpacity
                      key={node.id}
                      onPress={() => void handleCycleChapterState(node.id, node.state)}
                      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
                    >
                      <View style={[styles.dot, { backgroundColor: badgeColor }]} />
                      <Text style={{ flex: 1, color: colors.text, fontWeight: '600', fontSize: 13 }}>
                        {node.title}
                      </Text>
                      <Text style={{ color: badgeColor, fontSize: 11, fontWeight: '700' }}>
                        {node.state.replace('_', ' ')}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </>
        )}

        {tab === 'plan' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Deterministic Study Planner</Text>
              <Text style={[styles.muted, { color: colors.textSecondary, marginTop: 4 }]}>
                Schedules remaining topics by priority, difficulty, confidence, and a 20% revision buffer.
              </Text>
              <View style={styles.inputRow}>
                <TextInput
                  value={examDateDraft}
                  onChangeText={setExamDateDraft}
                  placeholder="Exam date (YYYY-MM-DD)"
                  placeholderTextColor={colors.textTertiary}
                  style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle, flex: 1.3 }]}
                />
                <TextInput
                  value={dailyHoursDraft}
                  onChangeText={setDailyHoursDraft}
                  keyboardType="numeric"
                  placeholder="Hrs/day"
                  placeholderTextColor={colors.textTertiary}
                  style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle, flex: 0.7 }]}
                />
              </View>
            </View>

            {studyPlan ? (
              <>
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: studyPlan.isFeasible ? colors.accentLight : '#FDECEC',
                      borderColor: studyPlan.isFeasible ? colors.accent : '#E07A5F',
                    },
                  ]}
                >
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13 }}>
                    {studyPlan.isFeasible ? 'Schedule Feasible' : 'Deadline Capacity Alert'}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                    {studyPlan.capacityMessage}
                  </Text>
                </View>

                {studyPlan.blocks.slice(0, 12).map((b) => (
                  <View
                    key={b.id}
                    style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{b.title}</Text>
                      <Text style={{ color: colors.textTertiary, fontSize: 11 }}>
                        {b.date} · {b.subjectName} · {b.reason}
                      </Text>
                    </View>
                    <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>
                      {b.durationMinutes}m
                    </Text>
                  </View>
                ))}
              </>
            ) : (
              <Text style={[styles.muted, { color: colors.textSecondary }]}>
                Load an exam template on the Syllabus tab first to generate your study plan.
              </Text>
            )}
          </View>
        )}

        {tab === 'mocks' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Mock Exam Analytics</Text>
              <Text style={[styles.muted, { color: colors.textSecondary, marginTop: 4 }]}>
                {mockAnalytics.totalMocks} logged · Avg score:{' '}
                {mockAnalytics.averageScorePercent ?? '—'}% · Latest accuracy:{' '}
                {mockAnalytics.latestAccuracyPercent ?? '—'}%
              </Text>
              <Text style={{ color: colors.textTertiary, fontSize: 10, marginTop: 4 }}>
                {mockAnalytics.disclaimer}
              </Text>
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Log Mock Exam</Text>
              <TextInput
                value={mockName}
                onChangeText={setMockName}
                placeholder="Mock name (e.g., Full Test #3)"
                placeholderTextColor={colors.textTertiary}
                style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]}
              />
              <View style={styles.inputRow}>
                <TextInput value={mockObtained} onChangeText={setMockObtained} keyboardType="numeric" placeholder="Obtained" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
                <TextInput value={mockTotal} onChangeText={setMockTotal} keyboardType="numeric" placeholder="Total" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
              </View>
              <View style={styles.inputRow}>
                <TextInput value={mockCorrect} onChangeText={setMockCorrect} keyboardType="numeric" placeholder="Correct" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
                <TextInput value={mockIncorrect} onChangeText={setMockIncorrect} keyboardType="numeric" placeholder="Incorrect" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
              </View>
              <Button title="Save Mock Result" onPress={() => void handleAddMock()} size="md" />
            </View>

            {(data?.mockExams ?? []).map((m) => (
              <View key={m.id} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{m.examName}</Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 11 }}>{m.takenAt}</Text>
                </View>
                <Text style={{ color: colors.accent, fontWeight: '800' }}>
                  {m.obtainedMarks}/{m.totalMarks}
                </Text>
              </View>
            ))}
          </View>
        )}

        {tab === 'mistakes' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Mistake Notebook ({mistakeAnalysis.unresolved} unresolved)
              </Text>
              <Text style={[styles.muted, { color: colors.textSecondary, marginTop: 4 }]}>
                {mistakeAnalysis.recommendation}
              </Text>
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
              <TextInput value={mistakeSubject} onChangeText={setMistakeSubject} placeholder="Subject" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
              <TextInput value={mistakeSummary} onChangeText={setMistakeSummary} placeholder="What went wrong?" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {(Object.keys(MISTAKE_CATEGORY_LABELS) as MistakeCategory[]).map((cat) => {
                  const selected = mistakeCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setMistakeCategory(cat)}
                      style={[
                        styles.tabChip,
                        {
                          backgroundColor: selected ? colors.accent : colors.surfaceSecondary,
                          borderColor: selected ? colors.accent : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={{ color: selected ? colors.onAccent : colors.text, fontSize: 11, fontWeight: '700' }}>
                        {MISTAKE_CATEGORY_LABELS[cat]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <Button title="Log Mistake" onPress={() => void handleAddMistake()} size="md" />
            </View>

            {(data?.mistakes ?? []).map((m) => (
              <TouchableOpacity
                key={m.id}
                onPress={async () => setData(await toggleMistakeResolved(userId, m.id))}
                style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
              >
                <Ionicons
                  name={m.resolved ? 'checkmark-circle' : 'alert-circle-outline'}
                  size={18}
                  color={m.resolved ? colors.accent : '#E07A5F'}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>{m.summary}</Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 11 }}>
                    {m.subjectName} · {MISTAKE_CATEGORY_LABELS[m.category]}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {tab === 'pyq' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Question & PYQ Tracker</Text>
              <Text style={[styles.muted, { color: colors.textSecondary, marginTop: 4 }]}>
                Total attempted: {pyqSummary.totalAttempted} · Accuracy:{' '}
                {pyqSummary.accuracyPercent ?? '—'}% · PYQs: {pyqSummary.totalPyq}
              </Text>
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
              <TextInput value={pyqSubject} onChangeText={setPyqSubject} placeholder="Subject" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
              <View style={styles.inputRow}>
                <TextInput value={pyqAttempted} onChangeText={setPyqAttempted} keyboardType="numeric" placeholder="Attempted" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
                <TextInput value={pyqCorrect} onChangeText={setPyqCorrect} keyboardType="numeric" placeholder="Correct" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
                <TextInput value={pyqYear} onChangeText={setPyqYear} keyboardType="numeric" placeholder="Year" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
              </View>
              <Button title="Log Practice Set" onPress={() => void handleAddPyq()} size="md" />
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm, gap: Spacing.sm },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '800' },
  subtitle: { fontSize: 12 },
  tabScroll: { maxHeight: 46 },
  tabRow: { paddingHorizontal: Spacing.base, gap: 8, alignItems: 'center' },
  tabChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: BorderRadius.full, borderWidth: 1 },
  body: { padding: Spacing.base, paddingBottom: 40, gap: Spacing.sm },
  card: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  muted: { fontSize: 12, lineHeight: 17 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 6 },
  tplCard: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: 12, minWidth: 128 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: BorderRadius.md, borderWidth: 1, padding: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  inputRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
});
