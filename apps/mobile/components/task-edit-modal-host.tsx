import React from 'react';
import type { Task } from '@mindwtr/core';
import { MoeModalPresence, useMoeWindowActive } from '@/moe/MoeModal';
import { usePageSheetEntry } from '@/moe/MoePageSheetHost';
import { TaskEditModal, type TaskEditTarget } from './task-edit-modal';

type ModalProps = React.ComponentProps<typeof TaskEditModal>;
export type OpenTaskEditor = (
  task: Task,
  initialSection?: TaskEditTarget['initialSection'],
  defaultTab?: ModalProps['defaultTab'],
) => void;
type Session = TaskEditTarget & { id: number; defaultTab?: ModalProps['defaultTab'] };

// Rows share one stable callback. Only the sibling host subscribes to opens
// and closes, so neither the list nor its other dialogs render for those.
export function useTaskEditor() {
  const editorRef = React.useRef<OpenTaskEditor>(null);
  const openTaskEditor = React.useCallback<OpenTaskEditor>((...args) => editorRef.current?.(...args), []);
  return { editorRef, openTaskEditor };
}

type HostProps = Omit<ModalProps, 'task' | 'visible' | 'initialSection' | 'sessionId' | 'onClose' | 'readOnly' | 'pageEntry'> & {
  editorRef: React.Ref<OpenTaskEditor>;
  tasksById?: ReadonlyMap<string, Task>;
  readOnly?: boolean | ((task: Task) => boolean);
};

export function TaskEditModalHost({ editorRef, tasksById, readOnly, onFocusMode, ...props }: HostProps) {
  const pageEntry = usePageSheetEntry();
  const active = useMoeWindowActive();
  const sequence = React.useRef(0);
  const current = React.useRef<Session | null>(null);
  const [local, setLocal] = React.useState<Session | null>(null);

  function editor(session: Session | null) {
    const task = session && (tasksById ? tasksById.get(session.task.id) : session.task);
    const close = () => {
      // A late save cannot close another session, even for the same task.
      if (session && current.current === session) present(null);
    };
    return (
      <TaskEditModal
        {...props}
        pageEntry={pageEntry ?? undefined}
        visible={Boolean(task)}
        task={task ?? null}
        sessionId={session?.id}
        initialSection={session?.initialSection}
        defaultTab={session?.defaultTab ?? props.defaultTab}
        readOnly={typeof readOnly === 'function' ? Boolean(task && readOnly(task)) : readOnly}
        onClose={close}
        onFocusMode={onFocusMode ? taskId => { close(); onFocusMode(taskId); } : undefined}
      />
    );
  }

  function present(session: Session | null) {
    current.current = session;
    // The Android window owns the editor, including its exit. No intermediate
    // render at the call site and no editor/store subscription while idle.
    if (pageEntry) pageEntry.present(editor(session));
    else setLocal(session);
  }

  React.useImperativeHandle(editorRef, () => (task, initialSection, defaultTab) => {
    const live = tasksById ? tasksById.get(task.id) : task;
    if (!active || !live || live.deletedAt) return;
    present({ id: ++sequence.current, task, initialSection, defaultTab });
  });
  React.useLayoutEffect(() => {
    const session = current.current;
    if (!session) return;
    const task = tasksById ? tasksById.get(session.task.id) : session.task;
    if (!active || !task || task.deletedAt) present(null);
    else if (pageEntry) pageEntry.present(editor(session));
  });
  React.useEffect(() => () => { current.current = null; }, []);

  return pageEntry ? null : <MoeModalPresence visible={Boolean(local)}>{editor(local)}</MoeModalPresence>;
}
