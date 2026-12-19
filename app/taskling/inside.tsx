import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { AvatarRig } from '../../components/taskling/AvatarRig';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { getBetaMean, getTopProbabilityEntry } from '../../features/taskling/intelligence/learning/patternLearner';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function InsideTasklingScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const snapshot = useTasklingStore((s) => s.snapshot);
  const intel = useTasklingStore((s) => s.intelligence);
  const updateLearningControls = useTasklingStore((s) => s.updateLearningControls);
  const forgetKnowledgeNode = useTasklingStore((s) => s.forgetKnowledgeNode);
  const resetIntelligence = useTasklingStore((s) => s.resetIntelligence);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const identity = snapshot?.identity;
  const topHour = getTopProbabilityEntry(intel.distributions.hourWeights);
  const subjectBeliefs = Object.entries(intel.distributions.subjectBeliefs);
  const vocabCount = Object.keys(intel.vocabulary).length;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>What {identity?.name ?? 'Avatar'} Learned</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Everyday Human-Friendly Summary */}
        <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          {identity && <AvatarRig appearance={identity.appearance} animation="thinking" size={88} />}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.title, { color: colors.text }]}>100% On-Device Memory</Text>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>
              Learns quietly from your real habits and instructions — zero cloud AI.
            </Text>
          </View>
        </View>

        <View style={styles.summaryGrid}>
          <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Ionicons name="time-outline" size={20} color={colors.accent} />
            <Text style={[styles.statValue, { color: colors.text }]}>
              {intel.distributions.focusEwma ? `${Math.round(intel.distributions.focusEwma.value)}m` : 'Learning'}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Focus rhythm</Text>
          </View>
          <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Ionicons name="sunny-outline" size={20} color={colors.accent} />
            <Text style={[styles.statValue, { color: colors.text }]}>
              {topHour ? `${topHour.key}:00` : 'Observing'}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Peak hour</Text>
          </View>
          <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Ionicons name="book-outline" size={20} color={colors.accent} />
            <Text style={[styles.statValue, { color: colors.text }]}>{vocabCount}</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Words taught</Text>
          </View>
          <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Ionicons name="flash-outline" size={20} color={colors.accent} />
            <Text style={[styles.statValue, { color: colors.text }]}>{snapshot?.routines.length ?? 0}</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Routines</Text>
          </View>
        </View>

        {/* Confirmed Preferences & Learned Subjects */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.title, { color: colors.text }]}>Confirmed & Observed Preferences</Text>
          {(snapshot?.preferences ?? []).length === 0 && subjectBeliefs.length === 0 ? (
            <Text style={[styles.sub, { color: colors.textTertiary }]}>
              Teach a preference in Training Lab or finish a few focus blocks to build evidence here.
            </Text>
          ) : (
            <>
              {(snapshot?.preferences ?? []).slice(0, 6).map((p) => (
                <Text key={p.id} style={[styles.rowText, { color: colors.text }]}>
                  • Taught: {p.value}
                </Text>
              ))}
              {subjectBeliefs.map(([subj, belief]) => (
                <Text key={subj} style={[styles.rowText, { color: colors.textSecondary }]}>
                  • Observed {subj}: {(getBetaMean(belief) * 100).toFixed(0)}% affinity ({Math.round(belief.alpha - 1)} sessions)
                </Text>
              ))}
            </>
          )}
        </View>

        {/* Learning Privacy Controls */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.title, { color: colors.text }]}>Privacy & Learning Controls</Text>
          {[
            { label: 'Pause all passive learning', val: intel.learningControls.paused, onChange: (v: boolean) => void updateLearningControls({ paused: v }) },
            { label: 'Learn preferred study hours', val: intel.learningControls.categories.studyHours, onChange: (v: boolean) => void updateLearningControls({ categories: { studyHours: v } }) },
            { label: 'Learn subject preferences', val: intel.learningControls.categories.subjects, onChange: (v: boolean) => void updateLearningControls({ categories: { subjects: v } }) },
            { label: 'Learn focus & break lengths', val: intel.learningControls.categories.durations, onChange: (v: boolean) => void updateLearningControls({ categories: { durations: v } }) },
            { label: 'Adapt suggestions from feedback', val: intel.learningControls.categories.feedbackRl, onChange: (v: boolean) => void updateLearningControls({ categories: { feedbackRl: v } }) },
          ].map((row) => (
            <View key={row.label} style={styles.toggleRow}>
              <Text style={{ color: colors.text, fontSize: 13 }}>{row.label}</Text>
              <Switch value={row.val} onValueChange={row.onChange} trackColor={{ false: colors.border, true: colors.accent }} />
            </View>
          ))}
        </View>

        {/* Collapsible Developer Diagnostics */}
        <TouchableOpacity
          onPress={() => setShowAdvanced((s) => !s)}
          style={[styles.advToggle, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
        >
          <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 13 }}>
            {showAdvanced ? 'Hide Advanced Model Inspector' : 'Show Advanced Model Inspector'}
          </Text>
          <Ionicons name={showAdvanced ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
        </TouchableOpacity>

        {showAdvanced && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>
              Classifier docs: {intel.classifier.totalDocs} · Bandit updates: {intel.bandit.totalUpdates} ·
              Nodes: {intel.knowledgeGraph.nodes.length} · Tombstones: {intel.knowledgeGraph.deletedTombstones.length}
            </Text>
            {intel.decisionLog.slice(0, 5).map((d) => (
              <View key={d.id} style={[styles.nodeRow, { backgroundColor: colors.surfaceSecondary }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>
                    {d.arm} ({d.contextBucket}) {d.rewarded ? `· reward ${d.rewardValue}` : '· pending'}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textTertiary }}>{d.reason}</Text>
                </View>
              </View>
            ))}
            {intel.knowledgeGraph.nodes.slice(0, 8).map((node) => (
              <View key={node.id} style={[styles.nodeRow, { backgroundColor: colors.surfaceSecondary }]}>
                <Text style={{ flex: 1, fontSize: 12, color: colors.text }}>
                  {node.label} {node.value ? `→ ${node.value}` : ''} ({node.source})
                </Text>
                <TouchableOpacity onPress={() => void forgetKnowledgeNode(node.id)}>
                  <Ionicons name="trash-outline" size={16} color={colors.textTertiary} />
                </TouchableOpacity>
              </View>
            ))}
            <Button
              variant="secondary"
              title="Reset Local Intelligence"
              onPress={() => void resetIntelligence()}
              style={{ width: '100%' }}
            />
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
  scroll: { padding: Spacing.base, gap: Spacing.md, paddingBottom: 48 },
  heroCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.md },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statTile: { width: '48.6%', borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.md, gap: 4 },
  statValue: { fontSize: Typography.fontSize.xl, fontWeight: '800' },
  statLabel: { fontSize: 12 },
  card: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base, gap: Spacing.sm },
  title: { fontSize: Typography.fontSize.base, fontWeight: '800' },
  sub: { fontSize: 12, lineHeight: 17 },
  rowText: { fontSize: 13, lineHeight: 19 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  advToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.md },
  nodeRow: { flexDirection: 'row', alignItems: 'center', padding: Spacing.sm, borderRadius: BorderRadius.md },
});
