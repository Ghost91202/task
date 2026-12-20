import { SharedFocus } from '../../components/wellbeing/FocusSharing';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/Dialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { useToastStore } from '../../components/ui/Toast';
import { ACHIEVEMENTS } from '../../constants/achievements';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { messagingRepository } from '../../repositories/messagingRepository';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { formatStudyStatusLabel } from '../../components/social/StudyStatusSheet';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { PublicProfileData } from '../../types/social';
import type { VisibleStudyStatus } from '../../types/messaging';

export default function PublicProfileScreen() {
  const { userId: paramUserId, username: paramUsername, preview } = useLocalSearchParams<{
    userId?: string;
    username?: string;
    preview?: string;
  }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ loading, setLoading ] = useState( true );
  const [ profile, setProfile ] = useState<PublicProfileData | null>( null );
  const [ studyStatus, setStudyStatus ] = useState<VisibleStudyStatus | null>( null );
  const [ actionBusy, setActionBusy ] = useState( false );
  const [ blockDialogVisible, setBlockDialogVisible ] = useState( false );

  const loadProfile = useCallback( async () => {
    setLoading( true );
    try {
      const data = await socialProfileRepository.getPublicProfile( {
        userId: paramUserId || ( !paramUsername ? user?.id : undefined ),
        username: paramUsername, preview:preview === '1',
      } );
      setProfile( data );
      if ( data?.id && preview !== '1' ) {
        void socialExtensionRepository.getVisibleStudyStatus( data.id ).then( setStudyStatus ).catch( () => { } );
      } else {
        setStudyStatus( null );
      }
    } catch ( error ) {
      console.error( '[PublicProfile] Load error:', error );
      setProfile( null );
    } finally {
      setLoading( false );
    }
  }, [ paramUserId, paramUsername, preview, user ] );

  useFocusEffect(
    useCallback( () => {
      void loadProfile();
    }, [ loadProfile ] )
  );

  const handleFollowToggle = async () => {
    if ( !profile || !user?.id || actionBusy ) return;
    setActionBusy( true );
    try {
      if ( profile.is_following ) {
        await socialProfileRepository.unfollow( user.id, profile.id );
        useToastStore.getState().show( 'Unfollowed user.', 'info' );
      } else {
        const res = await socialProfileRepository.followOrRequest( profile.id );
        useToastStore.getState().show(
          res === 'requested' ? 'Follow request sent.' : `Following @${ profile.username || 'user' }.`,
          'success'
        );
      }
      await loadProfile();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to update follow status.',
        'error'
      );
    } finally {
      setActionBusy( false );
    }
  };

  const handleFriendAction = async () => {
    if ( !profile || !user?.id || actionBusy ) return;
    setActionBusy( true );
    try {
      if ( profile.is_friend ) {
        await socialProfileRepository.removeFriend( user.id, profile.id );
        useToastStore.getState().show( 'Removed friend connection.', 'info' );
      } else {
        await socialProfileRepository.sendFriendRequest( profile.id );
        useToastStore.getState().show( 'Friend request sent.', 'success' );
      }
      await loadProfile();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to update friend status.',
        'error'
      );
    } finally {
      setActionBusy( false );
    }
  };

  const handleReportProfile = async () => {
    if ( !profile || !user?.id ) return;
    try {
      const { error } = await supabase.from( 'content_reports' ).insert( {
        reporter_id: user.id,
        target_type: 'profile',
        target_id: profile.id,
        reason: 'other',
        details: 'User reported profile',
      } );
      if (error) throw new Error(error.message);
      useToastStore.getState().show( 'Profile reported for review.', 'info' );
    } catch {
      useToastStore.getState().show( 'Could not submit report right now.', 'error' );
    }
  };

  const handleBlockConfirm = async () => {
    if ( !profile ) return;
    setBlockDialogVisible( false );
    try {
      await socialProfileRepository.blockUser( profile.id, user?.id );
      useToastStore.getState().show( 'User blocked. All connections removed.', 'info' );
      router.back();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to block user.',
        'error'
      );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.iconBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]}>
          {profile?.username ? `@${ profile.username }` : 'Public Profile'}
        </Text>
        {profile?.is_self ? (
          <Button title="Edit" size="sm" variant="outline" onPress={() => router.push( '/profile/edit' as never )} />
        ) : (
          <View style={{ width: 48 }} />
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : !profile ? (
        <View style={styles.center}>
          <EmptyState
            icon="🔒"
            title="Profile Not Available"
            description={
              isSupabaseConfigured
                ? 'This profile may be private, blocked, or does not exist yet.'
                : 'Sign in with a connected account to view public profiles.'
            }
            actionLabel="Go Back"
            onAction={() => router.back()}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {preview === '1' && (
            <View style={[ styles.previewBanner, { backgroundColor: colors.accentLight, borderColor: colors.border } ]}>
              <Ionicons name="eye-outline" size={16} color={colors.accent} />
              <Text style={[ styles.previewText, { color: colors.text } ]}>
                This is what someone outside your connections can see.
              </Text>
            </View>
          )}

          <Card variant="elevated" style={[ styles.heroCard, { overflow: 'hidden', padding: 0 } ]}>
            <View
              style={{
                height: 68,
                backgroundColor: colors.accentLight,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.borderSubtle,
              }}
            />
            <View style={{ padding: Spacing.md, paddingTop: 0, gap: Spacing.sm }}>
            <View style={[ styles.identityRow, { marginTop: -28 } ]}>
              <View style={[ styles.avatar, { backgroundColor: colors.accentLight, borderWidth: 3, borderColor: colors.surface } ]}>
                <Text style={[ styles.avatarInitial, { color: colors.accent } ]}>
                  {( profile.display_name || profile.username || 'F' ).charAt( 0 ).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, paddingTop: 28 }}>
                <Text style={[ styles.displayName, { color: colors.text } ]}>
                  {profile.display_name || 'Scholar'}
                </Text>
                <Text style={[ styles.handle, { color: colors.accent } ]}>
                  @{profile.username || 'no_username'} {profile.is_private ? '· Private' : '· Public'}
                </Text>
                {formatStudyStatusLabel( studyStatus ) && (
                  <Text style={[ styles.meta, { color: colors.accent, fontWeight: '600' } ]}>
                    {formatStudyStatusLabel( studyStatus )}
                  </Text>
                )}
                {( profile.city || profile.country ) && (
                  <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
                    📍 {[ profile.city, profile.country ].filter( Boolean ).join( ', ' )}
                  </Text>
                )}
                {profile.education && (
                  <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
                    🎓 {profile.education}
                  </Text>
                )}
              </View>
            </View>

            {preview !== '1' && <SharedFocus target={profile.id} />}
            {profile.bio ? (
              <Text style={[ styles.bio, { color: colors.text } ]}>{profile.bio}</Text>
            ) : null}

            {profile.interests.length > 0 && (
              <View style={styles.tagsWrap}>
                {profile.interests.map( ( tag ) => (
                  <Badge key={tag} label={tag} color={colors.accent} backgroundColor={colors.accentLight} />
                ) )}
              </View>
            )}

            <View style={[ styles.statsBar, { borderTopColor: colors.borderSubtle } ]}>
              <View style={styles.statCol}>
                <Text tabularNums style={[ styles.statVal, { color: colors.text } ]}>
                  {profile.followers_count === null ? '—' : profile.followers_count}
                </Text>
                <Text style={[ styles.statLbl, { color: colors.textSecondary } ]}>Followers</Text>
              </View>
              <View style={styles.statCol}>
                <Text tabularNums style={[ styles.statVal, { color: colors.text } ]}>
                  {profile.following_count === null ? '—' : profile.following_count}
                </Text>
                <Text style={[ styles.statLbl, { color: colors.textSecondary } ]}>Following</Text>
              </View>
              <View style={styles.statCol}>
                <Text tabularNums style={[ styles.statVal, { color: colors.text } ]}>
                  {profile.level === null ? '—' : `Lv ${ profile.level }`}
                </Text>
                <Text style={[ styles.statLbl, { color: colors.textSecondary } ]}>
                  {profile.total_xp === null ? 'Hidden' : `${ profile.total_xp } XP`}
                </Text>
              </View>
              <View style={styles.statCol}>
                <Text tabularNums style={[ styles.statVal, { color: colors.text } ]}>
                  {profile.total_focus_minutes === null ? '—' : `${ profile.total_focus_minutes }m`}
                </Text>
                <Text style={[ styles.statLbl, { color: colors.textSecondary } ]}>Focus</Text>
              </View>
            </View>

            {preview !== '1' && !profile.is_self && user?.id && (
              <View style={styles.actionsRow}>
                <Button
                  title={profile.is_following ? 'Following' : 'Follow'}
                  variant={profile.is_following ? 'outline' : 'primary'}
                  onPress={() => void handleFollowToggle()}
                  loading={actionBusy}
                  style={{ flex: 1 }}
                />
                <Button
                  title={profile.is_friend ? 'Friends ✓' : 'Add Friend'}
                  variant="outline"
                  onPress={() => void handleFriendAction()}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Message"
                  variant="outline"
                  onPress={() => {
                    void messagingRepository
                      .startOrGetDirectConversation( profile.id )
                      .then( ( { conversationId, status } ) => {
                        if ( status === 'pending_request' ) {
                          useToastStore.getState().show( 'Message request opened.', 'info' );
                        }
                        router.push( `/messages/${ conversationId }` as never );
                      } )
                      .catch( ( err ) => {
                        useToastStore.getState().show(
                          err instanceof Error ? err.message : 'Unable to message this user.',
                          'error'
                        );
                      } );
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            )}
            </View>
          </Card>

          {profile.subjects.length > 0 && (
            <Card variant="outlined" style={styles.sectionCard}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Study Subjects</Text>
              <View style={styles.tagsWrap}>
                {profile.subjects.map( ( s ) => (
                  <Badge
                    key={s.id}
                    label={`${ s.icon || '📚' } ${ s.name }`}
                    color={colors.text}
                    backgroundColor={colors.surfaceSecondary}
                  />
                ) )}
              </View>
            </Card>
          )}

          {profile.achievements.length > 0 && (
            <Card variant="outlined" style={styles.sectionCard}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Verified Achievements</Text>
              {profile.achievements.map( ( item ) => {
                const meta = ACHIEVEMENTS.find( ( a ) => a.id === item.achievement_id );
                if ( !meta ) return null;
                return (
                  <View key={item.achievement_id} style={styles.achRow}>
                    <Text style={styles.achEmoji}>{meta.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.achTitle, { color: colors.text } ]}>{meta.title}</Text>
                      <Text style={[ styles.achDesc, { color: colors.textSecondary } ]}>{meta.description}</Text>
                    </View>
                  </View>
                );
              } )}
            </Card>
          )}

          {preview !== '1' && !profile.is_self && user?.id && (
            <View style={styles.safetyRow}>
              <Button title="Report User" variant="ghost" onPress={() => void handleReportProfile()} />
              <Button title="Block User" variant="danger" onPress={() => setBlockDialogVisible( true )} />
            </View>
          )}
        </ScrollView>
      )}

      <Dialog
        visible={blockDialogVisible}
        title={`Block @${ profile?.username || 'user' }?`}
        description="Blocked users cannot follow, friend, search, or invite you to rooms and groups."
        confirmLabel="Block"
        confirmVariant="danger"
        onClose={() => setBlockDialogVisible( false )}
        onConfirm={() => void handleBlockConfirm()}
      />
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
  },
  iconBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  previewBanner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, padding: Spacing.sm, borderRadius: BorderRadius.lg, borderWidth: 1 },
  previewText: { fontSize: Typography.fontSize.xs, fontWeight: '600', flex: 1 },
  heroCard: { padding: Spacing.lg, gap: Spacing.md },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: Typography.fontSize[ '2xl' ], fontWeight: '700' },
  displayName: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  handle: { fontSize: Typography.fontSize.sm, fontWeight: '600', marginTop: 2 },
  meta: { fontSize: Typography.fontSize.xs, marginTop: 3 },
  bio: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  statsBar: { flexDirection: 'row', paddingTop: Spacing.md, borderTopWidth: 1 },
  statCol: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  statLbl: { fontSize: Typography.fontSize.xs, marginTop: 2 },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm },
  sectionCard: { padding: Spacing.base, gap: Spacing.sm },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  achRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  achEmoji: { fontSize: 22 },
  achTitle: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  achDesc: { fontSize: Typography.fontSize.xs },
  safetyRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm },
} );
