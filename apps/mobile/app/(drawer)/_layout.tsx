import { AppPressable } from '@/components/app-pressable';
import { MOE_VISUAL } from '@/moe/visual-system';
import { Ionicons } from '@expo/vector-icons';
import { getHeaderTitle } from '@react-navigation/elements';
import { Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLanguage } from '../../contexts/language-context';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { MoeCelebration } from '@/moe/MoeCelebration';
import { MoeCompletionFeedbackHost } from '@/moe/MoeCompletionFeedback';
import { requestMotionFrames } from '@/moe/frame-rate';

function DrawerHeader({
  title,
  canGoBack,
  onBack,
  tintColor,
  backgroundColor,
  borderColor,
  backAccessibilityLabel,
}: {
  title: string;
  canGoBack: boolean;
  onBack: () => void;
  tintColor: string;
  backgroundColor: string;
  borderColor: string;
  backAccessibilityLabel: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.headerContainer,
        {
          backgroundColor,
          borderBottomColor: borderColor,
          height: 52 + insets.top,
          paddingTop: insets.top,
          paddingHorizontal: 8 + Math.max(insets.left, insets.right),
        },
      ]}
    >
      <AppPressable unstable_pressDelay={0}
        accessibilityRole="button"
        accessibilityLabel={backAccessibilityLabel}
        disabled={!canGoBack}
        hitSlop={8}
        onPress={onBack}
        style={[styles.headerBackButton, !canGoBack && styles.headerBackButtonHidden]}
      >
        <Ionicons color={tintColor} name="chevron-back" size={24} />
      </AppPressable>
      <Text numberOfLines={1} style={[styles.headerTitle, { color: tintColor }]}>
        {title}
      </Text>
      <View style={styles.headerBackButton} />
    </View>
  );
}

// Cold starts and deep links that land directly on a stack screen (session
// restore to Archive, widget/notification links) must still have the tabs
// beneath them, so the header back button and Android system back return to
// the app instead of exiting it (#842).
export const unstable_settings = {
  anchor: '(tabs)',
};

export default function AppLayout() {
  const tc = useThemeColors();
  const { t } = useLanguage();
  const backAccessibilityLabel = t('common.back');
  const pathname = usePathname();
  const reducedMotion = useReducedMotion();
  const { settingsScreen } = useGlobalSearchParams<{ settingsScreen?: string | string[] }>();
  const subpage = Array.isArray(settingsScreen) ? settingsScreen[0] : settingsScreen;
  const scopeKey = pathname === '/settings' && subpage ? `${pathname}/${subpage}` : pathname;

  return (
    <MoeCompletionFeedbackHost scopeKey={scopeKey}>
    <Stack
      screenListeners={{
        transitionStart: () => { if (!reducedMotion) requestMotionFrames(450); },
      }}
      screenOptions={{
        animation: reducedMotion ? 'none' : 'slide_from_right',
        contentStyle: { backgroundColor: tc.bg },
        header: ({ navigation, route, options, back }) => (
          <DrawerHeader
            backgroundColor={tc.cardBg}
            borderColor={tc.border}
            canGoBack={!!back}
            onBack={() => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              }
            }}
            tintColor={tc.text}
            title={getHeaderTitle(options, route.name)}
            backAccessibilityLabel={backAccessibilityLabel}
          />
        ),
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="board" options={{ title: t('nav.board') }} />
      <Stack.Screen name="calendar" options={{ title: t('nav.calendar') }} />
      <Stack.Screen name="review" options={{ title: t('nav.review') }} />
      <Stack.Screen name="contexts" options={{ title: t('contexts.title') }} />
      <Stack.Screen name="waiting" options={{ title: t('waiting.title') }} />
      <Stack.Screen name="someday" options={{ title: t('someday.title') }} />
      <Stack.Screen name="reference" options={{ title: t('nav.reference') }} />
      <Stack.Screen name="done" options={{ title: t('nav.done') }} />
      <Stack.Screen name="projects-screen" options={{ title: t('projects.title') }} />
      <Stack.Screen name="archived" options={{ title: t('archived.title') }} />
      <Stack.Screen name="trash" options={{ title: t('trash.title') }} />
      <Stack.Screen
        name="settings"
        options={{
          headerShown: false,
          gestureEnabled: true,
        }}
      />
      <Stack.Screen name="saved-search/[id]" options={{ title: t('search.title') }} />
    </Stack>
    <MoeCelebration />
    </MoeCompletionFeedbackHost>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBackButton: {
    borderRadius: MOE_VISUAL.pillRadius,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBackButtonHidden: {
    opacity: 0,
  },
  headerTitle: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
  },
});
