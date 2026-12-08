import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { FeedView } from '../../components/community/FeedView';
import { CommunityStats } from '../../components/community/CommunityStats';
import { FocusRoomPanel } from '../../components/engagement/FocusRoomPanel';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { Spacing } from '../../theme/spacing';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '../../theme/typography';

type CommunitySection = 'feed' | 'rooms' | 'leaderboard' | 'world' | 'groups';

export default function CommunityScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { status: timerStatus, isBreak } = useTimerStore();
  const userId = user?.id || 'guest_user';
  const [ section, setSection ] = useState<CommunitySection>( 'feed' );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top' ]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[ styles.title, { color: colors.text } ]}>Community</Text>
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            Study rooms, shared milestones, groups & healthy competition
          </Text>
          <View style={{flexDirection:'row', gap: 4}}>
            <Button title="Inbox" size="sm" variant="ghost" icon={<Ionicons name="notifications-outline" size={18} color={colors.accent}/>} onPress={()=>router.push('/notifications')} />
            <Button title="People" size="sm" variant="ghost" icon={<Ionicons name="person-add-outline" size={18} color={colors.accent}/>} onPress={()=>router.push('/social/connections' as never)} />
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
          {( [
            { id: 'feed', label: 'Feed' },
            { id: 'rooms', label: 'Study Rooms' },
            { id: 'leaderboard', label: 'Leaderboards' },
            { id: 'world', label: 'Focus World' },
            { id: 'groups', label: 'Groups' },
          ] as const ).map( ( item ) => (
            <Chip
              key={item.id}
              label={item.label}
              selected={section === item.id}
              onPress={() => setSection( item.id )}
            />
          ) )}
        </ScrollView>

        {section === 'feed' ? <FeedView /> : section === 'groups' ? (
          <Card variant="outlined" style={styles.card}>
            <Text style={[styles.cardTitle,{color:colors.text}]}>Study groups</Text>
            <Text style={[styles.cardBody,{color:colors.textSecondary}]}>Create a private group or join one with an invite code.</Text>
            <Button title="Open groups" onPress={()=>router.push('/groups' as never)} />
          </Card>
        ) : section === 'rooms' ? (
          <FocusRoomPanel userId={userId} timerStatus={timerStatus} isBreak={isBreak} />
        ) : <CommunityStats mode={section} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    paddingBottom: Spacing[ '4xl' ],
    gap: Spacing.md,
  },
  header: { marginBottom: Spacing.xs },
  title: { fontSize: Typography.fontSize[ '2xl' ], fontWeight: '700' },
  subtitle: { fontSize: Typography.fontSize.xs, marginTop: 2 },
  tabsRow: { gap: Spacing.xs, paddingVertical: Spacing.xs },
  card: { padding: Spacing.lg, gap: Spacing.md },
  cardTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  cardBody: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
} );
