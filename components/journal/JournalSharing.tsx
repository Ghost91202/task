import React, {useEffect, useState} from 'react';
import {View} from 'react-native';
import {AppText} from '../ui/AppText';
import {Button} from '../ui/Button';
import {Chip} from '../ui/Chip';
import {Dialog} from '../ui/Dialog';
import {TextInputField} from '../ui/TextInput';
import {supabase} from '../../services/supabase/client';
import {communityRepository} from '../../repositories/communityRepository';
import {useAuthStore} from '../../stores/authStore';
import {useSettingsStore} from '../../stores/settingsStore';
import {shareText} from '../../utils/shareText';
import type {LearningNote} from '../../types';
import type {StudyGroup} from '../../types/social';
import {Spacing} from '../../theme/spacing';

const audiences = {friends:'Friends', followers:'Followers', group:'Group', selected:'Selected friend', public:'Community', link:'Access key'} as const;
export function JournalSharing({note,dirty}: {note:LearningNote; dirty:boolean}) {
  const {colors}=useSettingsStore();
  const userId = useAuthStore( state => state.user?.id );
  const [open,setOpen]=useState(false);
  const [audience,setAudience]=useState<keyof typeof audiences>('friends');
  const [recipient,setRecipient]=useState('');
  const [groups,setGroups]=useState<StudyGroup[]>([]);
  const [groupId,setGroupId]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [preview,setPreview]=useState(false);
  useEffect(() => {
    if ( !open || !userId || userId === 'guest_user' ) return;
    void communityRepository.getMyGroups( userId ).then( setGroups ).catch( () => {} );
  }, [ open, userId ] );
  const publish=async()=>{
    setBusy(true);
    try {
      const {data,error}=await supabase.rpc('publish_journal',{
        p_note:note.id,
        p_audience:audience,
        p_version:note.updated_at,
        p_recipient:recipient.trim().replace(/^@/,''),
        p_group:audience==='group'?groupId:null,
      });
      if(error) throw new Error(error.message);
      setPreview(false);
      setFeedback('Published. You can revoke access here.');
      const origin=process.env.EXPO_PUBLIC_JOURNAL_SHARE_ORIGIN;
      const base=origin?.startsWith('https://') ? origin.replace(/\/$/,'')+'/' : 'focus://';
      await shareText(note.title,base+'journal/shared?id='+note.id+(data?'\nAccess key (expires in seven days): '+data:''));
    } catch(e){setFeedback(e instanceof Error?e.message:'Unable to publish.');setPreview(false);}
    finally{setBusy(false);}
  };
  const revoke=async()=>{
    setBusy(true);
    try {
      const {error}=await supabase.rpc('unpublish_journal',{p_note:note.id});
      setFeedback(error?error.message:'Access revoked. Copies already saved by readers may remain.');
    } finally{setBusy(false);}
  };
  return <View style={{gap:Spacing.sm, width: '100%'}}>
    <Button variant="outline" title={open?'Close sharing':'Manage sharing'} onPress={()=>setOpen(!open)}/>
    {open && <>
      <AppText style={{color:colors.textSecondary}}>Choose who may read a copy of the saved entry. Publishing replaces previous access.</AppText>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:Spacing.xs, width: '100%'}}>{(Object.keys(audiences) as (keyof typeof audiences)[]).map(key=>
        <Chip key={key} label={audiences[key]} selected={audience===key} onPress={()=>setAudience(key)}/>)}</View>
      {audience==='selected' && <TextInputField label="Friend’s username" value={recipient} onChangeText={setRecipient}/>}
      {audience==='group' && (
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:Spacing.xs}}>
          {groups.length === 0 ? (
            <AppText style={{color:colors.textSecondary}}>Join or create a study group first.</AppText>
          ) : (
            groups.map( g => <Chip key={g.id} label={g.name} selected={groupId === g.id} onPress={() => setGroupId( g.id )} /> )
          )}
        </View>
      )}
      {audience==='link' && <AppText style={{color:colors.textSecondary}}>Not end-to-end encrypted — signed-in readers can forward the key. It expires in 7 days.</AppText>}
      <Button
        title={dirty?'Save changes before publishing':'Preview publication'}
        disabled={dirty||busy||(audience==='selected'&&!recipient.trim())||(audience==='group'&&!groupId)}
        onPress={()=>setPreview(true)}
      />
      <Button title="Revoke access" variant="outline" disabled={busy} onPress={()=>void revoke()}/>
      {!!feedback && <AppText style={{color:colors.text}}>{feedback}</AppText>}
    </>}
    <Dialog visible={preview} title={'Share with '+(audience==='selected'?recipient:audiences[audience])+'?'}
      confirmLabel="Publish" loading={busy} onConfirm={()=>void publish()} onClose={()=>setPreview(false)}>
      <AppText style={{fontWeight:'700',color:colors.text}}>{note.title}</AppText>
      <AppText style={{color:colors.text}}>{note.content}</AppText>
    </Dialog>
  </View>;
}
