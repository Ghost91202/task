import AsyncStorage from '@react-native-async-storage/async-storage';

export type LearningReminderKind = 'task' | 'exam';
export type LearningReminderLabel = '1-day reminder' | 'due date';

export interface LearningReminderOccurrence {
	label: LearningReminderLabel;
	date: Date;
}

interface StoredReminder {
	kind: LearningReminderKind;
	entityId: string;
	label: LearningReminderLabel;
	scheduledId: string;
	scheduledFor: string;
}

const STORAGE_KEY = 'learning_notifications_registry';

function registryKey( kind: LearningReminderKind, entityId: string, label: LearningReminderLabel ): string {
	return `${ kind }:${ entityId }:${ label }`;
}

async function readRegistry(): Promise<Record<string, StoredReminder>> {
	try {
		const raw = await AsyncStorage.getItem( STORAGE_KEY );
		if ( !raw ) return {};
		const parsed = JSON.parse( raw ) as Record<string, StoredReminder>;
		return typeof parsed === 'object' && parsed ? parsed : {};
	} catch {
		return {};
	}
}

async function writeRegistry( registry: Record<string, StoredReminder> ): Promise<void> {
	await AsyncStorage.setItem( STORAGE_KEY, JSON.stringify( registry ) );
}

export function buildReminderSchedule( dueDate: Date ): LearningReminderOccurrence[] {
	if ( !dueDate || Number.isNaN( dueDate.getTime() ) ) return [];

	const occurrences: LearningReminderOccurrence[] = [];
	const dueTime = new Date( dueDate );
	const oneDayBefore = new Date( dueTime.getTime() - 24 * 60 * 60 * 1000 );

	if ( oneDayBefore.getTime() > Date.now() ) {
		occurrences.push( { label: '1-day reminder', date: oneDayBefore } );
	}

	if ( dueTime.getTime() > Date.now() ) {
		occurrences.push( { label: 'due date', date: dueTime } );
	}

	return occurrences;
}

export async function cancelLearningReminder( kind: LearningReminderKind, entityId: string ): Promise<void> {
	const registry = await readRegistry();
	const keys = Object.entries( registry )
		.filter( ( [ key ] ) => key.startsWith( `${ kind }:${ entityId }:` ) )
		.map( ( [ key, value ] ) => ( { key, id: value.scheduledId } ) );

	try {
		const Notifications = await import( 'expo-notifications' );
		for ( const { key, id } of keys ) {
			try {
				if ( id ) {
					await Notifications.cancelScheduledNotificationAsync( id );
				}
			} catch {
				// Ignore cancelled or already-expired notifications.
			} finally {
				delete registry[ key ];
			}
		}
	} catch {
		for ( const { key } of keys ) {
			delete registry[ key ];
		}
	}

	await writeRegistry( registry );
}

export async function scheduleLearningReminder(
	kind: LearningReminderKind,
	entityId: string,
	userId: string,
	title: string,
	dueDate: string | null,
): Promise<void> {
	if ( !dueDate || !title.trim() ) {
		await cancelLearningReminder( kind, entityId );
		return;
	}

	const { preferenceRepository } = await import( '../repositories/preferenceRepository' );
	const settings = await preferenceRepository.get( userId ).catch( () => null );
	if ( !settings?.notifications_enabled ) {
		await cancelLearningReminder( kind, entityId );
		return;
	}

	let Notifications: typeof import( 'expo-notifications' ) | null = null;
	try {
		Notifications = await import( 'expo-notifications' );
	} catch {
		return;
	}

	const permission = await Notifications.getPermissionsAsync().catch( () => ( { status: 'denied' as const } ) );
	if ( permission.status !== 'granted' ) {
		await cancelLearningReminder( kind, entityId );
		return;
	}

	const targetDate = new Date( dueDate );
	const occurrences = buildReminderSchedule( targetDate );
	if ( occurrences.length === 0 ) {
		await cancelLearningReminder( kind, entityId );
		return;
	}

	const registry = await readRegistry();
	const staleKeys = Object.entries( registry )
		.filter( ( [ key, value ] ) => value.kind === kind && value.entityId === entityId )
		.map( ( [ key ] ) => key );
	for ( const key of staleKeys ) {
		const scheduledId = registry[ key ]?.scheduledId;
		if ( scheduledId ) {
			try {
				await Notifications.cancelScheduledNotificationAsync( scheduledId );
			} catch {
				// ignore
			}
		}
		delete registry[ key ];
	}

	for ( const occurrence of occurrences ) {
		const key = registryKey( kind, entityId, occurrence.label );
		const existing = registry[ key ];
		if ( existing?.scheduledId ) {
			try {
				await Notifications.cancelScheduledNotificationAsync( existing.scheduledId );
			} catch {
				// ignore
			}
		}

		const scheduledId = await Notifications.scheduleNotificationAsync( {
			content: {
				title: occurrence.label === 'due date' ? `Task due today: ${ title }` : `${ title } is due soon`,
				body: occurrence.label === 'due date'
					? 'Your study deadline is today. Take the next step and finish the task.'
					: 'A deadline is approaching. Review your study plan before it slips.',
				sound: true,
			},
			trigger: {
				type: Notifications.SchedulableTriggerInputTypes.DATE,
				date: occurrence.date,
			},
		} );

		registry[ key ] = {
			kind,
			entityId,
			label: occurrence.label,
			scheduledId,
			scheduledFor: occurrence.date.toISOString(),
		};
	}

	await writeRegistry( registry );
}
