import {
  getLocalFocusInterruptions,
  getLocalDailyStats,
  getQueuedRecordActions,
  getUnsyncedLocalSessions,
} from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';
import { sessionRepository } from './sessionRepository';
import { subjectRepository } from './subjectRepository';
import type { AnalyticsSummary, DailyStatistic, WeeklyData, SubjectAnalytics } from '../types';
import type { FocusInterruption } from '../types';
import { getLast7Days, toISODateString, getDayName } from '../utils/timeUtils';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';

export interface ChallengeProgressSummary {
  id: string;
  title: string;
  progressSeconds: number;
  targetSeconds: number;
  completed: boolean;
}

export interface EngagementRewards {
  totalXp: number;
  history: Array<{ id: string; amount: number; reason: string; created_at: string }>;
  challenges: ChallengeProgressSummary[];
}

export const statsRepository = {
  async getEngagementRewards( userId: string ): Promise<EngagementRewards | null> {
    if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) return null;
    const [ progressResult, challengeResult ] = await Promise.all( [
      supabase.from( 'challenge_progress' ).select( 'challenge_id, progress_seconds, completed_at' ).eq( 'user_id', userId ),
      supabase.from( 'challenges' )
        .select( 'id, title, target_seconds, starts_at, ends_at' )
        .gte( 'ends_at', new Date().toISOString() )
        .order( 'ends_at', { ascending: true } ),
    ] );
    const failedResult = [ progressResult, challengeResult ].find( ( result ) => result.error );
    if ( failedResult?.error ) {
      reportPublicSchemaError( failedResult.error );
      throw new Error( `Could not load rewards and challenges: ${ failedResult.error.message }` );
    }

    const xpRows: { id: string; amount: number; reason: string; created_at: string }[] = [];
    for ( let offset = 0; ; offset += 500 ) {
      const { data, error } = await supabase.from( 'xp_events' )
        .select( 'id, amount, reason, created_at' )
        .eq( 'user_id', userId )
        .order( 'created_at', { ascending: false } )
        .range( offset, offset + 499 );
      if ( error ) {
        reportPublicSchemaError( error );
        throw new Error( `Could not load XP history: ${ error.message }` );
      }
      xpRows.push( ...( data ?? [] ) );
      if ( !data || data.length < 500 ) break;
    }
    const progressRows = ( progressResult.data ?? [] ) as {
      challenge_id: string;
      progress_seconds: number;
      completed_at: string | null;
    }[];
    const challengeRows = ( challengeResult.data ?? [] ) as {
      id: string;
      title: string;
      target_seconds: number;
      starts_at: string;
      ends_at: string;
    }[];
    const progressByChallenge = new Map( progressRows.map( ( row ) => [ row.challenge_id, row ] ) );
    const currentTime = Date.now();

    return {
      totalXp: xpRows.reduce( ( total, row ) => total + Math.max( 0, row.amount ), 0 ),
      history: xpRows.slice( 0, 10 ),
      challenges: challengeRows
        .filter( ( challenge ) => new Date( challenge.starts_at ).getTime() <= currentTime )
        .map( ( challenge ) => {
          const progress = progressByChallenge.get( challenge.id );
          return {
            id: challenge.id,
            title: challenge.title,
            progressSeconds: progress?.progress_seconds ?? 0,
            targetSeconds: challenge.target_seconds,
            completed: Boolean( progress?.completed_at ),
          };
        } ),
    };
  },

  async getFocusInterruptions(userId: string): Promise<FocusInterruption[]> {
    const localRows = await getLocalFocusInterruptions(userId);
    if ( !isSupabaseConfigured || !isUuid(userId) || isPublicSchemaMissing() ) return localRows;
    const remoteRows: FocusInterruption[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from('focus_interruptions')
        .select('id, user_id, session_id, interrupted_at, reason, created_at')
        .eq('user_id', userId)
        .order('interrupted_at', { ascending: false })
        .range(offset, offset + 499);
      if (error) {
        if (!reportPublicSchemaError(error)) {
          console.error('[Analytics] Could not load focus interruptions:', error.message);
        }
        return localRows;
      }
      remoteRows.push(...(data ?? []) as FocusInterruption[]);
      if (!data || data.length < 500) break;
    }
    const byId = new Map(remoteRows.map((row) => [row.id, row]));
    for (const row of localRows) byId.set(row.id, row);
    return Array.from(byId.values()).sort(
      (first, second) => second.interrupted_at.localeCompare(first.interrupted_at)
    );
  },

  async getAnalytics( userId: string ): Promise<AnalyticsSummary> {
    const [ sessions, stats, subjects ] = await Promise.all( [
      sessionRepository.getAll( userId ),
      this.getDailyStatistics( userId ),
      subjectRepository.getAll( userId ),
    ] );

    const completedSessions = sessions.filter( ( s ) => s.status === 'completed' );

    // 1. Total seconds & counts
    const totalFocusSeconds = completedSessions.reduce(
      ( acc, s ) => acc + ( s.duration_seconds || 0 ),
      0
    );
    const totalSessions = completedSessions.length;
    const avgSessionSeconds = totalSessions > 0 ? Math.round( totalFocusSeconds / totalSessions ) : 0;

    // 2. Weekly Bar Chart Data (last 7 days)
    const last7Days = getLast7Days();
    const weeklyData: WeeklyData[] = last7Days.map( ( dateObj ) => {
      const dateStr = toISODateString( dateObj );
      const daySessions = completedSessions.filter( ( s ) => s.start_time.startsWith( dateStr ) );
      const daySeconds = daySessions.reduce( ( acc, s ) => acc + ( s.duration_seconds || 0 ), 0 );
      return {
        day: getDayName( dateObj ),
        date: dateStr,
        minutes: Math.round( daySeconds / 60 ),
        sessions: daySessions.length,
      };
    } );

    // 3. Subject-wise distribution
    const subjectMap = new Map<string, { seconds: number; count: number }>();
    completedSessions.forEach( ( s ) => {
      const subId = s.subject_id || 'unassigned';
      const curr = subjectMap.get( subId ) || { seconds: 0, count: 0 };
      curr.seconds += s.duration_seconds || 0;
      curr.count += 1;
      subjectMap.set( subId, curr );
    } );

    const subjectData: SubjectAnalytics[] = subjects.map( ( sub ) => {
      const metrics = subjectMap.get( sub.id ) || { seconds: 0, count: 0 };
      const percentage =
        totalFocusSeconds > 0 ? Math.round( ( metrics.seconds / totalFocusSeconds ) * 100 ) : 0;
      return {
        subject: sub,
        totalSeconds: metrics.seconds,
        sessions: metrics.count,
        percentage,
      };
    } );

    // 4. Streaks
    const streakDays = this.calculateStreak( stats.map( ( s ) => s.stat_date ) );

    // 5. Most productive day & hour
    let mostProductiveDay: string | null = null;
    let maxDayMinutes = 0;
    weeklyData.forEach( ( w ) => {
      if ( w.minutes > maxDayMinutes ) {
        maxDayMinutes = w.minutes;
        mostProductiveDay = w.day;
      }
    } );

    const hourCounts = new Array( 24 ).fill( 0 );
    completedSessions.forEach( ( s ) => {
      const hour = new Date( s.start_time ).getHours();
      hourCounts[ hour ] += s.duration_seconds || 0;
    } );
    let maxHour = 0;
    let mostProductiveHour: number | null = null;
    hourCounts.forEach( ( val, hour ) => {
      if ( val > maxHour ) {
        maxHour = val;
        mostProductiveHour = hour;
      }
    } );

    // 6. Goal completion rate
    const goalsAchievedCount = stats.filter( ( s ) => s.goal_achieved ).length;
    const goalCompletionRate =
      stats.length > 0 ? Math.round( ( goalsAchievedCount / stats.length ) * 100 ) : 0;

    return {
      totalFocusSeconds,
      totalSessions,
      avgSessionSeconds,
      currentStreakDays: streakDays.current,
      longestStreakDays: streakDays.longest,
      mostProductiveDay,
      mostProductiveHour,
      weeklyData,
      subjectData,
      goalCompletionRate,
    };
  },

  async getDailyStatistics( userId: string ): Promise<DailyStatistic[]> {
    if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
      const statistics: DailyStatistic[] = [];
      const pageSize = 500;
      let cloudFetchSucceeded = false;
      for ( let offset = 0; ; offset += pageSize ) {
        const { data, error } = await supabase
          .from( 'daily_statistics' )
          .select( '*' )
          .eq( 'user_id', userId )
          .order( 'stat_date', { ascending: false } )
          .range( offset, offset + pageSize - 1 );
        if ( error || !data ) {
          if ( !reportPublicSchemaError( error ) ) {
            console.error( '[Analytics] Cloud statistics load failed:', error?.message ?? 'No data returned' );
          }
          break;
        }
        statistics.push( ...( data as DailyStatistic[] ) );
        if ( data.length < pageSize ) {
          cloudFetchSucceeded = true;
          break;
        }
      }
      if ( cloudFetchSucceeded ) {
        const localStats = await getLocalDailyStats( userId );
        const localByDate = new Map( localStats.map( ( statistic ) => [ statistic.stat_date, statistic ] ) );
        const pendingDates = new Set(
          ( await getUnsyncedLocalSessions( userId ) )
            .filter( ( session ) => session.status === 'completed' )
            .map( ( session ) => session.start_time.slice( 0, 10 ) )
        );
        for ( const queued of await getQueuedRecordActions( 'focus_sessions', userId ) ) {
          if ( queued.action === 'delete' && queued.statDate ) pendingDates.add( queued.statDate );
        }
        const merged = new Map( statistics.map( ( statistic ) => [ statistic.stat_date, statistic ] ) );
        for ( const date of pendingDates ) {
          const local = localByDate.get( date );
          if ( local ) merged.set( date, local );
          else merged.delete( date );
        }
        return Array.from( merged.values() ).sort(
          ( first, second ) => second.stat_date.localeCompare( first.stat_date )
        );
      }
    }
    return getLocalDailyStats( userId );
  },

  calculateStreak( dates: string[] ): { current: number; longest: number } {
    if ( dates.length === 0 ) return { current: 0, longest: 0 };

    const uniqueSorted = Array.from( new Set( dates ) ).sort().reverse();
    const today = toISODateString( new Date() );
    const yesterdayDate = new Date();
    yesterdayDate.setDate( yesterdayDate.getDate() - 1 );
    const yesterday = toISODateString( yesterdayDate );

    let current = 0;
    let longest = 0;
    let tempStreak = 0;

    // Check if streak is active (today or yesterday)
    const hasToday = uniqueSorted.includes( today );
    const hasYesterday = uniqueSorted.includes( yesterday );

    if ( hasToday || hasYesterday ) {
      let checkDate = new Date( hasToday ? today : yesterday );
      for ( const d of uniqueSorted ) {
        const expected = toISODateString( checkDate );
        if ( d === expected ) {
          current++;
          checkDate.setDate( checkDate.getDate() - 1 );
        } else if ( d < expected ) {
          break;
        }
      }
    }

    // Longest streak
    for ( let i = 0; i < uniqueSorted.length; i++ ) {
      if ( i === 0 ) {
        tempStreak = 1;
      } else {
        const prev = new Date( uniqueSorted[ i - 1 ] );
        const curr = new Date( uniqueSorted[ i ] );
        const diffDays = Math.round( ( prev.getTime() - curr.getTime() ) / ( 1000 * 3600 * 24 ) );
        if ( diffDays === 1 ) {
          tempStreak++;
        } else {
          tempStreak = 1;
        }
      }
      if ( tempStreak > longest ) longest = tempStreak;
    }

    return { current, longest: Math.max( longest, current ) };
  },
};
