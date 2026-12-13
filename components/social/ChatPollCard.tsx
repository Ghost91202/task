import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { useToastStore } from '../ui/Toast';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius } from '../../theme/spacing';

interface ChatPollCardProps {
  pollId: string;
  question: string;
  options: string[];
  allowMultiple?: boolean;
  isAnonymous?: boolean;
  expiresAt?: string | null;
}

export function ChatPollCard({
  pollId,
  question,
  options,
  allowMultiple = false,
  isAnonymous = false,
  expiresAt,
}: ChatPollCardProps) {
  const { colors } = useSettingsStore();
  const [counts, setCounts] = useState<number[]>(() => options.map(() => 0));
  const [myVotes, setMyVotes] = useState<number[]>([]);
  const [voting, setVoting] = useState(false);

  useEffect(() => {
    if (!pollId) return;
    let active = true;
    void socialExtensionRepository.getChatPollResults(pollId).then((res) => {
      if (!active || !res) return;
      if (res.counts.length > 0) setCounts(res.counts);
      setMyVotes(res.my_votes);
    });
    return () => {
      active = false;
    };
  }, [pollId]);

  const totalVotes = counts.reduce((sum, n) => sum + (n || 0), 0);

  const handleVote = async (idx: number) => {
    if (voting) return;
    const next = allowMultiple
      ? myVotes.includes(idx)
        ? myVotes.filter((i) => i !== idx)
        : [...myVotes, idx]
      : [idx];
    if (next.length === 0) return;

    setVoting(true);
    try {
      const updated = await socialExtensionRepository.voteChatPoll(pollId, next);
      if (updated.counts.length > 0) setCounts(updated.counts);
      setMyVotes(updated.my_votes);
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to record vote.', 'error');
    } finally {
      setVoting(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}>
      <View style={styles.head}>
        <Ionicons name="bar-chart-outline" size={14} color={colors.accent} />
        <Text style={[styles.tag, { color: colors.accent }]}>
          {allowMultiple ? 'Multiple choice poll' : 'Poll'}
          {isAnonymous ? ' · Anonymous' : ''}
        </Text>
      </View>
      <Text style={[styles.question, { color: colors.text }]}>{question}</Text>
      <View style={styles.optionsCol}>
        {options.map((label, idx) => {
          const count = counts[idx] ?? 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const selected = myVotes.includes(idx);
          return (
            <TouchableOpacity
              key={`${pollId}-${idx}`}
              onPress={() => void handleVote(idx)}
              disabled={voting}
              accessibilityRole="button"
              style={[
                styles.optionBtn,
                {
                  borderColor: selected ? colors.accent : colors.borderSubtle,
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <View
                style={[
                  styles.fillBar,
                  {
                    width: `${pct}%`,
                    backgroundColor: selected ? colors.accentLight : colors.elevatedSurface,
                  },
                ]}
              />
              <View style={styles.optionRow}>
                <Text style={[styles.optionLabel, { color: colors.text }]} numberOfLines={2}>
                  {selected ? '✓ ' : ''}
                  {label}
                </Text>
                <Text style={[styles.optionPct, { color: colors.textSecondary }]}>
                  {count} ({pct}%)
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[styles.footer, { color: colors.textTertiary }]}>
        {totalVotes} vote{totalVotes === 1 ? '' : 's'}
        {expiresAt ? ` · Ends ${new Date(expiresAt).toLocaleDateString()}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 10,
    gap: 6,
    minWidth: 220,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tag: { fontSize: 11, fontWeight: '700' },
  question: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  optionsCol: { gap: 6 },
  optionBtn: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  fillBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  optionLabel: { fontSize: 13, fontWeight: '500', flex: 1 },
  optionPct: { fontSize: 11, fontWeight: '600' },
  footer: { fontSize: 11 },
});
