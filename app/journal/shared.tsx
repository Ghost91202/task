import React, {useCallback,useState} from 'react';
import {ScrollView,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useLocalSearchParams,useRouter} from 'expo-router';
import {supabase} from '../../services/supabase/client';
import {useSettingsStore} from '../../stores/settingsStore';
import {useAuthStore} from '../../stores/authStore';
import {AppText} from '../../components/ui/AppText';
import {Button} from '../../components/ui/Button';
import {TextInputField} from '../../components/ui/TextInput';
import {Spacing} from '../../theme/spacing';

export default function SharedJournal() {
  const {id}=useLocalSearchParams<{id:string}>();
  const user=useAuthStore(state=>state.user?.id);
  return <Reader key={user+id} id={id} />;
}

function Reader({id}:{id:string}) {
  const router=useRouter();
  const {colors}=useSettingsStore();
  const [key,setKey]=useState('');
  const [request,setRequest]=useState({token:''});
  const [entry,setEntry]=useState<{title:string;content:string}|null>(null);
  const [message,setMessage]=useState('Opening journal…');
  useFocusEffect(useCallback(()=>{
    let active=true;
    void supabase.rpc('read_shared_journal',{p_note:id,p_token:request.token}).then(({data,error})=>{
      if(!active)return;
      setEntry(error?null:data?.[0]??null);
      setMessage(error?'Unable to open this journal.':'Access requires the selected audience or a valid key.');
    });
    return ()=>{active=false;};
  },[id,request]));
  return <SafeAreaView style={{flex:1,backgroundColor:colors.background}}>
    <ScrollView contentContainerStyle={{padding:Spacing.lg,gap:Spacing.md}} keyboardShouldPersistTaps="handled">
      <Button title="Back" variant="ghost" onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')}/>
      {entry?<><AppText style={{color:colors.text,fontWeight:'700',fontSize:24}}>{entry.title}</AppText>
        <AppText selectable style={{color:colors.text}}>{entry.content}</AppText></>:<View style={{gap:Spacing.md}}>
        <AppText style={{color:colors.text}}>{message}</AppText>
        <TextInputField label="Access key" secureTextEntry autoCapitalize="none" value={key} onChangeText={setKey}/>
        <Button title="Open journal" onPress={()=>setRequest({token:key.trim()})}/>
      </View>}
    </ScrollView>
  </SafeAreaView>;
}
