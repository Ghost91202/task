import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import { communityRepository } from '../../repositories/communityRepository';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { invalidateCachePrefix } from '../../utils/queryCache';
import { normalizeCountryName } from '../../utils/worldGlobeMath';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { StudyGroup } from '../../types/social';

type RoomVisibilityChoice = 'public' | 'private' | 'friends' | 'followers' | 'group' | 'invite_only';
type SessionTypeChoice = 'pomodoro' | 'deep_work' | 'exam_sprint' | 'silent_study';

const FOCUS_DURATIONS = [ 15, 25, 45, 50, 60, 90 ];
const BREAK_DURATIONS = [ 5, 10, 15 ];
const CAPACITY_OPTIONS = [ 4, 8, 12, 20, 30, 50 ];

export default function CreateStudyRoomScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ name, setName ] = useState( '' );
  const [ description, setDescription ] = useState( '' );
  const [ subject, setSubject ] = useState( '' );
  const [ focusMinutes, setFocusMinutes ] = useState( 45 );
  const [ breakMinutes, setBreakMinutes ] = useState( 5 );
  const [ sessionType, setSessionType ] = useState<SessionTypeChoice>( 'pomodoro' );
  const [ maxParticipants, setMaxParticipants ] = useState( 12 );
  const [ visibility, setVisibility ] = useState<RoomVisibilityChoice>( 'public' );
  const [ selectedGroupId, setSelectedGroupId ] = useState<string | null>( null );
  const [ myGroups, setMyGroups ] = useState<StudyGroup[]>( [] );
  const [ country, setCountry ] = useState( '' );
  const [ city, setCity ] = useState( '' );
  const [ profileRegion, setProfileRegion ] = useState<{ country: string; city: string } | null>( null );
  const [ scheduleMode, setScheduleMode ] = useState<'now' | 'later'>( 'now' );
  const [ scheduleDate, setScheduleDate ] = useState( '' );
  const [ scheduleTime, setScheduleTime ] = useState( '' );
  const [ chatEnabled, setChatEnabled ] = useState( true );
  const [ silentMode, setSilentMode ] = useState( false );
  const [ saving, setSaving ] = useState( false );

  useEffect( () => {
    if ( !user?.id || isGuest || !isSupabaseConfigured ) return;
    void communityRepository.getMyGroups( user.id ).then( setMyGroups ).catch( () => { } );
    void supabase
      .from( 'profiles' )
      .select( 'country,city' )
      .eq( 'id', user.id )
      .maybeSingle()
      .then( ( { data } ) => {
        const normalized = normalizeCountryName( ( data?.country as string | null ) ?? null );
        if ( normalized ) {
          setProfileRegion( { country: normalized, city: ( ( data?.city as string | null ) ?? '' ).trim() } );
        }
      } );
  }, [ isGuest, user?.id ] );

  const handleCreate = async () => {
    if ( !user?.id || isGuest || !isSupabaseConfigured ) {
      useToastStore.getState().show( 'Sign in with a connected account to create a room.', 'warning' );
      return;
    }
    const trimmedName = name.trim();
    if ( !trimmedName || trimmedName.length > 100 ) {
      useToastStore.getState().show( 'Enter a room name (1–100 characters).', 'warning' );
      return;
    }
    if ( visibility === 'group' && !selectedGroupId ) {
      useToastStore.getState().show( 'Select a study group for this room.', 'warning' );
      return;
    }

    let scheduledAtIso: string | null = null;
    if ( scheduleMode === 'later' ) {
      const candidate = `${ scheduleDate.trim() }T${ scheduleTime.trim() || '19:00' }:00`;
      const parsed = new Date( candidate );
      if ( Number.isNaN( parsed.getTime() ) || parsed.getTime() <= Date.now() ) {
        useToastStore.getState().show( 'Enter a valid future schedule date (YYYY-MM-DD) and time (HH:MM).', 'warning' );
        return;
      }
      scheduledAtIso = parsed.toISOString();
    }

    const dbVisibility = visibility === 'invite_only' ? 'private' : visibility;
    const normalizedCountry = normalizeCountryName( country );
    const normalizedCity = normalizedCountry && city.trim() ? city.trim() : null;

    setSaving( true );
    try {
      let lastError: unknown = null;
      for ( let attempt = 0; attempt < 3; attempt++ ) {
        const inviteCode = Crypto.randomUUID().replace( /-/g, '' ).slice( 0, 8 ).toUpperCase();
        const basePayload = {
          created_by: user.id,
          name: trimmedName,
          description: description.trim() || null,
          subject_name: subject.trim() || null,
          invite_code: inviteCode,
          goal_minutes: focusMinutes,
          session_minutes: focusMinutes,
          break_minutes: breakMinutes,
          max_participants: maxParticipants,
          visibility: dbVisibility,
          group_id: dbVisibility === 'group' ? selectedGroupId : null,
          country: normalizedCountry,
          city: normalizedCity,
          scheduled_start_at: scheduledAtIso,
          chat_enabled: silentMode ? false : chatEnabled,
          timer_phase: 'idle',
          ends_at: new Date( Date.now() + 24 * 60 * 60 * 1000 ).toISOString(),
        };
        let { data: created, error } = await supabase
          .from( 'focus_rooms' )
          .insert( {
            ...basePayload,
            session_type: sessionType,
            silent_mode: silentMode,
            remaining_seconds: focusMinutes * 60,
          } )
          .select( 'id' )
          .single();

        if ( error && ( error.code === '42703' || error.code === 'PGRST204' || /column/i.test( error.message ) ) ) {
          const fallback = await supabase
            .from( 'focus_rooms' )
            .insert( basePayload )
            .select( 'id' )
            .single();
          created = fallback.data;
          error = fallback.error;
        }

        if ( !error && created?.id ) {
          invalidateCachePrefix( 'world_activity', user.id );
          invalidateCachePrefix( 'world_activity', 'guest_user' );
          invalidateCachePrefix( 'country_details', user.id );
          useToastStore.getState().show( 'Study room created.', 'success' );
          router.replace( `/rooms/${ created.id }` as never );
          return;
        }
        lastError = error;
        if ( ( error as { code?: string } | null )?.code !== '23505' ) break;
      }
      throw lastError ?? new Error( 'Unable to create study room.' );
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Unable to create study room.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  const previewVisibilityLabel =
    visibility === 'invite_only' ? 'Invite-only' : visibility.charAt( 0 ).toUpperCase() + visibility.slice( 1 );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.headerTitle, { color: colors.text } ]}>Create study room</Text>
        <Button title="Create" size="sm" loading={saving} onPress={() => void handleCreate()} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Room Preview */}
        <Card variant="outlined" style={[ styles.previewCard, { borderColor: colors.accent } ]}>
          <Text style={[ styles.previewEyebrow, { color: colors.accent } ]}>ROOM PREVIEW</Text>
          <View style={styles.previewRow}>
            <View style={[ styles.previewIcon, { backgroundColor: colors.accentLight } ]}>
              <Ionicons
                name={silentMode ? 'headset-outline' : 'school-outline'}
                size={20}
                color={colors.accent}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[ styles.previewTitle, { color: colors.text } ]} numberOfLines={1}>
                {name.trim() || 'Late Night Coding'}
              </Text>
              <Text style={[ styles.previewMeta, { color: colors.textSecondary } ]} numberOfLines={1}>
                {subject.trim() || 'All subjects'} · {focusMinutes} min · {previewVisibilityLabel}
              </Text>
              <Text style={[ styles.previewMeta, { color: colors.textTertiary } ]}>
                1 / {maxParticipants} members · {scheduleMode === 'later' ? 'Scheduled' : 'Available'}
              </Text>
            </View>
            <Badge
              label={scheduleMode === 'later' ? 'Scheduled' : 'Open'}
              color={colors.accent}
              backgroundColor={colors.accentLight}
            />
          </View>
        </Card>

        <TextInputField
          label="Room name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Late Night Coding"
          maxLength={100}
        />

        <TextInputField
          label="Description (optional)"
          value={description}
          onChangeText={setDescription}
          placeholder="What are we focusing on in this session?"
          multiline
          maxLength={300}
        />

        <TextInputField
          label="Subject"
          value={subject}
          onChangeText={setSubject}
          placeholder="e.g. Mathematics, Programming, Biology"
          maxLength={60}
        />

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>SESSION TYPE</Text>
          <View style={styles.chipWrap}>
            {( [
              { id: 'pomodoro', label: 'Pomodoro' },
              { id: 'deep_work', label: 'Deep Work' },
              { id: 'exam_sprint', label: 'Exam Sprint' },
              { id: 'silent_study', label: 'Silent Study' },
            ] as { id: SessionTypeChoice; label: string }[] ).map( ( item ) => (
              <Chip
                key={item.id}
                label={item.label}
                selected={sessionType === item.id}
                onPress={() => {
                  setSessionType( item.id );
                  if ( item.id === 'silent_study' ) {
                    setSilentMode( true );
                  }
                }}
              />
            ) )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>FOCUS DURATION ({focusMinutes} MIN)</Text>
          <View style={styles.chipWrap}>
            {FOCUS_DURATIONS.map( ( mins ) => (
              <Chip
                key={mins}
                label={`${ mins } min`}
                selected={focusMinutes === mins}
                onPress={() => setFocusMinutes( mins )}
              />
            ) )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>BREAK DURATION ({breakMinutes} MIN)</Text>
          <View style={styles.chipWrap}>
            {BREAK_DURATIONS.map( ( mins ) => (
              <Chip
                key={mins}
                label={`${ mins } min`}
                selected={breakMinutes === mins}
                onPress={() => setBreakMinutes( mins )}
              />
            ) )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>PARTICIPANT CAPACITY (MAX {maxParticipants})</Text>
          <View style={styles.chipWrap}>
            {CAPACITY_OPTIONS.map( ( cap ) => (
              <Chip
                key={cap}
                label={`${ cap } people`}
                selected={maxParticipants === cap}
                onPress={() => setMaxParticipants( cap )}
              />
            ) )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>VISIBILITY</Text>
          <View style={styles.chipWrap}>
            {( [
              { id: 'public', label: 'Public' },
              { id: 'friends', label: 'Friends only' },
              { id: 'followers', label: 'Followers only' },
              { id: 'group', label: 'Group room' },
              { id: 'invite_only', label: 'Invite only' },
              { id: 'private', label: 'Private' },
            ] as { id: RoomVisibilityChoice; label: string }[] ).map( ( v ) => (
              <Chip
                key={v.id}
                label={v.label}
                selected={visibility === v.id}
                onPress={() => setVisibility( v.id )}
              />
            ) )}
          </View>
        </View>

        {visibility === 'group' && (
          <View style={styles.section}>
            <Text style={[ styles.label, { color: colors.textSecondary } ]}>SELECT STUDY GROUP</Text>
            {myGroups.length === 0 ? (
              <Text style={[ styles.hint, { color: colors.textSecondary } ]}>
                Join or create a study group first in Community → Groups.
              </Text>
            ) : (
              <View style={styles.chipWrap}>
                {myGroups.map( ( g ) => (
                  <Chip
                    key={g.id}
                    label={g.name}
                    selected={selectedGroupId === g.id}
                    onPress={() => setSelectedGroupId( g.id )}
                  />
                ) )}
              </View>
            )}
          </View>
        )}

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>SCHEDULE</Text>
          <View style={styles.chipWrap}>
            <Chip label="Start immediately" selected={scheduleMode === 'now'} onPress={() => setScheduleMode( 'now' )} />
            <Chip label="Schedule start time" selected={scheduleMode === 'later'} onPress={() => setScheduleMode( 'later' )} />
          </View>
          {scheduleMode === 'later' && (
            <View style={styles.rowTwo}>
              <TextInputField
                label="Date (YYYY-MM-DD)"
                value={scheduleDate}
                onChangeText={setScheduleDate}
                placeholder="2026-12-14"
                containerStyle={{ flex: 1 }}
              />
              <TextInputField
                label="Time (HH:MM)"
                value={scheduleTime}
                onChangeText={setScheduleTime}
                placeholder="19:30"
                containerStyle={{ flex: 1 }}
              />
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>OPTIONAL REGION (FOCUS WORLD)</Text>
          <View style={styles.rowTwo}>
            <TextInputField
              label="Country"
              value={country}
              onChangeText={setCountry}
              placeholder="Blank = Global"
              containerStyle={{ flex: 1 }}
            />
            <TextInputField
              label="City"
              value={city}
              onChangeText={setCity}
              placeholder="Optional"
              containerStyle={{ flex: 1 }}
            />
          </View>
          {profileRegion && (
            <View style={styles.chipWrap}>
              <Chip
                label={`Use ${ profileRegion.country }${ profileRegion.city ? `, ${ profileRegion.city }` : '' }`}
                selected={normalizeCountryName( country ) === profileRegion.country}
                onPress={() => {
                  setCountry( profileRegion.country );
                  setCity( profileRegion.city );
                }}
              />
              {( country.trim() || city.trim() ) ? (
                <Chip
                  label="Global (no region)"
                  selected={false}
                  onPress={() => {
                    setCountry( '' );
                    setCity( '' );
                  }}
                />
              ) : null}
            </View>
          )}
        </View>

        <Card variant="outlined" style={styles.toggleCard}>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.toggleTitle, { color: colors.text } ]}>Room chat enabled</Text>
              <Text style={[ styles.hint, { color: colors.textSecondary } ]}>
                Allow participants to send messages in the separate Room Chat tab
              </Text>
            </View>
            <Switch
              value={!silentMode && chatEnabled}
              disabled={silentMode}
              onValueChange={setChatEnabled}
              trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
            />
          </View>

          <View style={[ styles.toggleRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle, paddingTop: Spacing.sm } ]}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.toggleTitle, { color: colors.text } ]}>Silent study mode</Text>
              <Text style={[ styles.hint, { color: colors.textSecondary } ]}>
                Quiet room focused purely on synchronized studying without chat distraction
              </Text>
            </View>
            <Switch
              value={silentMode}
              onValueChange={( val ) => {
                setSilentMode( val );
                if ( val ) setChatEnabled( false );
              }}
              trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
            />
          </View>
        </Card>

        <Button
          title="Create study room"
          loading={saving}
          onPress={() => void handleCreate()}
          style={{ width: '100%' }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    minHeight: 58,
    borderBottomWidth: 1,
    gap: Spacing.sm,
  },
  backBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, fontSize: Typography.fontSize.lg, fontWeight: '700' },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  previewCard: { padding: Spacing.md, gap: Spacing.xs },
  previewEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  previewIcon: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  previewMeta: { fontSize: Typography.fontSize.xs },
  section: { gap: Spacing.xs },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  hint: { fontSize: Typography.fontSize.xs, lineHeight: 17 },
  rowTwo: { flexDirection: 'row', gap: Spacing.sm },
  toggleCard: { padding: Spacing.md, gap: Spacing.sm },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  toggleTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
} );
