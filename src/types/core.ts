import { z } from "zod";

// Status enums for different entity types
export const ProjectStatus = z.enum(["active", "paused", "archived", "planned"]);
export const TaskStatus = z.enum(["pending", "in_progress", "completed", "paused", "blocked"]);
export const TodoStatus = z.enum(["pending", "completed", "cancelled"]);
export const InboxItemStatus = z.enum(["unprocessed", "promoted", "archived"]);

// Priority/Leverage scoring
export const LeverageScore = z.number().min(1).max(10);
export const TimeAllocation = z.number().min(0).max(100); // percentage

// Core entity schemas
export const Todo = z.object({
  id: z.string(),
  content: z.string(),
  status: TodoStatus,
  created_at: z.string().datetime(),
  completed_at: z.string().datetime().optional(),
  due_date: z.string().datetime().optional(),
  priority: z.number().min(1).max(5).optional(),
  context: z.string().optional(),
  tags: z.array(z.string()).default([]),
});

export const Task = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  status: TaskStatus,
  leverage_score: LeverageScore,
  strategic_value: z.string(),
  deadline: z.string().datetime().optional(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  completed_at: z.string().datetime().optional(),
  todos: z.array(Todo).default([]),
  success_criteria: z.array(z.string()).default([]),
  blockers: z.array(z.string()).default([]),
  context: z.string().optional(),
  estimated_hours: z.number().optional(),
  actual_hours: z.number().optional(),
  tags: z.array(z.string()).default([]),
  toggl_project_id: z.number().optional(),
});

export const InboxItem = z.object({
  id: z.string(),
  content: z.string(),
  status: InboxItemStatus,
  created_at: z.string().datetime(),
  promoted_at: z.string().datetime().optional(),
  promoted_to_type: z.enum(["task", "project"]).optional(),
  promoted_to_id: z.string().optional(),
  context: z.string().optional(),
  tags: z.array(z.string()).default([]),
});

export const Project = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  status: ProjectStatus,
  leverage_score: LeverageScore,
  time_allocation: TimeAllocation,
  strategic_context: z.string(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  deadline: z.string().datetime().optional(),
  tasks: z.array(Task).default([]),
  inbox_items: z.array(InboxItem).default([]),
  location: z.string(), // folder path
  decision_points: z.array(z.object({
    date: z.string().datetime(),
    decision: z.string(),
    criteria: z.string(),
  })).default([]),
  weekly_objectives: z.array(z.string()).default([]),
  leverage_notes: z.string().optional(),
  toggl_project_id: z.number().optional(),
});

// Global focus tracking
export const FocusContext = z.object({
  project_id: z.string(),
  task_id: z.string().optional(),
  description: z.string(),
  started_at: z.string().datetime(),
  estimated_completion: z.string().datetime().optional(),
  context_switch_count: z.number().default(0),
});

export const GlobalFocus = z.object({
  metadata: z.object({
    last_updated: z.string().datetime(),
    week_start: z.string().datetime(),
  }),
  current_focus: FocusContext.optional(),
  active_projects: z.object({
    primary: z.object({
      project_id: z.string(),
      name: z.string(),
      status: ProjectStatus,
      time_allocation: TimeAllocation,
      location: z.string(),
    }).optional(),
    secondary: z.object({
      project_id: z.string(),
      name: z.string(),
      status: ProjectStatus,
      time_allocation: TimeAllocation,
      location: z.string(),
    }).optional(),
    deferred: z.array(z.object({
      project_id: z.string(),
      name: z.string(),
      status: ProjectStatus,
      planned_start: z.string().datetime().optional(),
      location: z.string(),
    })).default([]),
  }),
  context_stack: z.array(z.object({
    project_id: z.string(),
    task_id: z.string().optional(),
    description: z.string(),
    entered: z.string().datetime(),
    estimated_exit: z.string().datetime().optional(),
    status: z.enum(["active", "paused"]).default("active"),
  })).default([]),
  weekly_objectives: z.array(z.string()).default([]),
  focus_rules: z.array(z.string()).default([]),
});

// TypeScript types
export type Project = z.infer<typeof Project>;
export type Task = z.infer<typeof Task>;
export type Todo = z.infer<typeof Todo>;
export type InboxItem = z.infer<typeof InboxItem>;
export type FocusContext = z.infer<typeof FocusContext>;
export type GlobalFocus = z.infer<typeof GlobalFocus>;
export type ProjectStatus = z.infer<typeof ProjectStatus>;
export type TaskStatus = z.infer<typeof TaskStatus>;
export type TodoStatus = z.infer<typeof TodoStatus>;

// Utility types for creation
export type CreateProjectData = Omit<Project, "id" | "created_at" | "updated_at" | "tasks" | "inbox_items" | "location">;
export type CreateTaskData = Omit<Task, "id" | "created_at" | "updated_at" | "todos">;
export type CreateTodoData = Omit<Todo, "id" | "created_at">;
export type CreateInboxItemData = Omit<InboxItem, "id" | "created_at">;

// Response types for MCP tools
export type PTTResponse = {
  success: boolean;
  message: string;
  data?: any;
};