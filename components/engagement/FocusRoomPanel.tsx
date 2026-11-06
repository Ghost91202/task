import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as Crypto from 'expo-crypto';
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useSettingsStore } from '../../stores/settingsStore';
import { isUuid } from '../../utils/idUtils';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type RoomMemberStatus = 'idle' | 'focusing' | 'on_break';

interface FocusRoom {
  id: string;
  created_by: string;
  name: string;
  invite_code: string;
  goal_minutes: number;
  is_active: boolean;
  ends_at: string | null;
}

interface FocusRoomMember {
  room_id: string;
  user_id: string;
  status: RoomMemberStatus;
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

function getRoomErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error &&
    typeof error.message === 'string') {
    return error.message;
  }
  return error instanceof Error ? error.message : 'Focus rooms could not be updated.';
}

export function FocusRoomPanel({ userId, timerStatus, isBreak }: FocusRoomPanelProps) {
  const { colors } = useSettingsStore();
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [roomName, setRoomName] = useState('');
  const [goalMinutes, setGoalMinutes] = useState('25');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    if (!isSupabaseConfigured || !isUuid(userId)) {
      setRooms([]);
      return;
    }
    setLoading(true);
    try {
      const { data: memberships, error: membershipError } = await supabase
        .from('focus_room_members')
        .select('room_id,user_id,status')
        .eq('user_id', userId);
      if (membershipError) throw membershipError;
      const ownMemberships = (memberships ?? []) as FocusRoomMember[];
      if (ownMemberships.length === 0) {
        setRooms([]);
        setError(null);
        setError(null);
        return;
      }

      const roomIds = ownMemberships.map((member) => member.room_id);
      const [{ data: roomRows, error: roomError }, { data: memberRows, error: memberError }] =
        await Promise.all([
          supabase
            .from('focus_rooms')
            .select('id,created_by,name,invite_code,goal_minutes,is_active,ends_at')
            .in('id', roomIds)
            .eq('is_active', true),
          supabase
            .from('focus_room_members')
            .select('room_id,user_id,status')
            .in('room_id', roomIds),
        ]);
      if (roomError) throw roomError;
      if (memberError) throw memberError;
      const members = (memberRows ?? []) as FocusRoomMember[];
      setRooms(((roomRows ?? []) as FocusRoom[]).map((room) => ({
        room,
        members: members.filter((member) => member.room_id === room.id),
      })));
      setError(null);
    } catch (loadError) {
      console.error('[Focus rooms] Could not load rooms:', loadError);
      setError(getRoomErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(loadRooms);
  }, [loadRooms]);

  const roomSignature = useMemo(
    () => rooms.map(({ room }) => room.id).sort().join(','),
    [rooms]
  );

  useEffect(() => {
    if (!roomSignature || !isSupabaseConfigured) return;
    const channels = roomSignature.split(',').map((roomId) =>
      supabase
        .channel(`focus-room-members-${roomId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'focus_room_members', filter: `room_id=eq.${roomId}` },
          () => void loadRooms()
        )
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setError('Live room updates are unavailable. Pull to refresh or reopen the Focus tab.');
          }
        })
    );
    return () => {
      for (const channel of channels) void supabase.removeChannel(channel);
    };
  }, [loadRooms, roomSignature]);

  useEffect(() => {
    if (!isSupabaseConfigured || !isUuid(userId) || !roomSignature) return;
    const memberStatus: RoomMemberStatus = isBreak
      ? 'on_break'
      : timerStatus === 'running'
        ? 'focusing'
        : 'idle';
    const updateStatus = async () => {
      const { error: updateError } = await supabase
        .from('focus_room_members')
        .update({ status: memberStatus, last_seen_at: new Date().toISOString() })
        .eq('user_id', userId)
        .in('room_id', roomSignature.split(','));
      if (updateError) {
        console.error('[Focus rooms] Could not update room status:', updateError);
        setError(getRoomErrorMessage(updateError));
      }
    };
    void updateStatus();
  }, [isBreak, roomSignature, timerStatus, userId]);

  const createRoom = async () => {
    const trimmedName = roomName.trim();
    const goal = Number(goalMinutes);
    if (!trimmedName || trimmedName.length > 100) {
      Alert.alert('Room name required', 'Enter a name of up to 100 characters.');
      return;
    }
    if (!Number.isInteger(goal) || goal < 1 || goal > 360) {
      Alert.alert('Invalid session length', 'Choose a room goal between 1 and 360 minutes.');
      return;
    }
    setBusy(true);
    try {
      const randomPart = Crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
      const { error: createError } = await supabase.from('focus_rooms').insert({
        created_by: userId,
        name: trimmedName,
        invite_code: randomPart,
        goal_minutes: goal,
        ends_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });
      if (createError) throw createError;
      setRoomName('');
      await loadRooms();
    } catch (createError) {
      console.error('[Focus rooms] Could not create room:', createError);
      Alert.alert('Could not create room', getRoomErrorMessage(createError));
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = async () => {
    const code = inviteCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(code)) {
      Alert.alert('Invalid invite code', 'Enter the 8-character room code.');
      return;
    }
    setBusy(true);
    try {
      const { error: joinError } = await supabase.rpc('join_focus_room', {
        room_invite_code: code,
      });
      if (joinError) throw joinError;
      setInviteCode('');
      await loadRooms();
    } catch (joinError) {
      console.error('[Focus rooms] Could not join room:', joinError);
      Alert.alert('Could not join room', getRoomErrorMessage(joinError));
    } finally {
      setBusy(false);
    }
  };

  const exitRoom = (room: FocusRoom) => {
    const isOwner = room.created_by === userId;
    Alert.alert(
      isOwner ? 'End this room?' : 'Leave this room?',
      isOwner
        ? 'The room will be closed for all members.'
        : `You will leave ${room.name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isOwner ? 'End room' : 'Leave',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                if (isOwner) {
                  const { error: closeError } = await supabase
                    .from('focus_rooms')
                    .update({ is_active: false })
                    .eq('id', room.id)
                    .eq('created_by', userId);
                  if (closeError) throw closeError;
                }
                const { error: leaveError } = await supabase
                  .from('focus_room_members')
                  .delete()
                  .eq('room_id', room.id)
                  .eq('user_id', userId);
                if (leaveError) throw leaveError;
                await loadRooms();
              } catch (exitError) {
                console.error('[Focus rooms] Could not leave room:', exitError);
                Alert.alert('Could not leave room', getRoomErrorMessage(exitError));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]
    );
  };

  if (!isSupabaseConfigured || !isUuid(userId)) {
    return (
      <Card variant="outlined" style={styles.card}>
        <Text style={[styles.title, { color: colors.text }]}>Focus rooms</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Sign in with a connected account to create a private room or join with an invite code.
        </Text>
      </Card>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={[styles.heading, { color: colors.text }]}>Focus rooms</Text>
      <Card variant="outlined" style={styles.card}>
        <Text style={[styles.title, { color: colors.text }]}>Create a private room</Text>
        <TextInput
          value={roomName}
          onChangeText={setRoomName}
          maxLength={100}
          placeholder="Room name"
          placeholderTextColor={colors.textTertiary}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
        />
        <TextInput
          value={goalMinutes}
          onChangeText={setGoalMinutes}
          keyboardType="number-pad"
          maxLength={3}
          placeholder="Focus goal in minutes"
          placeholderTextColor={colors.textTertiary}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
        />
        <Button title="Create room" onPress={() => void createRoom()} loading={busy} />
      </Card>

      <Card variant="outlined" style={styles.card}>
        <Text style={[styles.title, { color: colors.text }]}>Join with an invite</Text>
        <View style={styles.joinRow}>
          <TextInput
            value={inviteCode}
            onChangeText={(value) => setInviteCode(value.replace(/[^a-z0-9]/gi, '').slice(0, 8))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={8}
            placeholder="8-character code"
            placeholderTextColor={colors.textTertiary}
            style={[styles.input, styles.codeInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
          />
          <Button title="Join" onPress={() => void joinRoom()} loading={busy} size="sm" />
        </View>
      </Card>

      {error ? (
        <Card variant="flat" style={styles.errorCard}>
          <Text style={[styles.body, { color: colors.danger }]}>{error}</Text>
          <Button title="Retry" onPress={() => void loadRooms()} variant="outline" size="sm" />
        </Card>
      ) : null}

      <View style={styles.roomHeader}>
        <Text style={[styles.title, { color: colors.text }]}>Your rooms</Text>
        <TouchableOpacity onPress={() => void loadRooms()} accessibilityLabel="Refresh focus rooms">
          <Ionicons name="refresh-outline" size={20} color={colors.accent} />
        </TouchableOpacity>
      </View>
      {rooms.length === 0 ? (
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          {loading ? 'Loading your rooms…' : 'No active rooms yet. Create one or join with a code.'}
        </Text>
      ) : rooms.map(({ room, members }) => (
        <Card key={room.id} variant="outlined" style={styles.card}>
          <View style={styles.roomHeader}>
            <View style={styles.grow}>
              <Text style={[styles.title, { color: colors.text }]}>{room.name}</Text>
              <Text style={[styles.body, { color: colors.textSecondary }]}>
                {members.length} member{members.length === 1 ? '' : 's'} · {room.goal_minutes} min goal
              </Text>
            </View>
            <TouchableOpacity onPress={() => exitRoom(room)} disabled={busy}>
              <Ionicons name={room.created_by === userId ? 'close-circle-outline' : 'exit-outline'} size={22} color={colors.danger} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.code, { color: colors.accent }]}>Invite code: {room.invite_code}</Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>Share this code only with people you want in your room.</Text>
          {members.map((member) => (
            <View key={member.user_id} style={styles.memberRow}>
              <View style={[
                styles.statusDot,
                { backgroundColor: member.status === 'focusing' ? colors.accent : member.status === 'on_break' ? colors.breakRing : colors.textTertiary },
              ]} />
              <Text style={[styles.body, { color: colors.text }]}>
                {member.user_id === userId ? 'You' : 'Member'}
              </Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                {member.status === 'on_break' ? 'On break' : member.status === 'focusing' ? 'Focusing' : 'Ready'}
              </Text>
            </View>
          ))}
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.md, marginTop: Spacing.xl },
  heading: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  card: { padding: Spacing.md, gap: Spacing.sm },
  title: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  body: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  caption: { fontSize: Typography.fontSize.xs },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, minHeight: 44, paddingHorizontal: Spacing.md, marginTop: Spacing.xs },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  codeInput: { flex: 1 },
  roomHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  grow: { flex: 1 },
  code: { fontSize: Typography.fontSize.sm, fontWeight: '700', letterSpacing: 1 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  errorCard: { padding: Spacing.md, gap: Spacing.sm },
});
