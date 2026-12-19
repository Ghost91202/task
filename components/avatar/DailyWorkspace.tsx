import React, {useEffect,useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useAuthStore} from '../../stores/authStore';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useSettingsStore } from '../../stores/settingsStore';
import { useAvatarStore } from '../../stores/avatarStore';
import { useTasklingStore } from '../../stores/tasklingStore';
import { getTimeOfDayPeriod } from '../../utils/avatarEngine';
import { AppText as Text } from '../ui/AppText';
import { CompanionAvatar } from './CompanionAvatar';
import { AvatarRig } from '../taskling/AvatarRig';

const skies = {
  night: ['#15211D', '#294038', '#D8B477'],
  morning: ['#192C26', '#6F8F7D', '#F2DFB6'],
  afternoon: ['#192C26', '#7BA08C', '#F6E8C6'],
  evening: ['#1E2A26', '#6E7A73', '#E6C690'],
};

const scenes = ['Aura Sanctuary','Zen Garden','Focus Galaxy','Forest Retreat','Rainy Café','Minimal Studio'];
const palettes = [
  [],['#1E3A33','#95BBA2','#E8D2A2'],['#1F2438','#444B6E','#E6CEAA'],
  ['#16322D','#7BA390','#E4CC93'],['#2A3033','#6E7C7E','#EBD0A4'],['#24312C','#A9BEB0','#F1E7CF']
];

export function DailyWorkspace({hour, tasks, minutes, onCustomize, onTap, onFocus, onAdd, active}: {
  hour:number; tasks:number; minutes:number; active:boolean;
  onCustomize:()=>void; onTap:()=>void; onFocus:()=>void; onAdd:()=>void;
}) {
  const {avatarId, avatarEnabled, experienceMode} = useSettingsStore();
  const state = useAvatarStore(s=>s.state);
  const message = useAvatarStore(s=>s.message);
  const tasklingIdentity = useTasklingStore(s=>s.snapshot?.identity);
  const period = getTimeOfDayPeriod(hour);
  const owner=useAuthStore(s=>s.user?.id ?? 'guest_user');
  const key='workspace.v1:'+owner;
  const [scene,setScene]=useState(0);
  const [small,setSmall]=useState(false);
  const [editing,setEditing]=useState(false);
  useEffect(()=>{
    let live=true;
    void AsyncStorage.getItem(key).then(raw=>{
      if (!live || !raw) return;
      const config=JSON.parse(raw);
      if (Number.isInteger(config.scene) && scenes[config.scene]) setScene(config.scene);
      setSmall(!!config.small);
    }).catch(()=>{});
    return ()=>{live=false;};
  },[key]);
  const choose=(n:number,compact:boolean)=>{
    setScene(n);setSmall(compact);
    void AsyncStorage.setItem(key,JSON.stringify({scene:n,small:compact})).catch(()=>{});
  };
  const [wall, sky, light] = scene ? palettes[scene] : skies[period];
  const leaves = Math.min(7, tasks + Math.floor(minutes / 10));
  const cozy = experienceMode === 'comfort';
  return <View style={{backgroundColor:wall,borderRadius:cozy?30:26,overflow:'hidden',marginBottom:18,borderWidth:1,borderColor:'#ffffff14'}}>
    <View style={{height:small?92:cozy?162:144}}>
      <Svg width="100%" height="100%" viewBox="0 0 340 126" preserveAspectRatio="none">
        {scene===1 || scene===3 ? <>
          <Rect width={340} height={126} fill={sky}/>
          <Circle cx={255} cy={31} r={20} fill={light}/>
          <Path d="M0 84Q42 12 114 61T231 68T340 46V126H0Z" fill="#608E7D"/>
          <Path d="M0 95Q86 49 176 88T340 73V126H0Z" fill={wall}/>
          {scene===1?<><Ellipse cx={206} cy={98} rx={77} ry={17} fill="#96CBC5"/>
            <Path d="M126 90Q181 46 239 90M126 82Q181 38 239 82" stroke="#C67752" strokeWidth={5} fill="none"/>
            <Path d="M278 82V38Q302 41 296 63M278 48Q246 49 253 69" stroke="#594647" strokeWidth={6} fill="none"/>
            <Ellipse cx={278} cy={37} rx={41} ry={17} fill="#EAC1B7"/></>:null}
          {Array.from({length:leaves},(_,i)=><Path key={i} d={'M'+(134+i*28)+' 111l12 -'+(28+i%3*10)+' 12 '+(28+i%3*10)+'Z'} fill={i%2?'#B4D9AB':'#82BE93'}/>)}
        </>:scene===2?<>
          <Circle cx={252} cy={56} r={34} fill="#C59CCF"/>
          <Ellipse cx={252} cy={56} rx={62} ry={14} fill="none" stroke={light} strokeWidth={3} transform="rotate(-24 252 56)"/>
          <Circle cx={168} cy={82} r={12} fill="#78B4C9"/>
          {Array.from({length:leaves},(_,i)=><Circle key={i} cx={125+i*29} cy={15+(i*37)%88} r={3} fill="#FFE7AE"/>)}
        </>:<>
        <Rect x={168} y={12} width={151} height={94} rx={18} fill={sky}/>
        <Circle cx={272} cy={39} r={17} fill={light}/>
        {period==='night' && <Circle cx={265} cy={34} r={15} fill={sky}/>}
        <Path d="M168 86 Q196 38 240 74 T319 60 V107 H168Z" fill={wall} opacity={0.46}/>
        <Path d="M235 12V107 M168 60H319" stroke={wall} strokeWidth={5}/>
        <Rect x={0} y={104} width={340} height={22} fill="#bd7e64"/>
        <Path d="M0 114H340" stroke="#985f53" strokeWidth={4}/>
        {Array.from({length:Math.min(5,Math.floor(minutes/15))},(_,i)=><Rect key={i} x={140+i%2*6} y={96-i*8} width={66} height={8} rx={3} fill={['#edb78e','#adc6ff','#f28e90'][i%3]}/>)}
        <Path d="M277 83H306L301 105H282Z" fill="#ffbf91"/>
        <Path d={`M291 84v-${8+leaves*7}`} stroke="#a4e3ab" strokeWidth={3}/>
        {Array.from({length:leaves+1},(_,i)=><Ellipse key={i} cx={291+(i%2?9:-9)} cy={76-i*7} rx={12} ry={5} fill={i%2?'#80cba2':'#b6edac'} transform={`rotate(${i%2?-30:30} 291 ${76-i*7})`}/>)}
        {scene===4 && <>
          {Array.from({length:20},(_,i)=><Path key={i} d={'M'+(178+(i*29)%134)+' '+(16+(i*11)%70)+'l-3 8'} stroke="#EAF2FF" opacity={0.7}/>)}
          <Path d="M103 81H135V97Q135 105 119 105T103 97Z" fill={light}/>
          <Path d="M134 84Q150 91 134 97M115 76q-6 -5 0 -10" stroke={light} strokeWidth={3} fill="none"/>
        </>}
        {scene===5 && <><Rect x={119} y={37} width={141} height={66} rx={8} fill={wall}/>
          <Rect x={125} y={43} width={129} height={52} rx={4} fill="#ECF4EF"/>
          <Rect x={139} y={68} height={6} width={leaves*14} rx={3} fill="#639C90"/></>}
        </>}
      </Svg>
      {avatarEnabled && <View style={{position:'absolute',left:18,bottom:6}}>
        {tasklingIdentity ? (
          <AvatarRig
            appearance={tasklingIdentity.appearance}
            stage={tasklingIdentity.growthStage}
            animation={state === 'focusing' || state === 'studying' ? 'studying' : state === 'celebrating' ? 'celebrating' : state === 'sleeping' ? 'sleeping' : 'waving'}
            size={small?74:cozy?124:104}
            interactive
            onTap={onTap}
          />
        ) : (
          <CompanionAvatar personaId={avatarId} state={state} size={small?74:cozy?128:106} interactive onPress={onTap}/>
        )}
      </View>}
    </View>
    <View style={{paddingHorizontal:18,paddingTop:12,paddingBottom:18,gap:12}}>
      <TouchableOpacity accessibilityRole="button" onPress={()=>setEditing(!editing)} style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingVertical:2}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <View style={{width:6,height:6,borderRadius:3,backgroundColor:light}}/>
          <Text style={{color:'#F6F5EF',fontWeight:'700',fontSize:14,letterSpacing:0.2}}>{scenes[scene]}</Text>
        </View>
        <Text style={{color:light,fontSize:12,fontWeight:'600'}}>{editing?'Done':'Scene'}</Text>
      </TouchableOpacity>
      {editing && <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {scenes.concat(small?'Expand':'Compact').map((label,i)=><TouchableOpacity key={label} accessibilityRole="button" onPress={()=>i===scenes.length?choose(scene,!small):choose(i,small)}
          style={{paddingHorizontal:14,paddingVertical:10,backgroundColor:i===scene?light:'#FFFFFF1A',borderRadius:999,marginRight:8}}>
          <Text style={{color:i===scene?wall:'#F6F5EF',fontSize:12,fontWeight:'600'}}>{label}</Text></TouchableOpacity>)}
      </ScrollView>}
      <TouchableOpacity disabled={!avatarEnabled} onPress={onCustomize} accessibilityRole="button" accessibilityLabel="Customize companion">
        <Text style={{color:light,fontWeight:'700',fontSize:13,letterSpacing:0.2}}>{minutes} min focused   ·   {tasks} {tasks === 1 ? 'task' : 'tasks'} done</Text>
        {avatarEnabled && !!message && <Text numberOfLines={2} style={{color:'#F6F5EF',opacity:0.9,marginTop:5,fontSize:cozy?16:13.5,lineHeight:cozy?22:19}}>{message}</Text>}
      </TouchableOpacity>
      <View style={{flexDirection:'row',gap:10}}>
        {['Focus','Task'].map((key,i)=><TouchableOpacity key={key} accessibilityRole="button" onPress={i?onAdd:onFocus} style={{flex:i?1:1.65,minHeight:48,borderRadius:16,backgroundColor:i?'#ffffff1A':light,borderWidth:i?1:0,borderColor:'#ffffff24',justifyContent:'center',alignItems:'center'}}>
          <Text style={{fontWeight:'700',fontSize:14,color:i?'#F6F5EF':wall}}>{i?'+ Task':active?'Open focus timer':'Start focus'}</Text>
        </TouchableOpacity>)}
      </View>
    </View>
  </View>;
}
