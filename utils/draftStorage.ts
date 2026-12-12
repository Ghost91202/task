import AsyncStorage from '@react-native-async-storage/async-storage';

export async function saveDraft<T>( scope: string, userId: string, recordKey: string, payload: T ): Promise<void> {
  const key = `draft:${ scope }:${ userId }:${ recordKey }`;
  await AsyncStorage.setItem( key, JSON.stringify( { updatedAt: Date.now(), payload } ) );
}

export async function loadDraft<T>( scope: string, userId: string, recordKey: string ): Promise<T | null> {
  try {
    const key = `draft:${ scope }:${ userId }:${ recordKey }`;
    const raw = await AsyncStorage.getItem( key );
    if ( !raw ) return null;
    const parsed = JSON.parse( raw ) as { payload?: T };
    return parsed?.payload ?? null;
  } catch {
    return null;
  }
}

export async function clearDraft( scope: string, userId: string, recordKey: string ): Promise<void> {
  try {
    const key = `draft:${ scope }:${ userId }:${ recordKey }`;
    await AsyncStorage.removeItem( key );
  } catch { }
}
