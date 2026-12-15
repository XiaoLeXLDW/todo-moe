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
type Session = TaskEditTarget & { id: number; open: boolean; defaultTab?: ModalProps['defaultTab'] };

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
  const entry = usePageSheetEntry();
  const active = useMoeWindowActive();
  const sequence = React.useRef(0);
  const current = React.useRef<Session | null>(null);
  const [local, setLocal] = React.useState<Session | null>(null);
  const pageEntry = React.useMemo(() => entry && ({
    ...entry,
    dismiss() {
      if (current.current?.open) return;
      entry.dismiss();
      current.current = null;
    },
  }), [entry]);

  function closeSession(session: Session) {
    // Keep the last task and draft in the window until its exit finishes.
    if (!session.open || current.current?.id !== session.id || !current.current.open) return;
    present({ ...session, open: false });
  }

  function editor(session: Session) {
    const task = session.task;
    const close = () => {
      // A late save cannot close another session, even for the same task.
      closeSession(session);
    };
    return (
      <TaskEditModal
        {...props}
        pageEntry={pageEntry ?? undefined}
        visible={session.open}
        task={task}
        sessionId={session.id}
        initialSection={session.initialSection}
        defaultTab={session.defaultTab ?? props.defaultTab}
        readOnly={typeof readOnly === 'function' ? readOnly(task) : readOnly}
        onClose={close}
        onFocusMode={onFocusMode ? taskId => { close(); onFocusMode(taskId); } : undefined}
      />
    );
  }

  function present(session: Session) {
    current.current = session;
    // The Android window owns the editor, including its exit. No intermediate
    // render at the call site and no editor/store subscription while idle.
    if (pageEntry) pageEntry.present(editor(session));
    else {
      setLocal(session.open ? session : null);
      if (!session.open) current.current = null;
    }
  }

  React.useImperativeHandle(editorRef, () => (task, initialSection, defaultTab) => {
    const live = tasksById ? tasksById.get(task.id) : task;
    if (!active || !live || live.deletedAt) return;
    present({ id: ++sequence.current, open: true, task: live, initialSection, defaultTab });
  });
  React.useLayoutEffect(() => {
    const session = current.current;
    if (!session?.open) return;
    const task = tasksById ? tasksById.get(session.task.id) : session.task;
    if (!active || !task || task.deletedAt) closeSession(session);
    else if (pageEntry) present(task === session.task ? session : { ...session, task });
  });
  React.useEffect(() => () => { current.current = null; }, []);

  if (pageEntry) return null;
  const task = local && (tasksById?.get(local.task.id) ?? local.task);
  return <MoeModalPresence>{local && task && editor({ ...local, task })}</MoeModalPresence>;
}
