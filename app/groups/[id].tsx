import {MembershipRequests,requestAccess} from '../../components/adaptive/MembershipRequests';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { useToastStore } from '../../components/ui/Toast';
import { communityRepository } from '../../repositories/communityRepository';
import { engagementRepository } from '../../repositories/engagementRepository';
import { messagingRepository } from '../../repositories/messagingRepository';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { StudyEventCard } from '../../components/social/StudyEventCard';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { DOMAIN_LABELS, checkRoomOrGroupAccess } from '../../utils/domainAccess';
import { shareText } from '../../utils/shareText';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { CollaborativeStreak, StudyChallenge, StudyEventRecord } from '../../types/messaging';
import type { GroupRole, SocialPost, StudyGroup } from '../../types/social';

export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, userPersona, personaSubtype, jobRole } = useSettingsStore();
  const [ requestedAccess, setRequestedAccess ] = useState( false );

  const [ group, setGroup ] = useState<StudyGroup | null>( null );
  const [ members, setMembers ] = useState<{ user_id: string; role: GroupRole; username?: string | null; display_name?: string | null }[]>( [] );
  const [ invitations, setInvitations ] = useState<{ id: string; invite_code: string; expires_at: string; use_count: number; max_uses: number }[]>( [] );
  const [ feed, setFeed ] = useState<SocialPost[]>( [] );
  const [ groupStreaks, setGroupStreaks ] = useState<CollaborativeStreak[]>( [] );
  const [ groupEvents, setGroupEvents ] = useState<StudyEventRecord[]>( [] );
  const [ groupChallenges, setGroupChallenges ] = useState<StudyChallenge[]>( [] );

  const loadGroup = useCallback( async () => {
    if ( !id || !user?.id ) return;
    try {
      const [ details, postsRes, streaks, events, challenges ] = await Promise.all( [
        communityRepository.getGroupDetails( id ),
        communityRepository.getFeed( { userId: user.id, filter: 'group', groupId: id } ),
        socialExtensionRepository.listCollaborativeStreaks( user.id, id ).catch( () => [] ),
        socialExtensionRepository.listStudyEvents( user.id, { groupId: id } ).catch( () => [] ),
        engagementRepository.getChallenges( user.id ).catch( () => [] ),
      ] );
      setGroup( details.group );
      setMembers( details.members );
      setInvitations( details.invitations );
      setFeed( postsRes.posts );
      setGroupStreaks( streaks );
      setGroupEvents( events );
      setGroupChallenges( challenges.filter( ( c ) => c.group_id === id ) );
    } catch { }
  }, [ id, user ] );

  useFocusEffect(
    useCallback( () => {
      void loadGroup();
    }, [ loadGroup ] )
  );

  const myRole = members.find( ( m ) => m.user_id === user?.id )?.role;
  const canInvite = myRole === 'owner' || myRole === 'admin';
  const groupAccessDecision = group
    ? checkRoomOrGroupAccess( {
        user: { persona: userPersona, subtype: personaSubtype, jobRole },
        targetTitle: group.name || '',
        targetDescription: group.description ?? '',
        isAdminOrHost: canInvite,
        isAlreadyApprovedMember: Boolean( myRole ),
      } )
    : null;

  const handleGenerateInvite = async () => {
    if ( !id || !user?.id ) return;
    try {
      const code = await communityRepository.createGroupInvitation( id, user.id );
      useToastStore.getState().show( `Invite code created: ${ code }`, 'success' );
      void loadGroup();
    } catch ( error ) {
      useToastStore.getState().show( error instanceof Error ? error.message : 'Unable to generate invite.', 'error' );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]} numberOfLines={1}>
          {group?.name || 'Study Group'}
        </Text>
        <Button title="Post" size="sm" onPress={() => router.push( '/community/post-editor' as never )} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!group ? (
          <EmptyState icon="🔒" title="Group Unavailable" description="Only authorized members can view this private group." />
        ) : groupAccessDecision && !groupAccessDecision.allowed ? (
          <Card variant="outlined" style={{ padding: Spacing.lg, gap: Spacing.sm, alignItems: 'center' }}>
            <Ionicons name="shield-outline" size={32} color={colors.accent} />
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
              Domain-Restricted Group
            </Text>
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>
              {DOMAIN_LABELS[ groupAccessDecision.targetDomain ]}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center' }}>
              {groupAccessDecision.reason}
            </Text>
            <Button
              title={requestedAccess ? 'Approval Request Sent' : 'Request Admin Approval'}
              disabled={requestedAccess}
              onPress={async () => {
                try {
                  await requestAccess('group',group.id);
                  setRequestedAccess(true);
                  useToastStore.getState().show('Request sent to the administrator.','success');
                } catch {
                  useToastStore.getState().show('Request unavailable. Check your connection or contact the host.','error');
                }
              }}
              size="md"
              style={{ width: '100%' }}
            />
          </Card>
        ) : (
          <>
            <Card variant="outlined" style={styles.card}>
              <Text style={[ styles.groupTitle, { color: colors.text } ]}>{group.name}</Text>
          {canInvite && <MembershipRequests key={group.id} kind="group" target={group.id}/>}
              {group.description ? (
                <Text style={[ styles.desc, { color: colors.textSecondary } ]}>{group.description}</Text>
              ) : null}
              <Text style={[ styles.meta, { color: colors.textTertiary } ]}>
                {members.length} members · Your role: {myRole ?? 'member'}
              </Text>
              <View style={{ flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap' }}>
                <Button
                  title="Open Group Chat"
                  onPress={() => {
                    void messagingRepository
                      .ensureGroupConversation( group.id )
                      .then( ( convId ) => router.push( `/messages/${ convId }` as never ) )
                      .catch( ( err ) => {
                        useToastStore.getState().show(
                          err instanceof Error ? err.message : 'Unable to open group chat.',
                          'error'
                        );
                      } );
                  }}
                />
                <Button
                  title="Schedule Session"
                  variant="outline"
                  onPress={() => router.push( `/events/create?groupId=${ group.id }` as never )}
                />
                <Button
                  title="Start Room"
                  variant="outline"
                  onPress={() => router.push( `/rooms/create?groupId=${ group.id }` as never )}
                />
              </View>
            </Card>

            {/* Study Circle: Collaborative Streaks & Accountability */}
            <Card variant="outlined" style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Collaborative Study Streaks</Text>
                <Button
                  title="+ Goal"
                  size="sm"
                  variant="outline"
                  onPress={async () => {
                    if ( !user?.id ) return;
                    try {
                      await socialExtensionRepository.createCollaborativeStreak( user.id, {
                        title: `${ group.name } Weekly Goal`,
                        groupId: group.id,
                        goalSessions: 5,
                        goalMinutes: 300,
                      } );
                      useToastStore.getState().show( 'Group study streak goal created!', 'success' );
                      void loadGroup();
                    } catch ( err ) {
                      useToastStore.getState().show( err instanceof Error ? err.message : 'Could not create goal.', 'error' );
                    }
                  }}
                />
              </View>
              {groupStreaks.length === 0 ? (
                <Text style={[ styles.desc, { color: colors.textSecondary } ]}>
                  Create a shared weekly study target so circle members can check in real focus sessions together.
                </Text>
              ) : (
                groupStreaks.map( ( st ) => (
                  <View key={st.id} style={[ styles.inviteRow, { borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: 8 } ]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.memberName, { color: colors.text } ]}>{st.title}</Text>
                      <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
                        {st.total_sessions}/{st.goal_sessions} sessions · {st.total_minutes}/{st.goal_minutes}m combined
                      </Text>
                    </View>
                    <Button
                      title="Check In"
                      size="sm"
                      onPress={async () => {
                        if ( !user?.id ) return;
                        try {
                          const res = await socialExtensionRepository.contributeRealSessionToStreak( user.id, st.id );
                          useToastStore.getState().show( `Logged ${ res.contributedMinutes }m toward circle streak!`, 'success' );
                          void loadGroup();
                        } catch ( err ) {
                          useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to check in.', 'info' );
                        }
                      }}
                    />
                    <Button
                      title="Card"
                      size="sm"
                      variant="outline"
                      onPress={() =>
                        router.push(
                          `/share?template=study_streak&title=${ encodeURIComponent( st.title ) }&metricValue=${ encodeURIComponent( `${ st.total_sessions }/${ st.goal_sessions }` ) }&subtitle=${ encodeURIComponent( `${ st.total_minutes } combined focus minutes` ) }` as never
                        )
                      }
                    />
                  </View>
                ) )
              )}
              {groupChallenges.length > 0 && (
                <Text style={[ styles.meta, { color: colors.accent } ]}>
                  {groupChallenges.length} active group challenge{groupChallenges.length === 1 ? '' : 's'}
                </Text>
              )}
            </Card>

            {groupEvents.length > 0 && user?.id && (
              <View style={{ gap: Spacing.xs }}>
                <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Scheduled Circle Sessions</Text>
                {groupEvents.map( ( ev ) => (
                  <StudyEventCard key={ev.id} userId={user.id} event={ev} />
                ) )}
              </View>
            )}

            {canInvite && (
              <Card variant="outlined" style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Expiring Invitations</Text>
                  <Button title="New Code" size="sm" variant="outline" onPress={() => void handleGenerateInvite()} />
                </View>
                {invitations.map( ( inv ) => (
                  <View key={inv.id} style={styles.inviteRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.codeText, { color: colors.accent } ]}>{inv.invite_code}</Text>
                      <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
                        Uses: {inv.use_count}/{inv.max_uses}
                      </Text>
                    </View>
                    <Button
                      title="Share"
                      size="sm"
                      variant="outline"
                      onPress={() => void shareText( group.name, `Join my Focus group "${ group.name }" with code: ${ inv.invite_code }` )}
                    />
                    <Button
                      title="Revoke"
                      size="sm"
                      variant="ghost"
                      onPress={async () => {
                        await communityRepository.revokeGroupInvitation( inv.id );
                        void loadGroup();
                      }}
                    />
                  </View>
                ) )}
              </Card>
            )}

            <Card variant="outlined" style={styles.card}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Members ({members.length})</Text>
              {members.map( ( m ) => (
                <View key={m.user_id} style={styles.memberRow}>
                  <Text style={[ styles.memberName, { color: colors.text } ]}>
                    {m.display_name || `@${ m.username || 'member' }`}
                  </Text>
                  <Badge label={m.role} color={colors.accent} backgroundColor={colors.accentLight} />
                </View>
              ) )}
              {myRole !== 'owner' && user?.id && (
                <Button
                  title="Leave Group"
                  variant="danger"
                  onPress={async () => {
                    await communityRepository.leaveGroup( group.id, user.id );
                    router.back();
                  }}
                />
              )}
            </Card>

            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Group Discussions</Text>
            {feed.length === 0 ? (
              <EmptyState icon="💬" title="No Group Posts Yet" description="Start a discussion or announcement for your group." />
            ) : (
              feed.map( ( p ) => (
                <Card key={p.id} variant="outlined" style={styles.card}>
                  <Text style={[ styles.memberName, { color: colors.text } ]}>{p.author_display_name || 'Member'}</Text>
                  {p.title ? <Text style={[ styles.groupTitle, { color: colors.text } ]}>{p.title}</Text> : null}
                  <Text style={[ styles.desc, { color: colors.text } ]}>{p.content}</Text>
                </Card>
              ) )
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    minHeight: 58,
    borderBottomWidth: 1,
    gap: Spacing.sm,
  },
  backBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, fontSize: Typography.fontSize.md, fontWeight: '700' },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  card: { padding: Spacing.base, gap: Spacing.sm },
  groupTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  desc: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  meta: { fontSize: Typography.fontSize.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  codeText: { fontSize: Typography.fontSize.md, fontWeight: '700', letterSpacing: 1 },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  memberName: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
} );
