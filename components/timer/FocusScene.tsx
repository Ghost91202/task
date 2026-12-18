import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSceneMotion } from '../motion/useSceneMotion';

export const scenes = {
  cafe: ['Rainy Café', '#253449', '#ffd396'],
  forest: ['Deep Forest', '#113e3b', '#bde8ae'],
  space: ['Space Journey', '#24214a', '#d6c5ff'],
  garden: ['Zen Garden', '#533c55', '#ffd1b4'],
  library: ['Cozy Library', '#492f31', '#ffc888'],
  minimal: ['Minimal Focus', '#141821', '#c6d8ff'],
} as const;
export type Scene = keyof typeof scenes;

const marks = Array.from({length: 16}, (_,i) => i);
export function FocusScene({scene, progress, still, height = 110}: {
  scene: Scene; progress: number; still: boolean; height?: number;
}) {
  const motion = useSceneMotion() && !still;
  const drift = useSharedValue(0);
  useEffect(() => {
    drift.value = motion ? withRepeat(withTiming(1, {duration: scene === 'cafe' ? 1200 : 3600}), -1, true) : 0;
    return () => cancelAnimation(drift);
  }, [motion, scene, drift]);
  const movement = useAnimatedStyle(() => ({
    transform: [{translateY: (drift.value - 0.5) * (scene === 'cafe' ? 18 : 7)}],
  }));
  const [,bg,light] = scenes[scene];
  const p = Math.max(0, Math.min(1, progress));
  return <View pointerEvents="none" style={{height, overflow:'hidden', backgroundColor:bg, borderRadius:20}}>
    <Svg width="100%" height="100%" viewBox="0 0 340 120" preserveAspectRatio="none">
      {scene === 'forest' && <>
        <Circle cx={173} cy={80-49*p} r={29} fill={light}/>
        {[0,1].map(layer => marks.map(i => {
          const x = i*24 + 9*layer;
          const y = 14+Math.sin(i*1.4)*15+layer*23+45*Math.sin(i*0.22);
          return <Path key={i} fill={layer ? '#072924':'#287163'} d={`M${x} ${y} l-30 99 h60 Z`}/>;
        }))}
      </>}
      {scene === 'space' && <>
        {marks.map(i=><Circle key={i} cx={i*23} cy={9+i*53%95} r={i%3+0.5} fill={light}/>)}
        <Circle cx={265} cy={58} r={34} fill="#af89e3"/>
        <Ellipse cx={265} cy={58} rx={59} ry={10} transform="rotate(-23 265 58)" stroke={light} strokeWidth={4} fill="none"/>
      </>}
      {scene === 'garden' && <>
        <Circle cx={240} cy={45} r={34} fill={light}/>
        <Path d="M0 60 Q80 25 148 72 T340 64 V120 H0Z" fill="#a87183"/>
        {[0,1,2,3].map(i=><Ellipse key={i} cx={116} cy={91-i*16} rx={43-9*i} ry={10} fill={i%2?'#46384d':'#302c40'}/>)}
      </>}
      {scene === 'cafe' && <>
        <Path d="M0 34H340 M90 0V120 M260 0V120" stroke="#56728b" strokeWidth={5}/>
        <Rect y={94} width={340} height={26} fill="#714944"/>
        <Circle cx={199} cy={72} r={13} stroke={light} strokeWidth={6} fill="none"/>
        <Path d="M134 51 H194 Q194 96 166 96 Q134 96 134 51" fill={light}/>
        <Ellipse cx={164} cy={52} rx={29} ry={5} fill="#644237"/>
      </>}
      {scene === 'library' && <>
        {marks.map(i=><Rect key={i} x={i*22} y={20+i*13%35} width={18} height={80} rx={3} fill={['#a65847','#786380','#b18754','#5a8680'][i%4]}/>)}
        <Path d="M0 91 H340 V120 H0Z" fill="#301f28"/>
        <Path d="M170 79 Q134 56 87 69 L75 100 Q128 90 170 109 Q221 90 265 100 L253 69 Q209 56 170 79" fill={light}/>
      </>}
      {scene === 'minimal' && <Path d="M28 60H312" stroke="#505769" strokeWidth={2}/>}
    </Svg>
    <Animated.View style={[StyleSheet.absoluteFill,movement]}>
      <Svg width="100%" height="100%" viewBox="0 0 340 120" preserveAspectRatio="none">
        {scene === 'cafe' && marks.map(i=><Path key={i} d={`M${12+i*21} ${i*31%74}l-5 13`} stroke="#b9dfff" strokeWidth={2}/>)}
        {scene === 'space' ? <Path d={`M${28+p*175} ${84-p*50}l28 -8 -19 19 -1 -9Z`} fill="#fff"/>
          : scene === 'minimal' ? <Circle cx={28+p*284} cy={60} r={7} fill={light}/>
          : marks.slice(0,3+Math.floor(p*13)).map(i=><Circle key={i} cx={22+i*71%304} cy={18+i*17%68} r={2+i%3} fill={light} opacity={0.8}/>)}
      </Svg>
    </Animated.View>
  </View>;
}
