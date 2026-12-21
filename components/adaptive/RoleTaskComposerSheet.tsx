import {ScheduleFields} from '../planner/ScheduleFields';
import {validDay,deadline,validate,freshSchedule,type Schedule} from '../../utils/horizon';
import {getCurrentLocalDate} from '../../utils/dateUtils';
import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { useSettingsStore } from '../../stores/settingsStore';
import { getRoleConfig, parseNaturalLanguageWorkTask } from '../../utils/roleIntelligence';
import type { PriorityLevel, ProjectRecord } from '../../types/adaptive';
import type { ProfessionalTaskItem } from '../../types/roleIntelligence';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface RoleTaskComposerSheetProps {
  planDay?:string;
  initial?: ProfessionalTaskItem;
  visible: boolean;
  onClose: () => void;
  userId: string;
  projects: ProjectRecord[];
  tasks?: ProfessionalTaskItem[];
  onSave: (task: ProfessionalTaskItem) => Promise<void>;
}

const PRIORITIES: PriorityLevel[] = ['low', 'medium', 'high', 'critical'];

export function RoleTaskComposerSheet({
  initial,planDay,
  visible,
  onClose,
  userId,
  projects,
  tasks=[],
  onSave,
}: RoleTaskComposerSheetProps) {
  const { colors, jobRole } = useSettingsStore();
  const roleCfg = getRoleConfig(jobRole);

  const [quickInput, setQuickInput] = useState('');
  const [title, setTitle] = useState(initial ? initial.title ?? '' : '');
  const [selectedTypeId, setSelectedTypeId] = useState(initial ? initial.taskTypeId ?? roleCfg.taskTypes[0]?.id ?? 'task' : roleCfg.taskTypes[0]?.id ?? 'task');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initial ? initial.projectId ?? null : projects[0]?.id ?? null);
  const [dependsOn,depend]=useState(initial?.dependsOn??[]);
  const [parentTaskId,parent]=useState(initial?.parentTaskId??null);
  const [milestoneId,milestone]=useState(initial?.milestoneId??null);
  const related=tasks.filter(t=>!t.archived && t.id!==initial?.id && t.projectId===selectedProjectId);
  const milestones=projects.find(p=>p.id===selectedProjectId)?.milestones??[];
  const [priority, setPriority] = useState<PriorityLevel>(initial ? initial.priority ?? 'medium' : 'medium');
  const [schedule,setSchedule]=useState<Schedule|undefined>(()=>!initial&&planDay&&validDay(planDay)?freshSchedule(planDay,roleCfg.taskTypes[0]?.defaultMinutes??45):initial?.horizon);
  const [goal,setGoal]=useState(initial?.goalId??null);
  const [dueDate, setDueDate] = useState(initial ? initial.dueDate ?? '' : '');
  const [dueTime, setDueTime] = useState(initial ? initial.dueTime ?? '' : '');
  const [estimatedMinutes, setEstimatedMinutes] = useState(String(initial?.estimatedMinutes ?? roleCfg.taskTypes[0]?.defaultMinutes ?? 45));
  const [advanced, setAdvanced] = useState(false);
  const [customFields, setCustomFields] = useState<Record<string, string>>(initial ? initial.customFields ?? {} : {});
  const [labels,setLabels]=useState(initial?.labels?.join(', ')??'');
  const [steps,setSteps]=useState(initial?.checklist?.map(c=>c.text).join('\n')??'');
  const [notes, setNotes] = useState(initial ? initial.notes ?? '' : '');

  const activeType = useMemo(
    () => roleCfg.taskTypes.find((t) => t.id === selectedTypeId) ?? roleCfg.taskTypes[0],
    [roleCfg.taskTypes, selectedTypeId]
  );

  const parsedPreview = useMemo(
    () => (quickInput.trim().length > 4 ? parseNaturalLanguageWorkTask(quickInput, jobRole) : null),
    [jobRole, quickInput]
  );

  const applyParsed = () => {
    if (!parsedPreview) return;
    setTitle(parsedPreview.title);
    setSelectedTypeId(parsedPreview.taskTypeId);
    setPriority(parsedPreview.priority);
    if (parsedPreview.dueDate) setDueDate(parsedPreview.dueDate);
    if (parsedPreview.dueTime) setDueTime(parsedPreview.dueTime);
    if (parsedPreview.estimatedMinutes) setEstimatedMinutes(String(parsedPreview.estimatedMinutes));
  };

  const reset = () => {
    setQuickInput('');
    setTitle('');
    setCustomFields({});
    setNotes('');setSteps('');setLabels('');
    setDueDate('');
    setDueTime('');
    setAdvanced(false);
  };

  const [error,setError]=useState('');
  const saving=React.useRef(false);
  const handleSave = async () => {
    if(saving.current) return;
    if(!title.trim() && parsedPreview) {applyParsed();setError('Review the suggested fields and save again.');return;}
    saving.current=true;
    try {
    const finalTitle = title.trim() || parsedPreview?.title || '';
    if (!finalTitle) throw Error('Enter a title.');
    const repeat=parsedPreview?.recurrence??initial?.recurrence;
    const rule=schedule??(repeat?{...freshSchedule(dueDate||getCurrentLocalDate(),Number(estimatedMinutes)),kind:'repeat' as const,frequency:repeat,end:''}:undefined);
    if(rule)validate(rule);
    const nowIso = new Date().toISOString();
    await onSave({
      id: initial?.id ?? `wtask_${Date.now()}`,
      userId,
      projectId: selectedProjectId,dependsOn,parentTaskId,milestoneId,
      title: finalTitle,
      taskTypeId: activeType.id,
      kanbanStatus: initial?.kanbanStatus ?? 'todo',
      priority,
      dueDate: rule?deadline(rule):dueDate.trim()||null,
      horizon:rule?{...rule,revision:rule.revision+1}:undefined,goalId:goal,
      dueTime: dueTime.trim() || null,
      estimatedMinutes: rule?.total??Math.max(5, Number(estimatedMinutes) || activeType.defaultMinutes),
      actualMinutes: initial?.actualMinutes ?? 0,
      notes: notes.trim(),
      customFields,
      checklist: Array.from(new Set(steps.split('\n').map(t=>t.trim()).filter(Boolean))).map((text,i)=>
        initial?.checklist.find(c=>c.text===text)??{text,id:'step_'+Date.now()+'_'+i,done:false}),
      labels: Array.from(new Set([activeType.label,...labels.split(',').map(l=>l.trim()).filter(Boolean)])),
      recurrence: rule?.kind==='repeat'&&(rule.frequency==='daily'||rule.frequency==='weekly'||rule.frequency==='monthly')?rule.frequency:null,
      archived: false,
      createdAt: initial?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });
    reset();
    onClose();
    } catch(e){setError(e instanceof Error?e.message:'Could not save task.');} finally {saving.current=false;}
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={initial ? "Edit task" : `New ${roleCfg.shortLabel} Task`}
      subtitle="Quick natural-language entry or role-specific fields."
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <TextInput
          value={quickInput}
          onChangeText={setQuickInput}
          placeholder='Try: "Fix login bug tomorrow at 10 AM, high priority, 45 min"'
          placeholderTextColor={colors.textTertiary}
          style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary }]}
        />

        {parsedPreview && (
          <View style={[styles.parsedCard, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                Detected: {parsedPreview.taskTypeLabel} · {parsedPreview.priority}
                {parsedPreview.estimatedMinutes ? ` · ${parsedPreview.estimatedMinutes}m` : ''}
                {parsedPreview.dueDate ? ` · ${parsedPreview.dueDate}` : ''}
                {parsedPreview.dueTime ? ` ${parsedPreview.dueTime}` : ''}
              </Text>
              {parsedPreview.ambiguityNote && (
                <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }}>
                  {parsedPreview.ambiguityNote}
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={applyParsed} style={[styles.applyBtn, { backgroundColor: colors.accent }]}>
              <Text style={{ color: colors.onAccent, fontSize: 11, fontWeight: '800' }}>Apply</Text>
            </TouchableOpacity>
          </View>
        )}

        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Task title"
          placeholderTextColor={colors.textTertiary}
          style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]}
        />

        <Text style={[styles.label, { color: colors.textTertiary }]}>TASK TYPE</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {roleCfg.taskTypes.map((t) => {
            const active = t.id === activeType.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => {
                  setSelectedTypeId(t.id);
                  setEstimatedMinutes(String(t.defaultMinutes));
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.accent : colors.surfaceSecondary,
                    borderColor: active ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Ionicons
                  name={t.icon as keyof typeof Ionicons.glyphMap}
                  size={13}
                  color={active ? colors.onAccent : colors.textSecondary}
                />
                <Text style={{ color: active ? colors.onAccent : colors.text, fontSize: 12, fontWeight: '700' }}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScheduleFields professional owner={userId} goal={goal} link={setGoal} day={dueDate} estimate={Number(estimatedMinutes)} value={schedule} change={setSchedule}/>
        {!schedule&&<View style={styles.row}>
          <TextInput
            value={dueDate}
            onChangeText={setDueDate}
            placeholder="Due YYYY-MM-DD"
            placeholderTextColor={colors.textTertiary}
            style={[styles.input, { flex: 1.2, color: colors.text, borderColor: colors.borderSubtle }]}
          />
          <TextInput
            value={estimatedMinutes}
            onChangeText={setEstimatedMinutes}
            keyboardType="numeric"
            placeholder="Minutes"
            placeholderTextColor={colors.textTertiary}
            style={[styles.input, { flex: 0.8, color: colors.text, borderColor: colors.borderSubtle }]}
          />
        </View>}

        <View style={styles.chipWrap}>
          {PRIORITIES.map((p) => (
            <TouchableOpacity
              key={p}
              onPress={() => setPriority(p)}
              style={[
                styles.chip,
                {
                  backgroundColor: priority === p ? colors.accentLight : colors.surfaceSecondary,
                  borderColor: priority === p ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>
                {p}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {projects.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {projects.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={()=>{if(p.id!==selectedProjectId){setSelectedProjectId(p.id);depend([]);parent(null);milestone(null)}}}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selectedProjectId === p.id ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: selectedProjectId === p.id ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>{p.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        <TouchableOpacity onPress={() => setAdvanced((v) => !v)} style={styles.advToggle}>
          <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>
            {advanced ? 'Hide role-specific fields' : `Show ${activeType.label} fields (${activeType.fields.length})`}
          </Text>
          <Ionicons name={advanced ? 'chevron-up' : 'chevron-down'} size={15} color={colors.accent} />
        </TouchableOpacity>

        {advanced && (
          <View style={{ gap: 8 }}>
            {activeType.fields.map((field) => (
              <TextInput
                key={field.key}
                value={customFields[field.key] ?? ''}
                onChangeText={(val) => setCustomFields((prev) => ({ ...prev, [field.key]: val }))}
                placeholder={`${field.label} — ${field.placeholder}`}
                placeholderTextColor={colors.textTertiary}
                multiline={field.kind === 'multiline'}
                keyboardType={field.kind === 'number' ? 'numeric' : 'default'}
                style={[
                  styles.input,
                  field.kind === 'multiline' && { minHeight: 68 },
                  { color: colors.text, borderColor: colors.borderSubtle },
                ]}
              />
            ))}
            {milestones.map(m=><Button key={m.id} title={'Milestone · '+m.title} size="sm" variant={milestoneId===m.id?'primary':'outline'} onPress={()=>milestone(milestoneId===m.id?null:m.id)}/>)}
            {related.length>0 && <Text style={{color:colors.text}}>Related tasks</Text>}
            {related.map(t=><View key={t.id} style={{gap:6}}>
              <Text style={{color:colors.text}}>{t.title}</Text>
              <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
                <Button title="Parent task" size="sm" variant={parentTaskId===t.id?'primary':'outline'} onPress={()=>parent(parentTaskId===t.id?null:t.id)}/>
                <Button title="Prerequisite" size="sm" variant={dependsOn.includes(t.id)?'primary':'outline'} onPress={()=>depend(ids=>ids.includes(t.id)?ids.filter(id=>id!==t.id):[...ids,t.id])}/>
              </View>
            </View>)}
            <TextInput value={labels} onChangeText={setLabels} placeholder="Labels, separated by commas" placeholderTextColor={colors.textTertiary} style={[styles.input,{color:colors.text,borderColor:colors.borderSubtle}]}/>
            <TextInput multiline value={steps} onChangeText={setSteps} placeholder="Checklist · one step per line" placeholderTextColor={colors.textTertiary} style={[styles.input,{minHeight:66,color:colors.text,borderColor:colors.borderSubtle}]}/>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Additional notes"
              placeholderTextColor={colors.textTertiary}
              multiline
              style={[styles.input, { minHeight: 60, color: colors.text, borderColor: colors.borderSubtle }]}
            />
          </View>
        )}

        <TextInput value={dueTime} onChangeText={setDueTime} placeholder="Due time HH:mm" placeholderTextColor={colors.textTertiary} style={[styles.input,{color:colors.text}]} />
        {!!error && <Text accessibilityRole="alert" style={{color:colors.text}}>{error}</Text>}
        <Button title={initial?'Save changes':'Create task'} onPress={() => void handleSave()} size="lg" />
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.sm, paddingBottom: Spacing.xl },
  input: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  row: { flexDirection: 'row', gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  parsedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  applyBtn: {
    borderRadius: BorderRadius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  advToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
});
