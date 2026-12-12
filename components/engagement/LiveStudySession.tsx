import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, View} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {supabase} from '../../services/supabase/client';
import {subscribeManagedPostgresChannel} from '../../services/supabase/managedChannel';
import {useSettingsStore} from '../../stores/settingsStore';
import {AppText} from '../ui/AppText';
import {Button} from '../ui/Button';
import {TextInputField} from '../ui/TextInput';
import {Spacing} from '../../theme/spacing';

interface Message {id:string; user_id:string; content:string}
interface Clock {deadline:number | null; chat:boolean}
export function LiveStudySession({roomId, host, userId}: {roomId:string; host:boolean; userId:string}) {
  const {colors}=useSettingsStore();
  const [clock,setClock]=useState<Clock|null>(null);
  const [now,setNow]=useState(Date.now);
  const [error,setError]=useState('');
  const [messages,setMessages]=useState<Message[]>([]);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const tickRef = useRef<() => Promise<void>>( async () => {} );

  useFocusEffect(useCallback(()=>{
    let active=true, pending=false;
    const tick=async()=>{
      if(pending || AppState.currentState==='background') return;
      pending=true;
      try {
        const {data,error:failure}=await supabase.rpc('study_room_tick',{p_room:roomId});
        if(failure) throw failure;
        if(!active) return;
        const remaining=data.ends_at ? Date.parse(data.ends_at)-Date.parse(data.server_time) : null;
        setClock({deadline:remaining===null?null:Date.now()+remaining,chat:data.chat_enabled});
        if(data.chat_enabled) {
          const response=await supabase.from('room_messages').select('id,user_id,content')
            .eq('room_id',roomId).order('created_at',{ascending:false}).limit(25);
          if(response.error) throw response.error;
          if(active) setMessages((response.data??[]).reverse());
        }
        if(active) setError('');
      } catch {
        if(active) { setMessages([]); setError('Room updates unavailable. Reconnecting…'); }
      } finally {pending=false;}
    };
    tickRef.current = tick;
    void tick();
    const heartbeat=setInterval(()=>void tick(),15000);
    const display=setInterval(()=>setNow(Date.now()),1000);
    const subscription=AppState.addEventListener('change',state=>{if(state==='active') void tick();});
    return ()=>{
      active=false;
      clearInterval(heartbeat);clearInterval(display);subscription.remove();
      void supabase.rpc('exit_study_presence',{p_room:roomId}).then(()=>{});
    };
  },[roomId]));

  useEffect(() => {
    return subscribeManagedPostgresChannel({
      baseTopic: `room-live-${roomId}`,
      bindings: [
        {
          event: '*',
          schema: 'public',
          table: 'room_messages',
          filter: `room_id=eq.${roomId}`,
          onChange: () => {
            void tickRef.current();
          },
        },
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'focus_rooms',
          filter: `id=eq.${roomId}`,
          onChange: () => {
            void tickRef.current();
          },
        },
      ],
      onStatus: (status) => {
        if (status === 'SUBSCRIBED') {
          void tickRef.current();
        }
      },
    });
  }, [roomId]);

  const act=async(kind:'start'|'send'|'reset'|'toggle_chat')=>{
    setBusy(true);
    try {
      const response = kind === 'start'
        ? await supabase.rpc('study_room_tick', { p_room: roomId, p_start: true })
        : kind === 'reset'
          ? await supabase.rpc('focus_room_host_action', { p_room: roomId, p_action: 'reset_timer' })
          : kind === 'toggle_chat'
            ? await supabase.rpc('focus_room_host_action', { p_room: roomId, p_action: 'toggle_chat', p_chat_enabled: !clock?.chat })
            : await supabase.from('room_messages').insert({ room_id: roomId, user_id: userId, content: draft.trim() });
      if(response.error) throw response.error;
      if(kind==='send') setDraft('');
      await tickRef.current();
    } catch {setError(kind==='send'?'Message was not sent. Your draft is here.':'Could not update the study room.');}
    finally {setBusy(false);}
  };
  const seconds=clock?.deadline ? Math.max(0,Math.ceil((clock.deadline-now)/1000)) : 0;
  return <View style={{gap:Spacing.sm}}>
    <AppText style={{color:colors.text,fontSize:28,fontWeight:'700'}}>{seconds
      ? Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
      : !clock?'Connecting…':clock.deadline?'Session complete':'Ready to study'}</AppText>
    {error ? <AppText style={{color:colors.danger}}>{error}</AppText>:null}
    {host && clock && (
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:Spacing.xs}}>
        {!seconds && <Button title="Start shared timer" size="sm" loading={busy} onPress={()=>void act('start')}/>}
        {seconds > 0 && <Button title="Reset room timer" size="sm" variant="outline" loading={busy} onPress={()=>void act('reset')}/>}
        <Button title={clock.chat ? 'Pause room chat' : 'Enable room chat'} size="sm" variant="ghost" loading={busy} onPress={()=>void act('toggle_chat')}/>
      </View>
    )}
    {clock?.chat && !error && messages.map(message=><AppText key={message.id} style={{color:colors.text}}>
      {message.user_id===userId?'You':'Study partner'} · {message.content}</AppText>)}
    {clock?.chat && <><TextInputField label="Room message" value={draft} onChangeText={setDraft} maxLength={1000}/>
      <Button title="Send message" variant="outline" disabled={!draft.trim()} loading={busy} onPress={()=>void act('send')}/></>}
  </View>;
}
