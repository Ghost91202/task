import React,{useCallback,useState} from 'react';
import {Alert,FlatList,View,Pressable,TextInput,Share,KeyboardAvoidingView,Platform} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useRouter} from 'expo-router';
import {AppText as Text} from '../ui/AppText';
import {useWorkspaceIdentity} from '../../hooks/useWorkspaceIdentity';
import {useSettingsStore} from '../../stores/settingsStore';
import {useAuthStore} from '../../stores/authStore';
import {useStudyStore} from '../../stores/studyStore';
import {useTimerStore} from '../../stores/timerStore';
import {getRoleConfig,computeProjectProgressFromTasks,KANBAN_COLUMNS,EXTRA_TASK_STATUSES} from '../../utils/roleIntelligence';
import {getCurrentLocalDate,getLastNDaysLocal,toLocalDateKey} from '../../utils/dateUtils';
import {pinOutcome,saveTask,recommendWork,workOptions} from '../../utils/workLedger';
import {exportTimeEntriesCsv,reorderBigThree} from '../../utils/adaptiveProfessionalEngine';
import {loadAdaptiveData,updateAdaptiveData,upsertWorkTask,saveBigThreeForDate,toggleBigThreeItem,type AdaptiveWorkspaceData as Data} from '../../repositories/adaptiveRepository';
import type {ProfessionalTaskItem as Task} from '../../types/roleIntelligence';
import {RoleTaskComposerSheet} from './RoleTaskComposerSheet';

type Page='Today'|'Projects'|'Plan'|'Insights'|'Focus';
const row={flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8} as const;
const weight={critical:4,high:3,medium:2,low:1};
const columns=[...KANBAN_COLUMNS,...EXTRA_TASK_STATUSES];
const closed=(task:Task)=>['done','cancelled'].includes(task.kanbanStatus);

export function WorkScreen({page}:{page:Page}){
 const router=useRouter();
 const user=useAuthStore(s=>s.user);
 const owner=user?.id||'guest_user';
 const {displayName}=useWorkspaceIdentity();
 const colors=useSettingsStore(s=>s.colors);
 const role=getRoleConfig(useSettingsStore(s=>s.jobRole));

 const todayMinutes=useStudyStore(s=>s.todayMinutes);
 const status=useTimerStore(s=>s.status);
 const [data,setData]=useState<Data>();
 const [failure,setFailure]=useState(false);
 const [query,search]=useState('');
 const [view,change]=useState('List');
 const [project,selectProject]=useState<string|null>(null);
 const [editing,edit]=useState<Task|'new'>();
 const [days,period]=useState(7);
 const [expanded,expand]=useState('');
 const [date,setDate]=useState(getCurrentLocalDate());
 const refresh=useCallback(()=>{
   let active=true;
   const load=()=>{setDate(getCurrentLocalDate());void loadAdaptiveData(owner).then(d=>{if(active){setData(d);setFailure(false)}}).catch(()=>{if(active)setFailure(true)})};
   load();
   const interval=setInterval(()=>{if(getCurrentLocalDate()!==date)load()},60000);
   return ()=>{active=false;clearInterval(interval)};
 },[owner,date,setData]);
 useFocusEffect(refresh);
 const go=(path:string)=>router.push(path as never);
 const run=(promise:Promise<Data>)=>void promise.then(setData).catch(e=>Alert.alert('Workspace',e.message));
 const button=(label:string,action:()=>void,primary=false,key=label)=><Pressable key={key} accessibilityRole="button" onPress={action} style={({pressed})=>({opacity:pressed?.65:1,minHeight:44,justifyContent:'center',paddingHorizontal:13,borderRadius:13,backgroundColor:primary?colors.accent:colors.surfaceSecondary})}><Text style={{color:primary?colors.onAccent:colors.text,fontWeight:'600',fontSize:14}}>{label}</Text></Pressable>;
 const heading=(label:string)=><Text style={{fontWeight:'700',fontSize:19,color:colors.text,marginTop:10}}>{label}</Text>;
 const note=(label:string)=><Text style={{color:colors.textSecondary,lineHeight:20,fontSize:14}}>{label}</Text>;
 const box={borderRadius:18,padding:16,gap:10,backgroundColor:colors.surface};
 const input={minHeight:48,padding:12,borderRadius:12,color:colors.text,backgroundColor:colors.surfaceSecondary};
 const frame=(children:React.ReactNode)=><SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:colors.background}}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}>{children}</KeyboardAvoidingView></SafeAreaView>;
 if(failure)return frame(<View style={box}>{heading('Workspace unavailable')}{note('Your saved data has been left intact.')}{button('Retry',()=>run(loadAdaptiveData(owner).then(d=>{setFailure(false);return d})))}</View>);
 if(!data)return frame(<View style={box}>{note('Opening workspace…')}</View>);
 const projects=data.projects.filter(p=>!p.archived);
 const priorities=data.bigThree.filter(b=>b.date===date).sort((a,b)=>a.rank-b.rank);
 const active=data.workTasks.filter(t=>!t.archived);
 const open=active.filter(t=>!closed(t)).sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||weight[b.priority]-weight[a.priority]);
 const ready=new Set(workOptions(data,owner).tasks.map(t=>t.id));
 const next=priorities.find(b=>!b.completed && (!b.linkedTaskId||ready.has(b.linkedTaskId)));
 const target=next?active.find(t=>t.id===next.linkedTaskId):recommendWork(data,owner,date,25,[])?.task;
 const focus=(task?:Task)=>go('/(tabs)/timer?workTask=' + encodeURIComponent(task?.id??'')+'&workProject='+encodeURIComponent(task?.projectId??project??''));
 const update=(task:Task,patch:Partial<Task>)=>run(updateAdaptiveData(owner,d=>{
   const current=d.workTasks.find(t=>t.id===task.id);
   if(!current)throw Error('Task unavailable.');
   return saveTask(d,owner,{...current,...patch,updatedAt:new Date().toISOString()});
 }));
 const hour=new Date().getHours();
 const today=page==='Today';
 const list=page==='Plan'||page==='Projects';
 const header=<View style={{gap:12}}>
 <View style={row}><View style={{flex:1}}>{note(role.label)}<Text style={{fontSize:27,fontWeight:'700',color:colors.text}}>{today?(hour<12?'Good morning':hour<18?'Good afternoon':'Good evening')+', '+displayName:page}</Text></View>
 {today&&button('Alerts',()=>go('/notifications'))}{button(today?'Profile':'Settings',()=>go(today?'/profile':'/preferences'))}</View>
 {today&&<>
 {note(new Date().toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})+'  ·  '+todayMinutes+' / '+(user?.daily_goal_minutes??120)+' min focused')}
 <View style={box}>{note(status==='idle'?'NEXT UP':'SESSION · '+status.toUpperCase())}
 {heading(status!=='idle'?'Return to focus':next?.title??target?.title??role.dashboardHeadline)}
 {target&&note([projects.find(p=>p.id===target.projectId)?.name,target.estimatedMinutes+' min',target.dueDate].filter(Boolean).join('  ·  '))}
 {button(status!=='idle'?'Open timer':target||next?role.primaryCtaLabel:'Plan your first task',()=>status!=='idle'?go('/(tabs)/timer'):target||next?focus(target):edit('new'),true)}</View>
 <View style={row}>{button('Find tasks',()=>go('/(tabs)/tasks'))}{button('Insights',()=>go('/insights'))}{button('Shutdown',()=>go('/adaptive/shutdown'))}</View>
 {heading('Today’s Big 3')}
 {priorities.map((b,i)=><View key={b.id} style={row}><View style={{flex:1}}>{button((b.completed?'✓ ':'○ ')+b.title+' · '+b.estimatedMinutes+'m',()=>{
 const task=active.find(t=>t.id===b.linkedTaskId);
 if(task)update(task,{kanbanStatus:b.completed?'todo':'done'});else run(toggleBigThreeItem(owner,b.id))
 })}</View>{i>0&&button('Move up',()=>run(saveBigThreeForDate(owner,date,reorderBigThree(priorities,i,i-1))))}</View>)}
 {priorities.length<3&&button('Choose priorities',()=>go('/(tabs)/tasks'))}
 {heading('Deadlines')}
 {!open.some(t=>t.dueDate)&&note('No upcoming deadlines.')}
 {open.filter(t=>t.dueDate).slice(0,4).map(t=><Pressable accessibilityRole="button" key={t.id} onPress={()=>edit(t)} style={{minHeight:44}}>{note(t.dueDate+' '+(t.dueTime??'')+'   ·   '+t.title)}</Pressable>)}
 {heading('Work tools')}<View style={row}>{button('New task',()=>edit('new'))}{button('Time logs & review',()=>go('/adaptive/professional'))}{button('Projects',()=>go('/(tabs)/subjects'))}</View>
 </>}
 {list&&<>
 <View style={row}>{button('New task',()=>edit('new'),true)}{button('Year → Day',()=>go('/planner'))}{button('Manage projects & time',()=>go('/adaptive/professional?tab=projects'))}</View>
 {page==='Projects'&&<View style={row}>{button('All projects',()=>selectProject(null),!project)}{projects.map(p=>{
 const progress=computeProjectProgressFromTasks(data.workTasks,p.id);
 return button(p.name+' · '+(progress.percent===null?'No tasks':progress.percent+'%'),()=>selectProject(p.id),p.id===project,p.id)
 })}</View>}
 <TextInput style={input} placeholderTextColor={colors.textSecondary} placeholder="Search tasks, labels or notes" value={query} onChangeText={search}/>
 <View style={row}>{['List','Board','Calendar','Archive'].map(v=>button(v,()=>v==='Calendar'?go('/planner'):change(v),v===view))}</View>
 {view==='Board'&&note('Grouped by status. Open a task to move it.')}
 </>}
 {page==='Focus'&&button("Open focus timer",()=>focus(target),true)}
 {page==='Insights'&&<>
 <View style={row}>{[1,7,30].map(n=>button(n===1?'Today':n+' days',()=>period(n),days===n))}</View>
 {(()=>{const dates=new Set(getLastNDaysLocal(days));
 const entries=data.timeEntries.filter(t=>dates.has(toLocalDateKey(t.startedAt)));
 const logged=entries.reduce((s,t)=>s+t.durationMinutes,0);
 const timed=entries.filter(t=>t.sourceSessionId);
 const totals=new Map<string|null,number>();
 for(const item of entries)totals.set(item.projectId,(totals.get(item.projectId)??0)+item.durationMinutes);
 const focused=timed.reduce((sum,item)=>sum+item.durationMinutes,0);
 const switches=timed.slice(1).filter((e,i)=>timed[i].projectId!==e.projectId).length;
 const finished=data.workTasks.filter(t=>t.kanbanStatus==='done'&&dates.has(toLocalDateKey(t.updatedAt))&&t.actualMinutes>0);
 const estimate=finished.reduce((sum,t)=>sum+t.estimatedMinutes,0);
 const actual=finished.reduce((sum,t)=>sum+t.actualMinutes,0);
 const big=data.bigThree.filter(b=>dates.has(b.date));
 return <View style={box}>{heading(Math.round(logged)+' min logged')}
 {note(Math.round(focused)+' min in focus · '+switches+' changes between projects')}
 {!!finished.length&&note('Completed tasks updated this period · '+estimate+' min estimated · '+Math.round(actual)+' min recorded across their lifetime')}
 {actual>estimate*1.25&&estimate>0&&note('Allow more time for similar work. These tasks exceeded estimates by '+Math.round(actual-estimate)+' minutes.')}
 {note(timed.length+' focus sessions · '+big.filter(b=>b.completed).length+' / '+big.length+' priorities completed')}
 {data.billingEnabled && note(Math.round(entries.reduce((s,e)=>s+(e.billable?e.durationMinutes:0),0))+' billable minutes')}
 {[...data.projects,{id:null,name:'Unassigned'}].map(p=>{
 const mins=totals.get(p.id)??0;
 return mins>0?<View key={p.id??'none'}>{note(p.name+' · '+Math.round(mins)+'m')}<View style={{height:7,borderRadius:4,backgroundColor:colors.accent,width:(mins/logged*100)+'%' as `${number}%`}}/></View>:null})}
 {logged===0?note('Start a work session or log time to see project allocation.'):button('Export private timesheet',()=>Alert.alert('Export private time entries?', 'Includes task names, notes, rates and project names.',[{text:'Cancel'},{text:'Choose destination',onPress:()=>void Share.share({message:exportTimeEntriesCsv(entries,data.projects)}).catch(()=>Alert.alert('Could not export'))}]))}
 </View>})()}
 </>}
 </View>;
 const tasks=list?data.workTasks.filter(t=>t.archived===(view==='Archive')&&(!project||t.projectId===project)&&[t.title,t.notes,t.taskTypeId,...t.labels].join(' ').toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>view==='Board'?columns.findIndex(c=>c.id===a.kanbanStatus)-columns.findIndex(c=>c.id===b.kanbanStatus):view==='Calendar'?(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||(a.dueTime||'').localeCompare(b.dueTime||''):Number(closed(a))-Number(closed(b))):[];
 return frame(<><FlatList keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:18,paddingBottom:150,gap:12}} ListHeaderComponent={header} data={tasks} keyExtractor={t=>t.id} ListEmptyComponent={list?note('No matching tasks.'):undefined} renderItem={({item:t,index})=><View style={{gap:8}}>
 {view==='Board'&&tasks[index-1]?.kanbanStatus!==t.kanbanStatus&&heading(columns.find(c=>c.id===t.kanbanStatus)?.label??t.kanbanStatus)}
 {view==='Calendar'&&(index===0||tasks[index-1]?.dueDate!==t.dueDate)&&heading(t.dueDate??'Unscheduled')}
 <View style={box}><Pressable accessibilityRole="button" accessibilityState={{expanded:expanded===t.id}} onPress={()=>expand(expanded===t.id?'':t.id)} style={{minHeight:48,gap:6}}>
 <Text style={{fontSize:17,color:colors.text,fontWeight:'600'}}>{closed(t)?'✓ ':''}{t.title}</Text>
 {note([t.kanbanStatus.replace('_',' '),t.priority,Math.round(t.actualMinutes)+' / '+t.estimatedMinutes+'m',t.dueDate,t.dueTime].filter(Boolean).join(' · '))}</Pressable>
 {expanded===t.id&&<>
 {!!t.notes&&note(t.notes)}
 {t.checklist.map(step=>button((step.done?'✓ ':'○ ')+step.text,()=>update(t,{checklist:t.checklist.map(c=>c.id===step.id?{...c,done:!c.done}:c)}),step.done,step.id))}
 <View style={row}>{!t.archived&&<>{button('Edit',()=>edit(t))}{ready.has(t.id)&&button('Focus',()=>focus(t))}{button(priorities.some(b=>b.linkedTaskId===t.id)?'Unpin':'Big 3',()=>run(updateAdaptiveData(owner,d=>pinOutcome(d,owner,t.id,date))))}</>}
 {button(t.archived?'Restore':'Archive',()=>update(t,{archived:!t.archived}))}</View>
 {!t.archived&&<View style={row}>{columns.map(c=>button(c.label,()=>update(t,{kanbanStatus:c.id}),t.kanbanStatus===c.id))}</View>}</>}
 </View></View>}/>
 {editing&&<RoleTaskComposerSheet visible initial={editing==='new'?undefined:editing} tasks={data.workTasks} projects={projects} userId={owner} onClose={()=>edit(undefined)} onSave={async t=>setData(await upsertWorkTask(owner,t))}/>}</>);
}
