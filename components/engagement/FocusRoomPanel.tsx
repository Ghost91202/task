import {getPostDomainRelevance,checkRoomOrGroupAccess} from '../../utils/domainAccess';
import {requestAccess} from '../adaptive/MembershipRequests';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Badge } from '../ui/Badge';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { EmptyState } from '../ui/EmptyState';
import { FlowCard } from '../ui/FlowCard';
import { SearchInput } from '../ui/SearchInput';
import { UnderlineTabs } from '../ui/UnderlineTabs';
import { useToastStore } from '../ui/Toast';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useSettingsStore } from '../../stores/settingsStore';
import { isUuid } from '../../utils/idUtils';
import { invalidateCachePrefix } from '../../utils/queryCache';
import { normalizeCountryName } from '../../utils/worldGlobeMath';
import { STUDY_BUDDY_BOTS, getBotDeskSubtitle } from '../../utils/studyBuddyBots';
import type { RoomRealtimeStatus } from '../../services/supabase/roomRealtimeManager';
import { roomRealtimeManager } from '../../services/supabase/roomRealtimeManagerInstance';
import { Alert } from '../../utils/appAlert';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type RoomVisibility = 'private' | 'public' | 'friends' | 'followers' | 'group';
type LandingTab = 'discover' | 'friends' | 'my_rooms';

interface MyRoomItem {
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
  timer_phase?: string;
  scheduled_start_at?: string | null;
  member_count: number;
  unread_chat_count: number;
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
  country?: string | null;
  city?: string | null;
  timer_phase: string;
  scheduled_start_at?: string | null;
  created_at: string;
}

interface FriendStudyingItem {
  user_id: string;
  display_name: string | null;
  username: string | null;
  subject_name: string | null;
  room_id: string | null;
  mode: string;
}

interface FocusRoomPanelProps {
  userId: string;
  timerStatus?: 'idle' | 'running' | 'paused' | 'break' | 'completed';
  isBreak?: boolean;
}

function getRoomErrorMessage( error: unknown ): string {
  if ( typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string' ) {
    return error.message;
  }
  return error instanceof Error ? error.message : 'Study rooms could not be updated.';
}

function getSubjectIcon( subject?: string | null ): keyof typeof Ionicons.glyphMap {
  const s = ( subject || '' ).toLowerCase();
  if ( s.includes( 'code' ) || s.includes( 'program' ) || s.includes( 'cs' ) ) return 'code-slash-outline';
  if ( s.includes( 'silent' ) || s.includes( 'music' ) ) return 'headset-outline';
  if ( s.includes( 'math' ) || s.includes( 'calc' ) || s.includes( 'exam' ) ) return 'school-outline';
  return 'book-outline';
}

export function FocusRoomPanel( { userId }: FocusRoomPanelProps ) {
  const router = useRouter();
  const { colors,userPersona,personaSubtype,jobRole } = useSettingsStore();

  const [ tab, setTab ] = useState<LandingTab>( 'discover' );
  const [ searchOpen, setSearchOpen ] = useState( false );
  const [ searchQuery, setSearchQuery ] = useState( '' );
  const [ visibilityFilter, setVisibilityFilter ] = useState<'all' | 'public' | 'friends' | 'group'>( 'all' );

  const [ myRooms, setMyRooms ] = useState<MyRoomItem[]>( [] );
  const [ discoverRooms, setDiscoverRooms ] = useState<DiscoverableRoom[]>( [] );
  const [ friendsStudying, setFriendsStudying ] = useState<FriendStudyingItem[]>( [] );
  const [ loading, setLoading ] = useState( false );
  const [ busyRoomId, setBusyRoomId ] = useState<string | null>( null );
  const [ joinSheetOpen, setJoinSheetOpen ] = useState( false );
  const [ inviteCode, setInviteCode ] = useState( '' );
  const [ joinBusy, setJoinBusy ] = useState( false );
  const [ realtimeStatus, setRealtimeStatus ] = useState<RoomRealtimeStatus | null>( null );
  const [ reconnectTick, setReconnectTick ] = useState( 0 );
  const [ error, setError ] = useState<string | null>( null );
  const [ nowMs, setNowMs ] = useState( () => Date.now() );

  const loadDiscoverableRooms = useCallback( async () => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      setDiscoverRooms( [] );
      return;
    }
    try {
      const effectiveVis = tab === 'friends' ? 'friends' : visibilityFilter;
      const { data, error: rpcError } = await supabase.rpc( 'list_discoverable_focus_rooms', {
        p_visibility: effectiveVis,
        p_subject: searchQuery.trim() || null,
      } );
      if ( rpcError ) throw rpcError;
      setDiscoverRooms( ( data ?? [] ) as DiscoverableRoom[] );
    } catch {
      setDiscoverRooms( [] );
    }
  }, [ searchQuery, tab, userId, visibilityFilter ] );

  const loadFriendsStudying = useCallback( async () => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      setFriendsStudying( [] );
      return;
    }
    try {
      const { data: friendships } = await supabase
        .from( 'friendships' )
        .select( 'user_a,user_b' )
        .or( `user_a.eq.${ userId },user_b.eq.${ userId }` );
      const friendIds = ( friendships ?? [] ).map( ( f: { user_a: string; user_b: string } ) =>
        f.user_a === userId ? f.user_b : f.user_a
      );
      if ( friendIds.length === 0 ) {
        setFriendsStudying( [] );
        return;
      }
      const [ { data: presRows }, { data: profRows } ] = await Promise.all( [
        supabase
          .from( 'active_study_presence' )
          .select( 'user_id,subject_name,room_id,mode,expires_at' )
          .in( 'user_id', friendIds )
          .gt( 'expires_at', new Date().toISOString() ),
        supabase
          .from( 'profiles' )
          .select( 'id,display_name,username' )
          .in( 'id', friendIds ),
      ] );
      const profMap = new Map(
        ( ( profRows ?? [] ) as { id: string; display_name: string | null; username: string | null }[] )
          .map( ( p ) => [ p.id, p ] )
      );
      setFriendsStudying(
        ( ( presRows ?? [] ) as { user_id: string; subject_name: string | null; room_id: string | null; mode: string }[] )
          .map( ( p ) => ( {
            user_id: p.user_id,
            display_name: profMap.get( p.user_id )?.display_name ?? null,
            username: profMap.get( p.user_id )?.username ?? null,
            subject_name: p.subject_name,
            room_id: p.room_id,
            mode: p.mode,
          } ) )
      );
    } catch {
      setFriendsStudying( [] );
    }
  }, [ userId ] );

  const loadMyRooms = useCallback( async () => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      setMyRooms( [] );
      return;
    }
    setLoading( true );
    try {
      // Single merged query (eliminated duplicate focus_room_members RTT found in Phase 0 audit)
      const { data: memberships, error: memErr } = await supabase
        .from( 'focus_room_members' )
        .select( 'room_id,last_read_chat_at' )
        .eq( 'user_id', userId );
      if ( memErr ) throw memErr;
      const ownMem = ( memberships ?? [] ) as { room_id: string; last_read_chat_at?: string | null }[];
      if ( ownMem.length === 0 ) {
        setMyRooms( [] );
        setError( null );
        return;
      }

      const roomIds = ownMem.map( ( m ) => m.room_id );
      const lastReadMap = new Map<string, string | null>();
      for ( const rr of ownMem ) {
        lastReadMap.set( rr.room_id, rr.last_read_chat_at ?? null );
      }
      const [ { data: roomRows, error: roomErr }, { data: allMembers } ] = await Promise.all( [
        supabase
          .from( 'focus_rooms' )
          .select( 'id,created_by,name,invite_code,goal_minutes,visibility,subject_name,chat_enabled,country,city,is_active,timer_phase,scheduled_start_at,ends_at' )
          .in( 'id', roomIds )
          .eq( 'is_active', true )
          .or( `ends_at.is.null,ends_at.gt.${ new Date().toISOString() }` ),
        supabase
          .from( 'focus_room_members' )
          .select( 'room_id,user_id' )
          .in( 'room_id', roomIds ),
      ] );
      if ( roomErr ) throw roomErr;

      const countMap = new Map<string, number>();
      for ( const m of ( allMembers ?? [] ) as { room_id: string; user_id: string }[] ) {
        countMap.set( m.room_id, ( countMap.get( m.room_id ) ?? 0 ) + 1 );
      }

      // Fetch recent chat timestamps cleanly in one batch to show compact unread counts on joined room cards
      const unreadMap = new Map<string, number>();
      try {
        const { data: msgRows } = await supabase
          .from( 'room_messages' )
          .select( 'room_id,user_id,created_at' )
          .in( 'room_id', roomIds )
          .neq( 'user_id', userId )
          .order( 'created_at', { ascending: false } )
          .limit( 100 );
        for ( const msg of ( msgRows ?? [] ) as { room_id: string; created_at: string }[] ) {
          const lastRead = lastReadMap.get( msg.room_id );
          if ( !lastRead || Date.parse( msg.created_at ) > Date.parse( lastRead ) ) {
            unreadMap.set( msg.room_id, ( unreadMap.get( msg.room_id ) ?? 0 ) + 1 );
          }
        }
      } catch { }

      setMyRooms(
        ( ( roomRows ?? [] ) as Omit<MyRoomItem, 'member_count' | 'unread_chat_count'>[] ).map( ( r ) => ( {
          ...r,
          member_count: countMap.get( r.id ) ?? 1,
          unread_chat_count: unreadMap.get( r.id ) ?? 0,
        } ) )
      );
      setError( null );
    } catch ( err ) {
      setError( getRoomErrorMessage( err ) );
    } finally {
      setLoading( false );
    }
  }, [ userId ] );

  useEffect( () => {
    const id = setTimeout( () => {
      setNowMs( Date.now() );
      void loadMyRooms();
      void loadDiscoverableRooms();
      void loadFriendsStudying();
    }, 0 );
    return () => clearTimeout( id );
  }, [ loadDiscoverableRooms, loadFriendsStudying, loadMyRooms ] );

  // Preserve RoomRealtimeManager lifecycle safety (callbacks registered once per channel generation)
  const roomSignature = useMemo(
    () => myRooms.map( ( r ) => r.id ).sort().join( ',' ),
    [ myRooms ]
  );
  const loadMyRoomsRef = useRef( loadMyRooms );
  useEffect( () => {
    loadMyRoomsRef.current = loadMyRooms;
  }, [ loadMyRooms ] );

  const prevUserIdRef = useRef( userId );
  useEffect( () => {
    if ( prevUserIdRef.current !== userId ) {
      roomRealtimeManager.unsubscribeAccount( prevUserIdRef.current );
      prevUserIdRef.current = userId;
    }
  }, [ userId ] );

  useEffect( () => {
    if ( !roomSignature || !isSupabaseConfigured ) return;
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
        () => void loadMyRoomsRef.current(),
        ( status ) => setRealtimeStatus( status )
      )
    );
    return () => {
      for ( const release of releases ) release();
    };
  }, [ reconnectTick, roomSignature, userId ] );

  const handleJoinCode = async () => {
    const code = inviteCode.trim().toUpperCase();
    if ( !/^[A-Z0-9]{8}$/.test( code ) ) {
      useToastStore.getState().show( 'Enter the 8-character room invite code.', 'warning' );
      return;
    }
    setJoinBusy( true );
    try {
      const { data: joinedRoomId, error: joinErr } = await supabase.rpc( 'join_focus_room', {
        room_invite_code: code,
      } );
      if ( joinErr ) throw joinErr;
      setInviteCode( '' );
      setJoinSheetOpen( false );
      await loadMyRooms();
      if ( typeof joinedRoomId === 'string' && joinedRoomId ) {
        router.push( `/rooms/${ joinedRoomId }` as never );
      } else {
        setTab( 'my_rooms' );
      }
    } catch ( err ) {
      useToastStore.getState().show( getRoomErrorMessage( err ), 'error' );
    } finally {
      setJoinBusy( false );
    }
  };

  function offerRequest(target:string){
    Alert.alert('Approval required','Ask the host for permission to join this room?',[
      {text:'Cancel',style:'cancel'},
      {text:'Request access',onPress:()=>void requestAccess('room',target)
        .then(()=>useToastStore.getState().show('Request sent','success'))
        .catch(()=>useToastStore.getState().show('Request unavailable. Contact the host.','error'))}
    ]);
  }
  const handleJoinDiscoverable = async ( roomId: string ) => {
    setBusyRoomId( roomId );
    try {
      const room=discoverRooms.find(r=>r.id===roomId);
      if(room && !checkRoomOrGroupAccess({user:{persona:userPersona,subtype:personaSubtype,jobRole},
        targetTitle:room.name,targetDescription:room.description,targetSubjectOrTag:room.subject_name,
        isAdminOrHost:room.created_by===userId,isAlreadyApprovedMember:myRooms.some(r=>r.id===roomId)}).allowed){
        offerRequest(roomId);
        return;
      }
      const { error: joinErr } = await supabase.rpc( 'join_discoverable_focus_room', { p_room_id: roomId } );
      if(joinErr?.message.includes('Approval required')){offerRequest(roomId);return;}
      if ( joinErr ) throw joinErr;
      invalidateCachePrefix( 'world_activity', userId );
      invalidateCachePrefix( 'country_details', userId );
      await Promise.all( [ loadMyRooms(), loadDiscoverableRooms() ] );
      router.push( `/rooms/${ roomId }` as never );
    } catch ( err ) {
      useToastStore.getState().show( getRoomErrorMessage( err ), 'error' );
    } finally {
      setBusyRoomId( null );
    }
  };

  const handleLeaveOrEnd = ( room: MyRoomItem ) => {
    const isOwner = room.created_by === userId;
    Alert.alert(
      isOwner ? 'End study room?' : 'Leave study room?',
      isOwner ? 'This closes the room for all participants.' : `Leave ${ room.name }?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isOwner ? 'End room' : 'Leave',
          style: 'destructive',
          onPress: () => {
            void ( async () => {
              try {
                if ( isOwner ) {
                  await supabase
                    .from( 'focus_rooms' )
                    .update( { is_active: false } )
                    .eq( 'id', room.id )
                    .eq( 'created_by', userId );
                }
                await supabase
                  .from( 'focus_room_members' )
                  .delete()
                  .eq( 'room_id', room.id )
                  .eq( 'user_id', userId );
                invalidateCachePrefix( 'world_activity', userId );
                await Promise.all( [ loadMyRooms(), loadDiscoverableRooms() ] );
              } catch ( err ) {
                useToastStore.getState().show( getRoomErrorMessage( err ), 'error' );
              }
            } )();
          },
        },
      ]
    );
  };

  const filteredDiscover = useMemo( () => {
    const q = searchQuery.trim().toLowerCase();
    return discoverRooms.filter( ( r ) => {
      if ( !q ) return true;
      return (
        r.name.toLowerCase().includes( q ) ||
        ( r.subject_name || '' ).toLowerCase().includes( q ) ||
        ( r.host_username || '' ).toLowerCase().includes( q ) ||
        ( r.host_display_name || '' ).toLowerCase().includes( q )
      );
    } ).map(room=>({room,score:getPostDomainRelevance({persona:userPersona,subtype:personaSubtype,jobRole},
      [room.name,room.subject_name,room.description].join(' ')).score}))
      .sort((a,b)=>b.score-a.score).map(item=>item.room);
  }, [ discoverRooms, searchQuery,userPersona,personaSubtype,jobRole ] );

  const scheduledRooms = useMemo(
    () => filteredDiscover.filter( ( r ) => r.scheduled_start_at && Date.parse( r.scheduled_start_at ) > nowMs ),
    [ filteredDiscover, nowMs ]
  );

  const liveOrOpenRooms = useMemo(
    () => filteredDiscover.filter( ( r ) => !r.scheduled_start_at || Date.parse( r.scheduled_start_at ) <= nowMs ),
    [ filteredDiscover, nowMs ]
  );

  const filteredMyRooms = useMemo( () => {
    const q = searchQuery.trim().toLowerCase();
    if ( !q ) return myRooms;
    return myRooms.filter(
      ( r ) => r.name.toLowerCase().includes( q ) || ( r.subject_name || '' ).toLowerCase().includes( q )
    );
  }, [ myRooms, searchQuery ] );

  if ( !isSupabaseConfigured || !isUuid( userId ) ) {
    return (
      <Card variant="outlined" style={styles.authCard}>
        <Text style={[ styles.heroTitle, { color: colors.text } ]}>Study together</Text>
        <Text style={[ styles.heroSub, { color: colors.textSecondary } ]}>
          Sign in with a connected account to join live study rooms, study with friends, and sync shared timers.
        </Text>
        <Button title="Sign In / Create Account" onPress={() => router.push( '/(auth)/login' )} />
      </Card>
    );
  }

  const renderDiscoverCard = ( item: DiscoverableRoom ) => {
    const alreadyJoined = myRooms.some( ( r ) => r.id === item.id );
    const isFocusing = item.timer_phase === 'focus' || item.timer_phase === 'break';
    const isScheduled = Boolean( item.scheduled_start_at && Date.parse( item.scheduled_start_at ) > nowMs );
    const statusLabel = isScheduled ? 'Scheduled' : isFocusing ? 'Studying' : 'Available';
    const hostLabel = item.host_display_name || ( item.host_username ? `@${ item.host_username }` : null );
    const regionLabel = item.country
      ? `${ item.city ? `${ item.city }, ` : '' }${ normalizeCountryName( item.country ) ?? item.country }`
      : null;

    return (
      <TouchableOpacity
        key={item.id}
        activeOpacity={0.85}
        onPress={() => {
          if ( alreadyJoined ) router.push( `/rooms/${ item.id }` as never );
          else void handleJoinDiscoverable( item.id );
        }}
        style={[ styles.roomCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
      >
        <View style={[ styles.roomIconBox, { backgroundColor: colors.surfaceSecondary } ]}>
          <Ionicons name={getSubjectIcon( item.subject_name )} size={18} color={colors.accent} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.titleRow}>
            <Text style={[ styles.roomTitle, { color: colors.text } ]} numberOfLines={1}>
              {item.name}
            </Text>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isFocusing ? colors.accent : isScheduled ? colors.highlight : colors.textTertiary },
              ]}
            />
          </View>
          <Text style={[ styles.roomMeta, { color: colors.textSecondary } ]} numberOfLines={1}>
            {item.subject_name || 'All subjects'} · {item.goal_minutes} min
            {hostLabel ? ` · ${ hostLabel }` : ''}
          </Text>
          <Text style={[ styles.roomMeta, { color: colors.textTertiary } ]} numberOfLines={1}>
            {item.member_count} / {item.max_participants} members · {statusLabel}
            {regionLabel ? ` · ${ regionLabel }` : ''}
          </Text>
        </View>
        <Button
          title={alreadyJoined ? 'Open' : 'Join'}
          size="sm"
          variant={alreadyJoined ? 'primary' : 'outline'}
          loading={busyRoomId === item.id}
          onPress={() => {
            if ( alreadyJoined ) router.push( `/rooms/${ item.id }` as never );
            else void handleJoinDiscoverable( item.id );
          }}
        />
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Study Together Header */}
      <View style={styles.topHeader}>
        <Text style={[ styles.screenTitle, { color: colors.text } ]}>Study together</Text>
        <TouchableOpacity
          onPress={() => setSearchOpen( ( prev ) => !prev )}
          accessibilityRole="button"
          accessibilityLabel="Search study rooms"
          style={styles.iconBtn}
        >
          <Ionicons name={searchOpen ? 'close' : 'search-outline'} size={21} color={colors.text} />
        </TouchableOpacity>
      </View>

      {searchOpen && (
        <SearchInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search room name, subject, or host…"
        />
      )}

      {/* Compact Hero Card */}
      <FlowCard variant="orbit" radius="hero" style={styles.heroCard}>
        <View style={styles.eyebrowRow}>
          <View style={[ styles.eyebrowDot, { backgroundColor: colors.accent } ]} />
          <Text style={[ styles.eyebrow, { color: colors.accent } ]}>STUDY COMMUNITY</Text>
        </View>
        <Text style={[ styles.heroTitle, { color: colors.text } ]}>Better, together.</Text>
        <Text style={[ styles.heroSub, { color: colors.textSecondary } ]}>
          Find your study space or invite a friend.
        </Text>
        <View style={styles.heroActions}>
          <Button
            title="+ Create room"
            size="sm"
            onPress={() => router.push( '/rooms/create' as never )}
            style={{ flex: 1 }}
          />
          <Button
            title="Join with code"
            size="sm"
            variant="outline"
            onPress={() => setJoinSheetOpen( true )}
            style={{ flex: 1 }}
          />
        </View>
      </FlowCard>

      {/* Compact Navigation */}
      <UnderlineTabs
        options={[
          { id: 'discover', label: 'Discover' },
          { id: 'friends', label: 'Friends' },
          { id: 'my_rooms', label: `My rooms${ myRooms.length > 0 ? ` (${ myRooms.length })` : '' }` },
        ]}
        selectedId={tab}
        onSelect={( id ) => setTab( id )}
      />

      {error ? (
        <Card variant="outlined" style={styles.errorCard}>
          <Text style={[ styles.roomMeta, { color: colors.danger } ]}>{error}</Text>
          <Button
            title="Retry"
            size="sm"
            variant="outline"
            onPress={() => {
              setReconnectTick( ( t ) => t + 1 );
              void loadMyRooms();
            }}
          />
        </Card>
      ) : null}

      {tab === 'discover' && (
        <View style={styles.sectionStack}>
          {searchOpen && (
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
                  selected={visibilityFilter === f.id}
                  onPress={() => setVisibilityFilter( f.id )}
                />
              ) )}
            </View>
          )}

          {friendsStudying.length > 0 && (
            <View style={styles.sectionStack}>
              <Text style={[ styles.sectionLabel, { color: colors.text } ]}>Friends currently studying</Text>
              {friendsStudying.map( ( f ) => (
                <View key={f.user_id} style={[ styles.friendRow, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
                  <View style={[ styles.friendDot, { backgroundColor: colors.accent } ]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.roomTitle, { color: colors.text } ]}>
                      {f.display_name || ( f.username ? `@${ f.username }` : 'Study friend' )}
                    </Text>
                    <Text style={[ styles.roomMeta, { color: colors.textSecondary } ]}>
                      {f.subject_name ? `Studying ${ f.subject_name }` : 'In study session'}
                    </Text>
                  </View>
                  {f.room_id ? (
                    <Button
                      title="Join"
                      size="sm"
                      variant="outline"
                      onPress={() => void handleJoinDiscoverable( f.room_id! )}
                    />
                  ) : null}
                </View>
              ) )}
            </View>
          )}

          {scheduledRooms.length > 0 && (
            <View style={styles.sectionStack}>
              <Text style={[ styles.sectionLabel, { color: colors.text } ]}>Scheduled study sessions</Text>
              {scheduledRooms.map( renderDiscoverCard )}
            </View>
          )}

          <View style={styles.sectionHeaderRow}>
            <Text style={[ styles.sectionLabel, { color: colors.text } ]}>Available rooms</Text>
            <TouchableOpacity
              onPress={() => void loadDiscoverableRooms()}
              accessibilityRole="button"
              accessibilityLabel="Refresh available rooms"
              style={styles.refreshBtn}
            >
              <Ionicons name="refresh-outline" size={18} color={colors.accent} />
            </TouchableOpacity>
          </View>

          {liveOrOpenRooms.length === 0 ? (
            <View style={styles.sectionStack}>
              <Card variant="outlined" style={{ gap: Spacing.sm }}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={[ styles.sectionLabel, { color: colors.text } ]}>Silent co-study desks</Text>
                  <Badge label="Bot companions" />
                </View>
                <Text style={[ styles.roomMeta, { color: colors.textSecondary } ]}>
                  No live peer rooms right now. Study quietly alongside clearly labeled Bot desks, or start your own room.
                </Text>
                {STUDY_BUDDY_BOTS.map( ( bot ) => (
                  <View
                    key={bot.id}
                    style={[ styles.friendRow, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
                  >
                    <View
                      style={[
                        styles.friendDot,
                        { width: 32, height: 32, borderRadius: 16, backgroundColor: bot.color, alignItems: 'center', justifyContent: 'center' },
                      ]}
                    >
                      <Text style={{ fontSize: 15 }}>{bot.badgeGlyph}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[ styles.roomTitle, { color: colors.text } ]}>{bot.name}</Text>
                        <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, borderWidth: 1, borderColor: colors.border }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: colors.textSecondary }}>Bot</Text>
                        </View>
                      </View>
                      <Text style={[ styles.roomMeta, { color: colors.textSecondary } ]}>
                        {getBotDeskSubtitle( bot, new Date().getHours() )}
                      </Text>
                    </View>
                    <Button
                      title="Study"
                      size="sm"
                      variant="outline"
                      onPress={() => router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } )}
                    />
                  </View>
                ) )}
                <Button
                  title="+ Create a live room"
                  size="sm"
                  onPress={() => router.push( '/rooms/create' as never )}
                />
              </Card>
            </View>
          ) : (
            liveOrOpenRooms.map( renderDiscoverCard )
          )}
        </View>
      )}

      {tab === 'friends' && (
        <View style={styles.sectionStack}>
          {friendsStudying.length > 0 && (
            <View style={styles.sectionStack}>
              <Text style={[ styles.sectionLabel, { color: colors.text } ]}>Friends currently studying</Text>
              {friendsStudying.map( ( f ) => (
                <View key={f.user_id} style={[ styles.friendRow, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
                  <View style={[ styles.friendDot, { backgroundColor: colors.accent } ]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.roomTitle, { color: colors.text } ]}>
                      {f.display_name || ( f.username ? `@${ f.username }` : 'Study friend' )}
                    </Text>
                    <Text style={[ styles.roomMeta, { color: colors.textSecondary } ]}>
                      {f.subject_name ? `Studying ${ f.subject_name }` : 'Studying online'}
                    </Text>
                  </View>
                  {f.room_id && (
                    <Button title="Join" size="sm" variant="outline" onPress={() => void handleJoinDiscoverable( f.room_id! )} />
                  )}
                </View>
              ) )}
            </View>
          )}

          <Text style={[ styles.sectionLabel, { color: colors.text } ]}>Friends&apos; rooms</Text>
          {filteredDiscover.length === 0 ? (
            <EmptyState
              icon="👥"
              title="No friend rooms active right now"
              description="Start a friends-only study room and invite your study partners."
              actionLabel="Create friends room"
              onAction={() => router.push( '/rooms/create' as never )}
            />
          ) : (
            filteredDiscover.map( renderDiscoverCard )
          )}
        </View>
      )}

      {tab === 'my_rooms' && (
        <View style={styles.sectionStack}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.eyebrowRow}>
              <Text style={[ styles.sectionLabel, { color: colors.text } ]}>My rooms</Text>
              {Boolean( roomSignature && realtimeStatus ) && (
                <Badge
                  label={realtimeStatus === 'SUBSCRIBED' ? 'Live' : 'Syncing'}
                  color={realtimeStatus === 'SUBSCRIBED' ? colors.accent : colors.textSecondary}
                  backgroundColor={realtimeStatus === 'SUBSCRIBED' ? colors.accentLight : colors.surfaceSecondary}
                />
              )}
            </View>
            <TouchableOpacity
              onPress={() => void loadMyRooms()}
              accessibilityRole="button"
              accessibilityLabel="Refresh my rooms"
              style={styles.refreshBtn}
            >
              <Ionicons name="refresh-outline" size={18} color={colors.accent} />
            </TouchableOpacity>
          </View>

          {filteredMyRooms.length === 0 ? (
            <EmptyState
              icon="🎯"
              title={loading ? 'Loading your rooms…' : 'You have not joined any rooms'}
              description="Create a room or join an open space in Discover."
              actionLabel="Create room"
              onAction={() => router.push( '/rooms/create' as never )}
            />
          ) : (
            filteredMyRooms.map( ( room ) => {
              const statusLabel =
                room.timer_phase === 'focus'
                  ? 'Focusing'
                  : room.timer_phase === 'break'
                    ? 'On break'
                    : room.timer_phase === 'paused'
                      ? 'Paused'
                      : 'Ready';
              return (
                <TouchableOpacity
                  key={room.id}
                  activeOpacity={0.85}
                  onPress={() => router.push( `/rooms/${ room.id }` as never )}
                  style={[ styles.roomCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
                >
                  <View style={[ styles.roomIconBox, { backgroundColor: colors.accentLight } ]}>
                    <Ionicons name={getSubjectIcon( room.subject_name )} size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[ styles.roomTitle, { color: colors.text } ]} numberOfLines={1}>
                      {room.name}
                    </Text>
                    <Text style={[ styles.roomMeta, { color: colors.textSecondary } ]} numberOfLines={1}>
                      {room.member_count} member{room.member_count === 1 ? '' : 's'} · {room.goal_minutes} min · {statusLabel}
                    </Text>
                    {room.chat_enabled !== false && (
                      <View style={styles.chatHintRow}>
                        <Ionicons name="chatbubble-outline" size={12} color={colors.textTertiary} />
                        <Text style={[ styles.chatHintText, { color: colors.textTertiary } ]}>
                          {room.unread_chat_count > 0 ? `${ room.unread_chat_count } unread in room chat` : 'Room chat'}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Button
                    title="Open"
                    size="sm"
                    onPress={() => router.push( `/rooms/${ room.id }` as never )}
                  />
                  <TouchableOpacity
                    onPress={() => handleLeaveOrEnd( room )}
                    accessibilityRole="button"
                    accessibilityLabel={`Options for ${ room.name }`}
                    style={styles.moreBtn}
                  >
                    <Ionicons name="ellipsis-vertical" size={17} color={colors.textTertiary} />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            } )
          )}
        </View>
      )}

      {/* Join with Invite Code Sheet */}
      <BottomSheet
        visible={joinSheetOpen}
        onClose={() => setJoinSheetOpen( false )}
        title="Join with invite code"
      >
        <View style={{ gap: Spacing.md, paddingBottom: Spacing.md }}>
          <Text style={[ styles.roomMeta, { color: colors.textSecondary } ]}>
            Enter the 8-character code shared by the room host.
          </Text>
          <TextInput
            value={inviteCode}
            onChangeText={( val ) => setInviteCode( val.replace( /[^a-z0-9]/gi, '' ).slice( 0, 8 ).toUpperCase() )}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={8}
            placeholder="e.g. A7K9P2QX"
            placeholderTextColor={colors.textTertiary}
            style={[
              styles.codeInput,
              { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
            ]}
          />
          <Button title="Join room" loading={joinBusy} onPress={() => void handleJoinCode()} />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create( {
  container: { width: '100%', gap: Spacing.md },
  authCard: { padding: Spacing.md, gap: Spacing.sm },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  screenTitle: { fontSize: Typography.fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: { padding: Spacing.md, gap: Spacing.xs },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrowDot: { width: 7, height: 7, borderRadius: 4 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  heroTitle: { fontSize: Typography.fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  heroSub: { fontSize: Typography.fontSize.sm, lineHeight: 19, marginBottom: Spacing.xs },
  heroActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  sectionStack: { gap: Spacing.sm },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  refreshBtn: { padding: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  roomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  roomIconBox: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  roomTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', flexShrink: 1 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  roomMeta: { fontSize: Typography.fontSize.xs, lineHeight: 17 },
  chatHintRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  chatHintText: { fontSize: 11, fontWeight: '600' },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  friendDot: { width: 8, height: 8, borderRadius: 4 },
  moreBtn: {
    minWidth: 32,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: { padding: Spacing.md, gap: Spacing.sm },
  codeInput: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
    letterSpacing: 2,
  },
} );
