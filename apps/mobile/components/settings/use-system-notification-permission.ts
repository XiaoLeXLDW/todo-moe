import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getNotificationPermissionStatus } from '@/lib/notification-service';

type Permission = Awaited<ReturnType<typeof getNotificationPermissionStatus>>;

export function useSystemNotificationPermission(enabled: boolean) {
    const [permission, setPermission] = useState<Permission | null>(null);
    const pending = useRef<Promise<Permission> | null>(null);
    const observing = useRef(false);
    const trackPermission = useCallback(async (request: Promise<Permission>) => {
        pending.current = request;
        const result = await request;
        if (pending.current === request) {
            pending.current = null;
            setPermission(result);
        }
        return result;
    }, []);

    const refreshPermission = useCallback(async () => {
        if (observing.current) await trackPermission(getNotificationPermissionStatus()).catch(console.error);
    }, [trackPermission]);

    useEffect(() => {
        if (!enabled) {
            setPermission(null);
            return;
        }
        observing.current = true;
        void refreshPermission();
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') void refreshPermission();
        });
        return () => {
            observing.current = false;
            pending.current = null;
            subscription.remove();
        };
    }, [enabled, refreshPermission]);

    return { permission: enabled ? permission : null, trackPermission, refreshPermission };
}
