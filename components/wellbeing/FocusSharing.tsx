import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useSettingsStore } from '../../stores/settingsStore';
import { useAuthStore } from '../../stores/authStore';
import { isUuid } from '../../utils/idUtils';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { BorderRadius, Spacing } from '../../theme/spacing';

const METRICS = {
  today: { label: "Today's focus time", icon: 'today-outline' as const },
  week: { label: 'Weekly focus time', icon: 'calendar-outline' as const },
  month: { label: 'Monthly focus time', icon: 'stats-chart-outline' as const },
  sessions: { label: 'Monthly sessions', icon: 'checkmark-done-outline' as const },
  presence: { label: 'Live study status', icon: 'radio-outline' as const },
};

const AUDIENCES: { id: string; label: string; desc: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'private', label: 'Only me', desc: 'Hidden from everyone else', icon: 'lock-closed-outline' },
  { id: 'friends', label: 'Friends', desc: 'Visible only to mutual friends', icon: 'people-outline' },
  { id: 'room', label: 'Active room', desc: 'Shared while in a study room', icon: 'school-outline' },
  { id: 'public', label: 'Public', desc: 'Visible to signed-in learners', icon: 'globe-outline' },
];

type Key = keyof typeof METRICS;
const keys = Object.keys(METRICS) as Key[];

function audienceLabel(id?: string): string {
  return AUDIENCES.find((a) => a.id === id)?.label ?? 'Only me';
}

export function FocusSharing({ owner }: { owner: string }) {
  const colors = useSettingsStore((s) => s.colors);
  const [saved, setSaved] = useState<Record<string, string> | null>(null);
  const [editingKey, setEditingKey] = useState<Key | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const connected = isSupabaseConfigured && isUuid(owner);

  useEffect(() => {
    if (!connected) return;
    let live = true;
    void (async () => {
      const { data, error: reqErr } = await supabase
        .from('focus_metric_consent')
        .select('metric,audience')
        .eq('user_id', owner);
      if (!live) return;
      if (reqErr || !data) setError('Cannot verify sharing settings. Check your connection.');
      else setSaved(Object.fromEntries(data.map((r) => [r.metric, r.audience])));
    })().catch(() => {
      if (live) setError('Sharing settings unavailable.');
    });
    return () => {
      live = false;
    };
  }, [owner, connected]);

  async function choose(metric: Key, audience: string) {
    if (busy || !saved) return;
    setBusy(true);
    setError('');
    try {
      const { error: upErr } = await supabase
        .from('focus_metric_consent')
        .upsert({ user_id: owner, metric, audience }, { onConflict: 'user_id,metric' });
      if (upErr) throw upErr;
      setSaved({ ...saved, [metric]: audience });
      setEditingKey(null);
    } catch {
      setError('Change not confirmed. Review your settings when connected.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.headerRow}>
        <View style={[styles.headerIcon, { backgroundColor: colors.accentLight }]}>
          <Ionicons name="shield-outline" size={16} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>Focus privacy</Text>
          <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
            {connected ? 'App lists & journals stay private by default' : 'Sign in to manage cloud sharing'}
          </Text>
        </View>
      </View>

      {!!error && <Text style={{ fontSize: 12, color: colors.warning }}>{error}</Text>}

      {saved &&
        keys.map((key, idx) => {
          const meta = METRICS[key];
          const current = audienceLabel(saved[key] ?? 'private');
          return (
            <TouchableOpacity
              key={key}
              accessibilityRole="button"
              accessibilityLabel={`${meta.label}, ${current}`}
              onPress={() => setEditingKey(key)}
              style={[
                styles.row,
                idx < keys.length - 1 && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: colors.borderSubtle,
                },
              ]}
            >
              <Ionicons name={meta.icon} size={18} color={colors.textSecondary} />
              <Text style={{ flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.text }}>
                {meta.label}
              </Text>
              <View style={[styles.audiencePill, { backgroundColor: colors.surfaceSecondary }]}>
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.textSecondary }}>
                  {current}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={15} color={colors.textTertiary} />
            </TouchableOpacity>
          );
        })}

      <BottomSheet
        visible={editingKey !== null}
        onClose={() => setEditingKey(null)}
        title={editingKey ? METRICS[editingKey].label : 'Visibility'}
        subtitle="Choose who can see this metric on your profile"
      >
        <View style={{ gap: Spacing.xs, paddingBottom: Spacing.md }}>
          {AUDIENCES.map((aud) => {
            const selected = editingKey ? (saved?.[editingKey] ?? 'private') === aud.id : false;
            return (
              <TouchableOpacity
                key={aud.id}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => editingKey && void choose(editingKey, aud.id)}
                style={[
                  styles.sheetOption,
                  {
                    backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary,
                  },
                ]}
              >
                <Ionicons
                  name={aud.icon}
                  size={18}
                  color={selected ? colors.accent : colors.textSecondary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{aud.label}</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>{aud.desc}</Text>
                </View>
                {selected && <Ionicons name="checkmark-circle" size={20} color={colors.accent} />}
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheet>
    </View>
  );
}

export function SharedFocus({ target }: { target: string }) {
  const viewer = useAuthStore((s) => s.user?.id);
  const focused = useIsFocused();
  const colors = useSettingsStore((s) => s.colors);
  const [snapshot, setSnapshot] = useState<{ key: string; values: string[] } | null>(null);
  const key = viewer + '|' + target;

  useEffect(() => {
    if (!focused || !isSupabaseConfigured || !viewer || !isUuid(viewer) || !isUuid(target)) return;
    let active = true;
    let request = 0;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      const ticket = ++request;
      if (AppState.currentState !== 'active') {
        setSnapshot(null);
        return;
      }
      try {
        const { data, error } = await supabase.rpc('focus_profile_summary', { target });
        if (!active || ticket !== request) return;
        if (error || !data) {
          setSnapshot(null);
          return;
        }
        const values = keys.flatMap((k) =>
          k === 'presence'
            ? []
            : Number.isSafeInteger(data[k])
              ? [METRICS[k].label + ' · ' + data[k] + (k === 'sessions' ? '' : ' min')]
              : []
        );
        const left = Date.parse(data.presence) - Date.now();
        if (left > 0) values.unshift('Focusing now');
        setSnapshot({ key, values });
        clearTimeout(expiry);
        expiry = setTimeout(() => setSnapshot(null), left > 0 ? Math.min(60000, left) : 60000);
      } catch {
        if (active && ticket === request) setSnapshot(null);
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 45000);
    const listener = AppState.addEventListener('change', () => void refresh());
    return () => {
      active = false;
      setSnapshot(null);
      clearInterval(timer);
      clearTimeout(expiry);
      listener.remove();
    };
  }, [target, viewer, focused, key]);

  if (!focused || !snapshot || snapshot.key !== key || !snapshot.values.length) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Text style={{ fontWeight: '700', color: colors.text, fontSize: 14 }}>Focus profile · UTC</Text>
      {snapshot.values.map((v) => (
        <Text key={v} style={{ color: colors.textSecondary, fontSize: 13 }}>
          {v}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.base,
    gap: Spacing.xs,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs },
  headerIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 12,
  },
  audiencePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
  },
});
