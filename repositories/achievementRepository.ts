import { ACHIEVEMENTS } from '../constants/achievements';
import { getDb, runDbWrite } from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import type { Achievement, UserAchievement, UserId } from '../types';
import { isUuid } from '../utils/idUtils';

export const achievementRepository = {
	async getCatalog(): Promise<Achievement[]> {
		if ( !isSupabaseConfigured || isPublicSchemaMissing() ) return ACHIEVEMENTS;

		try {
			const { data, error } = await supabase
				.from( 'achievements' )
				.select( '*' )
				.order( 'threshold', { ascending: true } );
			if ( error ) {
				reportPublicSchemaError( error );
				return ACHIEVEMENTS;
			}
			const rows = ( data as Achievement[] ) ?? [];
			return rows.length > 0 ? rows : ACHIEVEMENTS;
		} catch {
			return ACHIEVEMENTS;
		}
	},

	async getEarned( userId: string ): Promise<UserAchievement[]> {
		const db = await getDb();
		const local = await db.getAllAsync<UserAchievement>(
			'SELECT * FROM local_user_achievements WHERE user_id = ? ORDER BY earned_at DESC',
			[ userId ]
		);

		if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) return local;

		try {
			const { data, error } = await supabase
				.from( 'user_achievements' )
				.select( '*' )
				.eq( 'user_id', userId )
				.order( 'earned_at', { ascending: false } );
			if ( error ) {
				reportPublicSchemaError( error );
				return local;
			}
			const remote = ( data as UserAchievement[] ) ?? [];
			const merged = new Map<string, UserAchievement>();
			local.forEach( ( item ) => merged.set( item.achievement_id, item ) );
			remote.forEach( ( item ) => merged.set( item.achievement_id, item ) );
			return Array.from( merged.values() );
		} catch {
			return local;
		}
	},

	async unlockLocal( userId: UserId, achievementId: string ): Promise<void> {
		const id = `ach_${ userId }_${ achievementId }`;
		await runDbWrite( async ( db ) => {
			await db.runAsync(
				`INSERT OR IGNORE INTO local_user_achievements (id, user_id, achievement_id, earned_at)
				 VALUES (?, ?, ?, ?)`,
				[ id, userId, achievementId, new Date().toISOString() ]
			);
		} );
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
