import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import { communityRepository } from '../../repositories/communityRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { StudyGroup } from '../../types/social';

export default function GroupsScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ groups, setGroups ] = useState<StudyGroup[]>( [] );
  const [ name, setName ] = useState( '' );
  const [ description, setDescription ] = useState( '' );
  const [ inviteCode, setInviteCode ] = useState( '' );
  const [ busy, setBusy ] = useState( false );

  const loadGroups = useCallback( async () => {
    if ( isGuest || !user?.id ) return;
    try {
      setGroups( await communityRepository.getMyGroups( user.id ) );
    } catch { }
  }, [ isGuest, user ] );

  useFocusEffect(
    useCallback( () => {
      void loadGroups();
    }, [ loadGroups ] )
  );

  const handleCreateGroup = async () => {
    if ( !name.trim() || busy ) return;
    setBusy( true );
    try {
      const id = await communityRepository.createGroup( name, description );
      setName( '' );
      setDescription( '' );
      useToastStore.getState().show( 'Private study group created!', 'success' );
      await loadGroups();
      router.push( `/groups/${ id }` as never );
    } catch ( error ) {
      useToastStore.getState().show( error instanceof Error ? error.message : 'Unable to create group.', 'error' );
    } finally {
      setBusy( false );
    }
  };

  const handleJoinGroup = async () => {
    if ( !inviteCode.trim() || busy ) return;
    setBusy( true );
    try {
      const id = await communityRepository.joinGroupByCode( inviteCode );
      setInviteCode( '' );
      useToastStore.getState().show( 'Joined study group!', 'success' );
      await loadGroups();
      router.push( `/groups/${ id }` as never );
    } catch ( error ) {
      useToastStore.getState().show( error instanceof Error ? error.message : 'Invalid or expired invite code.', 'error' );
    } finally {
      setBusy( false );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]}>Private Study Groups</Text>
        <View style={{ width: 48 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {isGuest || !user?.id ? (
          <EmptyState
            icon="👥"
            title="Sign In for Study Groups"
            description="Create private study groups with friends, share study plans, and collaborate safely."
            actionLabel="Sign In"
            onAction={() => router.push( '/(auth)/login' )}
          />
        ) : (
          <>
            <Card variant="outlined" style={styles.card}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Join with Invite Code</Text>
              <View style={styles.row}>
                <TextInputField
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  placeholder="Enter 8-character code"
                  autoCapitalize="characters"
                  containerStyle={{ flex: 1 }}
                />
                <Button title="Join" onPress={() => void handleJoinGroup()} loading={busy} />
              </View>
            </Card>

            <Card variant="outlined" style={styles.card}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Create Private Group</Text>
              <TextInputField
                label="Group Name"
                value={name}
                onChangeText={setName}
                placeholder="e.g. Gate 2027 CS Prep"
                maxLength={100}
              />
              <TextInputField
                label="Description (optional)"
                value={description}
                onChangeText={setDescription}
                placeholder="Daily problem-solving sprints and mock tests"
                multiline
              />
              <Button title="Create Group" onPress={() => void handleCreateGroup()} loading={busy} />
            </Card>

            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Your Groups ({groups.length})</Text>
            {groups.length === 0 ? (
              <EmptyState icon="📚" title="No Groups Yet" description="Create a private group or join one using an invite code." />
            ) : (
              groups.map( ( g ) => (
                <Card key={g.id} variant="outlined" style={styles.groupCard}>
                  <TouchableOpacity
                    onPress={() => router.push( `/groups/${ g.id }` as never )}
                    accessibilityRole="button"
                    style={styles.groupRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.groupTitle, { color: colors.text } ]}>{g.name}</Text>
                      {g.description ? (
                        <Text style={[ styles.groupDesc, { color: colors.textSecondary } ]} numberOfLines={2}>{g.description}</Text>
                      ) : null}
                    </View>
                    <Badge label={g.my_role ?? 'member'} color={colors.accent} backgroundColor={colors.accentLight} />
                    <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                  </TouchableOpacity>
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
  },
  backBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  card: { padding: Spacing.base, gap: Spacing.sm },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  groupCard: { padding: Spacing.base },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  groupTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  groupDesc: { fontSize: Typography.fontSize.xs, marginTop: 2 },
} );
