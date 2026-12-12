import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';

const DEVICE_ID_KEY = '7ask_push_device_id';

async function getDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;
  const next = Crypto.randomUUID();
  await AsyncStorage.setItem(DEVICE_ID_KEY, next);
  return next;
}

export async function registerPushDevice(userId: string): Promise<boolean> {
  if (Platform.OS === 'web' || !isSupabaseConfigured) return false;
  try {
    const Notifications = await import('expo-notifications');
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return false;

    const projectId = 'b95ed5cf-3356-49c0-bf4a-c7ea98d289f1';
    const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
    const deviceId = await getDeviceId();

    const { error } = await supabase.from('push_devices').upsert(
      {
        user_id: userId,
        device_id: deviceId,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        push_token: tokenResult.data,
        active: true,
        last_registered_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,device_id' }
    );

    return !error;
  } catch {
    return false;
  }
}

export async function deactivatePushDevice(userId: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    const deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (!deviceId) return;
    await supabase
      .from('push_devices')
      .update({ active: false, last_registered_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('device_id', deviceId);
  } catch {}
}
