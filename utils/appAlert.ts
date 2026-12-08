import {Alert as NativeAlert, Platform, type AlertButton} from 'react-native';

export const Alert = Platform.OS === 'web' ? {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    const prompt = [title, message].filter(Boolean).join('\n\n');
    const action = buttons?.find(button => button.style !== 'cancel');
    if (action && buttons?.some(button => button.style === 'cancel')) {
      if (window.confirm(prompt)) action.onPress?.();
    } else {
      window.alert(prompt);
      action?.onPress?.();
    }
  },
} : NativeAlert;
