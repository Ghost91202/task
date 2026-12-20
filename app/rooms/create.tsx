import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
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

const ROOM_PRESETS: {
  id: string;
  title: string;
  subtitle: string;
  sessionType: SessionTypeChoice;
  focusMinutes: number;
  breakMinutes: number;
  silent: boolean;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: 'quiet_library', title: 'Quiet Library', subtitle: 'Silent · Deep study', sessionType: 'silent_study', focusMinutes: 45, breakMinutes: 5, silent: true, icon: 'library-outline' },
  { id: 'late_night_coding', title: 'Late Night Coding', subtitle: 'Deep work · 60 min', sessionType: 'deep_work', focusMinutes: 60, breakMinutes: 10, silent: false, icon: 'code-slash-outline' },
  { id: 'study_cafe', title: 'Study Café', subtitle: 'Pomodoro · 25 min', sessionType: 'pomodoro', focusMinutes: 25, breakMinutes: 5, silent: false, icon: 'cafe-outline' },
  { id: 'focus_retreat', title: 'Focus Retreat', subtitle: 'Calm · 45 min', sessionType: 'deep_work', focusMinutes: 45, breakMinutes: 10, silent: false, icon: 'leaf-outline' },
  { id: 'work_studio', title: 'Work Studio', subtitle: 'Productive · 50 min', sessionType: 'deep_work', focusMinutes: 50, breakMinutes: 10, silent: false, icon: 'laptop-outline' },
  { id: 'exam_sprint', title: 'Exam Sprint', subtitle: 'High focus · 90 min', sessionType: 'exam_sprint', focusMinutes: 90, breakMinutes: 15, silent: true, icon: 'school-outline' },
];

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
  const [ step, setStep ] = useState<1 | 2 | 3>( 1 );
  const [ selectedPresetId, setSelectedPresetId ] = useState<string>( 'quiet_library' );

  const selectedPreset = ROOM_PRESETS.find( ( p ) => p.id === selectedPresetId ) ?? ROOM_PRESETS[ 0 ];

  const applyPreset = ( preset: ( typeof ROOM_PRESETS )[ number ] ) => {
    setSelectedPresetId( preset.id );
    setSessionType( preset.sessionType );
    setFocusMinutes( preset.focusMinutes );
    setBreakMinutes( preset.breakMinutes );
    setSilentMode( preset.silent );
    setChatEnabled( !preset.silent );
    if ( !name.trim() || ROOM_PRESETS.some( ( p ) => p.title === name.trim() ) ) {
      setName( preset.title );
    }
  };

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
          invalidateCachePrefix( user.id, 'world_activity' );
          invalidateCachePrefix( 'guest_user', 'world_activity' );
          invalidateCachePrefix( user.id, 'country_details' );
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
      <View style={[ styles.header, { borderBottomWidth: 0, backgroundColor: colors.background } ]}>
        <TouchableOpacity
          onPress={() => ( step > 1 ? setStep( ( step - 1 ) as 1 | 2 ) : router.back() )}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[ styles.backBtn, { backgroundColor: colors.surface, borderRadius: 19, width: 38, height: 38, minWidth: 38, minHeight: 38 } ]}
        >
          <Ionicons name="arrow-back" size={18} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, flexDirection: 'row', gap: 6, paddingHorizontal: Spacing.sm }}>
          {[ 1, 2, 3 ].map( ( s ) => (
            <View
              key={s}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: s <= step ? colors.accent : colors.surfaceSecondary,
              }}
            />
          ) )}
        </View>
        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
          Step {step} of 3
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {step === 1 && (
          <View style={{ gap: Spacing.md }}>
            <View>
              <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: -0.5 }}>
                Find your focus space.
              </Text>
              <Text style={{ fontSize: 14, color: colors.textSecondary, marginTop: 4 }}>
                Choose a room experience that fits your session.
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              {ROOM_PRESETS.map( ( preset ) => {
                const active = selectedPresetId === preset.id;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => applyPreset( preset )}
                    style={{
                      width: '48.3%',
                      borderRadius: BorderRadius.xl,
                      overflow: 'hidden',
                      backgroundColor: colors.surface,
                      borderWidth: 2,
                      borderColor: active ? colors.accent : 'transparent',
                    }}
                  >
                    <View style={{ height: 92, position: 'relative' }}>
                      <Image
                        source={preset.silent ? require( '../../assets/elysium/focus_environment.png' ) : require( '../../assets/elysium/today_sanctuary.png' )}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                      <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(16,23,20,0.34)' }} />
                      <View style={{ position: 'absolute', top: 8, left: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(16,23,20,0.68)', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name={preset.icon} size={14} color="#F3F0E7" />
                      </View>
                      {active && (
                        <View style={{ position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                          <Ionicons name="checkmark" size={14} color={colors.onAccent} />
                        </View>
                      )}
                    </View>
                    <View style={{ padding: 12 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                        {preset.title}
                      </Text>
                      <Text style={{ fontSize: 11.5, color: colors.textSecondary, marginTop: 2 }} numberOfLines={1}>
                        {preset.subtitle}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              } )}
            </View>

            <Button
              title="Continue →"
              size="lg"
              onPress={() => {
                if ( !name.trim() ) setName( selectedPreset.title );
                setStep( 2 );
              }}
              style={{ width: '100%', marginTop: Spacing.sm }}
            />
          </View>
        )}

        {step === 2 && (
          <View style={{ gap: Spacing.md }}>
            <View>
              <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, letterSpacing: -0.4 }}>
                Room details
              </Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
                Set up your focus room.
              </Text>
            </View>

            <View style={{ borderRadius: BorderRadius.xl, overflow: 'hidden', height: 108, position: 'relative', backgroundColor: colors.surface }}>
              <Image
                source={silentMode ? require( '../../assets/elysium/focus_environment.png' ) : require( '../../assets/elysium/today_sanctuary.png' )}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
              <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(16,23,20,0.45)' }} />
              <View style={{ position: 'absolute', bottom: 12, left: 14, right: 14 }}>
                <Text style={{ color: '#F3F0E7', fontSize: 17, fontWeight: '800' }} numberOfLines={1}>
                  {name.trim() || selectedPreset.title}
                </Text>
                <Text style={{ color: 'rgba(243,240,231,0.82)', fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                  {subject.trim() || 'All subjects'} · {focusMinutes}m focus · {breakMinutes}m break
                </Text>
              </View>
            </View>

            <TextInputField
              label="Room name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. DSA Study Room"
              maxLength={100}
            />

            <TextInputField
              label="Subject or project (optional)"
              value={subject}
              onChangeText={setSubject}
              placeholder="e.g. DSA, Mathematics, Biology"
              maxLength={60}
            />

            <TextInputField
              label="Description (optional)"
              value={description}
              onChangeText={setDescription}
              placeholder="What are we focusing on in this session?"
              multiline
              maxLength={300}
            />

            <View style={styles.section}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>Focus duration ({focusMinutes} min)</Text>
              <View style={styles.chipWrap}>
                {FOCUS_DURATIONS.map( ( mins ) => (
                  <Chip
                    key={mins}
                    label={`${ mins }m`}
                    selected={focusMinutes === mins}
                    onPress={() => setFocusMinutes( mins )}
                  />
                ) )}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>Break duration ({breakMinutes} min)</Text>
              <View style={styles.chipWrap}>
                {BREAK_DURATIONS.map( ( mins ) => (
                  <Chip
                    key={mins}
                    label={`${ mins }m`}
                    selected={breakMinutes === mins}
                    onPress={() => setBreakMinutes( mins )}
                  />
                ) )}
              </View>
            </View>

            <Button
              title="Continue →"
              size="lg"
              onPress={() => setStep( 3 )}
              style={{ width: '100%' }}
            />
          </View>
        )}

        {step === 3 && (
          <View style={{ gap: Spacing.md }}>
            <View>
              <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, letterSpacing: -0.4 }}>
                Access & launch
              </Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
                Choose who can join and how your session starts.
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>Participants (max {maxParticipants})</Text>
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
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>Visibility</Text>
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
                <Text style={[ styles.label, { color: colors.textSecondary } ]}>Select Study Group</Text>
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
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>Schedule</Text>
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
                    placeholder="2026-12-21"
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

            {profileRegion && (
              <View style={styles.chipWrap}>
                <Chip
                  label={`Show region: ${ profileRegion.city ? `${ profileRegion.city }, ` : '' }${ profileRegion.country }`}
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

            <Card variant="flat" style={styles.toggleCard}>
              <View style={styles.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[ styles.toggleTitle, { color: colors.text } ]}>Silent study mode</Text>
                  <Text style={[ styles.hint, { color: colors.textSecondary } ]}>
                    Pure synchronized focus without chat distractions
                  </Text>
                </View>
                <Switch
                  value={silentMode}
                  onValueChange={( val ) => {
                    setSilentMode( val );
                    setChatEnabled( !val );
                  }}
                  trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                />
              </View>
              {!silentMode && (
                <View style={[ styles.toggleRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle, paddingTop: Spacing.sm } ]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.toggleTitle, { color: colors.text } ]}>Room chat enabled</Text>
                    <Text style={[ styles.hint, { color: colors.textSecondary } ]}>
                      Allow participants to send messages in the separate Room Chat tab
                    </Text>
                  </View>
                  <Switch
                    value={chatEnabled}
                    onValueChange={setChatEnabled}
                    trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                  />
                </View>
              )}
            </Card>

            <Card variant="flat" style={styles.previewCard}>
              <Text style={[ styles.previewEyebrow, { color: colors.accent } ]}>SUMMARY</Text>
              <Text style={[ styles.previewTitle, { color: colors.text } ]}>
                {name.trim() || selectedPreset.title}
              </Text>
              <Text style={[ styles.previewMeta, { color: colors.textSecondary } ]}>
                {focusMinutes}m focus · {breakMinutes}m break · {maxParticipants} max · {previewVisibilityLabel} · {silentMode ? 'Silent mode' : chatEnabled ? 'Chat on' : 'Chat off'}
              </Text>
            </Card>

            <Button
              title="Create room"
              icon={<Ionicons name="people-outline" size={18} color={colors.onAccent} />}
              size="lg"
              loading={saving}
              onPress={() => void handleCreate()}
              style={{ width: '100%' }}
            />
          </View>
        )}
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
