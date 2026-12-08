import {Alert, Platform, Share} from 'react-native';

export async function shareText(title: string, message: string) {
  try {
    if (Platform.OS !== 'web') {
      await Share.share({title, message});
    } else if (navigator.share) {
      await navigator.share({title, text: message});
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(message);
      window.alert('Copied to clipboard.');
    } else {
      window.prompt('Copy to share', message);
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return;
    if (Platform.OS === 'web') window.prompt('Copy to share', message);
    else Alert.alert('Could not share', error instanceof Error ? error.message : 'Please try again.');
  }
}
