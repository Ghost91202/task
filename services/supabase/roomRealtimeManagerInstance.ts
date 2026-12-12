import { supabase } from './client';
import {
	RoomRealtimeManager,
	type ManagedRealtimeChannel,
} from './roomRealtimeManager';

export const roomRealtimeManager = new RoomRealtimeManager( {
	createChannel: ( topic ) => supabase.channel( topic ) as unknown as ManagedRealtimeChannel,
	removeChannel: async ( channel ) => {
		await supabase.removeChannel( channel as never );
	},
} );
