import { AppPressable } from '@/components/app-pressable';
import React from 'react';
import { Alert, Linking, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ChevronRight, ExternalLink as ExternalLinkIcon, type LucideIcon } from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemeColors } from '@/hooks/use-theme-colors';
import { useLanguage } from '@/contexts/language-context';

import { styles } from './settings.styles';
import type { SettingsScreen } from './settings.constants';

type MenuItemIcon = LucideIcon;

export function SubHeader({ title }: { title: string }) {
    const tc = useThemeColors();

    return (
        <View style={styles.subHeader}>
            <Text style={[styles.subHeaderTitle, { color: tc.text }]}>{title}</Text>
        </View>
    );
}

export function MenuItem({
    title,
    description,
    icon: Icon,
    onPress,
    isLast,
    showIndicator,
    indicatorColor,
    indicatorAccessibilityLabel,
    disabled = false,
}: {
    title: string;
    description?: string;
    icon?: MenuItemIcon;
    onPress: () => void;
    isLast?: boolean;
    showIndicator?: boolean;
    indicatorColor?: string;
    indicatorAccessibilityLabel?: string;
    disabled?: boolean;
}) {
    const tc = useThemeColors();
    const accessibilityLabel = [
        title,
        description,
        indicatorAccessibilityLabel,
    ].filter(Boolean).join('. ');

    return (
        <AppPressable scaleOnPress={false} pressShape="bleed"
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ disabled }}
            disabled={disabled}
            style={[
                styles.menuItem,
                Icon || description ? styles.menuItemDetailed : null,
                {
                    borderBottomColor: tc.border,
                    borderBottomWidth: isLast ? 0 : 1,
                    opacity: disabled ? 0.5 : 1,
                },
            ]}
            onPress={onPress}
        >
            <View style={styles.menuLeft}>
                {Icon && (
                    <View style={styles.menuIconSlot} pointerEvents="none">
                        <Icon color={tc.secondaryText} size={20} strokeWidth={2} />
                    </View>
                )}
                <View style={styles.menuTextBlock}>
                    <Text style={[styles.menuLabel, { color: tc.text }]} numberOfLines={2}>
                        {title}
                    </Text>
                    {description && (
                        <Text style={[styles.menuDescription, { color: tc.secondaryText }]} numberOfLines={2}>
                            {description}
                        </Text>
                    )}
                </View>
            </View>
            <View style={styles.menuRight}>
                {showIndicator && (
                    <View
                        accessibilityLabel={indicatorAccessibilityLabel}
                        accessibilityRole="text"
                        style={[styles.updateDot, { backgroundColor: indicatorColor ?? tc.danger }]}
                    />
                )}
                <ChevronRight color={tc.secondaryText} size={20} strokeWidth={2.2} />
            </View>
        </AppPressable>
    );
}

export function SettingsGuideLink({
    description,
    style,
    testID,
    title,
    url,
}: {
    description?: string;
    style?: StyleProp<ViewStyle>;
    testID?: string;
    title: string;
    url: string;
}) {
    const tc = useThemeColors();
    const { language } = useLanguage();
    const zh = language?.startsWith('zh');

    return (
        <AppPressable scaleOnPress={false}
            accessibilityHint={zh ? '在浏览器中打开外部指南。' : 'Opens an external guide in your browser.'}
            accessibilityLabel={description ? `${title}. ${description}` : title}
            accessibilityRole="link"
            onPress={() => {
                void Linking.openURL(url).catch(() => {
                    Alert.alert(zh ? '无法打开指南' : 'Could not open guide', url);
                });
            }}
            style={[
                styles.guideLinkInline,
                style,
            ]}
            testID={testID}
        >
            <Text style={[styles.guideLinkLabel, { color: tc.tint }]}>{title}</Text>
            <ExternalLinkIcon color={tc.tint} size={15} strokeWidth={2.2} />
        </AppPressable>
    );
}

// Expo queues navigation actions. A second press before blur must not push
// another copy of a subpage or pop straight through its parent.
export function useSettingsNavigation(current?: SettingsScreen) {
    const router = useRouter();
    const leaving = React.useRef(false);
    useFocusEffect(React.useCallback(() => {
        leaving.current = false;
        return () => { leaving.current = true; };
    }, []));
    const back = () => {
        if (leaving.current || !router.canGoBack()) return;
        leaving.current = true;
        router.back();
    };
    const open = (next: SettingsScreen) => {
        if (leaving.current || next === current) return;
        if (next === 'main') return back();
        leaving.current = true;
        router.push({ pathname: '/settings', params: { settingsScreen: next } });
    };
    return { open, back, canGoBack: router.canGoBack() };
}

export function SettingsTopBar({ title }: { title?: string } = {}) {
    const { back, canGoBack } = useSettingsNavigation();
    const { t } = useLanguage();
    const tc = useThemeColors();
    const insets = useSafeAreaInsets();
    const backText = t('common.back');

    return (
        <View
            style={[
                styles.topBar,
                {
                    backgroundColor: tc.cardBg,
                    borderBottomColor: tc.border,
                    minHeight: 52 + insets.top,
                    paddingTop: insets.top,
                    paddingHorizontal: 8 + Math.max(insets.left, insets.right),
                },
            ]}
        >
            <AppPressable unstable_pressDelay={0}
                accessibilityRole="button"
                accessibilityLabel={backText}
                disabled={!canGoBack}
                hitSlop={8}
                onPress={back}
                style={[styles.topBarBackButton, !canGoBack && styles.topBarBackButtonHidden]}
            >
                <Ionicons color={tc.text} name="chevron-back" size={24} />
            </AppPressable>
            <Text style={[styles.topBarTitle, { color: tc.text }]} numberOfLines={2}>
                {title ?? t('settings.title')}
            </Text>
            <View style={styles.topBarBackButton} />
        </View>
    );
}
