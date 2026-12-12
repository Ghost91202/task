import { AppText as Text } from '../ui/AppText';
import { Alert } from '../../utils/appAlert';
import { shareText } from '../../utils/shareText';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import {
  StyleSheet,
  Switch,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LiveStudySession } from './LiveStudySession';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Badge } from '../ui/Badge';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useSettingsStore } from '../../stores/settingsStore';
import { communityRepository } from '../../repositories/communityRepository';
import { isUuid } from '../../utils/idUtils';
import { invalidateCachePrefix } from '../../utils/queryCache';
import { normalizeCountryName } from '../../utils/worldGlobeMath';
import type { RoomRealtimeStatus } from '../../services/supabase/roomRealtimeManager';
import { roomRealtimeManager } from '../../services/supabase/roomRealtimeManagerInstance';
import type { StudyGroup } from '../../types/social';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type RoomMemberStatus = 'idle' | 'focusing' | 'on_break' | 'paused';
type RoomVisibility = 'private' | 'public' | 'friends' | 'followers' | 'group';

interface FocusRoom {
  id: string;
  created_by: string;
  name: string;
  invite_code: string;
  goal_minutes: number;
  visibility?: RoomVisibility;
  subject_name?: string | null;
  chat_enabled?: boolean;
  country?: string | null;
  city?: string | null;
  is_active: boolean;
  ends_at: string | null;
}

interface DiscoverableRoom {
  id: string;
  created_by: string;
  host_username: string | null;
  host_display_name: string | null;
  name: string;
  description: string | null;
  subject_name: string | null;
  visibility: RoomVisibility;
  goal_minutes: number;
  max_participants: number;
  member_count: number;
  chat_enabled: boolean;
  announcement: string | null;
  country?: string | null;
  city?: string | null;
  timer_phase: string;
  created_at: string;
}

interface FocusRoomMember {
  room_id: string;
  user_id: string;
  status: RoomMemberStatus;
  last_seen_at?: string | null;
  display_name?: string | null;
}

interface RoomSummary {
  room: FocusRoom;
  members: FocusRoomMember[];
}

interface FocusRoomPanelProps {
  userId: string;
  timerStatus: 'idle' | 'running' | 'paused' | 'break' | 'completed';
  isBreak: boolean;
}

const STALE_MEMBER_MS = 5 * 60 * 1000;

function getRoomErrorMessage( error: unknown ): string {
  if ( typeof error === 'object' && error !== null && 'message' in error &&
    typeof error.message === 'string' ) {
    return error.message;
  }
  return error instanceof Error ? error.message : 'Focus rooms could not be updated.';
}

export function FocusRoomPanel( { userId, timerStatus, isBreak }: FocusRoomPanelProps ) {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const [ rooms, setRooms ] = useState<RoomSummary[]>( [] );
  const [ discoverRooms, setDiscoverRooms ] = useState<DiscoverableRoom[]>( [] );
  const [ discoverFilter, setDiscoverFilter ] = useState<'all' | 'public' | 'friends' | 'group'>( 'all' );
  const [ discoverSubject, setDiscoverSubject ] = useState( '' );
  const [ roomName, setRoomName ] = useState( '' );
  const [ roomSubject, setRoomSubject ] = useState( '' );
  const [ roomCountry, setRoomCountry ] = useState( '' );
  const [ roomCity, setRoomCity ] = useState( '' );
  const [ roomVisibility, setRoomVisibility ] = useState<RoomVisibility>( 'private' );
  const [ roomChatEnabled, setRoomChatEnabled ] = useState( true );
  const [ selectedGroupId, setSelectedGroupId ] = useState<string | null>( null );
  const [ myGroups, setMyGroups ] = useState<StudyGroup[]>( [] );
  const [ goalMinutes, setGoalMinutes ] = useState( '25' );
  const [ inviteCode, setInviteCode ] = useState( '' );
  const [ busy, setBusy ] = useState( false );
  const [ loading, setLoading ] = useState( false );
  const [ discoverLoading, setDiscoverLoading ] = useState( false );
  const [ error, setError ] = useState<string | null>( null );
  const [ reconnectTick, setReconnectTick ] = useState( 0 );
  const [ realtimeStatus, setRealtimeStatus ] = useState<RoomRealtimeStatus | null>( null );
  const [ profileRegion, setProfileRegion ] = useState<{ country: string; city: string } | null>( null );

  const loadDiscoverableRooms = useCallback( async () => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      setDiscoverRooms( [] );
      return;
    }
    setDiscoverLoading( true );
    try {
      const { data, error: rpcError } = await supabase.rpc( 'list_discoverable_focus_rooms', {
        p_visibility: discoverFilter,
        p_subject: discoverSubject.trim() || null,
      } );
      if ( rpcError ) throw rpcError;
      setDiscoverRooms( ( data ?? [] ) as DiscoverableRoom[] );
    } catch {
      setDiscoverRooms( [] );
    } finally {
      setDiscoverLoading( false );
    }
  }, [ discoverFilter, discoverSubject, userId ] );

  const loadRooms = useCallback( async () => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      setRooms( [] );
      return;
    }
    setLoading( true );
    try {
      const { data: memberships, error: membershipError } = await supabase
        .from( 'focus_room_members' )
        .select( 'room_id,user_id,status' )
        .eq( 'user_id', userId );
      if ( membershipError ) throw membershipError;
      const ownMemberships = ( memberships ?? [] ) as FocusRoomMember[];
      if ( ownMemberships.length === 0 ) {
        setRooms( [] );
        setError( null );
        return;
      }

      const roomIds = ownMemberships.map( ( member ) => member.room_id );
      const [ { data: roomRows, error: roomError }, { data: memberRows, error: memberError } ] =
        await Promise.all( [
          supabase
            .from( 'focus_rooms' )
            .select( 'id,created_by,name,invite_code,goal_minutes,visibility,subject_name,chat_enabled,country,city,is_active,ends_at' )
            .in( 'id', roomIds )
            .eq( 'is_active', true )
            .or( `ends_at.is.null,ends_at.gt.${ new Date().toISOString() }` ),
          supabase
            .from( 'focus_room_members' )
            .select( 'room_id,user_id,status,last_seen_at' )
            .in( 'room_id', roomIds ),
        ] );
      if ( roomError ) throw roomError;
      if ( memberError ) throw memberError;
      const members = ( memberRows ?? [] ) as FocusRoomMember[];

      // Optional display names lookup (gracefully omitted if RLS prevents cross-profile read)
      const memberIds = Array.from( new Set( members.map( ( m ) => m.user_id ) ) );
      const nameMap = new Map<string, string>();
      if ( memberIds.length > 0 ) {
        try {
          const { data: profiles } = await supabase
            .from( 'profiles' )
            .select( 'id,display_name' )
            .in( 'id', memberIds );
          ( profiles ?? [] ).forEach( ( p: { id: string; display_name: string | null } ) => {
            if ( p.display_name ) nameMap.set( p.id, p.display_name );
          } );
        } catch { }
      }

      setRooms( ( ( roomRows ?? [] ) as FocusRoom[] ).map( ( room ) => ( {
        room,
        members: members
          .filter( ( member ) => member.room_id === room.id )
          .map( ( member ) => ( { ...member, display_name: nameMap.get( member.user_id ) ?? null } ) ),
      } ) ) );
      setError( null );
    } catch ( loadError ) {
      console.error( '[Focus rooms] Could not load rooms:', loadError );
      setError( getRoomErrorMessage( loadError ) );
    } finally {
      setLoading( false );
    }
  }, [ userId ] );

  useEffect( () => {
    void Promise.resolve().then( loadRooms );
    void Promise.resolve().then( loadDiscoverableRooms );
    if ( isSupabaseConfigured && isUuid( userId ) ) {
      void Promise.resolve(
        supabase.from( 'profiles' ).select( 'country,city,location_opt_in' ).eq( 'id', userId ).maybeSingle()
      ).then( ( { data } ) => {
        const normalized = normalizeCountryName( ( data?.country as string | null ) ?? null );
        if ( data && normalized ) {
          setProfileRegion( { country: normalized, city: ( ( data.city as string | null ) ?? '' ).trim() } );
        }
      } ).catch( () => { } );
    }
    if ( isSupabaseConfigured && isUuid( userId ) ) {
      void communityRepository.getMyGroups( userId ).then( setMyGroups ).catch( () => { } );
    }
  }, [ loadRooms, loadDiscoverableRooms, userId ] );

  const roomSignature = useMemo(
    () => rooms.map( ( { room } ) => room.id ).sort().join( ',' ),
    [ rooms ]
  );

  const loadRoomsRef = useRef( loadRooms );
  const loadDiscoverableRef = useRef( loadDiscoverableRooms );
  useEffect( () => {
    loadRoomsRef.current = loadRooms;
    loadDiscoverableRef.current = loadDiscoverableRooms;
  }, [ loadDiscoverableRooms, loadRooms ] );

  const prevUserIdRef = useRef( userId );
  useEffect( () => {
    const prevUserId = prevUserIdRef.current;
    if ( prevUserId !== userId ) {
      roomRealtimeManager.unsubscribeAccount( prevUserId );
      prevUserIdRef.current = userId;
    }
  }, [ userId ] );

  useEffect( () => {
    if ( !roomSignature || !isSupabaseConfigured ) {
      return;
    }

    const roomIds = roomSignature.split( ',' ).filter( Boolean );
    if ( reconnectTick > 0 ) {
      for ( const roomId of roomIds ) {
        roomRealtimeManager.reconnectRoom( userId, roomId );
      }
    }

    const releases = roomIds.map( ( roomId ) =>
      roomRealtimeManager.subscribeRoom(
        userId,
        roomId,
        () => void loadRoomsRef.current(),
        ( status ) => {
          setRealtimeStatus( status );
          if ( status === 'SUBSCRIBED' ) {
            setError( null );
          } else if ( status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ) {
            setError( 'Live room updates are unavailable right now. Tap Retry to reconnect.' );
          }
        }
      )
    );

    return () => {
      for ( const release of releases ) release();
    };
  }, [ roomSignature, reconnectTick, userId ] );

  const [ activeRoomId, setActiveRoomId ] = useState<string | null>( null );

  const createRoom = async () => {
    const trimmedName = roomName.trim();
    const goal = Number( goalMinutes );
    if ( !trimmedName || trimmedName.length > 100 ) {
      Alert.alert( 'Room name required', 'Enter a name of up to 100 characters.' );
      return;
    }
    if ( !Number.isInteger( goal ) || goal < 1 || goal > 360 ) {
      Alert.alert( 'Invalid session length', 'Choose a room goal between 1 and 360 minutes.' );
      return;
    }
    if ( roomVisibility === 'group' && !selectedGroupId ) {
      Alert.alert( 'Group required', 'Select a study group or pick another room visibility.' );
      return;
    }
    setBusy( true );
    try {
      let lastError: unknown = null;
      for ( let attempt = 0; attempt < 3; attempt++ ) {
        const randomPart = Crypto.randomUUID().replace( /-/g, '' ).slice( 0, 8 ).toUpperCase();
        const normalizedCountry = normalizeCountryName( roomCountry );
        const normalizedCity = normalizedCountry && roomCity.trim() ? roomCity.trim() : null;
        const { data: createdRoom, error: createError } = await supabase.from( 'focus_rooms' ).insert( {
          created_by: userId,
          name: trimmedName,
          invite_code: randomPart,
          goal_minutes: goal,
          visibility: roomVisibility,
          subject_name: roomSubject.trim() || null,
          chat_enabled: roomChatEnabled,
          country: normalizedCountry,
          city: normalizedCity,
          group_id: roomVisibility === 'group' ? selectedGroupId : null,
          ends_at: new Date( Date.now() + 24 * 60 * 60 * 1000 ).toISOString(),
        } ).select( 'id,created_by,name,invite_code,goal_minutes,visibility,subject_name,chat_enabled,country,city,is_active,ends_at' ).single();
        if ( !createError && createdRoom ) {
          setRooms( ( previous ) => {
            const nextRoom = createdRoom as unknown as FocusRoom;
            const summary: RoomSummary = {
              room: nextRoom,
              members: [ { room_id: nextRoom.id, user_id: userId, status: 'idle', last_seen_at: new Date().toISOString(), display_name: null } ],
            };
            return [ summary, ...previous.filter( ( item ) => item.room.id !== nextRoom.id ) ];
          } );
          setRoomName( '' );
          setRoomSubject( '' );
          invalidateCachePrefix( 'world_activity', userId );
          invalidateCachePrefix( 'world_activity', 'guest_user' );
          invalidateCachePrefix( 'country_details', userId );
          invalidateCachePrefix( 'country_details', 'guest_user' );
          await Promise.all( [ loadRooms(), loadDiscoverableRooms() ] );
          return;
        }
        lastError = createError;
        if ( createError.code !== '23505' ) break;
      }
      if ( lastError ) throw lastError;
    } catch ( createError ) {
      console.error( '[Focus rooms] Could not create room:', createError );
      Alert.alert( 'Could not create room', getRoomErrorMessage( createError ) );
    } finally {
      setBusy( false );
    }
  };

  const joinRoom = async () => {
    const code = inviteCode.trim().toUpperCase();
    if ( !/^[A-Z0-9]{8}$/.test( code ) ) {
      Alert.alert( 'Invalid invite code', 'Enter the 8-character room code.' );
      return;
    }
    setBusy( true );
    try {
      const { error: joinError } = await supabase.rpc( 'join_focus_room', {
        room_invite_code: code,
      } );
      if ( joinError ) throw joinError;
      setInviteCode( '' );
      await loadRooms();
    } catch ( joinError ) {
      console.error( '[Focus rooms] Could not join room:', joinError );
      Alert.alert( 'Could not join room', getRoomErrorMessage( joinError ) );
    } finally {
      setBusy( false );
    }
  };

  const exitRoom = ( room: FocusRoom ) => {
    const isOwner = room.created_by === userId;
    Alert.alert(
      isOwner ? 'End this room?' : 'Leave this room?',
      isOwner
        ? 'The room will be closed for all members.'
        : `You will leave ${ room.name }.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isOwner ? 'End room' : 'Leave',
          style: 'destructive',
          onPress: () => {
            void ( async () => {
              setBusy( true );
              try {
                if ( isOwner ) {
                  const { error: closeError } = await supabase
                    .from( 'focus_rooms' )
                    .update( { is_active: false } )
                    .eq( 'id', room.id )
                    .eq( 'created_by', userId );
                  if ( closeError ) throw closeError;
                }
                const { error: leaveError } = await supabase
                  .from( 'focus_room_members' )
                  .delete()
                  .eq( 'room_id', room.id )
                  .eq( 'user_id', userId );
                if ( leaveError ) throw leaveError;
                if ( activeRoomId === room.id ) setActiveRoomId( null );
                invalidateCachePrefix( 'world_activity', userId );
                invalidateCachePrefix( 'country_details', userId );
                await Promise.all( [ loadRooms(), loadDiscoverableRooms() ] );
              } catch ( exitError ) {
                console.error( '[Focus rooms] Could not leave room:', exitError );
                Alert.alert( 'Could not leave room', getRoomErrorMessage( exitError ) );
              } finally {
                setBusy( false );
              }
            } )();
          },
        },
      ]
    );
  };

  const joinDiscoverableRoom = async ( roomId: string ) => {
    setBusy( true );
    try {
      const { error: joinError } = await supabase.rpc( 'join_discoverable_focus_room', { p_room_id: roomId } );
      if ( joinError ) throw joinError;
      invalidateCachePrefix( 'world_activity', userId );
      invalidateCachePrefix( 'country_details', userId );
      await Promise.all( [ loadRooms(), loadDiscoverableRooms() ] );
      setActiveRoomId( roomId );
    } catch ( joinError ) {
      Alert.alert( 'Could not join room', getRoomErrorMessage( joinError ) );
    } finally {
      setBusy( false );
    }
  };

  useEffect( () => {
    if ( !activeRoomId || !isSupabaseConfigured || !isUuid( userId ) ) return;
    const memberStatus: RoomMemberStatus = isBreak
      ? 'on_break'
      : timerStatus === 'running'
        ? 'focusing'
        : timerStatus === 'paused'
          ? 'paused'
          : 'idle';
    void supabase
      .from( 'focus_room_members' )
      .update( { status: memberStatus === 'paused' ? 'idle' : memberStatus, last_seen_at: new Date().toISOString() } )
      .eq( 'room_id', activeRoomId )
      .eq( 'user_id', userId );
  }, [ activeRoomId, isBreak, timerStatus, userId ] );

  if ( !isSupabaseConfigured || !isUuid( userId ) ) {
    return (
      <Card variant="outlined" style={styles.card}>
        <Text style={[ styles.title, { color: colors.text } ]}>Focus rooms</Text>
        <Text style={[ styles.body, { color: colors.textSecondary } ]}>
          Study alongside friends in real time. Sign in with a connected account to create a private room or join with an invite code.
        </Text>
        <Button
          title="Sign In / Create Account"
          onPress={() => router.push( '/(auth)/login' )}
          variant="primary"
          size="md"
        />
      </Card>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={[ styles.heading, { color: colors.text } ]}>Focus rooms</Text>
      <Card variant="outlined" style={styles.card}>
        <Text style={[ styles.title, { color: colors.text } ]}>Create a study room</Text>
        <TextInput
          value={roomName}
          onChangeText={setRoomName}
          maxLength={100}
          placeholder="Room name (e.g. Calculus Quiet Sprint)"
          placeholderTextColor={colors.textTertiary}
          style={[ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
        />
        <TextInput
          value={roomSubject}
          onChangeText={setRoomSubject}
          maxLength={60}
          placeholder="Subject / topic (optional)"
          placeholderTextColor={colors.textTertiary}
          style={[ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
        />
        <View style={styles.chipWrap}>
          <TextInput
            value={roomCountry}
            onChangeText={setRoomCountry}
            maxLength={60}
            placeholder="Country (optional · blank = Global)"
            placeholderTextColor={colors.textTertiary}
            style={[ styles.input, styles.regionInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
          />
          <TextInput
            value={roomCity}
            onChangeText={setRoomCity}
            maxLength={80}
            placeholder="City (optional)"
            placeholderTextColor={colors.textTertiary}
            style={[ styles.input, styles.regionInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
          />
        </View>
        {profileRegion ? (
          <View style={styles.chipWrap}>
            <Chip
              label={`Use ${ profileRegion.country }${ profileRegion.city ? `, ${ profileRegion.city }` : '' }`}
              selected={normalizeCountryName( roomCountry ) === profileRegion.country}
              onPress={() => {
                setRoomCountry( profileRegion.country );
                setRoomCity( profileRegion.city );
              }}
            />
            {( roomCountry.trim() || roomCity.trim() ) ? (
              <Chip
                label="Global (no region)"
                selected={false}
                onPress={() => {
                  setRoomCountry( '' );
                  setRoomCity( '' );
                }}
              />
            ) : null}
          </View>
        ) : null}
        <TextInput
          value={goalMinutes}
          onChangeText={setGoalMinutes}
          keyboardType="number-pad"
          maxLength={3}
          placeholder="Focus goal in minutes"
          placeholderTextColor={colors.textTertiary}
          style={[ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
        />
        <View style={styles.chipWrap}>
          {( [
            { id: 'private', label: 'Private' },
            { id: 'public', label: 'Public' },
            { id: 'friends', label: 'Friends' },
            { id: 'followers', label: 'Followers' },
            { id: 'group', label: 'Group' },
          ] as { id: RoomVisibility; label: string }[] ).map( ( v ) => (
            <Chip
              key={v.id}
              label={v.label}
              selected={roomVisibility === v.id}
              onPress={() => setRoomVisibility( v.id )}
            />
          ) )}
        </View>
        {roomVisibility === 'group' && myGroups.length > 0 && (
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
        <View style={styles.roomHeader}>
          <Text style={[ styles.body, { color: colors.textSecondary } ]}>Enable room chat</Text>
          <Switch
            value={roomChatEnabled}
            onValueChange={setRoomChatEnabled}
            trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
          />
        </View>
        <Button title="Create room" onPress={() => void createRoom()} loading={busy} />
      </Card>

      <Card variant="outlined" style={styles.card}>
        <View style={styles.roomHeader}>
          <Text style={[ styles.title, { color: colors.text } ]}>Discover active rooms</Text>
          <TouchableOpacity onPress={() => void loadDiscoverableRooms()} accessibilityLabel="Refresh discoverable rooms" style={{ padding: 4 }}>
            <Ionicons name="refresh-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
        </View>
        <View style={styles.chipWrap}>
          {( [
            { id: 'all', label: 'All' },
            { id: 'public', label: 'Public' },
            { id: 'friends', label: 'Friends' },
            { id: 'group', label: 'Groups' },
          ] as const ).map( ( f ) => (
            <Chip
              key={f.id}
              label={f.label}
              selected={discoverFilter === f.id}
              onPress={() => setDiscoverFilter( f.id )}
            />
          ) )}
        </View>
        <TextInput
          value={discoverSubject}
          onChangeText={setDiscoverSubject}
          placeholder="Filter by subject…"
          placeholderTextColor={colors.textTertiary}
          style={[ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
        />
        {discoverRooms.length === 0 ? (
          <Text style={[ styles.body, { color: colors.textSecondary } ]}>
            {discoverLoading ? 'Checking active rooms…' : 'No matching public or friend rooms active right now.'}
          </Text>
        ) : (
          discoverRooms.map( ( d ) => {
            const alreadyJoined = rooms.some( ( r ) => r.room.id === d.id );
            const isLiveSession = d.timer_phase === 'focus' || d.timer_phase === 'break';
            const regionText = d.city && d.country ? `${ d.city }, ${ normalizeCountryName( d.country ) ?? d.country }` : normalizeCountryName( d.country ) ?? 'Global';
            return (
              <View key={d.id} style={[ styles.discoverRow, { borderTopColor: colors.borderSubtle } ]}>
                <View style={styles.grow}>
                  <View style={styles.chipWrap}>
                    <Text style={[ styles.title, { color: colors.text } ]}>{d.name}</Text>
                    <Badge
                      label={isLiveSession ? 'Active' : 'Open'}
                      color={isLiveSession ? '#D97706' : colors.accent}
                      backgroundColor={colors.accentLight}
                    />
                  </View>
                  <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                    {d.visibility.toUpperCase()} · {regionText} · {d.member_count}/{d.max_participants} · {d.goal_minutes}m
                    {d.subject_name ? ` · ${ d.subject_name }` : ''}
                    {d.host_username ? ` · @${ d.host_username }` : ''}
                  </Text>
                </View>
                <Button
                  title={alreadyJoined ? 'Open' : 'Join'}
                  size="sm"
                  variant={alreadyJoined ? 'primary' : 'outline'}
                  loading={busy}
                  onPress={() => {
                    if ( alreadyJoined ) {
                      setActiveRoomId( d.id );
                    } else {
                      void joinDiscoverableRoom( d.id );
                    }
                  }}
                />
              </View>
            );
          } )
        )}
      </Card>

      <Card variant="outlined" style={styles.card}>
        <Text style={[ styles.title, { color: colors.text } ]}>Join with an invite</Text>
        <View style={styles.joinRow}>
          <TextInput
            value={inviteCode}
            onChangeText={( value ) => setInviteCode( value.replace( /[^a-z0-9]/gi, '' ).slice( 0, 8 ) )}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={8}
            placeholder="8-character code"
            placeholderTextColor={colors.textTertiary}
            style={[ styles.input, styles.codeInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
          />
          <Button title="Join" onPress={() => void joinRoom()} loading={busy} size="sm" />
        </View>
      </Card>

      {error ? (
        <Card variant="flat" style={styles.errorCard}>
          <Text style={[ styles.body, { color: colors.danger } ]}>{error}</Text>
          <Button
            title="Retry"
            onPress={() => {
              setReconnectTick( ( t ) => t + 1 );
              void loadRooms();
            }}
            variant="outline"
            size="sm"
          />
        </Card>
      ) : null}

      <View style={styles.roomHeader}>
        <View style={styles.chipWrap}>
          <Text style={[ styles.title, { color: colors.text } ]}>Your rooms</Text>
          {Boolean( roomSignature && isSupabaseConfigured && realtimeStatus ) && (
            <Badge
              label={
                realtimeStatus === 'SUBSCRIBED'
                  ? 'Live'
                  : realtimeStatus === 'RECONNECTING' || realtimeStatus === 'CONNECTING'
                    ? 'Connecting'
                    : 'Offline'
              }
              color={realtimeStatus === 'SUBSCRIBED' ? colors.accent : colors.textSecondary}
              backgroundColor={realtimeStatus === 'SUBSCRIBED' ? colors.accentLight : colors.surfaceSecondary}
            />
          )}
        </View>
        <TouchableOpacity onPress={() => void loadRooms()} accessibilityLabel="Refresh focus rooms" style={{ padding: 6 }}>
          <Ionicons name="refresh-outline" size={20} color={colors.accent} />
        </TouchableOpacity>
      </View>
      {rooms.length === 0 ? (
        <Text style={[ styles.body, { color: colors.textSecondary } ]}>
          {loading ? 'Loading your rooms…' : 'No active rooms yet. Create one or join with a code.'}
        </Text>
      ) : rooms.map( ( { room, members } ) => (
        <Card key={room.id} variant="outlined" style={styles.card}>
          <View style={styles.roomHeader}>
            <View style={styles.grow}>
              <Text style={[ styles.title, { color: colors.text } ]}>{room.name}</Text>
              <View style={[ styles.chipWrap, { marginTop: 4 } ]}>
                <Badge
                  label={( room.visibility || 'private' ).toUpperCase()}
                  color={colors.textSecondary}
                  backgroundColor={colors.surfaceSecondary}
                />
                <Badge
                  label={
                    room.country
                      ? `${ room.city ? `${ room.city }, ` : '' }${ normalizeCountryName( room.country ) ?? room.country }`
                      : 'Global'
                  }
                  color={colors.accent}
                  backgroundColor={colors.accentLight}
                />
                {room.subject_name ? (
                  <Badge
                    label={room.subject_name}
                    color={colors.accent}
                    backgroundColor={colors.accentLight}
                  />
                ) : null}
              </View>
              <Text style={[ styles.body, { color: colors.textSecondary, marginTop: 4 } ]}>
                {members.length} member{members.length === 1 ? '' : 's'} · {room.goal_minutes} min goal
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={room.created_by === userId ? 'End room' : 'Leave room'}
              hitSlop={12}
              onPress={() => exitRoom( room )}
              disabled={busy}
            >
              <Ionicons name={room.created_by === userId ? 'close-circle-outline' : 'exit-outline'} size={22} color={colors.danger} />
            </TouchableOpacity>
          </View>
          <Text style={[ styles.code, { color: colors.accent } ]}>Invite code: {room.invite_code}</Text>
          <Button
            title="Share invitation"
            variant="outline"
            size="sm"
            onPress={() => void shareText( room.name, `Join my focus room “${ room.name }”. Open Focus rooms and enter ${ room.invite_code }.` )}
          />
          <Button title={activeRoomId === room.id ? 'Close study session' : 'Open study session'} variant="outline"
            onPress={() => setActiveRoomId( activeRoomId === room.id ? null : room.id )} />
          {activeRoomId === room.id && <LiveStudySession key={userId + room.id} userId={userId} roomId={room.id} host={room.created_by === userId} />}
          {members.map( ( member, index ) => {
            const isStale = member.user_id !== userId &&
              member.last_seen_at &&
              Date.now() - new Date( member.last_seen_at ).getTime() > STALE_MEMBER_MS;
            const statusText = isStale
              ? 'Offline'
              : member.status === 'on_break'
                ? 'On break'
                : member.status === 'focusing'
                  ? 'Focusing'
                  : 'Ready';
            const dotColor = isStale
              ? colors.textTertiary
              : member.status === 'focusing'
                ? colors.accent
                : member.status === 'on_break'
                  ? colors.breakRing
                  : colors.textSecondary;
            const displayName = member.user_id === userId
              ? 'You'
              : member.display_name || `Participant ${ index + 1 }`;

            return (
              <View key={member.user_id} style={styles.memberRow}>
                <View style={[ styles.statusDot, { backgroundColor: dotColor } ]} />
                <Text style={[ styles.body, { color: colors.text, flex: 1 } ]}>{displayName}</Text>
                <Text style={[ styles.caption, { color: colors.textSecondary } ]}>{statusText}</Text>
              </View>
            );
          } )}
        </Card>
      ) )}
    </View>
  );
}

const styles = StyleSheet.create( {
  container: { width: '100%', gap: Spacing.md, marginTop: Spacing.md },
  heading: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  card: { width: '100%', padding: Spacing.md, gap: Spacing.sm },
  title: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  body: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  caption: { fontSize: Typography.fontSize.xs },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, minHeight: 46, paddingHorizontal: Spacing.md, marginTop: Spacing.xs },
  regionInput: { flexBasis: '48%', flexGrow: 1, minWidth: 120 },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  codeInput: { flex: 1 },
  roomHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  grow: { flex: 1 },
  code: { fontSize: Typography.fontSize.sm, fontWeight: '700', letterSpacing: 1 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 32 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  errorCard: { padding: Spacing.md, gap: Spacing.sm },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  discoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
  },
} );
