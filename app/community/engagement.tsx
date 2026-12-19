import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { FlowCard } from '../../components/ui/FlowCard';
import { ListRow } from '../../components/ui/ListRow';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import {
  ENCOURAGEMENT_OPTIONS,
  engagementRepository,
  type EncouragementKind,
} from '../../repositories/engagementRepository';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { AccountabilityPartner, StudyChallenge } from '../../types/messaging';
import type { ConnectionSummary } from '../../types/social';

export default function CommunityEngagementScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();
  const userId = user?.id ?? '';

  const [ partners, setPartners ] = useState<AccountabilityPartner[]>( [] );
  const [ challenges, setChallenges ] = useState<StudyChallenge[]>( [] );
  const [ friends, setFriends ] = useState<ConnectionSummary[]>( [] );
  const [ inviteOpen, setInviteOpen ] = useState( false );
  const [ challengeOpen, setChallengeOpen ] = useState( false );
  const [ encouragePeer, setEncouragePeer ] = useState<AccountabilityPartner | null>( null );

  const [ challengeTitle, setChallengeTitle ] = useState( '' );
  const [ challengeScope, setChallengeScope ] = useState<StudyChallenge[ 'scope' ]>( 'friends' );
  const [ targetMinutes, setTargetMinutes ] = useState( 300 );
  const [ loadError, setLoadError ] = useState<string | null>( null );

  const loadAll = useCallback( async () => {
    if ( isGuest || !userId ) return;
    setLoadError( null );
    const results = await Promise.allSettled( [
      engagementRepository.getAccountabilityPartners( userId ),
      engagementRepository.getChallenges( userId ),
      socialProfileRepository.getConnectionsOverview( userId ),
    ] );
    if ( results[ 0 ].status === 'fulfilled' ) setPartners( results[ 0 ].value );
    if ( results[ 1 ].status === 'fulfilled' ) {
      setChallenges( results[ 1 ].value );
    } else {
      setLoadError(
        results[ 1 ].reason instanceof Error
          ? results[ 1 ].reason.message
          : 'Could not load study challenges.'
      );
    }
    if ( results[ 2 ].status === 'fulfilled' ) setFriends( results[ 2 ].value.friends );
  }, [ isGuest, userId ] );

  useFocusEffect(
    useCallback( () => {
      void loadAll();
    }, [ loadAll ] )
  );

  const handleCreateChallenge = async () => {
    if ( !userId || !challengeTitle.trim() ) {
      useToastStore.getState().show( 'Enter a challenge title.', 'warning' );
      return;
    }
    try {
      await engagementRepository.createChallenge( {
        creatorId: userId,
        title: challengeTitle,
        scope: challengeScope,
        targetMinutes,
        targetSessions: 5,
        targetDays: 3,
      } );
      setChallengeTitle( '' );
      setChallengeOpen( false );
      useToastStore.getState().show( 'Study challenge created.', 'success' );
      await loadAll();
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to create challenge.', 'error' );
    }
  };

  const handleEncourage = async ( kind: EncouragementKind ) => {
    if ( !userId || !encouragePeer ) return;
    try {
      await engagementRepository.sendEncouragement( userId, encouragePeer.peer_id, kind );
      setEncouragePeer( null );
      useToastStore.getState().show( 'Encouragement sent.', 'success' );
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to send encouragement.', 'error' );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.title, { color: colors.text } ]}>Challenges &amp; Partners</Text>
        <View style={{ width: TouchTarget.minimum }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <FlowCard variant="aurora" radius="hero" style={styles.heroCard}>
          <Text style={[ styles.eyebrow, { color: colors.accent } ]}>COLLABORATIVE CONSISTENCY</Text>
          <Text style={[ styles.heroTitle, { color: colors.text } ]}>Meaningful study momentum</Text>
          <Text style={[ styles.heroSub, { color: colors.textSecondary } ]}>
            Set shared weekly goals with approved friends and celebrate genuine completed focus sessions.
          </Text>
          <View style={styles.heroActions}>
            <Button title="New challenge" size="sm" onPress={() => setChallengeOpen( true )} style={{ flex: 1 }} />
            <Button title="Add partner" size="sm" variant="outline" onPress={() => setInviteOpen( true )} style={{ flex: 1 }} />
          </View>
        </FlowCard>

        <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Accountability partners</Text>
        {partners.length === 0 ? (
          <EmptyState
            icon="🤝"
            title="No accountability partners yet"
            description="Pair with an approved friend for voluntary check-ins and supportive encouragement."
          />
        ) : (
          partners.map( ( p ) => {
            const peerName = p.peer_display_name || ( p.peer_username ? `@${ p.peer_username }` : 'Study partner' );
            const isIncomingPending = p.status === 'pending' && p.partner_id === userId;
            return (
              <Card key={p.id} variant="outlined" style={styles.card}>
                <View style={styles.row}>
                  <Avatar name={peerName} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.cardTitle, { color: colors.text } ]}>{peerName}</Text>
                    <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
                      Weekly goal: {Math.round( p.weekly_goal_minutes / 60 )}h · {p.weekly_goal_days} days
                    </Text>
                  </View>
                  <Badge
                    label={p.status === 'active' ? 'Active' : 'Pending'}
                    color={colors.accent}
                    backgroundColor={colors.accentLight}
                  />
                </View>
                {isIncomingPending ? (
                  <View style={styles.btnRow}>
                    <Button
                      title="Accept"
                      size="sm"
                      onPress={() => void engagementRepository.respondPartner( p.id, 'active' ).then( loadAll )}
                    />
                    <Button
                      title="Decline"
                      size="sm"
                      variant="outline"
                      onPress={() => void engagementRepository.respondPartner( p.id, 'declined' ).then( loadAll )}
                    />
                  </View>
                ) : p.status === 'active' ? (
                  <View style={styles.btnRow}>
                    <Button
                      title="Check in"
                      size="sm"
                      variant="outline"
                      onPress={() => {
                        void engagementRepository.checkInPartner( p.id ).then( () => {
                          useToastStore.getState().show( 'Checked in for today.', 'success' );
                          void loadAll();
                        } );
                      }}
                    />
                    <Button
                      title="Encourage"
                      size="sm"
                      onPress={() => setEncouragePeer( p )}
                    />
                  </View>
                ) : null}
              </Card>
            );
          } )
        )}

        <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Study challenges</Text>
        {loadError ? (
          <Card variant="outlined" style={styles.card}>
            <Text style={[ styles.meta, { color: colors.warning } ]}>{loadError}</Text>
            <Button title="Retry" size="sm" variant="outline" onPress={() => void loadAll()} />
          </Card>
        ) : null}
        {challenges.length === 0 ? (
          <EmptyState
            icon="🏆"
            title="No active study challenges"
            description="Start a weekly focus challenge or collaborative streak with friends."
          />
        ) : (
          challenges.map( ( ch ) => {
            const pct = ch.target_minutes > 0 ? Math.min( 1, ( ch.my_progress_minutes ?? 0 ) / ch.target_minutes ) : 0;
            return (
              <Card key={ch.id} variant="outlined" style={styles.card}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.cardTitle, { color: colors.text } ]}>{ch.title}</Text>
                    <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
                      {ch.scope.toUpperCase()} · {ch.participant_count ?? 1} participant{( ch.participant_count ?? 1 ) === 1 ? '' : 's'} · Target {Math.round( ch.target_minutes / 60 )}h
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() =>
                      router.push(
                        `/share?template=focus_achievement&entityType=challenge&entityId=${ ch.id }&title=${ encodeURIComponent( ch.title ) }&metricValue=${ encodeURIComponent( `${ ch.my_progress_minutes ?? 0 }m` ) }&subtitle=${ encodeURIComponent( `Target ${ ch.target_minutes } min` ) }` as never
                      )
                    }
                    accessibilityLabel="Share challenge card"
                    style={styles.shareIconBtn}
                  >
                    <Ionicons name="share-outline" size={19} color={colors.accent} />
                  </TouchableOpacity>
                </View>
                <ProgressBar progress={pct} />
                <View style={styles.row}>
                  <Text style={[ styles.meta, { color: colors.textTertiary, flex: 1 } ]}>
                    Your verified progress: {ch.my_progress_minutes ?? 0} / {ch.target_minutes} min
                  </Text>
                  {ch.creator_id === userId ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Delete challenge"
                      onPress={() => {
                        void engagementRepository
                          .deleteChallenge( ch.id, userId )
                          .then( () => {
                            useToastStore.getState().show( 'Challenge removed.', 'info' );
                            return loadAll();
                          } )
                          .catch( ( err ) =>
                            useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to delete challenge.', 'error' )
                          );
                      }}
                      style={styles.shareIconBtn}
                    >
                      <Ionicons name="trash-outline" size={17} color={colors.danger} />
                    </TouchableOpacity>
                  ) : (
                    <Button
                      title="Leave"
                      size="sm"
                      variant="ghost"
                      onPress={() => {
                        void engagementRepository
                          .leaveChallenge( ch.id, userId )
                          .then( () => {
                            useToastStore.getState().show( 'Left challenge.', 'info' );
                            return loadAll();
                          } )
                          .catch( ( err ) =>
                            useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to leave challenge.', 'error' )
                          );
                      }}
                    />
                  )}
                </View>
              </Card>
            );
          } )
        )}
      </ScrollView>

      {/* Invite Partner Sheet */}
      <BottomSheet visible={inviteOpen} onClose={() => setInviteOpen( false )} title="Invite accountability partner">
        <View style={{ paddingBottom: Spacing.md }}>
          {friends.length === 0 ? (
            <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
              Add approved friends first in Community → Friends &amp; requests.
            </Text>
          ) : (
            friends.map( ( f ) => (
              <ListRow
                key={f.id}
                title={f.display_name || ( f.username ? `@${ f.username }` : 'Friend' )}
                subtitle={f.username ? `@${ f.username }` : undefined}
                left={<Avatar name={f.display_name || f.username || 'F'} size={34} />}
                onPress={async () => {
                  setInviteOpen( false );
                  try {
                    await engagementRepository.invitePartner( userId, f.id );
                    useToastStore.getState().show( 'Partner invitation sent.', 'success' );
                    await loadAll();
                  } catch ( err ) {
                    useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to invite.', 'error' );
                  }
                }}
              />
            ) )
          )}
        </View>
      </BottomSheet>

      {/* Create Challenge Sheet */}
      <BottomSheet visible={challengeOpen} onClose={() => setChallengeOpen( false )} title="Create study challenge">
        <View style={{ gap: Spacing.md, paddingBottom: Spacing.md }}>
          <TextInputField
            label="Challenge title"
            value={challengeTitle}
            onChangeText={setChallengeTitle}
            placeholder="e.g. Study together 3 days this week"
            maxLength={120}
          />
          <View style={styles.chipWrap}>
            {( [
              { id: 'friends', label: 'Friends' },
              { id: 'personal', label: 'Personal' },
              { id: 'subject', label: 'Subject' },
            ] as { id: StudyChallenge[ 'scope' ]; label: string }[] ).map( ( sc ) => (
              <Chip
                key={sc.id}
                label={sc.label}
                selected={challengeScope === sc.id}
                onPress={() => setChallengeScope( sc.id )}
              />
            ) )}
          </View>
          <View style={styles.chipWrap}>
            {[ 180, 300, 600, 900 ].map( ( m ) => (
              <Chip
                key={m}
                label={`${ m / 60 }h goal`}
                selected={targetMinutes === m}
                onPress={() => setTargetMinutes( m )}
              />
            ) )}
          </View>
          <Button title="Create challenge" onPress={() => void handleCreateChallenge()} />
        </View>
      </BottomSheet>

      {/* Send Encouragement Sheet */}
      <BottomSheet
        visible={Boolean( encouragePeer )}
        onClose={() => setEncouragePeer( null )}
        title="Send encouragement"
      >
        <View style={styles.chipWrap}>
          {ENCOURAGEMENT_OPTIONS.map( ( opt ) => (
            <TouchableOpacity
              key={opt.kind}
              onPress={() => void handleEncourage( opt.kind )}
              style={[ styles.encourageBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
            >
              <Text style={{ fontSize: 18 }}>{opt.emoji}</Text>
              <Text style={[ styles.cardTitle, { color: colors.text } ]}>{opt.label}</Text>
            </TouchableOpacity>
          ) )}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    minHeight: 58,
    borderBottomWidth: 1,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: Typography.fontSize.base, fontWeight: '700', textAlign: 'center' },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  heroCard: { padding: Spacing.md, gap: Spacing.xs },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  heroTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  heroSub: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  heroActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  sectionTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', marginTop: Spacing.xs },
  card: { padding: Spacing.md, gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  meta: { fontSize: Typography.fontSize.xs },
  btnRow: { flexDirection: 'row', gap: Spacing.sm },
  shareIconBtn: { padding: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, paddingBottom: Spacing.sm },
  encourageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
} );
