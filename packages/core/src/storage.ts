import type { AppData, Task, Project, TaskStatus } from './types';

export type TaskQueryOptions = {
    status?: TaskStatus | 'all';
    projectId?: string;
    excludeStatuses?: TaskStatus[];
    includeArchived?: boolean;
    includeDeleted?: boolean;
    isFocusedToday?: boolean;
};

export type SearchTaskResult = Pick<
    Task,
    'id' | 'title' | 'status' | 'cancelledAt' | 'startTime' | 'dueDate' | 'projectId' | 'areaId' | 'tags' | 'contexts' | 'location'
>;

export type SearchProjectResult = Pick<Project, 'id' | 'title' | 'status' | 'cancelledAt' | 'areaId'>;

export const SEARCH_RESULT_LIMIT = 200;

export type SearchResults = {
    tasks: SearchTaskResult[];
    projects: SearchProjectResult[];
    limited?: boolean;
    limit?: number;
};

export interface StorageAdapter {
    getData(): Promise<AppData>;
    /** A recovery copy may be displayed, but must never seed a save or sync. */
    isReadOnlySnapshot?: (data: AppData) => boolean;
    /** The generation changes whenever storage enters or leaves recovery. */
    getRecoveryState?: () => { generation: number; readOnly: boolean };
    subscribeRecoveryState?: (listener: () => void) => () => void;
    /** Return false if recovery invalidated this exact snapshot before the store applied it. */
    acknowledgeDataLoad?: (data: AppData) => void | boolean;
    /** Returns the authoritative persisted snapshot when the backend can provide it. */
    saveData(data: AppData): Promise<AppData | void>;
    saveTask?: (task: Task, snapshot?: AppData) => Promise<void>;
    queryTasks?: (options: TaskQueryOptions) => Promise<Task[]>;
    searchAll?: (query: string) => Promise<SearchResults>;
}

// Default dummy adapter
export const noopStorage: StorageAdapter = {
    getData: async () => ({ tasks: [], projects: [], sections: [], areas: [], people: [], settings: {} }),
    saveData: async () => { },
};
