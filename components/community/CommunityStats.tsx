import React, {useEffect, useState} from 'react';
import {ActivityIndicator, View} from 'react-native';
import {AppText as Text} from '../ui/AppText';
import {Card} from '../ui/Card';
import {Chip} from '../ui/Chip';
import {Button} from '../ui/Button';
import {EmptyState} from '../ui/EmptyState';
import {getCommunityLeaderboard,getCommunityWorldActivity,type CommunityLeaderboardEntry,type CommunityWorldActivity} from '../../repositories/communityRepository';
import {useSettingsStore} from '../../stores/settingsStore';
import {Spacing} from '../../theme/spacing';

export function CommunityStats({mode}: {mode:'leaderboard'|'world'}) {
  const {colors}=useSettingsStore();
  const [metric,setMetric]=useState<'focus'|'xp'>('focus');
  const [timeframe,setTimeframe]=useState<'today'|'week'|'month'|'all'>('week');
  const [rows,setRows]=useState<CommunityLeaderboardEntry[]>([]);
  const [world,setWorld]=useState<CommunityWorldActivity|null>(null);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    const loadingTimer=setTimeout(()=>{setBusy(true);setError(null);},0);
    const request=mode==='leaderboard'?getCommunityLeaderboard(metric,timeframe):getCommunityWorldActivity();
    void request.then(result=>{if(!active)return;if(mode==='leaderboard')setRows(result as CommunityLeaderboardEntry[]);else setWorld(result as CommunityWorldActivity);})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:'Community data is temporarily unavailable.');})
      .finally(()=>{if(active)setBusy(false);});
    return()=>{active=false;clearTimeout(loadingTimer);};
  },[metric,mode,timeframe,retry]);
  if (mode==='leaderboard') return <View style={{gap:Spacing.md}}>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:Spacing.xs}}>{(['focus','xp'] as const).map(value=><Chip key={value} label={value==='focus'?'Focus time':'XP'} selected={metric===value} onPress={()=>setMetric(value)}/>)}</View>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:Spacing.xs}}>{(['today','week','month','all'] as const).map(value=><Chip key={value} label={value==='all'?'All time':value[0].toUpperCase()+value.slice(1)} selected={timeframe===value} onPress={()=>setTimeframe(value)}/>)}</View>
    {busy?<ActivityIndicator color={colors.accent}/>:error?<Card variant="outlined" style={{padding:Spacing.md,gap:Spacing.sm}}><Text style={{color:colors.textSecondary}}>{error}</Text><Button title="Retry" size="sm" variant="outline" onPress={()=>setRetry(value=>value+1)}/></Card>:rows.length===0?<EmptyState icon="🏅" title="No leaderboard scores yet" description="Opted-in accounts with verified focus or XP activity appear here."/>:
      <View style={{gap:Spacing.xs}}>{rows.map(row=><Card key={row.user_id} variant="outlined" style={{padding:Spacing.md,flexDirection:'row',alignItems:'center',gap:Spacing.md}}><Text style={{color:colors.accent,fontWeight:'700',width:30}}>#{row.rank_position}</Text><View style={{flex:1}}><Text style={{color:colors.text,fontWeight:'700'}}>{row.display_name||'Student'}</Text><Text style={{color:colors.textSecondary}}>@{row.username||'student'} · Level {row.level_num}</Text></View><Text style={{color:colors.text,fontWeight:'700'}}>{metric==='focus'?String(row.score)+' min':row.score}</Text></Card>)}</View>}
  </View>;
  return <View style={{gap:Spacing.md}}>{busy?<ActivityIndicator color={colors.accent}/>:error?<Card variant="outlined" style={{padding:Spacing.md,gap:Spacing.sm}}><Text style={{color:colors.textSecondary}}>{error}</Text><Button title="Retry" size="sm" variant="outline" onPress={()=>setRetry(value=>value+1)}/></Card>:!world||world.countries.length===0?<EmptyState icon="🌍" title="No shared activity right now" description="Regional totals appear when people opt in and the privacy threshold is met."/>:<>
    <Text style={{color:colors.textSecondary}}>Approximate opted-in activity · updated {new Date(world.updated_at).toLocaleTimeString()}</Text><Text style={{color:colors.text,fontWeight:'700'}}>Countries</Text>
    {world.countries.map(item=><Card key={item.country} variant="outlined" style={{padding:Spacing.md,flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:colors.text}}>{item.country}</Text><Text style={{color:colors.accent,fontWeight:'700'}}>{item.active_users} studying</Text></Card>)}
    {world.cities.length>0&&<><Text style={{color:colors.text,fontWeight:'700',marginTop:Spacing.md}}>Cities with 3+ participants</Text>{world.cities.map(item=><Card key={item.country+'-'+item.city} variant="outlined" style={{padding:Spacing.md,flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:colors.text}}>{item.city}, {item.country}</Text><Text style={{color:colors.accent,fontWeight:'700'}}>{item.active_users}</Text></Card>)}</>}</>}</View>;
}
