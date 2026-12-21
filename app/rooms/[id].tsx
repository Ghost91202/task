import {MembershipRequests,requestAccess} from '../../components/adaptive/MembershipRequests';
import {activity} from '../../utils/companionEvents';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { AppText as Text } from '../../components/ui/AppText';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { ListRow } from '../../components/ui/ListRow';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { subscribeManagedPostgresChannel } from '../../services/supabase/managedChannel';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Alert } from '../../utils/appAlert';
import { DOMAIN_LABELS, checkRoomOrGroupAccess } from '../../utils/domainAccess';
import { deriveRoomClockState, formatClockMMSS, type AuthoritativeRoomClock } from '../../utils/roomTimerMath';
import { invalidateCachePrefix } from '../../utils/queryCache';
import { shareText } from '../../utils/shareText';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { RoomParticipantState, StudyRoomInfo, StudyRoomMemberInfo } from '../../types/messaging';

const STALE_MEMBER_MS = 5 * 60 * 1000;

export default function ActiveStudyRoomScreen() {
  const { id: roomId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { user, isGuest } = useAuthStore();
  const { colors, userPersona, personaSubtype, jobRole } = useSettingsStore();

  const welcomedRoom=useRef('');
  const userId = user?.id ?? '';
  const [ room, setRoom ] = useState<StudyRoomInfo | null>( null );
  const [ members, setMembers ] = useState<StudyRoomMemberInfo[]>( [] );
  const [ clock, setClock ] = useState<AuthoritativeRoomClock | null>( null );
  const [ nowMs, setNowMs ] = useState( Date.now );
  const [ loading, setLoading ] = useState( true );
  const [ actionBusy, setActionBusy ] = useState( false );
  const [ unreadChatCount, setUnreadChatCount ] = useState( 0 );
  const [ personalState, setPersonalState ] = useState<RoomParticipantState>( 'idle' );

  const [ participantsSheetOpen, setParticipantsSheetOpen ] = useState( false );
  const [ infoSheetOpen, setInfoSheetOpen ] = useState( false );
  const [ menuSheetOpen, setMenuSheetOpen ] = useState( false );
  const [ inviteSheetOpen, setInviteSheetOpen ] = useState( false );
  const [ announcementDraft, setAnnouncementDraft ] = useState( '' );
  const [ requestedAccess, setRequestedAccess ] = useState( false );

  const loadRoomRef = useRef<() => Promise<void>>( async () => { } );

  const loadRoom = useCallback( async () => {
    if ( !roomId || !isSupabaseConfigured || !userId || isGuest ) {
      setLoading( false );
      return;
    }
    try {
      const [ { data: roomRow, error: roomErr }, { data: memberRows, error: memErr } ] = await Promise.all( [
        supabase
          .from( 'focus_rooms' )
          .select( '*' )
          .eq( 'id', roomId )
          .maybeSingle(),
        supabase
          .from( 'focus_room_members' )
          .select( '*' )
          .eq( 'room_id', roomId ),
      ] );
      if ( roomErr ) throw roomErr;
      if ( memErr ) throw memErr;

      if ( !roomRow || roomRow.is_active === false ) {
        setRoom( null );
        setLoading( false );
        return;
      }

      const rawMembers = ( memberRows ?? [] ) as StudyRoomMemberInfo[];
      const memberIds = Array.from( new Set( [ roomRow.created_by, ...rawMembers.map( ( m ) => m.user_id ) ] ) );
      const profileMap = new Map<string, { display_name: string | null; username: string | null; avatar_url: string | null }>();
      if ( memberIds.length > 0 ) {
        const { data: profiles } = await supabase
          .from( 'profiles' )
          .select( 'id,display_name,username,avatar_url' )
          .in( 'id', memberIds );
        for ( const p of ( profiles ?? [] ) as { id: string; display_name: string | null; username: string | null; avatar_url: string | null }[] ) {
          profileMap.set( p.id, p );
        }
      }

      const hostProf = profileMap.get( roomRow.created_by );
      const typedRoom: StudyRoomInfo = {
        ...( roomRow as StudyRoomInfo ),
        host_username: hostProf?.username ?? null,
        host_display_name: hostProf?.display_name ?? null,
        break_minutes: roomRow.break_minutes ?? 5,
        state_version: roomRow.state_version ?? 1,
        session_type: roomRow.session_type ?? 'pomodoro',
        silent_mode: Boolean( roomRow.silent_mode ),
      };
      setRoom( typedRoom );
      setAnnouncementDraft( typedRoom.announcement ?? '' );

      const hydratedMembers = rawMembers.map( ( m ) => {
        const prof = profileMap.get( m.user_id );
        return {
          ...m,
          role: m.role ?? ( m.user_id === roomRow.created_by ? 'host' : 'participant' ),
          display_name: prof?.display_name ?? null,
          username: prof?.username ?? null,
          avatar_url: prof?.avatar_url ?? null,
        };
      } );
      setMembers( hydratedMembers );

      const me = hydratedMembers.find( ( m ) => m.user_id === userId );
      if (me && welcomedRoom.current!==roomId) {
        welcomedRoom.current=roomId;
        activity(userId,'ROOM_JOINED',roomId);
      }
      if ( me ) {
        setPersonalState( me.status );
      }

      // Count unread chat messages strictly from last_read_chat_at without exposing message text
      if ( typedRoom.chat_enabled ) {
        try {
          const lastReadAt = me?.last_read_chat_at;
          let msgQuery = supabase
            .from( 'room_messages' )
            .select( 'id' )
            .eq( 'room_id', roomId )
            .neq( 'user_id', userId )
            .limit( 99 );
          if ( lastReadAt ) {
            msgQuery = msgQuery.gt( 'created_at', lastReadAt );
          }
          const { data: unreadRows } = await msgQuery;
          setUnreadChatCount( ( unreadRows ?? [] ).length );
        } catch {
          setUnreadChatCount( 0 );
        }
      } else {
        setUnreadChatCount( 0 );
      }

      // Reconcile authoritative server clock via RPC
      const { data: tickData, error: tickErr } = await supabase.rpc( 'study_room_tick', {
        p_room: roomId,
        p_start: false,
      } );
      if ( !tickErr && tickData ) {
        const t = tickData as {
          timer_phase?: string;
          session_started_at?: string | null;
          paused_at?: string | null;
          remaining_seconds?: number | null;
          ends_at?: string | null;
          goal_minutes?: number;
          break_minutes?: number;
          server_time?: string;
        };
        const legacyActive = Boolean( !t.timer_phase && t.ends_at && t.server_time && Date.parse( t.ends_at ) > Date.parse( t.server_time ) );
        setClock( {
          timer_phase: ( t.timer_phase ?? ( legacyActive ? 'focus' : typedRoom.timer_phase ?? 'idle' ) ) as StudyRoomInfo['timer_phase'],
          session_started_at: t.session_started_at ?? typedRoom.session_started_at ?? null,
          paused_at: t.paused_at ?? typedRoom.paused_at ?? null,
          remaining_seconds: t.remaining_seconds ?? typedRoom.remaining_seconds ?? null,
          goal_minutes: t.goal_minutes ?? typedRoom.goal_minutes ?? 25,
          break_minutes: t.break_minutes ?? typedRoom.break_minutes ?? 5,
          server_time: t.server_time ?? null,
          client_received_at_ms: Date.now(),
        } );
      } else {
        setClock( {
          timer_phase: typedRoom.timer_phase ?? 'idle',
          session_started_at: typedRoom.session_started_at ?? null,
          paused_at: typedRoom.paused_at ?? null,
          remaining_seconds: typedRoom.remaining_seconds ?? null,
          goal_minutes: typedRoom.goal_minutes ?? 25,
          break_minutes: typedRoom.break_minutes ?? 5,
        } );
      }
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Unable to load study room.',
        'error'
      );
    } finally {
      setLoading( false );
    }
  }, [ isGuest, roomId, userId ] );

  useEffect( () => {
    loadRoomRef.current = loadRoom;
  }, [ loadRoom ] );

  useFocusEffect(
    useCallback( () => {
      void loadRoom();
      const displayTimer = setInterval( () => setNowMs( Date.now() ), 1000 );
      const presenceTimer = setInterval( () => {
        if ( AppState.currentState !== 'background' ) {
          void loadRoomRef.current();
        }
      }, 30_000 );
      const sub = AppState.addEventListener( 'change', ( state ) => {
        if ( state === 'active' ) void loadRoomRef.current();
      } );
      return () => {
        clearInterval( displayTimer );
        clearInterval( presenceTimer );
        sub.remove();
        if ( roomId ) {
          void supabase.rpc( 'exit_study_presence', { p_room: roomId } ).then( () => { } );
        }
      };
    }, [ loadRoom, roomId ] )
  );

  // Scoped Realtime channel for room state, members, and unread chat count (callbacks registered before subscribe)
  useEffect( () => {
    if ( !roomId || !isSupabaseConfigured ) return;
    return subscribeManagedPostgresChannel( {
      baseTopic: `active-room-${ roomId }`,
      bindings: [
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'focus_rooms',
          filter: `id=eq.${ roomId }`,
          onChange: () => void loadRoomRef.current(),
        },
        {
          event: '*',
          schema: 'public',
          table: 'focus_room_members',
          filter: `room_id=eq.${ roomId }`,
          onChange: () => void loadRoomRef.current(),
        },
        {
          event: 'INSERT',
          schema: 'public',
          table: 'room_messages',
          filter: `room_id=eq.${ roomId }`,
          onChange: () => void loadRoomRef.current(),
        },
      ],
    } );
  }, [ roomId ] );

  const myMember = members.find( ( m ) => m.user_id === userId );
  const isHost = Boolean( room && room.created_by === userId );
  const isTimerController = Boolean( isHost || myMember?.role === 'co_host' );

  const derived = useMemo( () => {
    if ( !clock ) {
      return { phase: 'idle' as const, remainingSeconds: ( room?.goal_minutes ?? 25 ) * 60, totalSeconds: ( room?.goal_minutes ?? 25 ) * 60, progress: 0 };
    }
    return deriveRoomClockState( clock, nowMs );
  }, [ clock, nowMs, room?.goal_minutes ] );

  const runHostAction = async (
    action:
      | 'start'
      | 'pause'
      | 'resume'
      | 'reset_timer'
      | 'skip_break'
      | 'end_session'
      | 'next_session'
      | 'start_break'
      | 'toggle_chat'
      | 'toggle_silent'
      | 'set_announcement'
      | 'set_cohost'
      | 'kick_member',
    extra?: { announcement?: string; targetUserId?: string }
  ) => {
    if ( !roomId ) return;
    setActionBusy( true );
    try {
      let { data, error } = await supabase.rpc( 'focus_room_host_action', {
        p_room: roomId,
        p_action: action,
        p_announcement: extra?.announcement ?? null,
        p_chat_enabled: null,
        p_target_user_id: extra?.targetUserId ?? null,
        p_message_id: null,
      } );
      if ( error && /Could not find the function|PGRST202|Unsupported room action/i.test( error.message ) ) {
        if ( action === 'start' || action === 'next_session' ) {
          const tickRes = await supabase.rpc( 'study_room_tick', { p_room: roomId, p_start: true } );
          data = tickRes.data;
          error = tickRes.error;
        } else if ( action === 'reset_timer' || action === 'toggle_chat' || action === 'set_announcement' ) {
          const legacyRes = await supabase.rpc( 'focus_room_host_action', {
            p_room: roomId,
            p_action: action,
            p_announcement: extra?.announcement ?? null,
            p_chat_enabled: null,
          } );
          data = legacyRes.data;
          error = legacyRes.error;
        }
      }
      if ( error ) throw error;
      if ( data ) {
        const res = data as {
          timer_phase?: string;
          session_started_at?: string | null;
          paused_at?: string | null;
          remaining_seconds?: number | null;
          server_time?: string;
        };
        setClock( ( prev ) => ( {
          timer_phase: ( res.timer_phase ?? prev?.timer_phase ?? 'idle' ) as StudyRoomInfo['timer_phase'],
          session_started_at: res.session_started_at ?? null,
          paused_at: res.paused_at ?? null,
          remaining_seconds: res.remaining_seconds ?? prev?.remaining_seconds ?? null,
          goal_minutes: room?.goal_minutes ?? prev?.goal_minutes ?? 25,
          break_minutes: room?.break_minutes ?? prev?.break_minutes ?? 5,
          server_time: res.server_time ?? null,
          client_received_at_ms: Date.now(),
        } ) );
      }
      await loadRoom();
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Unable to update room.',
        'error'
      );
    } finally {
      setActionBusy( false );
    }
  };

  const confirmResetOrEnd = ( action: 'reset_timer' | 'end_session' ) => {
    Alert.alert(
      action === 'reset_timer' ? 'Reset shared timer?' : 'End current session?',
      action === 'reset_timer'
        ? 'This resets the shared timer back to the start for everyone in the room.'
        : 'This marks the current shared session as completed for all participants.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: action === 'reset_timer' ? 'Reset' : 'End session',
          style: 'destructive',
          onPress: () => void runHostAction( action ),
        },
      ]
    );
  };

  const updatePersonalStatus = async ( nextState: RoomParticipantState ) => {
    if ( !roomId || !userId ) return;
    setPersonalState( nextState );
    try {
      await supabase
        .from( 'focus_room_members' )
        .update( { status: nextState, last_seen_at: new Date().toISOString() } )
        .eq( 'room_id', roomId )
        .eq( 'user_id', userId );
      await loadRoom();
    } catch { }
  };

  const handleLeaveOrClose = () => {
    if ( !room ) return;
    Alert.alert(
      isHost ? 'End this room?' : 'Leave this room?',
      isHost ? 'The room will be closed for all members.' : `You will leave ${ room.name }.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isHost ? 'End room' : 'Leave',
          style: 'destructive',
          onPress: () => {
            void ( async () => {
              if ( isHost ) {
                await supabase.from( 'focus_rooms' ).update( { is_active: false } ).eq( 'id', room.id ).eq( 'created_by', userId );
              }
              await supabase.from( 'focus_room_members' ).delete().eq( 'room_id', room.id ).eq( 'user_id', userId );
              invalidateCachePrefix( userId, 'world_activity' );
              router.back();
            } )();
          },
        },
      ]
    );
  };

  // Ring geometry
  const ringSize = Math.min( 290, Math.max( 220, width - 84 ) );
  const strokeWidth = 8;
  const radius = ( ringSize - strokeWidth ) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - derived.progress * circumference;
  const ringColor = derived.phase === 'break' ? colors.breakRing : colors.accent;

  const phaseLabel =
    derived.phase === 'focus'
      ? 'FOCUSING TOGETHER'
      : derived.phase === 'break'
        ? 'REST & RECHARGE'
        : derived.phase === 'paused'
          ? 'TIMER PAUSED'
          : derived.phase === 'completed'
            ? 'SESSION COMPLETE'
            : 'READY TO STUDY';

  if ( loading ) {
    return (
      <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if ( !room ) {
    return (
      <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={[ styles.headerTitle, { color: colors.text } ]}>Study room</Text>
          <View style={{ width: TouchTarget.minimum }} />
        </View>
        <View style={styles.center}>
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            This study room is closed or no longer available.
          </Text>
          <Button title="Back to Study together" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  const visibilityText =
    room.visibility === 'public'
      ? 'Public room'
      : room.visibility === 'friends'
        ? 'Friends room'
        : room.visibility === 'group'
          ? 'Group room'
          : 'Private room';

  const visibleAvatars = members.slice( 0, 5 );
  const overflowMembers = Math.max( 0, members.length - 5 );
  const isRoomHostOrMember = Boolean(
    room.created_by === userId || members.some( ( m ) => m.user_id === userId )
  );
  const accessDecision = checkRoomOrGroupAccess( {
    user: { persona: userPersona, subtype: personaSubtype, jobRole },
    targetTitle: room.name || '',
    targetDescription: room.description ?? '',
    targetSubjectOrTag: room.announcement ?? '',
    isAdminOrHost: room.created_by === userId,
    isAlreadyApprovedMember: isRoomHostOrMember,
  } );

  if ( !accessDecision.allowed ) {
    return (
      <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
        <View style={{ flex: 1, justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md }}>
          <View style={{ alignItems: 'center', gap: Spacing.sm }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="shield-outline" size={30} color={colors.accent} />
            </View>
            <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>
              Domain-Restricted Room
            </Text>
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>
              {DOMAIN_LABELS[ accessDecision.targetDomain ]}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 20, textAlign: 'center' }}>
              {accessDecision.reason}
            </Text>
          </View>
          <Button
            title={requestedAccess ? 'Approval Request Sent' : 'Request Admin Approval'}
            disabled={requestedAccess}
            onPress={async () => {
                try {
                  await requestAccess('room',room.id);
                  setRequestedAccess(true);
                  useToastStore.getState().show('Request sent to the administrator.','success');
                } catch {
                  useToastStore.getState().show('Request unavailable. Check your connection or contact the host.','error');
                }
              }}
            size="lg"
          />
          <Button title="Go Back" variant="outline" onPress={() => router.back()} size="md" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.iconBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[ styles.headerTitle, { color: colors.text } ]} numberOfLines={1}>
            {room.name}
          </Text>
          <Text style={[ styles.headerSub, { color: colors.textSecondary } ]} numberOfLines={1}>
            {members.length} member{members.length === 1 ? '' : 's'} · {visibilityText}
            {room.subject_name ? ` · ${ room.subject_name }` : ''}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setInviteSheetOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Invite friends to study room"
          style={styles.iconBtn}
        >
          <Ionicons name="person-add-outline" size={20} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setMenuSheetOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Room options"
          style={styles.iconBtn}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      {room.announcement ? (
        <View style={[ styles.announcementBar, { backgroundColor: colors.accentLight, borderColor: colors.borderSubtle } ]}>
          <Ionicons name="megaphone-outline" size={14} color={colors.accent} />
          <Text style={[ styles.announcementText, { color: colors.text } ]} numberOfLines={2}>
            {room.announcement}
          </Text>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* Shared Timer Ring */}
        <View style={styles.timerWrap}>
          <Svg width={ringSize} height={ringSize}>
            <Circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              stroke={colors.timerRingBg}
              strokeWidth={strokeWidth}
              fill="none"
            />
            <Circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              stroke={ringColor}
              strokeWidth={strokeWidth}
              fill="none"
              strokeDasharray={`${ circumference } ${ circumference }`}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              transform={`rotate(-90 ${ ringSize / 2 } ${ ringSize / 2 })`}
            />
          </Svg>
          <View style={styles.timerCenter}>
            <Text tabularNums style={[ styles.timerDigits, { color: colors.text } ]}>
              {formatClockMMSS( derived.remainingSeconds )}
            </Text>
            <Text style={[ styles.timerPhase, { color: colors.textSecondary } ]}>
              {phaseLabel}
            </Text>
          </View>
        </View>

        {/* Authoritative Host / Co-Host Timer Controls */}
        {isTimerController ? (
          <View style={styles.controlsArea}>
            {derived.phase === 'idle' && (
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  onPress={() => void runHostAction( 'start' )}
                  disabled={actionBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Start shared timer"
                  style={[ styles.primaryCircleBtn, { backgroundColor: colors.accent } ]}
                >
                  <Ionicons name="play" size={26} color={colors.onAccent} />
                </TouchableOpacity>
              </View>
            )}

            {( derived.phase === 'focus' || derived.phase === 'break' ) && (
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  onPress={() => confirmResetOrEnd( 'reset_timer' )}
                  disabled={actionBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Reset shared timer"
                  style={[ styles.secondaryCircleBtn, { backgroundColor: colors.surfaceSecondary } ]}
                >
                  <Ionicons name="refresh" size={20} color={colors.text} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void runHostAction( 'pause' )}
                  disabled={actionBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Pause shared timer"
                  style={[ styles.primaryCircleBtn, { backgroundColor: colors.accent } ]}
                >
                  <Ionicons name="pause" size={24} color={colors.onAccent} />
                </TouchableOpacity>

                {derived.phase === 'break' ? (
                  <TouchableOpacity
                    onPress={() => void runHostAction( 'skip_break' )}
                    disabled={actionBusy}
                    accessibilityRole="button"
                    accessibilityLabel="Skip break"
                    style={[ styles.secondaryCircleBtn, { backgroundColor: colors.surfaceSecondary } ]}
                  >
                    <Ionicons name="play-skip-forward" size={19} color={colors.text} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => confirmResetOrEnd( 'end_session' )}
                    disabled={actionBusy}
                    accessibilityRole="button"
                    accessibilityLabel="End session"
                    style={[ styles.secondaryCircleBtn, { backgroundColor: colors.surfaceSecondary } ]}
                  >
                    <Ionicons name="stop-outline" size={20} color={colors.text} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {derived.phase === 'paused' && (
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  onPress={() => confirmResetOrEnd( 'reset_timer' )}
                  disabled={actionBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Reset shared timer"
                  style={[ styles.secondaryCircleBtn, { backgroundColor: colors.surfaceSecondary } ]}
                >
                  <Ionicons name="refresh" size={20} color={colors.text} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void runHostAction( 'resume' )}
                  disabled={actionBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Resume shared timer"
                  style={[ styles.primaryCircleBtn, { backgroundColor: colors.accent } ]}
                >
                  <Ionicons name="play" size={26} color={colors.onAccent} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => confirmResetOrEnd( 'end_session' )}
                  disabled={actionBusy}
                  accessibilityRole="button"
                  accessibilityLabel="End session"
                  style={[ styles.secondaryCircleBtn, { backgroundColor: colors.surfaceSecondary } ]}
                >
                  <Ionicons name="stop-outline" size={20} color={colors.text} />
                </TouchableOpacity>
              </View>
            )}

            {derived.phase === 'completed' && (
              <View style={styles.completedActions}>
                <Button title="Next session" size="sm" onPress={() => void runHostAction( 'next_session' )} loading={actionBusy} />
                <Button title="Take break" size="sm" variant="outline" onPress={() => void runHostAction( 'start_break' )} loading={actionBusy} />
                <Button
                  title="Share summary"
                  size="sm"
                  variant="ghost"
                  onPress={() =>
                    router.push(
                      `/share?template=focus_achievement&title=${ encodeURIComponent( room.name ) }&metricValue=${ encodeURIComponent( `${ room.goal_minutes }m` ) }&subtitle=${ encodeURIComponent( room.subject_name || 'Group study session' ) }` as never
                    )
                  }
                />
              </View>
            )}
          </View>
        ) : (
          <View style={styles.personalStatusWrap}>
            <Text style={[ styles.personalHint, { color: colors.textSecondary } ]}>
              Shared timer controlled by {room.host_display_name || ( room.host_username ? `@${ room.host_username }` : 'host' )} · Your status:
            </Text>
            <View style={styles.chipWrap}>
              {( [
                { id: 'idle', label: 'Ready' },
                { id: 'focusing', label: 'Focusing' },
                { id: 'on_break', label: 'On break' },
                { id: 'away', label: 'Away' },
              ] as { id: RoomParticipantState; label: string }[] ).map( ( st ) => (
                <Chip
                  key={st.id}
                  label={st.label}
                  selected={personalState === st.id}
                  onPress={() => void updatePersonalStatus( st.id )}
                />
              ) )}
            </View>
          </View>
        )}

        {/* Visual Coworking Desk Grid */}
        <View style={{ width: '100%', gap: Spacing.sm, marginTop: Spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textSecondary }}>
              Study Desks ({members.length})
            </Text>
            <TouchableOpacity onPress={() => setParticipantsSheetOpen( true )} accessibilityRole="button">
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.accent }}>View all →</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
            {visibleAvatars.map( ( m ) => {
              const isMe = m.user_id === userId;
              const statusLabel =
                m.status === 'focusing'
                  ? 'Focusing'
                  : m.status === 'on_break'
                    ? 'On break'
                    : m.status === 'paused'
                      ? 'Paused'
                      : m.status === 'away'
                        ? 'Away'
                        : 'Ready';
              const statusTone =
                m.status === 'focusing'
                  ? colors.accent
                  : m.status === 'on_break'
                    ? colors.secondary
                    : colors.textTertiary;

              return (
                <TouchableOpacity
                  key={m.user_id}
                  onPress={() => setParticipantsSheetOpen( true )}
                  accessibilityRole="button"
                  accessibilityLabel={`${ m.display_name || m.username || 'Member' }, ${ statusLabel }`}
                  style={{
                    width: '48.2%',
                    backgroundColor: colors.surface,
                    borderRadius: BorderRadius.xl,
                    padding: 12,
                    alignItems: 'center',
                    gap: 6,
                    borderWidth: isMe ? 1.5 : 0,
                    borderColor: isMe ? colors.accent : 'transparent',
                  }}
                >
                  <Avatar
                    name={m.display_name || m.username || 'P'}
                    uri={m.avatar_url}
                    size={42}
                  />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                    {isMe ? 'You' : ( m.display_name || m.username || 'Member' )}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.surfaceSecondary }}>
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: statusTone }} />
                    <Text style={{ fontSize: 10.5, fontWeight: '600', color: statusTone }}>
                      {statusLabel}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            } )}
            {overflowMembers > 0 && (
              <TouchableOpacity
                onPress={() => setParticipantsSheetOpen( true )}
                style={{
                  width: '48.2%',
                  backgroundColor: colors.surfaceSecondary,
                  borderRadius: BorderRadius.xl,
                  padding: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: 104,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.textSecondary }}>
                  +{overflowMembers} more
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Bottom Secondary Destinations — Chat stays strictly separated from this screen */}
      <View style={[ styles.footerLinks, { borderTopColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        {room.chat_enabled && !room.silent_mode ? (
          <TouchableOpacity
            onPress={() => router.push( `/rooms/${ room.id }/chat` as never )}
            accessibilityRole="button"
            accessibilityLabel="Open room chat"
            style={[ styles.footerRow, { borderBottomColor: colors.borderSubtle, borderBottomWidth: StyleSheet.hairlineWidth } ]}
          >
            <Ionicons name="chatbubble-outline" size={19} color={colors.text} />
            <Text style={[ styles.footerRowTitle, { color: colors.text } ]}>Room chat</Text>
            {unreadChatCount > 0 && (
              <Badge
                label={`${ unreadChatCount } unread`}
                color={colors.accent}
                backgroundColor={colors.accentLight}
              />
            )}
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ) : (
          <View style={[ styles.footerRow, { borderBottomColor: colors.borderSubtle, borderBottomWidth: StyleSheet.hairlineWidth } ]}>
            <Ionicons name="volume-mute-outline" size={19} color={colors.textTertiary} />
            <Text style={[ styles.footerRowTitle, { color: colors.textSecondary } ]}>
              {room.silent_mode ? 'Silent study mode' : 'Room chat paused by host'}
            </Text>
          </View>
        )}

        <TouchableOpacity
          onPress={() => setParticipantsSheetOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Participants"
          style={[ styles.footerRow, { borderBottomColor: colors.borderSubtle, borderBottomWidth: StyleSheet.hairlineWidth } ]}
        >
          <Ionicons name="people-outline" size={19} color={colors.text} />
          <Text style={[ styles.footerRowTitle, { color: colors.text } ]}>Participants ({members.length})</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setInfoSheetOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Room information and shared resources"
          style={styles.footerRow}
        >
          <Ionicons name="information-circle-outline" size={19} color={colors.text} />
          <Text style={[ styles.footerRowTitle, { color: colors.text } ]}>Room info &amp; resources</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      {/* Participants Sheet */}
      <BottomSheet
        visible={participantsSheetOpen}
        onClose={() => setParticipantsSheetOpen( false )}
        title={`Participants (${ members.length })`}
      >
        <View style={{ gap: Spacing.xs, paddingBottom: Spacing.md }}>
          {members.map( ( m ) => {
            const isStale =
              m.user_id !== userId &&
              m.last_seen_at &&
              nowMs - Date.parse( m.last_seen_at ) > STALE_MEMBER_MS;
            const stateLabel = isStale
              ? 'Disconnected'
              : m.status === 'focusing'
                ? 'Focusing'
                : m.status === 'on_break'
                  ? 'On break'
                  : m.status === 'away'
                    ? 'Away'
                    : m.status === 'paused'
                      ? 'Paused'
                      : 'Ready';
            const label =
              m.user_id === userId
                ? 'You'
                : m.display_name || ( m.username ? `@${ m.username }` : 'Study participant' );
            return (
              <ListRow
                key={m.user_id}
                title={`${ label }${ m.role === 'host' ? ' (Host)' : m.role === 'co_host' ? ' (Co-host)' : '' }`}
                subtitle={m.username && m.display_name ? `@${ m.username } · ${ stateLabel }` : stateLabel}
                left={<Avatar name={label} uri={m.avatar_url} size={34} />}
                onPress={() => {
                  setParticipantsSheetOpen( false );
                  if ( m.user_id !== userId ) {
                    router.push( `/profile/public?userId=${ m.user_id }` as never );
                  }
                }}
              />
            );
          } )}
        </View>
      </BottomSheet>

      {/* Room Info & Shared Resources Sheet */}
      <BottomSheet
        visible={infoSheetOpen}
        onClose={() => setInfoSheetOpen( false )}
        title="Room information"
      >
        <View style={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
          <Text style={[ styles.infoTitle, { color: colors.text } ]}>{room.name}</Text>
          {isHost && <MembershipRequests key={room.id} kind="room" target={room.id}/>}
          {room.description ? (
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>{room.description}</Text>
          ) : null}
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            Subject: {room.subject_name || 'All subjects'} · Focus: {room.goal_minutes}m · Break: {room.break_minutes}m
          </Text>
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            Invite code: {room.invite_code}
          </Text>
          <Button
            title="Create Room Invitation Card"
            variant="outline"
            onPress={() => {
              setInfoSheetOpen( false );
              router.push(
                `/share?template=room_invitation&entityType=room&entityId=${ room.id }&title=${ encodeURIComponent( room.name ) }&subtitle=${ encodeURIComponent( `${ room.goal_minutes }-minute focus session` ) }&meta=${ encodeURIComponent( room.subject_name || 'Study Together' ) }` as never
              );
            }}
          />
        </View>
      </BottomSheet>

      {/* Invite Sheet */}
      <BottomSheet
        visible={inviteSheetOpen}
        onClose={() => setInviteSheetOpen( false )}
        title="Invite to study room"
      >
        <View style={{ gap: Spacing.md, paddingBottom: Spacing.md }}>
          <Card variant="outlined" style={{ padding: Spacing.md, gap: 4 }}>
            <Text style={[ styles.personalHint, { color: colors.textSecondary } ]}>ROOM INVITE CODE</Text>
            <Text style={[ styles.inviteCodeText, { color: colors.accent } ]}>{room.invite_code}</Text>
          </Card>
          <Button
            title="Share Invitation Card (Share Studio)"
            onPress={() => {
              setInviteSheetOpen( false );
              router.push(
                `/share?template=room_invitation&entityType=room&entityId=${ room.id }&title=${ encodeURIComponent( room.name ) }&subtitle=${ encodeURIComponent( `${ room.goal_minutes }-minute focus session` ) }&meta=${ encodeURIComponent( room.subject_name || 'Study Together' ) }` as never
              );
            }}
          />
          <Button
            title="Share invite text"
            variant="outline"
            onPress={() =>
              void shareText(
                room.name,
                `Join my 7ask study room "${ room.name }" (${ room.goal_minutes }m). Open Focus → Study together and enter code ${ room.invite_code }.`
              )
            }
          />
        </View>
      </BottomSheet>

      {/* Room Overflow Menu */}
      <BottomSheet
        visible={menuSheetOpen}
        onClose={() => setMenuSheetOpen( false )}
        title="Room options"
      >
        <View style={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
          {isTimerController && (
            <>
              <TextInputField
                label="Room announcement"
                value={announcementDraft}
                onChangeText={setAnnouncementDraft}
                placeholder="Share a quick goal for this session"
                maxLength={240}
              />
              <Button
                title="Save announcement"
                size="sm"
                variant="outline"
                onPress={() => {
                  setMenuSheetOpen( false );
                  void runHostAction( 'set_announcement', { announcement: announcementDraft } );
                }}
              />
              <ListRow
                icon={room.chat_enabled ? 'chatbubble-ellipses-outline' : 'chatbubble-outline'}
                title={room.chat_enabled ? 'Pause room chat' : 'Enable room chat'}
                onPress={() => {
                  setMenuSheetOpen( false );
                  void runHostAction( 'toggle_chat' );
                }}
              />
              <ListRow
                icon="volume-mute-outline"
                title={room.silent_mode ? 'Disable silent study mode' : 'Enable silent study mode'}
                onPress={() => {
                  setMenuSheetOpen( false );
                  void runHostAction( 'toggle_silent' );
                }}
              />
            </>
          )}
          <ListRow
            icon={isHost ? 'close-circle-outline' : 'exit-outline'}
            title={isHost ? 'End room for everyone' : 'Leave study room'}
            showDivider={false}
            onPress={() => {
              setMenuSheetOpen( false );
              handleLeaveOrClose();
            }}
          />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    minHeight: 60,
    gap: 4,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  headerSub: { fontSize: Typography.fontSize.xs },
  announcementBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginHorizontal: Spacing.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  announcementText: { flex: 1, fontSize: Typography.fontSize.xs, fontWeight: '600' },
  body: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.lg,
  },
  timerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  timerCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  timerDigits: {
    fontSize: 54,
    fontWeight: '400',
    letterSpacing: -1.5,
  },
  timerPhase: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 3,
  },
  controlsArea: { alignItems: 'center', gap: Spacing.sm },
  controlsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  primaryCircleBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completedActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm },
  personalStatusWrap: { alignItems: 'center', gap: Spacing.xs },
  personalHint: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.xs },
  avatarStrip: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.xs },
  moreAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreAvatarText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  footerLinks: { borderTopWidth: 1, paddingHorizontal: Spacing.md },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 52,
  },
  footerRowTitle: { flex: 1, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  subtitle: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  infoTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  inviteCodeText: { fontSize: Typography.fontSize.xl, fontWeight: '800', letterSpacing: 3 },
} );
