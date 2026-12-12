import { Alert as NativeAlert, Platform, type AlertButton } from 'react-native';
import { useAppAlertStore } from '../components/ui/AppAlertHost';

export const Alert = Platform.OS === 'web'
  ? {
    alert( title: string, message?: string, buttons?: AlertButton[] ) {
      useAppAlertStore.getState().enqueue( title, message, buttons );
    },
  }
  : NativeAlert;
