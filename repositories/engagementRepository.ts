import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';
import type { AccountabilityPartner, StudyChallenge } from '../types/messaging';

export type EncouragementKind =
  | 'good_luck'
  | 'keep_going'
  | 'great_progress'
  | 'congratulations'
  | 'study_together';

export const ENCOURAGEMENT_OPTIONS: { kind: EncouragementKind; emoji: string; label: string }[] = [
  { kind: 'good_luck', emoji: '🍀', label: 'Good luck' },
  { kind: 'keep_going', emoji: '💪', label: 'Keep going' },
  { kind: 'great_progress', emoji: '🔥', label: 'Great progress' },
  { kind: 'congratulations', emoji: '🎉', label: 'Congratulations' },
  { kind: 'study_together', emoji: '🤝', label: 'Study together' },
];

export const engagementRepository = {
  async getAccountabilityPartners( userId: string ): Promise<AccountabilityPartner[]> {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return [];
    const { data, error } = await supabase
      .from( 'accountability_partners' )
      .select( '*' )
      .or( `requester_id.eq.${ userId },partner_id.eq.${ userId }` )
      .in( 'status', [ 'pending', 'active' ] )
      .order( 'updated_at', { ascending: false } );
    if ( error ) return [];
    const rows = ( data ?? [] ) as {
      id: string;
      requester_id: string;
      partner_id: string;
      weekly_goal_minutes: number;
      weekly_goal_days: number;
      status: AccountabilityPartner[ 'status' ];
      last_checkin_at: string | null;
    }[];
    if ( rows.length === 0 ) return [];
    const peerIds = rows.map( ( r ) => ( r.requester_id === userId ? r.partner_id : r.requester_id ) );
    const { data: profs } = await supabase
      .from( 'profiles' )
      .select( 'id,username,display_name' )
      .in( 'id', peerIds );
    const profMap = new Map(
      ( ( profs ?? [] ) as { id: string; username: string | null; display_name: string | null }[] )
        .map( ( p ) => [ p.id, p ] )
    );
    return rows.map( ( r ) => {
      const peerId = r.requester_id === userId ? r.partner_id : r.requester_id;
      const peer = profMap.get( peerId );
      return {
        ...r,
        peer_id: peerId,
        peer_username: peer?.username ?? null,
        peer_display_name: peer?.display_name ?? null,
      };
    } );
  },

  async invitePartner( userId: string, partnerId: string, weeklyGoalMinutes = 300, weeklyGoalDays = 5 ): Promise<void> {
    const { error } = await supabase.from( 'accountability_partners' ).insert( {
      requester_id: userId,
      partner_id: partnerId,
      weekly_goal_minutes: weeklyGoalMinutes,
      weekly_goal_days: weeklyGoalDays,
      status: 'pending',
    } );
    if ( error ) throw new Error( error.message );
  },

  async respondPartner( id: string, status: 'active' | 'declined' | 'ended' ): Promise<void> {
    const { error } = await supabase
      .from( 'accountability_partners' )
      .update( { status, updated_at: new Date().toISOString() } )
      .eq( 'id', id );
    if ( error ) throw new Error( error.message );
  },

  async checkInPartner( id: string ): Promise<void> {
    const { error } = await supabase
      .from( 'accountability_partners' )
      .update( { last_checkin_at: new Date().toISOString(), updated_at: new Date().toISOString() } )
      .eq( 'id', id );
    if ( error ) throw new Error( error.message );
  },

  async sendEncouragement( senderId: string, recipientId: string, kind: EncouragementKind ): Promise<void> {
    const { error } = await supabase.from( 'study_encouragements' ).insert( {
      sender_id: senderId,
      recipient_id: recipientId,
      kind,
    } );
    if ( error ) throw new Error( error.message );
  },

  async getChallenges( userId: string ): Promise<StudyChallenge[]> {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return [];
    // Refresh validated server-side progress if RPC is available
    await Promise.resolve( supabase.rpc( 'refresh_my_study_challenges' ) ).catch( () => {} );

    const { data, error } = await supabase
      .from( 'study_challenges' )
      .select( 'id,creator_id,group_id,title,description,scope,subject_name,target_minutes,target_sessions,target_days,starts_at,ends_at,created_at' )
      .order( 'created_at', { ascending: false } )
      .limit( 30 );
    if ( error ) throw new Error( error.message );
    const list = ( data ?? [] ) as StudyChallenge[];
    if ( list.length === 0 ) return [];
    const { data: parts, error: partsError } = await supabase
      .from( 'study_challenge_participants' )
      .select( 'challenge_id,user_id,progress_minutes,progress_sessions,progress_days' )
      .in( 'challenge_id', list.map( ( c ) => c.id ) );
    if ( partsError ) throw new Error( partsError.message );
    const myMap = new Map<string, { progress_minutes: number; progress_sessions: number; progress_days: number }>();
    const countMap = new Map<string, number>();
    for ( const p of ( parts ?? [] ) as {
      challenge_id: string;
      user_id: string;
      progress_minutes: number;
      progress_sessions: number;
      progress_days: number;
    }[] ) {
      countMap.set( p.challenge_id, ( countMap.get( p.challenge_id ) ?? 0 ) + 1 );
      if ( p.user_id === userId ) myMap.set( p.challenge_id, p );
    }
    return list.map( ( c ) => ( {
      ...c,
      my_progress_minutes: myMap.get( c.id )?.progress_minutes ?? 0,
      my_progress_sessions: myMap.get( c.id )?.progress_sessions ?? 0,
      my_progress_days: myMap.get( c.id )?.progress_days ?? 0,
      participant_count: countMap.get( c.id ) ?? 0,
    } ) );
  },

  async createChallenge( params: {
    creatorId: string;
    title: string;
    scope: StudyChallenge[ 'scope' ];
    subjectName?: string | null;
    targetMinutes: number;
    targetSessions: number;
    targetDays: number;
    daysLength?: number;
  } ): Promise<void> {
    const endsAt = new Date( Date.now() + ( params.daysLength ?? 7 ) * 86_400_000 ).toISOString();
    const { data, error } = await supabase
      .from( 'study_challenges' )
      .insert( {
        creator_id: params.creatorId,
        title: params.title.trim(),
        scope: params.scope,
        subject_name: params.subjectName?.trim() || null,
        target_minutes: params.targetMinutes,
        target_sessions: params.targetSessions,
        target_days: params.targetDays,
        ends_at: endsAt,
      } )
      .select( 'id' )
      .single();
    if ( error ) throw new Error( error.message );
    if ( data?.id ) {
      await supabase.from( 'study_challenge_participants' ).upsert( {
        challenge_id: data.id,
        user_id: params.creatorId,
      } );
    }
  },

  async joinChallenge( challengeId: string, userId: string ): Promise<void> {
    const { error } = await supabase.from( 'study_challenge_participants' ).upsert(
      { challenge_id: challengeId, user_id: userId },
      { onConflict: 'challenge_id,user_id' }
    );
    if ( error ) throw new Error( error.message );
    await Promise.resolve( supabase.rpc( 'refresh_my_study_challenges' ) ).catch( () => {} );
  },

  async leaveChallenge( challengeId: string, userId: string ): Promise<void> {
    const { error } = await supabase
      .from( 'study_challenge_participants' )
      .delete()
      .eq( 'challenge_id', challengeId )
      .eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
  },

  async deleteChallenge( challengeId: string, creatorId: string ): Promise<void> {
    const { error } = await supabase
      .from( 'study_challenges' )
      .delete()
      .eq( 'id', challengeId )
      .eq( 'creator_id', creatorId );
    if ( error ) throw new Error( error.message );
  },
};
