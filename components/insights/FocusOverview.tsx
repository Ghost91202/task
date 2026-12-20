import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Card } from '../ui/Card';
import { useSettingsStore } from '../../stores/settingsStore';
import { focusDuration, insightTimeline } from '../../utils/insightTimeline';
import type { ProductivityReport, ReportRange } from '../../utils/productivityReports';
import type { FocusInsights } from '../../utils/focusInsights';
import type { Subject } from '../../types';

interface Props {
  report: ProductivityReport;
  range: ReportRange;
  now: Date;
  insights: FocusInsights;
  subjects: Subject[];
  change: number | null;
  goal: number;
  start: () => void;
  history: (id: string | null) => void;
}

export function FocusOverview({
  report,
  range,
  now,
  insights,
  subjects,
  change,
  goal,
  start,
  history,
}: Props) {
  const c = useSettingsStore((s) => s.colors);
  const { bars, recent } = useMemo(() => insightTimeline(report, range, now), [report, range, now]);
  const [selection, select] = useState<string | null>(null);
  const selected = bars.find((b) => b.key === selection) ?? bars[bars.length - 1];
  const max = Math.max(1, ...bars.map((b) => b.seconds));
  const active = report.completedSessions > 0;
  const heading = [s.heading, { color: c.text }];
  const muted = [s.info, { color: c.textSecondary }];
  const today = recent[recent.length - 1];
  const metric = (label: string, value: string) => (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{value}</Text>
      <Text style={[s.caption,{color:c.textSecondary}]}>{label}</Text>
    </View>
  );
  const track = (ratio: number, color: string) => (
    <View style={{ height: 7, borderRadius: 5, backgroundColor: c.surfaceSecondary, overflow: 'hidden' }}>
      <View
        style={{ width: `${Math.min(1, ratio) * 100}%`, height: 7, borderRadius: 5, backgroundColor: color }}
      />
    </View>
  );
  return (
    <>
      <View style={[s.hero,{backgroundColor:c.surface}]}>
        <View style={s.row}>
          <Text style={[s.caption,{color:c.textSecondary}]}>Focus trend</Text>
          <Text style={[s.caption,{color:c.textSecondary}]}>
            {range === 'all' ? 'All time' : recent[0].label + ' – ' + today.label}
          </Text>
        </View>
        <Text tabularNums style={[s.total,{color:c.text}]}>
          {focusDuration(report.focusSeconds)}
        </Text>
        {change !== null && (
          <Text style={{ color: c.accent }}>
            {change > 0 ? '+' : ''}
            {change}% vs. previous {range} {range===1?'day':'days'}
          </Text>
        )}
        {active ? (
          <>
            <Text accessibilityLiveRegion="polite" style={[s.caption,{color:c.textSecondary}]}>
              {selected.caption} · {focusDuration(selected.seconds)}
            </Text>
            <ScrollView
              horizontal
              contentContainerStyle={{ flexGrow: 1 }}
              showsHorizontalScrollIndicator={bars.length > 7}
            >
              {bars.map((b) => (
                <TouchableOpacity
                  key={b.key}
                  accessibilityRole="button"
                  accessibilityLabel={b.caption + ', ' + focusDuration(b.seconds)}
                  accessibilityState={{ selected: b === selected }}
                  onPress={() => select(b.key)}
                  style={s.column}
                >
                  <View style={[s.rail,{backgroundColor:c.surfaceSecondary}]}>
                    <View
                      style={{
                        height: b.seconds ? Math.max(5, (b.seconds / max) * 96) : 0,
                        backgroundColor: b === selected ? c.highlight : c.accent,
                        borderRadius: 9,
                      }}
                    />
                  </View>
                  <Text style={{ fontSize: 11, color: b === selected ? c.accent : c.textSecondary }}>
                    {b.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={[s.row, { borderTopWidth: 1, borderColor: c.borderSubtle, paddingTop: 14 }]}>
              {metric('Sessions', String(report.completedSessions))}
              {metric('Active days', String(report.activeDays))}
              {metric('Average', focusDuration(report.focusSeconds / report.completedSessions))}
            </View>
          </>
        ) : (
          <>
            <Text style={[s.caption,{color:c.textSecondary}]}>Complete a focus session to see your study time and trends here.</Text>
            <TouchableOpacity accessibilityRole="button" style={[s.start,{backgroundColor:c.accent}]} onPress={start}>
              <Ionicons name="play" size={16} color={c.onAccent} />
              <Text style={{ fontWeight: '700', color: c.onAccent }}>Start focus</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
      <Card variant="outlined" style={s.card}>
        <View style={s.row}>
          <Text style={heading}>Study rhythm</Text>
          <Ionicons name="calendar-outline" color={c.accent} size={21} />
        </View>
        {range === 'all' && <Text style={muted}>Last 12 weeks</Text>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {recent.map((day) => (
            <View
              key={day.date}
              accessible
              accessibilityLabel={day.label + ', ' + focusDuration(day.seconds)}
              style={{ width: range === 7 ? '14.28%' : range === 30 ? '10%' : '6.66%', padding: 2 }}
            >
              <View
                style={{
                  aspectRatio: 1,
                  borderRadius: range === 7 ? 10 : 4,
                  backgroundColor: day.seconds ? c.accent : c.surfaceSecondary,
                  opacity: day.seconds ? 0.35 + 0.65 * Math.min(1, day.seconds / Math.max(60, goal * 60)) : 1,
                }}
              />
              {range === 7 && (
                <Text style={[muted, { textAlign: 'center', fontSize: 11 }]}>{day.weekday}</Text>
              )}
            </View>
          ))}
        </View>
        <Text style={muted}>More color means more time toward your daily goal.</Text>
        {goal > 0 && (
          <>
            <View style={s.row}>
              <Text style={{ color: c.text, fontWeight: '600' }}>Today</Text>
              <Text style={muted}>
                {focusDuration(today.seconds)} / {focusDuration(goal * 60)}
              </Text>
            </View>
            {track(today.seconds / (goal * 60), c.accent)}
          </>
        )}
        {active && (
          <Text style={muted}>
            {report.achievedGoalDays} goal {report.achievedGoalDays === 1 ? 'day' : 'days'} ·{' '}
            {report.interruptionCount} {report.interruptionCount === 1 ? 'interruption' : 'interruptions'}
            {report.completionRate !== null ? ' · ' + report.completionRate + '% completed' : ''}
          </Text>
        )}
      </Card>
      {active && (
        <>
          <Card variant="outlined" style={s.card}>
            <View style={s.row}>
              <Text style={heading}>Time by subject</Text>
              <TouchableOpacity accessibilityRole="button" hitSlop={10} onPress={() => history(null)}>
                <Text style={{ color: c.accent, fontWeight: '600' }}>All sessions</Text>
              </TouchableOpacity>
            </View>
            {report.subjectSeconds.map((item) => (
              <TouchableOpacity
                accessibilityRole="button"
                key={item.id ?? 'unassigned'}
                onPress={() => history(item.id ?? 'unassigned')}
                style={{ gap: 8, paddingVertical: 5 }}
              >
                <View style={s.row}>
                  <Text style={{ color: c.text, flex: 1, fontWeight: '600' }}>{item.name}</Text>
                  <Text style={muted}>{focusDuration(item.seconds)}</Text>
                  <Ionicons name="chevron-forward" size={15} color={c.textSecondary} />
                </View>
                {track(
                  item.seconds / Math.max(1, report.focusSeconds),
                  subjects.find((x) => x.id === item.id)?.color ?? c.accent,
                )}
              </TouchableOpacity>
            ))}
          </Card>
          <Card variant="outlined" style={s.card}>
            <Text style={heading}>Session length</Text>
            {report.durationBuckets.map((b) => (
              <View style={s.row} key={b.label}>
                <Text style={[muted, { width: 90 }]}>{b.label}</Text>
                <View style={{ flex: 1 }}>{track(b.count / report.completedSessions, c.accent)}</View>
                <Text style={{ color: c.text }}>{b.count}</Text>
              </View>
            ))}
            <Text style={heading}>Focus patterns</Text>
            {insights.hasEnoughEvidence ? (
              <>
                <Text style={muted}>
                  Your strongest day is {insights.bestWeekday}. Try starting your next session in the{' '}
                  {insights.bestStartWindow} window.
                </Text>
                {insights.averageRating !== null && (
                  <Text style={muted}>Average rating · {insights.averageRating}/5</Text>
                )}
                {insights.shortSessionObservation && (
                  <Text style={muted}>{insights.shortSessionObservation}</Text>
                )}
              </>
            ) : (
              <Text style={muted}>
                For a reliable pattern, log{' '}
                {[
                  insights.sessionsNeeded
                    ? insights.sessionsNeeded +
                      (insights.sessionsNeeded === 1 ? ' more session' : ' more sessions')
                    : '',
                  insights.minutesNeeded
                    ? insights.minutesNeeded +
                      (insights.minutesNeeded === 1 ? ' more focus minute' : ' more focus minutes')
                    : '',
                ]
                  .filter(Boolean)
                  .join(' and ')}{' '}
                in this range.
              </Text>
            )}
          </Card>
        </>
      )}
    </>
  );
}
const s = StyleSheet.create({
  hero: { backgroundColor: '#252345', borderRadius: 26, padding: 20, gap: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  total: { fontWeight: '800', color: 'white', fontSize: 40, letterSpacing: -1 },
  caption: { fontSize: 13, color: '#D4D2F1', lineHeight: 19 },
  start: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    minHeight: 46,
    borderRadius: 24,
    backgroundColor: '#8DEBD1',
  },
  column: { flex: 1, minWidth: 41, alignItems: 'center', gap: 7, paddingVertical: 6 },
  rail: { height: 96, width: 20, borderRadius: 10, justifyContent: 'flex-end', backgroundColor: '#39375C' },
  card: { padding: 18, gap: 14 },
  heading: { fontSize: 18, fontWeight: '700' },
  info: { fontSize: 13, lineHeight: 19 },
});
