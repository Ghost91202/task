import React, { useEffect, useState } from 'react';
import { AppState, Pressable, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTasklingStore } from '../../stores/tasklingStore';
import { getDb } from '../../database/localDb';
import { allowanceHistory } from '../../modules/digital-wellbeing';
import { useSettingsStore } from '../../stores/settingsStore';
import { useAuthStore } from '../../stores/authStore';
import { periodStart, summarize, type Facts, type Period } from '../../utils/fortressInsights';
import { ProgressBar } from '../ui/ProgressBar';
import { ProgressRing } from '../ui/ProgressRing';
import { SegmentedControl } from '../ui/SegmentedControl';
import { AppText as Text } from '../ui/AppText';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { FocusSharing } from './FocusSharing';

const formatDur = (n: number) =>
  n < 60 ? `${n}s` : `${Math.floor(n / 3600)}h ${Math.floor(n / 60) % 60}m`;

const PERIOD_OPTIONS: { id: Period; label: string }[] = [
  { id: 'Day', label: 'Day' },
  { id: 'Week', label: 'Week' },
  { id: 'Month', label: 'Month' },
  { id: 'Year', label: 'Year' },
];

export function FortressInsights({ owner }: { owner: string }) {
  const colors = useSettingsStore((s) => s.colors);
  const user = useAuthStore((s) => s.user);
  const companion = useTasklingStore((s) => s.snapshot?.identity);
  const coach = companion?.userId === owner && companion.controls.enabled ? companion.name : null;
  const goal = user?.id === owner ? user.daily_goal_minutes : 0;

  const [period, setPeriod] = useState<Period>('Week');
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState('');
  const [showMethod, setShowMethod] = useState(false);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let current = true;
    let request = 0;
    async function refresh() {
      const id = ++request;
      const today = new Date();
      const since = periodStart(period, today, offset - 1).toISOString().slice(0, 10);
      try {
        const db = await getDb();
        const [sessions, commitments, tasks, history] = await Promise.all([
          db.getAllAsync<Facts['sessions'][number]>(
            "SELECT id,start_time,duration_seconds FROM local_sessions WHERE user_id=? AND status='completed' AND session_type!='break' AND start_time>=?",
            owner,
            since
          ),
          db.getAllAsync<Facts['commitments'][number]>(
            'SELECT started_at,completed FROM local_detox_sessions WHERE user_id=? AND started_at>=? AND ended_at IS NOT NULL',
            owner,
            since
          ),
          db.getAllAsync<Facts['tasks'][number]>(
            'SELECT due_at,completed_at FROM local_study_tasks WHERE user_id=? AND due_at>=?',
            owner,
            since
          ),
          allowanceHistory(owner).catch(() => null),
        ]);
        if (current && id === request) {
          setFacts({ sessions, commitments, tasks, history });
          setNow(today);
          setError(false);
        }
      } catch {
        if (current && id === request) setError(true);
      }
    }
    void refresh();
    const listener = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    const tick = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 60000);
    return () => {
      current = false;
      listener.remove();
      clearInterval(tick);
    };
  }, [owner, offset, period]);

  const report = facts && summarize(facts, period, now, offset, goal);
  const prev = facts && summarize(facts, period, now, offset - 1, goal);
  const days = report ? [...report.days] : [];
  const label = days.length === 1 ? days[0][0] : `${days[0]?.[0] ?? ''} – ${days.at(-1)?.[0] ?? ''}`;
  const maxSeconds = Math.max(1, ...days.map(([, n]) => n), (goal || 60) * 60);
  const deltaSeconds = report && prev ? report.seconds - prev.seconds : 0;

  return (
    <View style={styles.root}>
      {/* Period Selector + Navigation */}
      <View style={styles.periodWrap}>
        <SegmentedControl
          options={PERIOD_OPTIONS}
          selectedId={period}
          onSelect={(p) => {
            if (period === p && !offset) return;
            select('');
            setFacts(null);
            setPeriod(p);
            setOffset(0);
          }}
        />
        <View style={styles.navRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Previous period"
            onPress={() => {
              select('');
              setFacts(null);
              setOffset(offset - 1);
            }}
            style={[styles.navBtn, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.navLabelCol}>
            <Text style={[styles.navLabel, { color: colors.text }]} numberOfLines={1}>
              {offset === 0 ? `This ${period.toLowerCase()}` : label}
            </Text>
            <Text style={{ fontSize: 11, color: colors.textTertiary }} numberOfLines={1}>
              {offset === 0 ? label : 'Local records'}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Next period"
            disabled={!offset}
            onPress={() => {
              select('');
              setFacts(null);
              setOffset(offset + 1);
            }}
            style={[styles.navBtn, { backgroundColor: colors.surface, opacity: offset ? 1 : 0.4 }]}
          >
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      {error ? (
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <Text style={{ fontSize: 13, color: colors.warning }}>
            Local records unavailable. Reopen Insights to retry.
          </Text>
        </View>
      ) : !report || !prev ? (
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <Text style={{ fontSize: 13, color: colors.textSecondary }}>Reading local history…</Text>
        </View>
      ) : (
        <>
          {/* Focus Overview Hero */}
          <View style={[styles.card, { backgroundColor: colors.surface }]}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                  Total focus time
                </Text>
                <Text
                  tabularNums
                  style={{ fontSize: 34, fontWeight: '800', color: colors.text, letterSpacing: -0.8, marginTop: 2 }}
                >
                  {formatDur(report.seconds)}
                </Text>
              </View>
              {report.count > 0 && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Share focus summary"
                  onPress={() =>
                    void Share.share({
                      message: `7ask · ${label} · ${formatDur(report.seconds)} focused across ${report.count} sessions.`,
                    }).catch(() => setError(true))
                  }
                  style={[styles.sharePill, { backgroundColor: colors.surfaceSecondary }]}
                >
                  <Ionicons name="share-outline" size={14} color={colors.text} />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>Share</Text>
                </TouchableOpacity>
              )}
            </View>

            {prev.count > 0 && (
              <Text style={{ fontSize: 12, color: deltaSeconds >= 0 ? colors.success : colors.textSecondary }}>
                {deltaSeconds >= 0 ? '+' : '−'}
                {formatDur(Math.abs(deltaSeconds))} vs previous {period.toLowerCase()}
              </Text>
            )}

            <View style={styles.statsRow}>
              {[
                { label: 'Sessions', value: String(report.count) },
                { label: 'Daily avg', value: formatDur(Math.round(report.seconds / Math.max(1, days.length))) },
                { label: 'Longest', value: formatDur(report.longest) },
                { label: 'Best streak', value: `${report.best}d` },
              ].map((stat) => (
                <View key={stat.label} style={[styles.statPill, { backgroundColor: colors.surfaceSecondary }]}>
                  <Text tabularNums style={{ fontSize: 14, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                    {stat.value}
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.textSecondary }} numberOfLines={1}>
                    {stat.label}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Visual Activity Bar Chart (Week/Day) or Consistency Heatmap (Month/Year) */}
          <View style={[styles.card, { backgroundColor: colors.surface }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                {period === 'Week' || period === 'Day' ? 'Focus activity' : 'Consistency heatmap'}
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
                {selected ? `${selected} · ${formatDur(report.days.get(selected) ?? 0)}` : 'Tap a day'}
              </Text>
            </View>

            {period === 'Week' || period === 'Day' ? (
              <View style={styles.barRow}>
                {days.map(([day, secs]) => {
                  const pct = secs > 0 ? Math.max(8, Math.round((secs / maxSeconds) * 76)) : 4;
                  const isSel = day === selected;
                  return (
                    <Pressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={`${day} ${formatDur(secs)}`}
                      onPress={() => select(isSel ? '' : day)}
                      style={styles.barCol}
                    >
                      <View style={styles.barTrack}>
                        <View
                          style={{
                            width: days.length === 1 ? 36 : 20,
                            height: pct,
                            borderRadius: 8,
                            backgroundColor: isSel
                              ? colors.highlight
                              : secs > 0
                                ? colors.accent
                                : colors.surfaceSecondary,
                          }}
                        />
                      </View>
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: isSel ? '700' : '500',
                          color: isSel ? colors.text : colors.textSecondary,
                        }}
                      >
                        {day.slice(-2)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={styles.heatWrap}>
                {days.map(([day, secs]) => {
                  const isSel = day === selected;
                  return (
                    <Pressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={`${day} ${formatDur(secs)}`}
                      onPress={() => select(isSel ? '' : day)}
                      style={{
                        width: period === 'Year' ? 12 : 28,
                        height: period === 'Year' ? 12 : 28,
                        borderRadius: period === 'Year' ? 3 : 7,
                        backgroundColor: secs > 0 ? colors.accent : colors.surfaceSecondary,
                        opacity: secs > 0 ? Math.min(1, 0.35 + secs / Math.max(1, (goal || 60) * 60)) : 1,
                        borderWidth: isSel ? 2 : 0,
                        borderColor: colors.highlight,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {period !== 'Year' && (
                        <Text style={{ fontSize: 10, color: secs > 0 ? colors.onAccent : colors.textTertiary }}>
                          {+day.slice(-2)}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* Visual Focus Score Gauge */}
          <View style={[styles.card, { backgroundColor: colors.surface }]}>
            <View style={styles.scoreRow}>
              <ProgressRing
                size={84}
                strokeWidth={7}
                progress={report.score !== null ? report.score / 100 : 0}
                color={report.score !== null ? colors.accent : colors.surfaceSecondary}
                backgroundColor={colors.surfaceSecondary}
              >
                <Text tabularNums style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
                  {report.score !== null ? report.score : '—'}
                </Text>
                <Text style={{ fontSize: 9.5, color: colors.textSecondary }}>
                  {report.score !== null ? 'Score' : 'No data'}
                </Text>
              </ProgressRing>
              <View style={{ flex: 1, gap: 8 }}>
                {report.components.map((c) => (
                  <View key={c.name} style={{ gap: 3 }}>
                    <View style={styles.rowBetween}>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>{c.name}</Text>
                      <Text tabularNums style={{ fontSize: 11.5, color: colors.textSecondary }}>
                        {c.value === null ? 'No data' : `${Math.round(c.value * 100)}%`}
                      </Text>
                    </View>
                    <ProgressBar progress={c.value ?? 0} height={4} />
                  </View>
                ))}
              </View>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded: showMethod }}
              onPress={() => setShowMethod((v) => !v)}
              style={styles.methodToggle}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                How Focus Score is calculated
              </Text>
              <Ionicons
                name={showMethod ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.textTertiary}
              />
            </TouchableOpacity>
            {showMethod && (
              <Text style={{ fontSize: 12, lineHeight: 17, color: colors.textTertiary }}>
                Uses available component weights only. Daily goal: {goal || 'unset'} min (capped each day). Missing monitoring never lowers your score.
              </Text>
            )}
          </View>

          {/* Structured Protection History Timeline */}
          <View style={[styles.card, { backgroundColor: colors.surface }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Protection timeline</Text>
            {[
              {
                icon: 'timer-outline' as const,
                title: 'Countdowns completed',
                value: `${report.completed} of ${report.attempts}`,
                tint: colors.accent,
              },
              ...(report.recorded
                ? [
                    {
                      icon: 'shield-checkmark-outline' as const,
                      title: 'Block screens shown',
                      value: String(report.blocks),
                      tint: colors.highlight,
                    },
                    {
                      icon: 'time-outline' as const,
                      title: 'Temporary passes granted',
                      value: `${report.requests} (${formatDur(report.granted)})`,
                      tint: colors.secondary,
                    },
                    {
                      icon: 'layers-outline' as const,
                      title: 'Mixed-window observations',
                      value: String(report.mixed),
                      tint: colors.textSecondary,
                    },
                    {
                      icon: 'exit-outline' as const,
                      title: 'Emergency exits',
                      value: String(report.emergency),
                      tint: colors.warning,
                    },
                  ]
                : []),
            ].map((item, idx, arr) => (
              <View
                key={item.title}
                style={[
                  styles.timelineRow,
                  idx < arr.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: colors.borderSubtle,
                  },
                ]}
              >
                <View style={[styles.timelineIcon, { backgroundColor: colors.surfaceSecondary }]}>
                  <Ionicons name={item.icon} size={16} color={item.tint} />
                </View>
                <Text style={{ flex: 1, fontSize: 13, fontWeight: '500', color: colors.text }}>
                  {item.title}
                </Text>
                <Text tabularNums style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                  {item.value}
                </Text>
              </View>
            ))}

            {!report.recorded ? (
              <Text style={{ fontSize: 12, color: colors.textTertiary, lineHeight: 17 }}>
                No Shield events recorded for this period. Historical monitoring coverage is unknown.
              </Text>
            ) : report.peak !== null && report.blocks >= 3 && report.recorded >= 2 ? (
              <View style={[styles.insightPill, { backgroundColor: colors.accentLight }]}>
                <Ionicons name="sparkles-outline" size={14} color={colors.accent} />
                <Text style={{ flex: 1, fontSize: 12, color: colors.accent, fontWeight: '600' }}>
                  {coach ? `${coach}: ` : ''}Most block screens occur near {report.peak}:00. Try a shorter focus block before that hour.
                </Text>
              </View>
            ) : null}
          </View>
        </>
      )}

      {user?.id === owner && <FocusSharing owner={owner} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.md },
  periodWrap: { gap: Spacing.sm },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  navBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLabelCol: { flex: 1, alignItems: 'center', minWidth: 0 },
  navLabel: { fontSize: 14, fontWeight: '700' },
  card: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.base,
    gap: Spacing.sm,
  },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  sharePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
  },
  statsRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  statPill: {
    flex: 1,
    borderRadius: BorderRadius.lg,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    gap: 6,
  },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { height: 80, justifyContent: 'flex-end', alignItems: 'center' },
  heatWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  methodToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 10,
  },
  timelineIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: Spacing.sm,
    borderRadius: BorderRadius.lg,
  },
});
