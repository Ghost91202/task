import { ACHIEVEMENTS } from '../constants/achievements';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import type { Achievement, UserAchievement, UserId } from '../types';
import { isUuid } from '../utils/idUtils';

export const achievementRepository = {
	async getCatalog(): Promise<Achievement[]> {
		if ( !isSupabaseConfigured || isPublicSchemaMissing() ) return ACHIEVEMENTS;

		const { data, error } = await supabase
			.from( 'achievements' )
			.select( '*' )
			.order( 'threshold', { ascending: true } );
		if ( error ) {
			if ( reportPublicSchemaError( error ) ) return ACHIEVEMENTS;
			console.error( '[Achievements] Cloud catalog load failed:', error.message );
			throw new Error( `Could not load achievement catalog: ${ error.message }` );
		}
		return ( data as Achievement[] ) ?? [];
	},

	async getEarned( userId: UserId ): Promise<UserAchievement[]> {
		if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) return [];

		const { data, error } = await supabase
			.from( 'user_achievements' )
			.select( '*' )
			.eq( 'user_id', userId )
			.order( 'earned_at', { ascending: false } );
		if ( error ) {
			if ( reportPublicSchemaError( error ) ) return [];
			throw new Error( `Could not load earned achievements: ${ error.message }` );
		}
		return ( data as UserAchievement[] ) ?? [];
	},

	async awardEligible(): Promise<number> {
		if ( !isSupabaseConfigured || isPublicSchemaMissing() ) return 0;
		const { data, error } = await supabase.rpc( 'award_eligible_achievements' );
		if ( error ) {
			if ( reportPublicSchemaError( error ) ) return 0;
			throw new Error( `Could not award eligible achievements: ${ error.message }` );
		}
		return typeof data === 'number' ? data : 0;
	},
};
