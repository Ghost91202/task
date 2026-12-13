import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { FullScreenEditor } from '../../components/ui/FullScreenEditor';
import { TextInputField } from '../../components/ui/TextInput';
import { UsernameInput } from '../../components/social/UsernameInput';
import { useToastStore } from '../../components/ui/Toast';
import {
  defaultPrivacySettings,
  defaultVisibilitySettings,
  socialProfileRepository,
} from '../../repositories/socialProfileRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { EditableSocialProfile, ProfileVisibilitySettings, VisibilityLevel } from '../../types/social';

const VISIBILITY_OPTIONS: { id: VisibilityLevel; label: string }[] = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'followers', label: 'Followers' },
  { id: 'friends', label: 'Friends' },
  { id: 'only_me', label: 'Only Me' },
];

const VISIBILITY_FIELDS: { key: keyof Omit<ProfileVisibilitySettings, 'user_id'>; label: string }[] = [
  { key: 'bio_visibility', label: 'Bio' },
  { key: 'location_visibility', label: 'City & Country' },
  { key: 'subjects_visibility', label: 'Study Subjects' },
  { key: 'education_visibility', label: 'Education' },
  { key: 'focus_duration_visibility', label: 'Focus Duration' },
  { key: 'streak_visibility', label: 'Focus Streak' },
  { key: 'achievements_visibility', label: 'Achievements' },
  { key: 'level_xp_visibility', label: 'Level & XP' },
  { key: 'followers_visibility', label: 'Followers Count' },
  { key: 'following_visibility', label: 'Following Count' },
  { key: 'journals_visibility', label: 'Public Journals' },
  { key: 'plans_visibility', label: 'Public Study Plans' },
  { key: 'online_status_visibility', label: 'Online Status' },
  { key: 'activity_visibility', label: 'Current Study Activity' },
];

export default function EditPublicProfileScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const userId = user?.id || '';
  const [ profile, setProfile ] = useState<EditableSocialProfile>( {
    username: null,
    display_name: user?.display_name ?? null,
    bio: null,
    interests: [],
    education: null,
    city: null,
    country: null,
    avatar_url: user?.avatar_url ?? null,
    cover_url: null,
    is_private: false,
    is_discoverable: true,
    leaderboard_opt_in: false,
    location_opt_in: false,
    visibility: defaultVisibilitySettings( userId ),
    privacy: defaultPrivacySettings( userId ),
  } );
  const [ originalUsername, setOriginalUsername ] = useState<string | null>( null );
  const [ usernameDraft, setUsernameDraft ] = useState( '' );
  const [ usernameValid, setUsernameValid ] = useState( false );
  const [ interestsDraft, setInterestsDraft ] = useState( '' );
  const [ saving, setSaving ] = useState( false );

  useEffect( () => {
    if ( isGuest || !user?.id ) return;
    let active = true;
    void socialProfileRepository.getOwnEditableProfile( user.id ).then( ( loaded ) => {
      if ( !active ) return;
      setProfile( loaded );
      setOriginalUsername( loaded.username );
      setUsernameDraft( loaded.username ?? '' );
      setInterestsDraft( loaded.interests.join( ', ' ) );
    } );
    return () => {
      active = false;
    };
  }, [ isGuest, user?.id ] );

  const handleSave = async () => {
    if ( isGuest || !user?.id ) {
      useToastStore.getState().show( 'Sign in with an account to publish your profile.', 'warning' );
      return;
    }
    setSaving( true );
    try {
      const normalizedInterests = interestsDraft
        .split( ',' )
        .map( ( s ) => s.trim() )
        .filter( Boolean )
        .slice( 0, 12 );

      if ( usernameDraft.trim() && usernameDraft.trim().toLowerCase() !== ( originalUsername ?? '' ).toLowerCase() ) {
        if ( !usernameValid ) {
          useToastStore.getState().show( 'Choose an available valid username first.', 'warning' );
          setSaving( false );
          return;
        }
        const claimed = await socialProfileRepository.claimUsername( usernameDraft );
        setOriginalUsername( claimed );
      }

      const cleanCity = profile.city?.trim() || null;
      const cleanCountry =
        profile.country?.trim().toLowerCase() === 'indian'
          ? 'India'
          : profile.country?.trim() || null;

      await socialProfileRepository.saveEditableProfile( user.id, {
        ...profile,
        display_name: profile.display_name?.trim() || null,
        bio: profile.bio?.trim() || null,
        education: profile.education?.trim() || null,
        city: cleanCity,
        country: cleanCountry,
        interests: normalizedInterests,
      } );
      useToastStore.getState().show( 'Public profile & visibility saved.', 'success' );
      router.back();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to save public profile.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  if ( isGuest || !user?.id ) {
    return (
      <FullScreenEditor title="Edit Public Profile" onBack={() => router.back()} primaryLabel="Done" onPrimaryAction={() => router.back()}>
        <Card variant="outlined" style={styles.guestCard}>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Account Required</Text>
          <Text style={[ styles.helpText, { color: colors.textSecondary } ]}>
            Sign in with an account to claim a unique @username, customize public visibility, and share study milestones.
          </Text>
          <Button title="Sign In / Create Account" onPress={() => router.push( '/(auth)/login' )} />
        </Card>
      </FullScreenEditor>
    );
  }

  return (
    <FullScreenEditor
      title="Edit Public Profile"
      subtitle="Control exactly what others can view"
      primaryLabel="Save"
      onBack={() => router.back()}
      onPrimaryAction={handleSave}
      saving={saving}
    >
      <Button
        title="Preview Public Profile"
        variant="outline"
        onPress={() => router.push( `/profile/public?preview=1&userId=${ user.id }` as never )}
      />

      <TextInputField
        label="Display Name"
        value={profile.display_name ?? ''}
        onChangeText={( txt ) => setProfile( ( p ) => ( { ...p, display_name: txt } ) )}
        placeholder="Karan Sharma"
        maxLength={60}
      />

      <UsernameInput
        value={usernameDraft}
        onChangeText={setUsernameDraft}
        currentUsername={originalUsername}
        onValidationChange={setUsernameValid}
        label="Username (changes limited to once every 14 days)"
      />

      <TextInputField
        label="Bio"
        value={profile.bio ?? ''}
        onChangeText={( txt ) => setProfile( ( p ) => ( { ...p, bio: txt } ) )}
        placeholder="CS student preparing for interviews & focusing daily…"
        multiline
        maxLength={280}
      />

      <TextInputField
        label="Interests (comma-separated)"
        value={interestsDraft}
        onChangeText={setInterestsDraft}
        placeholder="Systems, Algorithms, Reading, Deep Work"
      />

      <TextInputField
        label="Education / Track (optional)"
        value={profile.education ?? ''}
        onChangeText={( txt ) => setProfile( ( p ) => ( { ...p, education: txt } ) )}
        placeholder="B.Tech CSE / Medical Prep"
        maxLength={100}
      />

      <View style={styles.twoCol}>
        <TextInputField
          label="Country (manual opt-in)"
          value={profile.country ?? ''}
          onChangeText={( txt ) => setProfile( ( p ) => ( { ...p, country: txt } ) )}
          placeholder="India"
          containerStyle={{ flex: 1 }}
        />
        <TextInputField
          label="City (manual opt-in)"
          value={profile.city ?? ''}
          onChangeText={( txt ) => setProfile( ( p ) => ( { ...p, city: txt } ) )}
          placeholder="Kanpur"
          containerStyle={{ flex: 1 }}
        />
      </View>
      <View style={styles.visChips}>
        {[ 'India', 'United States', 'United Kingdom', 'Canada', 'Germany', 'Australia', 'Singapore', 'Japan' ].map( ( countryOption ) => (
          <Chip
            key={countryOption}
            label={countryOption}
            selected={( profile.country ?? '' ).trim().toLowerCase() === countryOption.toLowerCase()}
            onPress={() => setProfile( ( p ) => ( { ...p, country: countryOption } ) )}
          />
        ) )}
      </View>

      <Card variant="outlined" style={styles.cardGroup}>
        <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Account Discoverability & Opt-Ins</Text>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={[ styles.rowTitle, { color: colors.text } ]}>Private Account</Text>
            <Text style={[ styles.helpText, { color: colors.textSecondary } ]}>Require approval for new followers</Text>
          </View>
          <Switch
            value={profile.is_private}
            onValueChange={( val ) => setProfile( ( p ) => ( { ...p, is_private: val } ) )}
            trackColor={{ false: colors.border, true: colors.accent }}
          />
        </View>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={[ styles.rowTitle, { color: colors.text } ]}>Study Buddy discovery</Text>
            <Text style={[ styles.helpText, { color: colors.textSecondary } ]}>Show your public profile to peers who share a study interest.</Text>
          </View>
          <Switch
            accessibilityLabel="Study Buddy discovery"
            value={Boolean( profile.study_buddy_opt_in )}
            onValueChange={( enabled ) => setProfile( ( p ) => ( { ...p, study_buddy_opt_in: enabled } ) )}
            trackColor={{ false: colors.border, true: colors.accent }}
          />
        </View>

        {profile.study_buddy_opt_in && (
          <View style={{ gap: Spacing.sm, paddingTop: 4 }}>
            <Text style={[ styles.helpText, { color: colors.textSecondary } ]}>
              Preferred block duration, availability window &amp; age-appropriate matching
            </Text>
            <View style={styles.visChips}>
              {[ 25, 45, 60 ].map( ( mins ) => (
                <Chip
                  key={`sb-min-${ mins }`}
                  label={`${ mins }m session`}
                  selected={profile.study_preferences?.session_minutes === mins}
                  onPress={() =>
                    setProfile( ( p ) => ( {
                      ...p,
                      study_preferences: { ...( p.study_preferences ?? {} ), session_minutes: mins },
                    } ) )
                  }
                />
              ) )}
            </View>
            <View style={styles.visChips}>
              {[ 'Morning', 'Afternoon', 'Evening', 'Flexible' ].map( ( win ) => (
                <Chip
                  key={`sb-win-${ win }`}
                  label={win}
                  selected={profile.study_preferences?.availability === win}
                  onPress={() =>
                    setProfile( ( p ) => ( {
                      ...p,
                      study_preferences: { ...( p.study_preferences ?? {} ), availability: win },
                    } ) )
                  }
                />
              ) )}
            </View>
            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={[ styles.rowTitle, { color: colors.text } ]}>Under-18 Study Safe Mode</Text>
                <Text style={[ styles.helpText, { color: colors.textSecondary } ]}>
                  Restrict Study Buddy matching to peer youth accounts
                </Text>
              </View>
              <Switch
                value={Boolean( profile.is_minor )}
                onValueChange={( val ) => setProfile( ( p ) => ( { ...p, is_minor: val } ) )}
                trackColor={{ false: colors.border, true: colors.accent }}
              />
            </View>
          </View>
        )}
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={[ styles.rowTitle, { color: colors.text } ]}>Public Leaderboard Opt-In</Text>
            <Text style={[ styles.helpText, { color: colors.textSecondary } ]}>Include verified study totals in Global/Country/City rankings</Text>
          </View>
          <Switch
            value={profile.leaderboard_opt_in}
            onValueChange={( val ) => setProfile( ( p ) => ( { ...p, leaderboard_opt_in: val } ) )}
            trackColor={{ false: colors.border, true: colors.accent }}
          />
        </View>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={[ styles.rowTitle, { color: colors.text } ]}>Focus World Activity Opt-In</Text>
            <Text style={[ styles.helpText, { color: colors.textSecondary } ]}>Contribute aggregated country/city counts during Online Study (no GPS)</Text>
          </View>
          <Switch
            value={profile.location_opt_in}
            onValueChange={( val ) => setProfile( ( p ) => ( { ...p, location_opt_in: val } ) )}
            trackColor={{ false: colors.border, true: colors.accent }}
          />
        </View>
      </Card>

      <Text style={[ styles.sectionTitle, { color: colors.text, marginTop: Spacing.xs } ]}>
        Per-Field Visibility Controls
      </Text>
      {VISIBILITY_FIELDS.map( ( item ) => (
        <View
          key={item.key}
          style={[ styles.visCard, { backgroundColor: colors.surface, borderColor: colors.border } ]}
        >
          <Text style={[ styles.rowTitle, { color: colors.text } ]}>{item.label}</Text>
          <View style={styles.visChips}>
            {VISIBILITY_OPTIONS.map( ( opt ) => (
              <Chip
                key={opt.id}
                label={opt.label}
                selected={profile.visibility[ item.key ] === opt.id}
                onPress={() =>
                  setProfile( ( p ) => ( {
                    ...p,
                    visibility: { ...p.visibility, [ item.key ]: opt.id },
                  } ) )
                }
              />
            ) )}
          </View>
        </View>
      ) )}

      <Button
        title="Save Public Profile"
        onPress={() => void handleSave()}
        loading={saving}
        style={{ width: '100%' }}
      />
    </FullScreenEditor>
  );
}

const styles = StyleSheet.create( {
  guestCard: { padding: Spacing.lg, gap: Spacing.md },
  twoCol: { flexDirection: 'row', gap: Spacing.sm },
  cardGroup: { padding: Spacing.md, gap: Spacing.md },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  switchCopy: { flex: 1 },
  rowTitle: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  helpText: { fontSize: Typography.fontSize.xs, marginTop: 2, lineHeight: 17 },
  visCard: { padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: Spacing.sm },
  visChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
} );
