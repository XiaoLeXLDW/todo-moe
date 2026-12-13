import React from 'react';
import type { Task } from '@mindwtr/core';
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

type HostProps = Omit<ModalProps, 'task' | 'visible' | 'initialSection' | 'sessionId' | 'onClose' | 'readOnly'> & {
  editorRef: React.Ref<OpenTaskEditor>;
  tasksById?: ReadonlyMap<string, Task>;
  readOnly?: boolean | ((task: Task) => boolean);
};

export function TaskEditModalHost({ editorRef, tasksById, readOnly, onFocusMode, ...props }: HostProps) {
  const sequence = React.useRef(0);
  const [session, setSession] = React.useState<Session | null>(null);
  React.useImperativeHandle(editorRef, () => (task, initialSection, defaultTab) => {
    setSession({ id: ++sequence.current, task, initialSection, defaultTab });
  }, []);

  // An async save from a previous open must never close the current draft,
  // even if both sessions edit the same task.
  const close = React.useCallback(() => {
    setSession(current => current === session ? null : current);
  }, [session]);
  const focus = React.useCallback((taskId: string) => {
    close();
    onFocusMode?.(taskId);
  }, [close, onFocusMode]);

  const task = session && (tasksById ? tasksById.get(session.task.id) : session.task);
  if (session && (!task || task.deletedAt)) setSession(null);
  return (
    <TaskEditModal
      {...props}
      visible={Boolean(task)}
      task={task ?? null}
      sessionId={session?.id}
      initialSection={session?.initialSection}
      defaultTab={session?.defaultTab ?? props.defaultTab}
      readOnly={typeof readOnly === 'function' ? Boolean(task && readOnly(task)) : readOnly}
      onClose={close}
      onFocusMode={onFocusMode ? focus : undefined}
    />
  );
}
