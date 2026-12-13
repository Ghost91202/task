import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/ui/AppText';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { SettingsRow } from '../components/ui/SettingsRow';
import { useToastStore } from '../components/ui/Toast';
import {
  defaultPrivacySettings,
  defaultVisibilitySettings,
  socialProfileRepository,
} from '../repositories/socialProfileRepository';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { Spacing, TouchTarget } from '../theme/spacing';
import { Typography } from '../theme/typography';
import type { EditableSocialProfile, FollowPermission, FriendPermission, InvitePermission, MessagePermission } from '../types/social';

export default function PrivacySafetyScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors, mediaDownloadMode, chatSoundEnabled, updateChatPersonalization } = useSettingsStore();

  const userId = user?.id || '';
  const [ profile, setProfile ] = useState<EditableSocialProfile>( {
    username: null,
    display_name: user?.display_name ?? null,
    bio: null,
    interests: [],
    education: null,
    city: null,
    country: null,
    avatar_url: null,
    cover_url: null,
    is_private: false,
    is_discoverable: true,
    leaderboard_opt_in: false,
    location_opt_in: false,
    visibility: defaultVisibilitySettings( userId ),
    privacy: defaultPrivacySettings( userId ),
  } );

  useEffect( () => {
    if ( isGuest || !user?.id ) return;
    let active = true;
    void socialProfileRepository.getOwnEditableProfile( user.id ).then( ( loaded ) => {
      if ( active ) setProfile( loaded );
    } );
    return () => {
      active = false;
    };
  }, [ isGuest, user?.id ] );

  const persist = async ( next: EditableSocialProfile ) => {
    setProfile( next );
    if ( isGuest || !user?.id ) return;
    try {
      await socialProfileRepository.saveEditableProfile( user.id, next );
      useToastStore.getState().show( 'Privacy setting updated.', 'success' );
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to save privacy setting.',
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
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]}>Privacy & Safety Center</Text>
        <View style={{ width: 48 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card variant="outlined" style={styles.card}>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Account & Discovery</Text>
          <SettingsRow
            title="Private Account"
            subtitle="Only approved followers see followers-only profile details"
            value={profile.is_private}
            disabled={isGuest}
            onValueChange={( val ) => void persist( { ...profile, is_private: val } )}
          />
          <SettingsRow
            title="Appear in User Search"
            subtitle="Allow study partners to look up your @username"
            value={profile.privacy.show_in_search && profile.is_discoverable}
            disabled={isGuest}
            onValueChange={( val ) =>
              void persist( {
                ...profile,
                is_discoverable: val,
                privacy: { ...profile.privacy, show_in_search: val },
              } )
            }
          />
          <SettingsRow
            title="Public Leaderboard Participation"
            subtitle="Opt in to appear on Global, Country, and City rankings"
            value={profile.leaderboard_opt_in}
            disabled={isGuest}
            onValueChange={( val ) => void persist( { ...profile, leaderboard_opt_in: val } )}
          />
          <SettingsRow
            title="Focus World Location Activity"
            subtitle="Share aggregated country/city presence while studying online"
            value={profile.location_opt_in}
            disabled={isGuest}
            onValueChange={( val ) => void persist( { ...profile, location_opt_in: val } )}
          />
        </Card>

        <Card variant="outlined" style={styles.card}>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Interaction Permissions</Text>

          <Text style={[ styles.fieldLabel, { color: colors.textSecondary } ]}>WHO CAN FOLLOW ME</Text>
          <View style={styles.chipsRow}>
            {( [
              { id: 'everyone', label: 'Everyone' },
              { id: 'approval', label: 'Approval Only' },
              { id: 'nobody', label: 'Nobody' },
            ] as { id: FollowPermission; label: string }[] ).map( ( opt ) => (
              <Chip
                key={opt.id}
                label={opt.label}
                selected={profile.privacy.who_can_follow === opt.id}
                onPress={() =>
                  void persist( {
                    ...profile,
                    privacy: { ...profile.privacy, who_can_follow: opt.id },
                  } )
                }
              />
            ) )}
          </View>

          <Text style={[ styles.fieldLabel, { color: colors.textSecondary } ]}>WHO CAN SEND FRIEND REQUESTS</Text>
          <View style={styles.chipsRow}>
            {( [
              { id: 'everyone', label: 'Everyone' },
              { id: 'followers', label: 'Followers' },
              { id: 'nobody', label: 'Nobody' },
            ] as { id: FriendPermission; label: string }[] ).map( ( opt ) => (
              <Chip
                key={opt.id}
                label={opt.label}
                selected={profile.privacy.who_can_friend === opt.id}
                onPress={() =>
                  void persist( {
                    ...profile,
                    privacy: { ...profile.privacy, who_can_friend: opt.id },
                  } )
                }
              />
            ) )}
          </View>

          <Text style={[ styles.fieldLabel, { color: colors.textSecondary } ]}>WHO CAN INVITE TO ROOMS & GROUPS</Text>
          <View style={styles.chipsRow}>
            {( [
              { id: 'everyone', label: 'Everyone' },
              { id: 'followers', label: 'Followers' },
              { id: 'friends', label: 'Friends' },
              { id: 'nobody', label: 'Nobody' },
            ] as { id: InvitePermission; label: string }[] ).map( ( opt ) => (
              <Chip
                key={opt.id}
                label={opt.label}
                selected={profile.privacy.who_can_invite_rooms === opt.id}
                onPress={() =>
                  void persist( {
                    ...profile,
                    privacy: {
                      ...profile.privacy,
                      who_can_invite_rooms: opt.id,
                      who_can_invite_groups: opt.id,
                    },
                  } )
                }
              />
            ) )}
          </View>
        </Card>

        <Card variant="outlined" style={styles.card}>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Messages &amp; Presence Privacy</Text>

          <Text style={[ styles.fieldLabel, { color: colors.textSecondary } ]}>WHO CAN MESSAGE ME DIRECTLY</Text>
          <View style={styles.chipsRow}>
            {( [
              { id: 'friends', label: 'Friends' },
              { id: 'followers', label: 'Followers' },
              { id: 'everyone', label: 'Everyone' },
              { id: 'nobody', label: 'Nobody' },
            ] as { id: MessagePermission; label: string }[] ).map( ( opt ) => (
              <Chip
                key={opt.id}
                label={opt.label}
                selected={( profile.privacy.who_can_message ?? 'friends' ) === opt.id}
                onPress={() =>
                  void persist( {
                    ...profile,
                    privacy: { ...profile.privacy, who_can_message: opt.id },
                  } )
                }
              />
            ) )}
          </View>

          <SettingsRow
            title="Allow Message Requests"
            subtitle="Route messages from non-connections into Requests for approval"
            value={profile.privacy.allow_message_requests ?? true}
            disabled={isGuest}
            onValueChange={( val ) =>
              void persist( {
                ...profile,
                privacy: { ...profile.privacy, allow_message_requests: val },
              } )
            }
          />

          <Text style={[ styles.fieldLabel, { color: colors.textSecondary } ]}>WHO CAN SEE MY ONLINE / STUDYING STATUS</Text>
          <View style={styles.chipsRow}>
            {( [
              { id: 'friends', label: 'Friends' },
              { id: 'followers', label: 'Followers' },
              { id: 'everyone', label: 'Everyone' },
              { id: 'nobody', label: 'Nobody' },
            ] as { id: MessagePermission; label: string }[] ).map( ( opt ) => (
              <Chip
                key={`online-${ opt.id }`}
                label={opt.label}
                selected={( profile.privacy.who_can_see_online ?? 'friends' ) === opt.id}
                onPress={() =>
                  void persist( {
                    ...profile,
                    privacy: { ...profile.privacy, who_can_see_online: opt.id },
                  } )
                }
              />
            ) )}
          </View>

          <Text style={[ styles.fieldLabel, { color: colors.textSecondary } ]}>WHO CAN SEE LAST SEEN</Text>
          <View style={styles.chipsRow}>
            {( [
              { id: 'friends', label: 'Friends' },
              { id: 'followers', label: 'Followers' },
              { id: 'everyone', label: 'Everyone' },
              { id: 'nobody', label: 'Nobody' },
            ] as { id: MessagePermission; label: string }[] ).map( ( opt ) => (
              <Chip
                key={`seen-${ opt.id }`}
                label={opt.label}
                selected={( profile.privacy.who_can_see_last_seen ?? 'friends' ) === opt.id}
                onPress={() =>
                  void persist( {
                    ...profile,
                    privacy: { ...profile.privacy, who_can_see_last_seen: opt.id },
                  } )
                }
              />
            ) )}
          </View>

          <SettingsRow
            title="Read Receipts"
            subtitle="Let accepted contacts know when you have read their messages"
            value={profile.privacy.show_read_receipts ?? true}
            disabled={isGuest}
            onValueChange={( val ) =>
              void persist( {
                ...profile,
                privacy: { ...profile.privacy, show_read_receipts: val },
              } )
            }
          />

          <SettingsRow
            title="Typing Indicators"
            subtitle="Show when you are typing in an active conversation"
            value={profile.privacy.show_typing_indicators ?? true}
            disabled={isGuest}
            onValueChange={( val ) =>
              void persist( {
                ...profile,
                privacy: { ...profile.privacy, show_typing_indicators: val },
              } )
            }
          />

          <SettingsRow
            title="Chat Sound Effects"
            subtitle="Subtle incoming/sent cues when active in a conversation"
            value={chatSoundEnabled}
            onValueChange={( val ) => void updateChatPersonalization( { chatSoundEnabled: val }, userId || 'guest' )}
          />

          <Text style={[ styles.fieldLabel, { color: colors.textSecondary } ]}>MEDIA AUTO-DOWNLOAD</Text>
          <View style={styles.chipsRow}>
            {( [
              { id: 'wifi_only', label: 'Wi-Fi Only' },
              { id: 'always', label: 'Always' },
              { id: 'ask', label: 'Tap to Download' },
            ] as const ).map( ( opt ) => (
              <Chip
                key={`media-${ opt.id }`}
                label={opt.label}
                selected={mediaDownloadMode === opt.id}
                onPress={() => void updateChatPersonalization( { mediaDownloadMode: opt.id }, userId || 'guest' )}
              />
            ) )}
          </View>

          <SettingsRow
            title="Notification Previews &amp; Quiet Mode"
            subtitle="Control message previews, mentions, and Focus Quiet Mode"
            icon="notifications-outline"
            onPress={() => router.push( '/notifications-settings' as never )}
          />
        </Card>

        <Card variant="outlined" style={styles.card}>
          <SettingsRow
            title="Profile Field Visibility"
            subtitle="Customize visibility per field (Bio, Streaks, Journals, Stats)"
            icon="eye-outline"
            onPress={() => router.push( '/profile/edit' as never )}
          />
          <SettingsRow
            title="Blocked & Restricted Accounts"
            subtitle="Manage users you have blocked across search, feeds, and rooms"
            icon="ban-outline"
            onPress={() => router.push( '/social/connections?tab=blocked' as never )}
          />
          <SettingsRow
            title="Data Export & Account Controls"
            subtitle="Export JSON/CSV study history or manage your account"
            icon="download-outline"
            onPress={() => router.push( '/preferences' as never )}
          />
        </Card>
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
  },
  backBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  card: { padding: Spacing.base, gap: Spacing.sm },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  fieldLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4, marginTop: Spacing.xs },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
} );
