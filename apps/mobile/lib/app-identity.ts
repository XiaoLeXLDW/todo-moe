import Constants from 'expo-constants';
import { getTodoMoeIdentity } from '../moe/brand/config.cjs';

export const TODO_MOE_REPOSITORY = 'https://github.com/XiaoLeXLDW/todo-moe';
export const TODO_MOE_RELEASES_API = 'https://api.github.com/repos/XiaoLeXLDW/todo-moe/releases/latest';
export const TODO_MOE_RELEASES_URL = `${TODO_MOE_REPOSITORY}/releases/latest`;
export const TODO_MOE_ISSUES_URL = `${TODO_MOE_REPOSITORY}/issues/new`;

type IdentityConfig = {
    scheme?: string | string[];
    android?: { package?: string };
    extra?: { todoMoe?: { packageName?: string; scheme?: string; channel?: string } };
};

/** Match the installed build, including cold-start links before the React tree mounts. */
export function resolveAppIdentity(config?: IdentityConfig | null) {
    const brand = config?.extra?.todoMoe;
    // A stale extra or scheme must not make the installed package accept the other channel's links.
    const installedPackage = config?.android?.package || brand?.packageName;
    const development = installedPackage ? installedPackage.endsWith('.dev') : brand?.channel === 'development';
    const channel = development ? 'development' : 'stable';
    const identity = getTodoMoeIdentity(channel);
    return { packageName: installedPackage || identity.packageName, scheme: identity.scheme, channel } as const;
}

export const getAppIdentity = () => resolveAppIdentity(Constants.expoConfig);
export const isDevelopmentBuild = () => getAppIdentity().channel === 'development';
export const appDeepLink = (route: string) => `${getAppIdentity().scheme}://${route}`;
export const isAppUrlProtocol = (protocol: string) => protocol.toLowerCase() === `${getAppIdentity().scheme}:`;
