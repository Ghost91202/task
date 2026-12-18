import React, { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { FullScreenEditor } from '../../components/ui/FullScreenEditor';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import { ACHIEVEMENTS } from '../../constants/achievements';
import { achievementRepository } from '../../repositories/achievementRepository';
import { communityRepository } from '../../repositories/communityRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { clearDraft, loadDraft, saveDraft } from '../../utils/draftStorage';
import { Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { PostType, PostVisibility, StudyGroup } from '../../types/social';

const VALID_POST_TYPES = new Set<PostType>( [ 'thought', 'study_tip', 'question', 'poll', 'achievement', 'shared_resource' ] );

export default function PostEditorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string }>();
  const initialType: PostType = params.type && VALID_POST_TYPES.has( params.type as PostType )
    ? ( params.type as PostType )
    : 'thought';
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ postType, setPostType ] = useState<PostType>( initialType );
  const [ title, setTitle ] = useState( '' );
  const [ content, setContent ] = useState( '' );
  const [ mediaUrl, setMediaUrl ] = useState( '' );
  const [ uploadingMedia, setUploadingMedia ] = useState( false );
  const [ visibility, setVisibility ] = useState<PostVisibility>( 'public' );
  const [ groups, setGroups ] = useState<StudyGroup[]>( [] );
  const [ groupId, setGroupId ] = useState<string | null>( null );
  const [ earnedAchIds, setEarnedAchIds ] = useState<string[]>( [] );
  const [ selectedAchId, setSelectedAchId ] = useState<string | null>( null );
  const [ pollOpt1, setPollOpt1 ] = useState( 'Mathematics' );
  const [ pollOpt2, setPollOpt2 ] = useState( 'Computer Science' );
  const [ pollOpt3, setPollOpt3 ] = useState( 'Physics / Science' );
  const [ saving, setSaving ] = useState( false );
  const [ draftRestored, setDraftRestored ] = useState( false );
  const draftOwner = user?.id || 'guest_user';

  useEffect( () => {
    let active = true;
    void loadDraft<{ postType?: PostType; title?: string; content?: string; visibility?: PostVisibility }>(
      'community_post',
      draftOwner,
      'new'
    ).then( ( draft ) => {
      if ( !active || !draft ) return;
      if ( draft.title || draft.content ) {
        if ( draft.postType ) setPostType( draft.postType );
        if ( draft.title ) setTitle( draft.title );
        if ( draft.content ) setContent( draft.content );
        if ( draft.visibility ) setVisibility( draft.visibility );
        setDraftRestored( true );
      }
    } );
    return () => { active = false; };
  }, [ draftOwner ] );

  useEffect( () => {
    if ( !title.trim() && !content.trim() ) return;
    const t = setTimeout( () => {
      void saveDraft( 'community_post', draftOwner, 'new', { postType, title, content, visibility } );
    }, 450 );
    return () => clearTimeout( t );
  }, [ content, draftOwner, postType, title, visibility ] );

  useEffect( () => {
    if ( isGuest || !user?.id ) return;
    void communityRepository.getMyGroups( user.id ).then( setGroups ).catch( () => {} );
    void achievementRepository
      .getEarned( user.id )
      .then( ( list ) => setEarnedAchIds( list.map( ( a ) => a.achievement_id ) ) )
      .catch( () => {} );
  }, [ isGuest, user?.id ] );

  const handlePublish = async () => {
    if ( !user?.id || isGuest ) {
      useToastStore.getState().show( 'Sign in with an account to publish.', 'warning' );
      return;
    }
    if ( !content.trim() ) {
      useToastStore.getState().show( 'Write something to share first.', 'warning' );
      return;
    }
    if ( postType === 'achievement' && !selectedAchId ) {
      useToastStore.getState().show( 'Select one of your verified earned achievements.', 'warning' );
      return;
    }
    if ( visibility === 'group' && !groupId ) {
      useToastStore.getState().show( 'Select a target group.', 'warning' );
      return;
    }

    const pollOptions =
      postType === 'poll'
        ? [ pollOpt1.trim(), pollOpt2.trim(), pollOpt3.trim() ].filter( Boolean )
        : [];
    if ( postType === 'poll' && pollOptions.length < 2 ) {
      useToastStore.getState().show( 'Add at least two poll options.', 'warning' );
      return;
    }

    setSaving( true );
    try {
      await communityRepository.createPost( {
        userId: user.id,
        postType,
        title: title.trim() || null,
        content: content.trim(),
        mediaUrl: mediaUrl.trim() || null,
        visibility,
        groupId,
        metadata: {
          ...( selectedAchId ? { achievement_id: selectedAchId } : {} ),
          ...( pollOptions.length >= 2 ? { poll_options: pollOptions } : {} ),
        },
      } );
      await clearDraft( 'community_post', draftOwner, 'new' );
      useToastStore.getState().show( 'Shared to community feed!', 'success' );
      router.back();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to publish post.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  const earnedCatalog = ACHIEVEMENTS.filter( ( a ) => earnedAchIds.includes( a.id ) );

  return (
    <FullScreenEditor
      title="Share Study Update"
      subtitle={draftRestored ? 'Restored unsaved draft' : 'Intentional sharing · private data stays private'}
      primaryLabel="Publish"
      onBack={() => {
        void clearDraft( 'community_post', draftOwner, 'new' );
        router.back();
      }}
      onPrimaryAction={handlePublish}
      hasUnsavedChanges={Boolean( content.trim() )}
      saving={saving}
    >
      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>POST TYPE</Text>
        <View style={styles.chipWrap}>
          {( [
            { id: 'thought', label: 'Thought / Reflection' },
            { id: 'study_update', label: 'Study Update' },
            { id: 'question', label: 'Question' },
            { id: 'study_tip', label: 'Study Tip' },
            { id: 'poll', label: 'Poll' },
            { id: 'achievement', label: 'Verified Achievement' },
            { id: 'shared_resource', label: 'Resource' },
          ] as { id: PostType; label: string }[] ).map( ( item ) => (
            <Chip
              key={item.id}
              label={item.label}
              selected={postType === item.id}
              onPress={() => setPostType( item.id )}
            />
          ) )}
        </View>
      </View>

      {postType === 'poll' && (
        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>POLL OPTIONS</Text>
          <TextInputField label="Option 1" value={pollOpt1} onChangeText={setPollOpt1} maxLength={60} />
          <TextInputField label="Option 2" value={pollOpt2} onChangeText={setPollOpt2} maxLength={60} />
          <TextInputField label="Option 3 (optional)" value={pollOpt3} onChangeText={setPollOpt3} maxLength={60} />
        </View>
      )}

      {postType === 'achievement' && (
        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>SELECT VERIFIED ACHIEVEMENT</Text>
          {earnedCatalog.length === 0 ? (
            <Text style={[ styles.hint, { color: colors.textSecondary } ]}>
              Earn your first milestone in Focus sessions before sharing a verified achievement post.
            </Text>
          ) : (
            <View style={styles.chipWrap}>
              {earnedCatalog.map( ( a ) => (
                <Chip
                  key={a.id}
                  label={`${ a.icon } ${ a.title }`}
                  selected={selectedAchId === a.id}
                  onPress={() => {
                    setSelectedAchId( a.id );
                    if ( !title ) setTitle( `${ a.icon } Unlocked: ${ a.title }` );
                  }}
                />
              ) )}
            </View>
          )}
        </View>
      )}

      <TextInputField
        label="Headline (optional)"
        value={title}
        onChangeText={setTitle}
        placeholder="e.g. Finished 90m OS Kernel Lab"
        maxLength={140}
      />

      <TextInputField
        label="Post Content"
        value={content}
        onChangeText={setContent}
        placeholder="Share a reflection, question, study strategy, or milestone…"
        multiline
        style={styles.textarea}
        maxLength={5000}
      />

      <TextInputField
        label="Image attachment URL (optional, https://)"
        value={mediaUrl}
        onChangeText={setMediaUrl}
        placeholder="https://… (study diagram, flashcard notes, desk snapshot)"
        autoCapitalize="none"
        autoCorrect={false}
      />

      {Platform.OS === 'web' && user?.id && !isGuest && (
        <Button
          title={uploadingMedia ? 'Uploading image…' : 'Upload image from device'}
          variant="outline"
          size="sm"
          loading={uploadingMedia}
          onPress={() => {
            if ( typeof document === 'undefined' ) return;
            const input = document.createElement( 'input' );
            input.type = 'file';
            input.accept = 'image/jpeg,image/png,image/webp';
            input.onchange = async () => {
              const file = input.files?.[ 0 ];
              if ( !file ) return;
              setUploadingMedia( true );
              try {
                const ext = file.name.split( '.' ).pop() || 'jpg';
                const uploadedUrl = await communityRepository.uploadPostMedia(
                  user.id,
                  file,
                  ext,
                  file.type || 'image/jpeg'
                );
                setMediaUrl( uploadedUrl );
                useToastStore.getState().show( 'Image attached!', 'success' );
              } catch ( err ) {
                useToastStore.getState().show(
                  err instanceof Error ? err.message : 'Unable to upload image.',
                  'error'
                );
              } finally {
                setUploadingMedia( false );
              }
            };
            input.click();
          }}
        />
      )}

      {mediaUrl.trim().startsWith( 'https://' ) && (
        <Image
          source={{ uri: mediaUrl.trim() }}
          style={[ styles.previewImage, { borderColor: colors.borderSubtle } ]}
          resizeMode="cover"
        />
      )}

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>AUDIENCE VISIBILITY</Text>
        <View style={styles.chipWrap}>
          {( [
            { id: 'public', label: 'Public' },
            { id: 'followers', label: 'Followers' },
            { id: 'friends', label: 'Friends' },
            { id: 'group', label: 'Private Group' },
            { id: 'only_me', label: 'Only Me' },
          ] as { id: PostVisibility; label: string }[] ).map( ( vis ) => (
            <Chip
              key={vis.id}
              label={vis.label}
              selected={visibility === vis.id}
              onPress={() => setVisibility( vis.id )}
            />
          ) )}
        </View>
      </View>

      {visibility === 'group' && groups.length > 0 && (
        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>SELECT GROUP</Text>
          <View style={styles.chipWrap}>
            {groups.map( ( g ) => (
              <Chip
                key={g.id}
                label={g.name}
                selected={groupId === g.id}
                onPress={() => setGroupId( g.id )}
              />
            ) )}
          </View>
        </View>
      )}

      <Button
        title="Publish Post"
        onPress={() => void handlePublish()}
        loading={saving}
        style={{ width: '100%' }}
      />
    </FullScreenEditor>
  );
}

const styles = StyleSheet.create( {
  section: { gap: 6 },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  hint: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  textarea: { minHeight: 180 },
  previewImage: { width: '100%', height: 180, borderRadius: 12, borderWidth: 1 },
} );
