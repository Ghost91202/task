import { readPage } from '../services/supabase/pageRpc';
import { fetchWithCache } from '../utils/queryCache';
import { backfillRewardSql } from '../database/rewardBackfill';
import * as Crypto from 'expo-crypto';
import {
  getDb,
  getLocalFocusInterruptions,
  getLocalDailyStats,
  getQueuedRecordActions,
  getUnsyncedLocalSessions,
  runDbWrite,
} from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';
import { sessionRepository } from './sessionRepository';
import { subjectRepository } from './subjectRepository';
import type { AnalyticsSummary, DailyStatistic, WeeklyData, SubjectAnalytics } from '../types';
import type { FocusInterruption } from '../types';
import { getLastNDaysLocal, getCurrentLocalDate, getYesterdayLocalDate, toLocalDateKey } from '../utils/dateUtils';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import { getLevelProgress } from '../utils/productivityReports';

export const MIN_SESSION_SECONDS = 60;
export const STREAK_MIN_SECONDS = 600; // 10 minutes

export interface ChallengeProgressSummary {
  id: string;
  title: string;
  progressSeconds: number;
  targetSeconds: number;
  completed: boolean;
}

export interface EngagementRewards {
  totalXp: number;
  level: ReturnType<typeof getLevelProgress>;
  history: Array<{ id: string; amount: number; reason: string; created_at: string }>;
  challenges: ChallengeProgressSummary[];
}

interface LocalXpRow {
  id: string;
  amount: number;
  reason: string;
  created_at: string;
}

async function computeLocalEngagementRewards( userId: string ): Promise<EngagementRewards> {
  const db = await getDb();

  await runDbWrite( async ( writeDb ) => {
    await writeDb.runAsync( backfillRewardSql, { $owner: userId, $minimum: MIN_SESSION_SECONDS } );
  } );
  // Allow for timezone offsets in older stored timestamps. Bucket by local day below.
  const earliest = new Date( Date.now() - 9 * 86400000 ).toISOString().slice( 0, 10 );
  const [ sessions, total, localXpRows ] = await Promise.all( [
    db.getAllAsync<{ duration_seconds: number; start_time: string }>(
      `SELECT duration_seconds, start_time FROM local_sessions
       WHERE user_id = ? AND start_time >= ? AND status = 'completed'
         AND session_type != 'break' AND duration_seconds >= ?`,
      userId, earliest, MIN_SESSION_SECONDS
    ),
    db.getFirstAsync<{ amount: number }>(
      'SELECT sum(max(amount, 0)) AS amount FROM local_xp_events WHERE user_id = ?', userId
    ),
    db.getAllAsync<LocalXpRow>(
      `SELECT id, amount, reason, created_at FROM local_xp_events
       WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`, userId
    ),
  ] );

  const todayKey = getCurrentLocalDate();
  const weekDates = new Set( getLastNDaysLocal( 7 ) );
  let todayFocusSeconds = 0;
  let weekFocusSeconds = 0;
  for ( const session of sessions ) {
    const secs = session.duration_seconds ?? 0;
    const localDate = toLocalDateKey( session.start_time );
    if ( localDate === todayKey ) todayFocusSeconds += secs;
    if ( weekDates.has( localDate ) ) weekFocusSeconds += secs;
  }

  const totalXp = total?.amount ?? 0;
  const localChallenges: ChallengeProgressSummary[] = [
    {
      id: 'local-daily-30m',
      title: 'Daily Focus Sprint (30 min)',
      progressSeconds: todayFocusSeconds,
      targetSeconds: 30 * 60,
      completed: todayFocusSeconds >= 30 * 60,
    },
    {
      id: 'local-weekly-3h',
      title: 'Weekly Study Momentum (3 hrs)',
      progressSeconds: weekFocusSeconds,
      targetSeconds: 180 * 60,
      completed: weekFocusSeconds >= 180 * 60,
    },
    {
      id: 'local-weekly-5h',
      title: 'Deep Work Marathon (5 hrs)',
      progressSeconds: weekFocusSeconds,
      targetSeconds: 300 * 60,
      completed: weekFocusSeconds >= 300 * 60,
    },
  ];

  return {
    totalXp,
    level: getLevelProgress( totalXp ),
    history: localXpRows.slice( 0, 10 ).map( ( r ) => ( {
      id: r.id,
      amount: r.amount,
      reason: r.reason,
      created_at: r.created_at,
    } ) ),
    challenges: localChallenges,
  };
}

export const statsRepository = {
  async recordLocalXpEvent(
    userId: string,
    sourceKey: string,
    amount: number,
    reason: string
  ): Promise<void> {
    await runDbWrite( async ( db ) => {
      await db.runAsync(
        `INSERT OR IGNORE INTO local_xp_events (id, user_id, source_key, amount, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [ Crypto.randomUUID(), userId, sourceKey, Math.max( 0, Math.round( amount ) ), reason, new Date().toISOString() ]
      );
    } );
  },

  async getEngagementRewards( userId: string, onLocal?: ( rewards: EngagementRewards ) => void ): Promise<EngagementRewards> {
    const localRewards = await computeLocalEngagementRewards( userId );
    onLocal?.( localRewards );
    if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) {
      return localRewards;
    }

    try {
      const { data: remote } = await fetchWithCache( {
        userId, namespace: 'remote_rewards', staleTimeMs: 60000,
        fetcher: async () => {
          const summary = await readPage<{
            history: { id: string; amount: number; reason: string; created_at: string }[];
            total: number;
            challenges: unknown[];
            progress: unknown[];
          }>('get_reward_summary');
          if (summary) return summary;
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
            throw new Error( 'Rewards unavailable.' );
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
              throw new Error( 'Rewards unavailable.' );
            }
            xpRows.push( ...( data ?? [] ) );
            if ( !data || data.length < 500 ) break;
          }

          return {
            progress: progressResult.data, challenges: challengeResult.data,
            total: xpRows.reduce( ( sum, row ) => sum + Math.max( 0, row.amount ), 0 ),
            history: xpRows.slice( 0, 10 ),
          };
        },
      } );
      const xpRows = remote.history;
      const progressRows = ( remote.progress ?? [] ) as {
        challenge_id: string;
        progress_seconds: number;
        completed_at: string | null;
      }[];
      const challengeRows = ( remote.challenges ?? [] ) as {
        id: string;
        title: string;
        target_seconds: number;
        starts_at: string;
        ends_at: string;
      }[];
      const progressByChallenge = new Map( progressRows.map( ( row ) => [ row.challenge_id, row ] ) );
      const currentTime = Date.now();
      const cloudChallenges = challengeRows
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
        } );

      const cloudTotalXp = remote.total;
      const useCloudXp = xpRows.length > 0 && cloudTotalXp >= localRewards.totalXp;
      const totalXp = useCloudXp ? cloudTotalXp : localRewards.totalXp;

      return {
        totalXp,
        level: getLevelProgress( totalXp ),
        history: ( useCloudXp ? xpRows : localRewards.history ).slice( 0, 10 ),
        challenges: cloudChallenges.length > 0 ? cloudChallenges : localRewards.challenges,
      };
    } catch {
      return localRewards;
    }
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
          console.error('[Analytics] Cloud interruptions load failed:', error.message);
        }
        return localRows;
      }
      remoteRows.push(...((data ?? []) as FocusInterruption[]));
      if (!data || data.length < 500) break;
    }
    const localMap = new Map(localRows.map((item) => [item.id, item]));
    remoteRows.forEach((item) => localMap.set(item.id, item));
    return Array.from(localMap.values()).sort(
      (a, b) => new Date(b.interrupted_at).getTime() - new Date(a.interrupted_at).getTime()
    );
  },

  async getAnalytics( userId: string ): Promise<AnalyticsSummary> {
    const [ sessions, stats, subjects ] = await Promise.all( [
      sessionRepository.getAll( userId ),
      this.getDailyStatistics( userId ),
      subjectRepository.getAll( userId ),
    ] );

    // Filter sessions to only those >= MIN_SESSION_SECONDS (60 seconds)
    const completedSessions = sessions.filter(
      ( s ) => s.status === 'completed' && ( s.duration_seconds || 0 ) >= MIN_SESSION_SECONDS
    );

    // 1. Total seconds & counts
    const totalFocusSeconds = completedSessions.reduce(
      ( acc, s ) => acc + ( s.duration_seconds || 0 ),
      0
    );
    const totalSessions = completedSessions.length;
    const avgSessionSeconds = totalSessions > 0 ? Math.round( totalFocusSeconds / totalSessions ) : 0;

    // 2. Weekly Bar Chart Data (last 7 local days)
    const last7Dates = getLastNDaysLocal( 7 );
    const week = new Map( last7Dates.map( key => [ key, { seconds: 0, sessions: 0 } ] ) );
    for ( const session of completedSessions ) {
      const bucket = week.get( toLocalDateKey( session.start_time ) );
      if ( bucket ) {
        bucket.seconds += session.duration_seconds || 0;
        bucket.sessions++;
      }
    }
    const weeklyData: WeeklyData[] = last7Dates.map( ( dateStr ) => {
      const bucket = week.get( dateStr )!;
      const [ y, m, d ] = dateStr.split( '-' ).map( Number );
      const dateObj = new Date( Date.UTC( y, m - 1, d ) );
      return {
        day: dateObj.toLocaleDateString( 'en-US', { weekday: 'short', timeZone: 'UTC' } ),
        date: dateStr,
        minutes: Math.floor( bucket.seconds / 60 ),
        sessions: bucket.sessions,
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

    // 4. Streaks: Count days where focus >= STREAK_MIN_SECONDS (10 minutes)
    const qualifyingStreakDates = stats
      .filter( ( s ) => ( s.total_seconds || 0 ) >= STREAK_MIN_SECONDS )
      .map( ( s ) => s.stat_date );
    const streakDays = this.calculateStreak( qualifyingStreakDates );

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
    const recordedDaysCount = stats.length;
    const goalsAchievedCount = stats.filter( ( s ) => s.goal_achieved ).length;
    const goalCompletionRate =
      recordedDaysCount > 0 ? Math.round( ( goalsAchievedCount / recordedDaysCount ) * 100 ) : 0;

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

  async getDailyStatistics( userId: string, forceCloudSync: boolean = false ): Promise<DailyStatistic[]> {
    const localStats = await getLocalDailyStats( userId );
    if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) return localStats;
    if ( localStats.length > 0 && !forceCloudSync ) {
      return localStats;
    }
    const result = await fetchWithCache( {
      userId, namespace: 'daily_stats', staleTimeMs: 60000, force: forceCloudSync,
      fetcher: () => this.fetchDailyStatistics( userId ),
    } );
    return result.data;
  },

  async fetchDailyStatistics( userId: string ): Promise<DailyStatistic[]> {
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
            .filter( ( session ) => session.status === 'completed' && ( session.duration_seconds || 0 ) >= MIN_SESSION_SECONDS )
            .map( ( session ) => session.start_time.slice( 0, 10 ) )
        );
        for ( const queued of await getQueuedRecordActions( 'focus_sessions', userId ) ) {
          if ( queued.statDate ) {
            pendingDates.add( queued.statDate );
          }
        }
        const merged = statistics.map( ( remoteStat ) => {
          if ( !pendingDates.has( remoteStat.stat_date ) ) {
            return remoteStat;
          }
          const localMatch = localByDate.get( remoteStat.stat_date );
          return localMatch ? { ...remoteStat, ...localMatch } : remoteStat;
        } );
        for ( const localStat of localStats ) {
          if ( pendingDates.has( localStat.stat_date ) && !merged.some( ( stat ) => stat.stat_date === localStat.stat_date ) ) {
            merged.push( localStat );
          }
        }
        return merged.sort( ( a, b ) => b.stat_date.localeCompare( a.stat_date ) );
      }
    }

    return await getLocalDailyStats( userId );
  },

  calculateStreak( dates: string[] ): { current: number; longest: number } {
    if ( dates.length === 0 ) return { current: 0, longest: 0 };

    const uniqueSorted = Array.from( new Set( dates ) ).sort().reverse();
    const today = getCurrentLocalDate();
    const yesterday = getYesterdayLocalDate();

    let current = 0;
    let longest = 0;
    let tempStreak = 0;

    // Check if streak is active (today or yesterday)
    const hasToday = uniqueSorted.includes( today );
    const hasYesterday = uniqueSorted.includes( yesterday );

    if ( hasToday || hasYesterday ) {
      let checkDateStr = hasToday ? today : yesterday;
      for ( const d of uniqueSorted ) {
        if ( d === checkDateStr ) {
          current++;
          const [ y, m, dayNum ] = checkDateStr.split( '-' ).map( Number );
          const prev = new Date( Date.UTC( y, m - 1, dayNum - 1 ) );
          checkDateStr = prev.toISOString().slice( 0, 10 );
        } else if ( d < checkDateStr ) {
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
