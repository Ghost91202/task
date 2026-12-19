import React,{useCallback,useState} from 'react';
import {AppState,Linking,PermissionsAndroid,Platform,ScrollView} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useRouter} from 'expo-router';
import {useAuthStore} from '../stores/authStore';
import {useSettingsStore} from '../stores/settingsStore';
import {getPermissionHealth,openAppInfoSettings,openNotificationSettings,openUsageAccessSettings} from '../modules/digital-wellbeing';
import {Button} from '../components/ui/Button';
import {AppText as Text} from '../components/ui/AppText';
import {Card} from '../components/ui/Card';
import {StudySpaces} from '../components/StudySpaces';

export default function PermissionCenter(){
  const router=useRouter();
  const owner=useAuthStore(s=>s.user?.id || 'guest_user');
  const colors=useSettingsStore(s=>s.colors);
  const [status,setStatus]=useState<Record<string,string>>({});
  useFocusEffect(useCallback(()=>{
    let live=true;
    const read=async()=>{
      if(Platform.OS!=='android') return;
      const [h,mic,area]=await Promise.all([getPermissionHealth(),PermissionsAndroid.check('android.permission.RECORD_AUDIO'),PermissionsAndroid.check('android.permission.ACCESS_COARSE_LOCATION')]);
      const label=(v:boolean)=>v?'Allowed':'Off';
      if(live)setStatus({'Shield':!h.advancedAvailable?'Standard build':h.accessibilityConnected?'Connected':h.accessibilityEnabled?'Disconnected':'Off','Usage Access':label(h.usageAccessEnabled),'Notifications':label(h.notificationEnabled),'Microphone':label(mic),'Approximate location':label(area),'Exact alarms':label(h.exactAlarmAccess)});
    };
    const refresh=()=>void read().catch(()=>{if(live)setStatus({});});
    refresh();
    const sub=AppState.addEventListener('change',state=>{if(state==='active')refresh();});
    return ()=>{live=false;sub.remove();};
  },[]));
  const settings=()=>void Linking.openSettings().catch(openAppInfoSettings);
  const rows:[string,string,()=>void][]=[
    ['Shield','Selected app launches only. Redirect counts stay local. Review consent or turn off protection in Wellbeing.',()=>router.push('/(tabs)/timer?view=wellbeing' as never)],
    ['Usage Access','Daily limits use app activity and local summaries. Revoke in Usage Access.',openUsageAccessSettings],
    ['Microphone','Tap record in chat to make a voice message. Only send recordings you want to share.',settings],
    ['Approximate location','Optional area matching for Study Spaces. No background location or precise access.',settings],
    ['Notifications','Reminders and timer alerts use Android notifications. Manage each channel in settings.',openNotificationSettings],
    ['Exact alarms','For time-sensitive alarms. Revoke under Special app access → Alarms and reminders.',openAppInfoSettings],
  ];
  return <SafeAreaView style={{flex:1,backgroundColor:colors.background}}><ScrollView contentContainerStyle={{padding:20,gap:14,paddingBottom:90}} keyboardShouldPersistTaps="handled">
    <Button title="Back" variant="ghost" size="sm" onPress={()=>router.back()}/>
    <Text style={{fontSize:26,fontWeight:'700',color:colors.text}}>Permission Center</Text>
    <Text style={{color:colors.textSecondary}}>All optional. Change access in Android settings at any time. Manual focus stays available.</Text>
    <StudySpaces mode="settings" key={owner} owner={owner}/>
    {Platform.OS==='android' && rows.map(([name,description,open])=><Card key={name} style={{gap:9}}>
      <Text style={{color:colors.text,fontWeight:'700'}}>{name} · {status[name]??'Unchecked'}</Text>
      <Text style={{color:colors.textSecondary,lineHeight:20}}>{description}</Text>
      <Button title={'Manage '+name} variant="outline" size="sm" onPress={open}/>
    </Card>)}
  </ScrollView></SafeAreaView>;
}
