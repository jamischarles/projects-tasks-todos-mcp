import { z } from "zod";
import { MarkdownStorage } from "../services/markdown-storage.js";
import { FocusTracker } from "../services/focus-tracker.js";
import { Task, CreateTaskData, PTTResponse, Todo } from "../types/core.js";
import { MarkdownParser } from "../utils/md-parser.js";

export class TaskTools {
  private storage: MarkdownStorage;
  private focusTracker: FocusTracker;

  constructor(storage: MarkdownStorage, focusTracker: FocusTracker) {
    this.storage = storage;
    this.focusTracker = focusTracker;
  }

  /**
   * Create a new task in a project
   */
  async createTask(
    projectName: string,
    data: {
      title: string;
      description?: string;
      leverage_score: number;
      strategic_value: string;
      deadline?: string;
      success_criteria?: string[];
      estimated_hours?: number;
      tags?: string[];
    }
  ): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const task: Task = {
        id: MarkdownParser.generateId(),
        title: data.title,
        description: data.description,
        status: "pending",
        leverage_score: data.leverage_score,
        strategic_value: data.strategic_value,
        deadline: data.deadline ? new Date(data.deadline).toISOString() : undefined,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        todos: [],
        success_criteria: data.success_criteria || [],
        blockers: [],
        estimated_hours: data.estimated_hours,
        tags: data.tags || [],
      };
      
      await this.storage.addTask(projectName, task);
      
      return {
        success: true,
        message: `✅ Created task "${task.title}" in project "${projectName}" (Leverage: ${task.leverage_score}/10)`,
        data: {
          task_id: task.id,
          title: task.title,
          leverage_score: task.leverage_score,
          deadline: task.deadline,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to create task: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * List tasks in a project
   */
  async listTasks(projectName: string, status?: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      let tasks = project.tasks;
      
      // Filter by status if provided
      if (status) {
        tasks = tasks.filter(t => t.status === status);
      }
      
      if (tasks.length === 0) {
        const statusFilter = status ? ` with status "${status}"` : "";
        return {
          success: true,
          message: `📋 No tasks found in project "${projectName}"${statusFilter}`,
          data: { tasks: [] }
        };
      }
      
      // Sort by leverage score and status
      tasks.sort((a, b) => {
        if (a.status === "in_progress" && b.status !== "in_progress") return -1;
        if (b.status === "in_progress" && a.status !== "in_progress") return 1;
        return b.leverage_score - a.leverage_score;
      });
      
      const taskList = tasks.map(task => {
        const statusEmoji = {
          "in_progress": "⭐",
          "pending": "📋",
          "completed": "✅",
          "paused": "⏸️",
          "blocked": "🚫"
        }[task.status] || "📋";
        
        const completedTodos = task.todos.filter(t => t.status === "completed").length;
        const totalTodos = task.todos.length;
        const progress = totalTodos > 0 ? ` (${completedTodos}/${totalTodos} todos)` : "";
        
        const deadlineInfo = task.deadline ? 
          ` | Due: ${new Date(task.deadline).toLocaleDateString()}` : "";
        
        return `${statusEmoji} **${task.title}** - Leverage: ${task.leverage_score}/10${deadlineInfo}\n` +
               `   📝 ${task.strategic_value}${progress}`;
      }).join('\n\n');
      
      const activeCount = tasks.filter(t => t.status === "in_progress" || t.status === "pending").length;
      const completedCount = tasks.filter(t => t.status === "completed").length;
      
      return {
        success: true,
        message: `📋 Tasks in "${projectName}" (${activeCount} active, ${completedCount} completed):\n\n${taskList}`,
        data: { tasks: tasks.map(t => ({
          id: t.id,
          title: t.title,
          status: t.status,
          leverage_score: t.leverage_score,
          deadline: t.deadline,
          todos_progress: `${t.todos.filter(td => td.status === "completed").length}/${t.todos.length}`,
        }))}
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to list tasks: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Get detailed task information
   */
  async getTask(projectName: string, taskTitle: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const task = project.tasks.find(t => 
        t.title.toLowerCase().includes(taskTitle.toLowerCase()) ||
        t.id === taskTitle
      );
      
      if (!task) {
        return {
          success: false,
          message: `❌ Task "${taskTitle}" not found in project "${projectName}"`,
        };
      }
      
      const statusEmoji = {
        "in_progress": "⭐",
        "pending": "📋", 
        "completed": "✅",
        "paused": "⏸️",
        "blocked": "🚫"
      }[task.status] || "📋";
      
      const completedTodos = task.todos.filter(t => t.status === "completed").length;
      const totalTodos = task.todos.length;
      
      let summary = `${statusEmoji} **${task.title}**\n`;
      summary += `📊 Leverage Score: ${task.leverage_score}/10 | Status: ${task.status}\n`;
      summary += `🎯 Strategic Value: ${task.strategic_value}\n`;
      
      if (task.deadline) {
        summary += `⏰ Deadline: ${new Date(task.deadline).toLocaleDateString()}\n`;
      }
      
      if (task.estimated_hours) {
        summary += `⏱️ Estimated: ${task.estimated_hours} hours\n`;
      }
      
      summary += `\n📋 **Progress:** ${completedTodos}/${totalTodos} todos completed\n`;
      
      if (task.todos.length > 0) {
        summary += `\n**Todos:**\n`;
        task.todos.forEach(todo => {
          const checkbox = todo.status === "completed" ? "✅" : "☐";
          summary += `${checkbox} ${todo.content}\n`;
        });
      }
      
      if (task.success_criteria.length > 0) {
        summary += `\n🎯 **Success Criteria:**\n`;
        task.success_criteria.forEach(criteria => {
          summary += `• ${criteria}\n`;
        });
      }
      
      if (task.blockers.length > 0) {
        summary += `\n🚫 **Blockers:**\n`;
        task.blockers.forEach(blocker => {
          summary += `• ${blocker}\n`;
        });
      }
      
      return {
        success: true,
        message: summary,
        data: task
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to get task: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Update task status
   */
  async updateTaskStatus(projectName: string, taskTitle: string, status: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const task = project.tasks.find(t => 
        t.title.toLowerCase().includes(taskTitle.toLowerCase()) ||
        t.id === taskTitle
      );
      
      if (!task) {
        return {
          success: false,
          message: `❌ Task "${taskTitle}" not found in project "${projectName}"`,
        };
      }
      
      const oldStatus = task.status;
      await this.storage.updateTask(projectName, task.id, { 
        status: status as any,
        completed_at: status === "completed" ? new Date().toISOString() : undefined,
      });
      
      // Update global focus if this task was current
      const currentFocus = await this.focusTracker.getCurrentFocus();
      if (currentFocus?.task_id === task.id) {
        if (status === "completed" || status === "paused") {
          await this.focusTracker.clearCurrentFocus();
        }
      }
      
      const statusEmoji = {
        "in_progress": "⭐",
        "pending": "📋",
        "completed": "✅", 
        "paused": "⏸️",
        "blocked": "🚫"
      }[status] || "📋";
      
      return {
        success: true,
        message: `${statusEmoji} Updated task "${task.title}" status: ${oldStatus} → ${status}`,
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to update task status: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Add todo to task
   */
  async addTodo(projectName: string, taskTitle: string, todoContent: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const task = project.tasks.find(t => 
        t.title.toLowerCase().includes(taskTitle.toLowerCase()) ||
        t.id === taskTitle
      );
      
      if (!task) {
        return {
          success: false,
          message: `❌ Task "${taskTitle}" not found in project "${projectName}"`,
        };
      }
      
      const todo: Todo = {
        id: MarkdownParser.generateId(),
        content: todoContent,
        status: "pending",
        created_at: new Date().toISOString(),
        tags: [],
      };
      
      task.todos.push(todo);
      await this.storage.updateTask(projectName, task.id, { todos: task.todos });
      
      return {
        success: true,
        message: `✅ Added todo to "${task.title}": ${todoContent}`,
        data: { todo_id: todo.id, content: todo.content }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to add todo: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Complete a todo
   */
  async completeTodo(projectName: string, taskTitle: string, todoContent: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const task = project.tasks.find(t => 
        t.title.toLowerCase().includes(taskTitle.toLowerCase()) ||
        t.id === taskTitle
      );
      
      if (!task) {
        return {
          success: false,
          message: `❌ Task "${taskTitle}" not found in project "${projectName}"`,
        };
      }
      
      const todo = task.todos.find(t => 
        t.content.toLowerCase().includes(todoContent.toLowerCase()) ||
        t.id === todoContent
      );
      
      if (!todo) {
        return {
          success: false,
          message: `❌ Todo "${todoContent}" not found in task "${task.title}"`,
        };
      }
      
      todo.status = "completed";
      todo.completed_at = new Date().toISOString();
      
      await this.storage.updateTask(projectName, task.id, { todos: task.todos });
      
      const completedCount = task.todos.filter(t => t.status === "completed").length;
      const totalCount = task.todos.length;
      
      return {
        success: true,
        message: `✅ Completed todo: ${todo.content} (${completedCount}/${totalCount} todos done)`,
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to complete todo: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Start working on a task (set as current focus)
   */
  async startTask(projectName: string, taskTitle: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const task = project.tasks.find(t => 
        t.title.toLowerCase().includes(taskTitle.toLowerCase()) ||
        t.id === taskTitle
      );
      
      if (!task) {
        return {
          success: false,
          message: `❌ Task "${taskTitle}" not found in project "${projectName}"`,
        };
      }
      
      // Update task status to in_progress
      await this.storage.updateTask(projectName, task.id, { status: "in_progress" });
      
      // Set as current focus
      await this.focusTracker.setCurrentFocus({
        project_id: project.id,
        task_id: task.id,
        description: task.title,
        started_at: new Date().toISOString(),
        estimated_completion: task.deadline,
        context_switch_count: 0,
      });
      
      // Set project as primary if not already
      const globalFocus = await this.focusTracker.loadGlobalFocus();
      if (globalFocus.active_projects.primary?.project_id !== project.id) {
        await this.focusTracker.setPrimaryProject(
          project.id,
          project.name,
          project.location,
          project.time_allocation
        );
      }
      
      return {
        success: true,
        message: `⭐ Started working on "${task.title}" (Leverage: ${task.leverage_score}/10)`,
        data: {
          project: project.name,
          task: task.title,
          leverage_score: task.leverage_score,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to start task: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}