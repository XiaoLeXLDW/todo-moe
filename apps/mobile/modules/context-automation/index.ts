import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type ContextAutomationSettings = {
  getEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<boolean>;
};

export default Platform.OS === 'android'
  ? requireOptionalNativeModule<ContextAutomationSettings>('MindwtrContextAutomationSettings')
  : null;
