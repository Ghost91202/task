import React, {useCallback,useState} from 'react';
import {Alert,Image,PermissionsAndroid,Platform,TextInput,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {Card} from './ui/Card';
import {Chip} from './ui/Chip';
import {Button} from './ui/Button';
import {AppText as Text} from './ui/AppText';
import {useSettingsStore} from '../stores/settingsStore';
import {emptySpaces,spaceStats,type Spaces} from '../utils/studySpaces';
import {updateSpaces} from '../repositories/studySpaces';
import {studyArea,workspacePreview} from '../modules/digital-wellbeing';
import type {FocusSession, FocusInterruption} from '../types';

const standard = ['Home','Library','College','Office','Café','Coaching center'];
export function StudySpaces({owner,mode,sessions=[],events=[]}:{owner:string;mode:'timer'|'settings'|'report';sessions?:FocusSession[];events?:FocusInterruption[]}) {
  const {colors} = useSettingsStore();
  const router = useRouter();
  const [data,setData] = useState<Spaces>(emptySpaces);
  const [text,setText] = useState('');
  const [photo,setPhoto] = useState<string|null>(null);
  const [error,setError] = useState('');
  const [expanded,setExpanded] = useState(false);
  const save = useCallback((change?:(d:Spaces)=>Spaces) => {
    setError('');
    void updateSpaces(owner,change).then(setData).catch(()=>setError('Unable to access local study spaces.'));
  },[owner]);
  useFocusEffect(useCallback(()=>{save();return ()=>setPhoto(null);},[save]));
  const body={color:colors.textSecondary,fontSize:13,lineHeight:19};
  const title={color:colors.text,fontWeight:'700' as const};
  const row={flexDirection:'row' as const,flexWrap:'wrap' as const,gap:6};
  const select=(selected:string)=>save(d=>({...d,selected}));
  async function match(remember:boolean) {
    try {
      const access = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION);
      if (access !== 'granted') return setError('Choose a label manually. You can change access in Android settings.');
      const area = await studyArea();
      if (!area) return setError('No approximate area available. Choose a label manually.');
      if (remember && data.selected) save(d=>({...d,areas:{...d.areas,[area]:data.selected}}));
      else if (data.areas[area]) Alert.alert('Use '+data.areas[area]+'?', 'This is an approximate match. Nearby spaces can share an area.',[{text:'Cancel'},{text:'Use space',onPress:()=>select(data.areas[area])}]);
      else setError('No saved space nearby. Choose a label manually.');
    } catch { setError('Area unavailable. Choose a label manually.'); }
  }
  if (mode==='report') {
    const rows=spaceStats(data,sessions,events);
    return <Card style={{gap:10,marginVertical:12}}>
      <Text style={title}>Study Spaces</Text>
      {!rows.length && <Text style={body}>{error || 'Select a space before focusing to compare completed sessions here.'}</Text>}
      {rows.map(r=><View key={r.label} style={{gap:5}}>
        <Text style={title}>{r.label} · {Math.round(r.seconds/60)} min</Text>
        <View style={{backgroundColor:colors.surfaceSecondary,borderRadius:6}}>
          <View style={{backgroundColor:colors.accent,height:7,borderRadius:6,width:(r.seconds/rows[0].seconds*100+'%') as `${number}%`}}/>
        </View>
        <Text style={body}>{r.count} sessions · {Math.round(r.seconds/r.count/60)} min average · {r.interruptions} interruptions</Text>
        <Text style={body}>Most frequent start hour · {r.hours.indexOf(Math.max(...r.hours))}:00</Text>
      </View>)}
      <Text style={body}>Ranked by recorded focus time. Labels are self-reported and private to this device.</Text>
    </Card>;
  }
  return <View style={{gap:8,paddingVertical:8}}>
    {mode==='timer' && <Button size="sm" variant="outline" title={'Study space · '+(data.selected || 'Choose') }
      onPress={()=>setExpanded(!expanded)}/>}
    {(mode==='settings'||expanded) && <>
      <Text style={title}>Study Spaces</Text>
      <Text style={body}>This label applies to new sessions until changed. No location access needed.</Text>
      <View style={row}>{['',...standard,...data.custom].map(label=><Chip key={label} label={label||'Off'} selected={data.selected===label} onPress={()=>select(label)}/>)}</View>
      {!!error && <Text style={body}>{error}</Text>}
      {Platform.OS==='android' && Object.keys(data.areas).length>0 && <Button size="sm" variant="outline" title="Suggest from approximate area" onPress={()=>void match(false)}/>}
      {mode==='timer'? <Button size="sm" variant="ghost" title="Manage spaces and permissions" onPress={()=>router.push('/permissions' as never)}/> : <>
        <TextInput value={text} maxLength={40} onChangeText={setText} placeholder="Custom space name" placeholderTextColor={colors.textSecondary} style={{padding:12,color:colors.text,borderWidth:1,borderColor:colors.border,borderRadius:12}}/>
        <Button title="Add space" size="sm" disabled={!text.trim()} onPress={()=>{
          const label=text.trim();save(d=>({...d,selected:label,custom:[...standard,...d.custom].includes(label)?d.custom:[...d.custom,label]})); setText('');
        }}/>
        {Platform.OS==='android' && <>
          <Text style={body}>Remember a coarse area on this phone for optional suggestions. One lookup per tap. No background tracking. Saving another label nearby can replace the match.</Text>
          <Button size="sm" variant="outline" disabled={!data.selected} title="Remember this area" onPress={()=>void match(true)}/>
          <Text style={body}>{Object.keys(data.areas).length} areas saved · Keep session labels for</Text>
        </>}
        <View style={row}>{[7,30,90,365].map(days=><Chip key={days} label={days+' days'} selected={days===data.retention} onPress={()=>Alert.alert('Change retention?', 'Older session labels will be removed from this device.',[{text:'Cancel'},{text:'Apply',onPress:()=>save(d=>({...d,retention:days}))}])}/>)}</View>
        <Button title="Clear spaces and area history" variant="ghost" onPress={()=>Alert.alert('Clear local spaces?', 'Your focus sessions will stay intact.',[{text:'Cancel'},{text:'Clear',style:'destructive',onPress:()=>save(emptySpaces)}])}/>
        {Platform.OS==='android' && <>
          <Text style={title}>Workspace check-in</Text>
          <Text style={body}>Your camera app takes the photo. 7ask keeps a preview in memory only until you leave. Nothing is uploaded.</Text>
          {photo && <Image source={{uri:photo}} style={{height:155,borderRadius:16}} resizeMode="contain"/>}
          <Button title={photo?'Discard preview':'Open system camera'} variant="outline" onPress={()=>{if(photo)setPhoto(null);else void workspacePreview().then(value=>{setPhoto(value);if(!value)setError('No preview returned.');}).catch(()=>setError('Camera unavailable.'));}}/>
        </>}
      </>}
    </>}
  </View>;
}
