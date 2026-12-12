import type { FocusMode, FocusSession, StudyExam, Subject } from '../types';

export interface FocusRecommendation {
  recommendedMode: FocusMode;
  recommendedMinutes: number;
  recommendedBreakMinutes: number;
  preferredTimeWindow: string | null;
  suggestedSubject: Subject | null;
  reason: string;
}

export function buildFocusRecommendation( params: {
  sessions: FocusSession[];
  subjects: Subject[];
  exams: StudyExam[];
  now?: Date;
} ): FocusRecommendation {
  const now = params.now ?? new Date();
  const completed = params.sessions.filter(
    ( s ) => s.status === 'completed' && s.session_type !== 'break' && ( s.duration_seconds ?? 0 ) >= 60
  );

  // 1. Suitable focus duration from recent completed sessions
  const recentDurations = completed.slice( 0, 12 ).map( ( s ) => Math.round( ( s.duration_seconds ?? 0 ) / 60 ) );
  const avgMins = recentDurations.length >= 3
    ? Math.round( recentDurations.reduce( ( a, b ) => a + b, 0 ) / recentDurations.length )
    : 25;

  let recommendedMode: FocusMode = 'pomodoro';
  let recommendedMinutes = 25;
  let recommendedBreakMinutes = 5;
  if ( avgMins >= 70 ) {
    recommendedMode = 'deep_work';
    recommendedMinutes = 90;
    recommendedBreakMinutes = 15;
  } else if ( avgMins >= 48 ) {
    recommendedMode = 'long_focus';
    recommendedMinutes = 60;
    recommendedBreakMinutes = 10;
  } else if ( avgMins < 20 ) {
    recommendedMode = 'short_focus';
    recommendedMinutes = 15;
    recommendedBreakMinutes = 5;
  }

  // 2. Preferred study window (only when >= 4 completed sessions exist)
  let preferredTimeWindow: string | null = null;
  if ( completed.length >= 4 ) {
    const buckets: Record<string, number> = {
      'Morning (6–12)': 0,
      'Afternoon (12–17)': 0,
      'Evening (17–22)': 0,
      'Late Night (22–6)': 0,
    };
    for ( const s of completed ) {
      const h = new Date( s.start_time ).getHours();
      if ( h >= 6 && h < 12 ) buckets[ 'Morning (6–12)' ] += 1;
      else if ( h >= 12 && h < 17 ) buckets[ 'Afternoon (12–17)' ] += 1;
      else if ( h >= 17 && h < 22 ) buckets[ 'Evening (17–22)' ] += 1;
      else buckets[ 'Late Night (22–6)' ] += 1;
    }
    const topBucket = Object.entries( buckets ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ];
    if ( topBucket && topBucket[ 1 ] >= 2 ) preferredTimeWindow = topBucket[ 0 ];
  }

  // 3. Subject needing attention: upcoming exam first, else least-studied active subject
  const upcomingExam = params.exams
    .map( ( e ) => ( { exam: e, days: Math.ceil( ( Date.parse( e.exam_date ) - now.getTime() ) / 86_400_000 ) } ) )
    .filter( ( x ) => x.days >= 0 && x.days <= 14 )
    .sort( ( a, b ) => a.days - b.days )[ 0 ];

  const examSubject = upcomingExam?.exam.subject_id
    ? params.subjects.find( ( s ) => s.id === upcomingExam.exam.subject_id ) ?? null
    : null;

  const activeSubjects = params.subjects.filter( ( s ) => !s.is_archived );
  const leastStudiedSubject = activeSubjects.length > 0
    ? [ ...activeSubjects ].sort( ( a, b ) => ( a.total_seconds ?? 0 ) - ( b.total_seconds ?? 0 ) )[ 0 ]
    : null;

  const suggestedSubject = examSubject ?? leastStudiedSubject;

  const reason = upcomingExam
    ? `Upcoming exam "${ upcomingExam.exam.title }" in ${ upcomingExam.days }d · ${ recommendedMinutes }m block suggested`
    : completed.length >= 3
      ? `Based on your ${ recentDurations.length } recent sessions (~${ avgMins }m avg)`
      : 'Balanced 25m focus with a 5m rest break to build steady momentum';

  return {
    recommendedMode,
    recommendedMinutes,
    recommendedBreakMinutes,
    preferredTimeWindow,
    suggestedSubject,
    reason,
  };
}
