import React,{useState,useCallback} from 'react';
import {ScrollView,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useRouter} from 'expo-router';
import {supabase} from '../../services/supabase/client';
import {subscribeManagedPostgresChannel} from '../../services/supabase/managedChannel';
import {useAuthStore} from '../../stores/authStore';
import {useSettingsStore} from '../../stores/settingsStore';
import {AppText} from '../../components/ui/AppText';
import {Card} from '../../components/ui/Card';
import {Chip} from '../../components/ui/Chip';
import {Button} from '../../components/ui/Button';
import {ProgressBar} from '../../components/ui/ProgressBar';
import {TextInputField} from '../../components/ui/TextInput';
import {useToastStore} from '../../components/ui/Toast';
import {learningRepository} from '../../repositories/learningRepository';
import {Spacing} from '../../theme/spacing';

type Role='viewer'|'contributor'|'editor'|'remove';
interface Plan {id:string; title:string; user_id:string}
interface Task {id:string; title:string; assigned_to:string|null; updated_at:string; completed_at:string|null}
export default function SharedPlans(){
  const userId=useAuthStore(state=>state.user?.id);
  return <PlanList key={userId} userId={userId}/>;
}
function PlanList({userId}:{userId?:string}){
  const router=useRouter();
  const {colors}=useSettingsStore();
  const [plans,setPlans]=useState<Plan[]>([]);
  const [selected,setSelected]=useState('');
  const [error,setError]=useState('');
  const plan=plans.find(p=>p.id===selected);
  const reloadPlans = useCallback( async () => {
    const {data,error:failure} = await supabase.from('study_plans').select('id,title,user_id').order('updated_at',{ascending:false}).limit(100);
    setPlans(data??[]);
    setError(failure?'Connect to load shared plans.':'');
  }, [] );
  useFocusEffect(useCallback(()=>{
    if (!userId) return;
    let active=true;
    void supabase.from('study_plans').select('id,title,user_id').order('updated_at',{ascending:false}).limit(100)
      .then(({data,error:failure})=>{if(active){setPlans(data??[]);setError(failure?'Connect to load shared plans.':'');}});
    return ()=>{active=false;};
  },[userId]));
  return <SafeAreaView style={{flex:1,backgroundColor:colors.background}}><ScrollView keyboardShouldPersistTaps="handled"
    contentContainerStyle={{padding:Spacing.lg,gap:Spacing.md}}>
    <Button title="Back" variant="ghost" onPress={()=>router.back()}/>
    <AppText style={{color:colors.text,fontSize:24,fontWeight:'700'}}>Shared study plans</AppText>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:Spacing.sm}}>{plans.map(p=>
      <Chip key={p.id} label={p.title} selected={p.id===selected} onPress={()=>setSelected(p.id)}/>)}</View>
    {!plans.length && <AppText style={{color:colors.textSecondary}}>{error||'Synced plans you own or have access to appear here.'}</AppText>}
    <Button title="Refresh plans" variant="outline" size="sm" onPress={()=>void reloadPlans()}/>
    {plan && userId && <PlanDetail key={plan.id} plan={plan} userId={userId}/>}
  </ScrollView></SafeAreaView>;
}
function PlanDetail({plan,userId}:{plan:Plan;userId:string}){
  const {colors}=useSettingsStore();
  const [tasks,setTasks]=useState<Task[]>([]);
  const [access,setAccess]=useState<string|null>(null);
  const [handle,setHandle]=useState('');
  const [role,setRole]=useState<Role>('viewer');
  const [feedback,setFeedback]=useState('');
  const [busy,setBusy]=useState(false);
  const loadRef = React.useRef<() => Promise<void>>( async () => {} );
  useFocusEffect(useCallback(()=>{
    let active=true,request=0;
    const load=async()=>{
      const ticket=++request;
      const [rights,rows]=await Promise.all([
        supabase.rpc('my_plan_role',{p_plan:plan.id}),
        supabase.from('study_plan_tasks').select('id,title,assigned_to,updated_at,completed_at').eq('plan_id',plan.id)
          .order('sort_order').order('id').limit(200)
      ]);
      if(!active || request!==ticket)return;
      setAccess(rights.error?null:rights.data);
      setTasks(rights.data && !rows.error?rows.data??[]:[]);
      if(rows.error||rights.error)setFeedback('Shared plan unavailable. Refresh to reconnect.');
    };
    loadRef.current = load;
    void load();
    const release = subscribeManagedPostgresChannel( {
      baseTopic: `plan-${ plan.id }`,
      bindings: [
        {
          event: '*',
          schema: 'public',
          table: 'study_plan_tasks',
          filter: `plan_id=eq.${ plan.id }`,
          onChange: () => {
            void load();
          },
        },
      ],
    } );
    const interval = setInterval( () => void load(), 30000 );
    return () => { active = false; clearInterval( interval ); release(); };
  },[plan.id]));
  const write=async(name:string,args:Record<string,unknown>)=>{
    setBusy(true);
    try {
      const {error}=await supabase.rpc(name,args);
      setFeedback(error?error.message:'Saved.');
    } finally {setBusy(false);await loadRef.current();}
  };
  const cloneToPersonal = async () => {
    setBusy( true );
    try {
      const created = await learningRepository.createPlan( userId, `${ plan.title } (Copy)`, 'Duplicated from shared study plan' );
      for ( const t of tasks ) {
        await learningRepository.createTask( userId, {
          planId: created.id,
          title: t.title,
          priority: 2,
          estimatedMinutes: 30,
        } );
      }
      useToastStore.getState().show( 'Copied plan & tasks to your personal planner.', 'success' );
      setFeedback( 'Saved a personal copy to Learn → Planner.' );
    } catch {
      setFeedback( 'Could not copy this shared plan locally.' );
    } finally {
      setBusy( false );
    }
  };
  const username=handle.trim().replace(/^@/,'');
  const completedCount = tasks.filter( t => t.completed_at ).length;
  const myTasks = tasks.filter( t => t.assigned_to === userId );
  const myDoneCount = myTasks.filter( t => t.completed_at ).length;
  return <Card variant="outlined" style={{gap:Spacing.sm, padding: Spacing.md}}>
    <AppText style={{color:colors.text,fontWeight:'700',fontSize:18}}>{plan.title}</AppText>
    {access && (
      <>
        <AppText style={{color:colors.textSecondary}}>
          Overall: {completedCount} of {tasks.length} tasks complete · Role: {access}
        </AppText>
        <ProgressBar progress={tasks.length > 0 ? completedCount / tasks.length : 0} height={8} />
        {myTasks.length > 0 && (
          <AppText style={{color:colors.textSecondary}}>
            Your tasks: {myDoneCount} of {myTasks.length} complete
          </AppText>
        )}
      </>
    )}
    <Button
      title="Copy to my planner"
      variant="outline"
      size="sm"
      disabled={busy || tasks.length === 0}
      onPress={() => void cloneToPersonal()}
    />
    {(access==='owner'||access==='editor') && <TextInputField label="Participant username" value={handle} onChangeText={setHandle} autoCapitalize="none"/>}
    {access==='owner' && <>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:Spacing.xs}}>{(['viewer','contributor','editor','remove'] as const).map(r=>
        <Chip key={r} label={r} selected={r===role} onPress={()=>setRole(r)}/>)}</View>
      <AppText style={{color:colors.textSecondary}}>Sharing includes every task in this plan. Revoking access cannot remove copies already saved.</AppText>
      <Button title={role==='remove'?'Revoke access':'Grant access'} disabled={busy||!username}
        onPress={()=>void write('set_plan_member',{p_plan:plan.id,p_username:username,p_role:role})}/>
    </>}
    {tasks.map(task=><View key={task.id} style={{gap:Spacing.xs,paddingVertical:Spacing.sm,borderTopWidth:1,borderTopColor:colors.borderSubtle}}>
      <AppText style={{color:colors.text}}>{task.completed_at?'✓ ':''}{task.title}{task.assigned_to===userId?' · Assigned to you':''}</AppText>
      {(access==='owner'||access==='editor'||(access==='contributor'&&task.assigned_to===userId)) &&
        <Button title={task.completed_at?'Reopen task':'Complete task'} variant="outline" size="sm" disabled={busy}
          onPress={()=>void write('update_collaborative_task',{p_task:task.id,p_version:task.updated_at,p_done:!task.completed_at})}/>}
      {(access==='owner'||access==='editor') && username && <Button title={'Assign to @'+username} variant="ghost" size="sm" disabled={busy}
        onPress={()=>void write('update_collaborative_task',{p_task:task.id,p_version:task.updated_at,p_done:!!task.completed_at,p_assignee:username})}/>}
    </View>)}
    {!!feedback && <AppText style={{color:colors.accent}}>{feedback}</AppText>}
  </Card>;
}
