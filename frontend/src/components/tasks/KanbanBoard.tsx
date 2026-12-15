import { useMemo, useState } from 'react';
import {
  DndContext, DragEndEvent, DragOverEvent, DragStartEvent, PointerSensor, KeyboardSensor,
  useSensor, useSensors, closestCorners, DragOverlay, useDroppable,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays } from 'lucide-react';
import Badge from '../ui/Badge';
import Avatar from '../ui/Avatar';
import { TASK_STATUSES, STATUS_LABEL, STATUS_DOT, PRIORITY_LABEL, PRIORITY_STYLE, TaskStatus } from '../../utils/constants';
import { formatDate, isOverdue } from '../../utils/format';

export interface KanbanTask {
  _id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: string;
  labels?: string[];
  dueDate?: string | null;
  assignee?: { _id: string; name: string } | null;
  order?: number;
}

interface Props {
  tasks: KanbanTask[];
  canManage: boolean; // manager+: can drag any task
  currentUserId: string;
  onMove: (taskId: string, newStatus: TaskStatus) => void; // persisted via PATCH /tasks/:id
  onSelect: (task: KanbanTask) => void;
}

function TaskCard({ task, dragging, onSelect }: { task: KanbanTask; dragging?: boolean; onSelect?: (t: KanbanTask) => void }) {
  const overdue = isOverdue(task);
  return (
    <div
      onClick={() => onSelect?.(task)}
      className={`bg-white rounded-lg border border-slate-200 p-3 shadow-sm cursor-pointer hover:border-brand-300 hover:shadow transition-all
        ${dragging ? 'shadow-lg ring-2 ring-brand-400 rotate-1' : ''}`}
    >
      <div className="flex items-start gap-2">
        <p className="text-sm font-medium text-slate-800 leading-snug flex-1 line-clamp-2">{task.title}</p>
      </div>
      {task.labels && task.labels.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {task.labels.slice(0, 3).map((l) => (
            <span key={l} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">#{l}</span>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between mt-2.5">
        <div className="flex items-center gap-1.5">
          <Badge className={PRIORITY_STYLE[task.priority as keyof typeof PRIORITY_STYLE] ?? ''}>
            {PRIORITY_LABEL[task.priority as keyof typeof PRIORITY_LABEL] ?? task.priority}
          </Badge>
          {task.dueDate && (
            <span className={`inline-flex items-center gap-1 text-[11px] ${overdue ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
              <CalendarDays className="w-3 h-3" /> {formatDate(task.dueDate)}
            </span>
          )}
        </div>
        {task.assignee && <Avatar name={task.assignee.name} size="xs" />}
      </div>
    </div>
  );
}

function SortableTask({ task, canDrag, onSelect }: { task: KanbanTask; canDrag: boolean; onSelect: (t: KanbanTask) => void }) {
  // The WHOLE card is the drag handle so users can grab it anywhere.
  // A 6px activation distance (PointerSensor) distinguishes a click from a drag.
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task._id,
    data: { status: task.status },
    disabled: !canDrag,
  });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`${canDrag ? 'cursor-grab active:cursor-grabbing touch-none' : 'cursor-default'} select-none rounded-lg`}
    >
      <TaskCard task={task} onSelect={onSelect} />
    </div>
  );
}

/**
 * Kanban board:
 *  - Drag a task card to another column -> onMove(taskId, newStatus) -> parent PATCHes the API
 *  - The board updates optimistically (parent state), then the server confirms & broadcasts
 *  - Members can drag only tasks assigned to them; managers can drag any task
 */
export default function KanbanBoard({ tasks, canManage, currentUserId, onMove, onSelect }: Props) {
  const [activeTask, setActiveTask] = useState<KanbanTask | null>(null);

  const columns = useMemo(() => {
    const map: Record<TaskStatus, KanbanTask[]> = { todo: [], in_progress: [], in_review: [], completed: [] };
    for (const t of tasks) map[t.status]?.push(t);
    for (const key of TASK_STATUSES) map[key].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return map;
  }, [tasks]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  );

  const canDrag = (t: KanbanTask) => canManage || String(t.assignee?._id) === currentUserId;

  function findTask(id: string): KanbanTask | undefined {
    return tasks.find((t) => t._id === id);
  }

  function onDragStart(e: DragStartEvent) {
    setActiveTask(findTask(String(e.active.id)) ?? null);
  }

  function onDragOver(_e: DragOverEvent) {
    // handled on drop: simpler and avoids persist spam while dragging
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveTask(null);
    const { active, over } = e;
    if (!over) return;

    const taskId = String(active.id);
    const task = findTask(taskId);
    if (!task) return;

    // Determine destination column: the `over` target can be a task card or a column itself
    const overId = String(over.id);
    let newStatus: TaskStatus | null = null;
    if ((TASK_STATUSES as readonly string[]).includes(overId)) {
      newStatus = overId as TaskStatus;
    } else {
      const overTask = findTask(overId);
      if (overTask) newStatus = overTask.status;
    }
    if (!newStatus || newStatus === task.status) return;
    onMove(taskId, newStatus);
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {TASK_STATUSES.map((status) => (
          <KanbanColumn
            key={status}
            status={status}
            tasks={columns[status]}
            canDrag={canDrag}
            onSelect={onSelect}
          />
        ))}
      </div>
      <DragOverlay>
        {activeTask ? <div className="w-[280px]"><TaskCard task={activeTask} dragging /></div> : null}
      </DragOverlay>
    </DndContext>
  );
}

function KanbanColumn({ status, tasks, canDrag, onSelect }: {
  status: TaskStatus; tasks: KanbanTask[]; canDrag: (t: KanbanTask) => boolean; onSelect: (t: KanbanTask) => void;
}) {
  const { setNodeRef, isOver } = useDroppableColumn(status);

  return (
    <div ref={setNodeRef} className={`rounded-xl border transition-colors min-h-[300px] flex flex-col ${isOver ? 'border-brand-400 bg-brand-50/50' : 'border-slate-200 bg-slate-100/70'}`}>
      <div className="flex items-center gap-2 px-3.5 py-3">
        <span className={`w-2.5 h-2.5 rounded-full ${STATUS_DOT[status]}`} />
        <h3 className="text-sm font-semibold text-slate-700">{STATUS_LABEL[status]}</h3>
        <span className="ml-auto text-xs font-medium text-slate-400 bg-white rounded-full px-2 py-0.5 border border-slate-200">{tasks.length}</span>
      </div>
      <SortableContext items={tasks.map((t) => t._id)} strategy={verticalListSortingStrategy}>
        <div className="flex-1 px-2.5 pb-2.5 space-y-2.5">
          {tasks.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-8 px-4 border border-dashed border-slate-300 rounded-lg">
              Drop tasks here
            </p>
          ) : (
            tasks.map((t) => <SortableTask key={t._id} task={t} canDrag={canDrag(t)} onSelect={onSelect} />)
          )}
        </div>
      </SortableContext>
    </div>
  );
}

// Small hook wrapper so the column div can act as a drop target
function useDroppableColumn(id: string) {
  return useDroppable({ id });
}
