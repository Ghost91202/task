import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useSettingsStore } from '../../stores/settingsStore';
import { useAvatarStore } from '../../stores/avatarStore';
import { getTimeOfDayPeriod } from '../../utils/avatarEngine';
import { AppText as Text } from '../ui/AppText';
import { CompanionAvatar } from './CompanionAvatar';

const skies = {
  night: ['#201e45', '#49427a', '#e4ddff'],
  morning: ['#34435c', '#dd8569', '#ffe5a2'],
  afternoon: ['#15495d', '#449394', '#ffecab'],
  evening: ['#482c4b', '#c7636b', '#ffd89b'],
};

export function DailyWorkspace({hour, tasks, minutes, onCustomize, onTap, onFocus, onAdd, active}: {
  hour:number; tasks:number; minutes:number; active:boolean;
  onCustomize:()=>void; onTap:()=>void; onFocus:()=>void; onAdd:()=>void;
}) {
  const {avatarId, avatarEnabled, experienceMode} = useSettingsStore();
  const state = useAvatarStore(s=>s.state);
  const message = useAvatarStore(s=>s.message);
  const period = getTimeOfDayPeriod(hour);
  const [wall, sky, light] = skies[period];
  const leaves = Math.min(7, tasks + Math.floor(minutes / 10));
  const cozy = experienceMode === 'comfort';
  return <View style={{backgroundColor:wall,borderRadius:cozy?32:22,overflow:'hidden',marginBottom:16}}>
    <View style={{height:cozy?154:126}}>
      <Svg width="100%" height="100%" viewBox="0 0 340 126" preserveAspectRatio="none">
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
      </Svg>
      {avatarEnabled && <View style={{position:'absolute',left:18,bottom:6}}>
        <CompanionAvatar personaId={avatarId} state={state} size={cozy?128:106} interactive onPress={onTap}/>
      </View>}
    </View>
    <View style={{padding:16,gap:12}}>
      <TouchableOpacity disabled={!avatarEnabled} onPress={onCustomize} accessibilityRole="button" accessibilityLabel="Customize companion">
        <Text style={{color:light,fontWeight:'700',fontSize:13}}>{minutes} min focused   ·   {tasks} {tasks === 1 ? 'task' : 'tasks'} done today</Text>
        {avatarEnabled && !!message && <Text numberOfLines={2} style={{color:'white',marginTop:5,fontSize:cozy?17:14}}>{message}</Text>}
      </TouchableOpacity>
      <View style={{flexDirection:'row',gap:12}}>
        {['Focus','Task'].map((key,i)=><TouchableOpacity key={key} accessibilityRole="button" onPress={i?onAdd:onFocus} style={{flex:i?1:1.45,minHeight:46,borderRadius:16,backgroundColor:i?'#ffffff24':light,justifyContent:'center',alignItems:'center'}}>
          <Text style={{fontWeight:'700',color:i?'white':wall}}>{i?'+ Task':active?'Open timer':'Start focus'}</Text>
        </TouchableOpacity>)}
      </View>
    </View>
  </View>;
}
