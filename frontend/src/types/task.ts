export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'completed';

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  estimated_minutes: number;
  deadline: string | null;
  status: TaskStatus;
  created_at: string;
  updated_at: string;
}

export interface TaskCreateInput {
  title: string;
  description: string | null;
  priority: TaskPriority;
  estimated_minutes: number;
  deadline: string | null;
}

export interface TaskUpdateInput {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  estimated_minutes?: number;
  deadline?: string | null;
  status?: TaskStatus;
}
