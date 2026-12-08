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
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { shareText } from '../../utils/shareText';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { GroupRole, SocialPost, StudyGroup } from '../../types/social';

export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ group, setGroup ] = useState<StudyGroup | null>( null );
  const [ members, setMembers ] = useState<{ user_id: string; role: GroupRole; username?: string | null; display_name?: string | null }[]>( [] );
  const [ invitations, setInvitations ] = useState<{ id: string; invite_code: string; expires_at: string; use_count: number; max_uses: number }[]>( [] );
  const [ feed, setFeed ] = useState<SocialPost[]>( [] );

  const loadGroup = useCallback( async () => {
    if ( !id || !user?.id ) return;
    try {
      const [ details, postsRes ] = await Promise.all( [
        communityRepository.getGroupDetails( id ),
        communityRepository.getFeed( { userId: user.id, filter: 'group', groupId: id } ),
      ] );
      setGroup( details.group );
      setMembers( details.members );
      setInvitations( details.invitations );
      setFeed( postsRes.posts );
    } catch { }
  }, [ id, user ] );

  useFocusEffect(
    useCallback( () => {
      void loadGroup();
    }, [ loadGroup ] )
  );

  const myRole = members.find( ( m ) => m.user_id === user?.id )?.role;
  const canInvite = myRole === 'owner' || myRole === 'admin';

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
        ) : (
          <>
            <Card variant="outlined" style={styles.card}>
              <Text style={[ styles.groupTitle, { color: colors.text } ]}>{group.name}</Text>
              {group.description ? (
                <Text style={[ styles.desc, { color: colors.textSecondary } ]}>{group.description}</Text>
              ) : null}
              <Text style={[ styles.meta, { color: colors.textTertiary } ]}>
                {members.length} members · Your role: {myRole ?? 'member'}
              </Text>
            </Card>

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
