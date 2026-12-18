import { useContext, useEffect } from 'react';
import { NavigationContext } from '@react-navigation/core';
import { addHardwareBackPressListener } from '@/lib/hardware-back';

// Frozen tabs can retain listeners. Check focus when Back is pressed.
// Native dialogs receive onRequestClose before the Activity's back event.
export function useFocusedBackHandler(enabled: boolean, exit: () => void) {
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    if (!enabled || !navigation) return;
    const subscription = addHardwareBackPressListener(() => {
      if (!navigation.isFocused()) return false;
      exit();
      return true;
    });
    return () => subscription.remove();
  }, [enabled, exit, navigation]);
}
