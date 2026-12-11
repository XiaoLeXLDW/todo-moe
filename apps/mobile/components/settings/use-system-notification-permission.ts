import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getNotificationPermissionStatus } from '@/lib/notification-service';

type Permission = Awaited<ReturnType<typeof getNotificationPermissionStatus>>;

export function useSystemNotificationPermission(enabled: boolean) {
    const [permission, setPermission] = useState<Permission | null>(null);
    const pending = useRef<Promise<Permission> | null>(null);
    const trackPermission = useCallback(async (request: Promise<Permission>) => {
        pending.current = request;
        const result = await request;
        if (pending.current === request) {
            pending.current = null;
            setPermission(result);
        }
        return result;
    }, []);

    useEffect(() => {
        if (!enabled) {
            setPermission(null);
            return;
        }
        const refresh = () => {
            void trackPermission(getNotificationPermissionStatus()).catch(console.error);
        };
        refresh();
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') refresh();
        });
        return () => {
            pending.current = null;
            subscription.remove();
        };
    }, [enabled, trackPermission]);

    return { permission: enabled ? permission : null, trackPermission };
}
