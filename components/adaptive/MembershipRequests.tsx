import React,{useCallback,useState} from 'react';
import {View} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {Button} from '../ui/Button';
import {AppText} from '../ui/AppText';
import {useSettingsStore} from '../../stores/settingsStore';
import {supabase} from '../../services/supabase/client';

type Kind='room'|'group';
type RequestRow={id:string;requester_id:string;status:string;created_at:string};
export async function requestAccess(kind:Kind,target:string){
  const {data,error}=await supabase.rpc('request_adaptive_access',{kind,target});
  if(error || !data) throw Error('A request could not be saved. Check your connection or contact the host.');
}

export function MembershipRequests({kind,target}:{kind:Kind;target:string}){
  const colors=useSettingsStore(s=>s.colors);
  const [rows,setRows]=useState<RequestRow[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const lastLoad=React.useRef(0);
  const load=useCallback(()=>{
    const generation=++lastLoad.current;
    void supabase.from('domain_join_requests').select('id,requester_id,status,created_at')
      .eq('target_type',kind).eq('target_id',target).in('status',['pending','approved'])
      .order('created_at',{ascending:false}).limit(50).then(result=>{
        if(generation!==lastLoad.current)return;
        setRows(result.data??[]);
        setError(result.error?'Requests unavailable.':'');
      });
  },[kind,target]);
  useFocusEffect(useCallback(()=>{load();return ()=>{lastLoad.current++};},[load]));
  async function review(request:string,decision:'approved'|'rejected'|'revoked'){
    setBusy(true);
    try{
      const result=await supabase.rpc('review_adaptive_access',{request,decision});
      if(result.error)throw result.error;
      load();
    }catch{setError('Unable to apply this decision. Refresh and check eligibility.')}
    finally{setBusy(false)}
  }
  return <View style={{gap:10,paddingVertical:12}}>
    <AppText style={{color:colors.text,fontWeight:'700'}}>Membership requests</AppText>
    {!!error&&<AppText style={{color:colors.danger}}>{error}</AppText>}
    {rows.map(row=><View key={row.id} style={{padding:12,gap:8,borderRadius:14,backgroundColor:colors.surfaceSecondary}}>
      <AppText style={{color:colors.text}}>Account {row.requester_id} · {new Date(row.created_at).toLocaleDateString()}</AppText>
      {row.status==='pending'?<>
        <Button title="Approve" disabled={busy} onPress={()=>void review(row.id,'approved')}/>
        <Button title="Reject" variant="outline" disabled={busy} onPress={()=>void review(row.id,'rejected')}/>
      </>:<Button title="Revoke membership" variant="outline" disabled={busy} onPress={()=>void review(row.id,'revoked')}/>}
    </View>)}
    <Button title="Refresh requests" variant="outline" size="sm" onPress={()=>load()}/>
  </View>
}
