import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type ContextAutomationSettings = {
  getEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<boolean>;
  finishEvent(eventId: string): Promise<void>;
  postNotification(eventId: string, context: string, title: string, body: string, channel: string): Promise<void>;
};

export default Platform.OS === 'android'
  ? requireOptionalNativeModule<ContextAutomationSettings>('MindwtrContextAutomationSettings')
  : null;
