import { z } from "zod";
import { MarkdownStorage } from "../services/markdown-storage.js";
import { FocusTracker } from "../services/focus-tracker.js";
import { InboxItem, PTTResponse, Task } from "../types/core.js";
import { MarkdownParser } from "../utils/md-parser.js";

export class InboxTools {
  private storage: MarkdownStorage;
  private focusTracker: FocusTracker;

  constructor(storage: MarkdownStorage, focusTracker: FocusTracker) {
    this.storage = storage;
    this.focusTracker = focusTracker;
  }

  /**
   * Add item to project inbox
   */
  async addToInbox(projectName: string, content: string): Promise<PTTResponse> {
    try {
      const inboxItem = await this.storage.addToInbox(projectName, content);
      
      return {
        success: true,
        message: `📥 Added to "${projectName}" inbox: ${content}`,
        data: {
          item_id: inboxItem.id,
          content: inboxItem.content,
          created_at: inboxItem.created_at,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to add to inbox: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * List inbox items for a project
   */
  async listInboxItems(projectName: string, status?: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      let items = project.inbox_items;
      
      // Filter by status if provided
      if (status) {
        items = items.filter(item => item.status === status);
      }
      
      if (items.length === 0) {
        const statusFilter = status ? ` with status "${status}"` : "";
        return {
          success: true,
          message: `📥 No inbox items found in project "${projectName}"${statusFilter}`,
          data: { items: [] }
        };
      }
      
      // Sort by creation date (newest first)
      items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      
      const itemList = items.map((item, index) => {
        const statusEmoji = {
          "unprocessed": "📥",
          "promoted": "⬆️",
          "archived": "📦"
        }[item.status] || "📥";
        
        const dateStr = new Date(item.created_at).toLocaleDateString();
        
        return `${statusEmoji} **${index + 1}.** ${item.content}\n   📅 ${dateStr}`;
      }).join('\n\n');
      
      const unprocessedCount = items.filter(i => i.status === "unprocessed").length;
      const promotedCount = items.filter(i => i.status === "promoted").length;
      
      return {
        success: true,
        message: `📥 Inbox for "${projectName}" (${unprocessedCount} unprocessed, ${promotedCount} promoted):\n\n${itemList}`,
        data: { 
          items: items.map(i => ({
            id: i.id,
            content: i.content,
            status: i.status,
            created_at: i.created_at,
            promoted_to_type: i.promoted_to_type,
            promoted_to_id: i.promoted_to_id,
          }))
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to list inbox items: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Review inbox (show unprocessed items with promotion suggestions)
   */
  async reviewInbox(projectName: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const unprocessedItems = project.inbox_items.filter(item => item.status === "unprocessed");
      
      if (unprocessedItems.length === 0) {
        return {
          success: true,
          message: `✨ Inbox for "${projectName}" is clean! No unprocessed items to review.`,
          data: { items: [] }
        };
      }
      
      // Sort by creation date (oldest first for review)
      unprocessedItems.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      
      let review = `📥 **Inbox Review for "${projectName}"**\n\n`;
      review += `Found ${unprocessedItems.length} unprocessed items. Consider promoting high-leverage items (6+/10) to tasks:\n\n`;
      
      unprocessedItems.forEach((item, index) => {
        const daysOld = Math.floor((Date.now() - new Date(item.created_at).getTime()) / (1000 * 60 * 60 * 24));
        const ageInfo = daysOld > 0 ? ` (${daysOld} days old)` : " (today)";
        
        review += `**${index + 1}.** ${item.content}${ageInfo}\n`;
        review += `   📋 ID: ${item.id}\n`;
        review += `   💡 Actions: promote to task | archive | edit\n\n`;
      });
      
      review += `**Next Steps:**\n`;
      review += `• Use \`ptt_promote_to_task\` for high-leverage items\n`;
      review += `• Use \`ptt_archive_inbox_item\` for low-value items\n`;
      review += `• Follow the 6+/10 leverage rule for promotion`;
      
      return {
        success: true,
        message: review,
        data: { 
          unprocessed_count: unprocessedItems.length,
          items: unprocessedItems.map(i => ({
            id: i.id,
            content: i.content,
            created_at: i.created_at,
            days_old: Math.floor((Date.now() - new Date(i.created_at).getTime()) / (1000 * 60 * 60 * 24)),
          }))
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to review inbox: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Promote inbox item to task
   */
  async promoteToTask(
    projectName: string,
    itemContent: string,
    taskData: {
      title: string;
      leverage_score: number;
      strategic_value: string;
      deadline?: string;
      success_criteria?: string[];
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
      
      // Find the inbox item
      const item = project.inbox_items.find(i => 
        i.content.toLowerCase().includes(itemContent.toLowerCase()) ||
        i.id === itemContent
      );
      
      if (!item) {
        return {
          success: false,
          message: `❌ Inbox item "${itemContent}" not found in project "${projectName}"`,
        };
      }
      
      if (item.status !== "unprocessed") {
        return {
          success: false,
          message: `❌ Inbox item "${item.content}" has already been processed (status: ${item.status})`,
        };
      }
      
      // Create the task
      const task: Task = {
        id: MarkdownParser.generateId(),
        title: taskData.title,
        description: `Promoted from inbox: ${item.content}`,
        status: "pending",
        leverage_score: taskData.leverage_score,
        strategic_value: taskData.strategic_value,
        deadline: taskData.deadline ? new Date(taskData.deadline).toISOString() : undefined,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        todos: [],
        success_criteria: taskData.success_criteria || [],
        blockers: [],
        tags: [],
      };
      
      // Add task to project
      await this.storage.addTask(projectName, task);
      
      // Update inbox item status
      item.status = "promoted";
      item.promoted_at = new Date().toISOString();
      item.promoted_to_type = "task";
      item.promoted_to_id = task.id;
      
      await this.storage.saveProject(project);
      
      return {
        success: true,
        message: `⬆️ Promoted inbox item to task "${task.title}" (Leverage: ${task.leverage_score}/10)`,
        data: {
          task_id: task.id,
          task_title: task.title,
          leverage_score: task.leverage_score,
          original_item: item.content,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to promote to task: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Archive inbox item
   */
  async archiveInboxItem(projectName: string, itemContent: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      // Find the inbox item
      const item = project.inbox_items.find(i => 
        i.content.toLowerCase().includes(itemContent.toLowerCase()) ||
        i.id === itemContent
      );
      
      if (!item) {
        return {
          success: false,
          message: `❌ Inbox item "${itemContent}" not found in project "${projectName}"`,
        };
      }
      
      // Update status to archived
      item.status = "archived";
      
      await this.storage.saveProject(project);
      
      return {
        success: true,
        message: `📦 Archived inbox item: ${item.content}`,
        data: { item_id: item.id, content: item.content }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to archive inbox item: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Demote task back to inbox
   */
  async demoteToInbox(projectName: string, taskTitle: string, reason?: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      // Find the task
      const taskIndex = project.tasks.findIndex(t => 
        t.title.toLowerCase().includes(taskTitle.toLowerCase()) ||
        t.id === taskTitle
      );
      
      if (taskIndex === -1) {
        return {
          success: false,
          message: `❌ Task "${taskTitle}" not found in project "${projectName}"`,
        };
      }
      
      const task = project.tasks[taskIndex];
      
      // Create inbox item from task
      const inboxItem: InboxItem = {
        id: MarkdownParser.generateId(),
        content: `${task.title} - ${task.strategic_value}${reason ? ` (Demoted: ${reason})` : ""}`,
        status: "unprocessed",
        created_at: new Date().toISOString(),
        tags: task.tags,
        context: `Demoted from task (Leverage: ${task.leverage_score}/10)`,
      };
      
      // Add to inbox
      project.inbox_items.push(inboxItem);
      
      // Remove task
      project.tasks.splice(taskIndex, 1);
      
      // Clear focus if this was the current task
      const currentFocus = await this.focusTracker.getCurrentFocus();
      if (currentFocus?.task_id === task.id) {
        await this.focusTracker.clearCurrentFocus();
      }
      
      await this.storage.saveProject(project);
      
      return {
        success: true,
        message: `⬇️ Demoted task "${task.title}" back to inbox${reason ? ` (Reason: ${reason})` : ""}`,
        data: {
          demoted_task: task.title,
          inbox_item_id: inboxItem.id,
          reason,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to demote task: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Promote task to project (create new project from high-leverage task)
   */
  async promoteToProject(
    projectName: string,
    taskTitle: string,
    newProjectData: {
      name: string;
      leverage_score: number;
      time_allocation: number;
      strategic_context: string;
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
      
      // Find the task
      const taskIndex = project.tasks.findIndex(t => 
        t.title.toLowerCase().includes(taskTitle.toLowerCase()) ||
        t.id === taskTitle
      );
      
      if (taskIndex === -1) {
        return {
          success: false,
          message: `❌ Task "${taskTitle}" not found in project "${projectName}"`,
        };
      }
      
      const task = project.tasks[taskIndex];
      
      // Check if task has high enough leverage to become a project
      if (task.leverage_score < 6) {
        return {
          success: false,
          message: `❌ Task "${task.title}" has leverage score ${task.leverage_score}/10. Only tasks with 6+/10 leverage should be promoted to projects.`,
        };
      }
      
      // Create new project
      const newProject = await this.storage.createProject({
        name: newProjectData.name,
        description: `Promoted from task: ${task.title}`,
        status: "active",
        leverage_score: newProjectData.leverage_score,
        time_allocation: newProjectData.time_allocation,
        strategic_context: newProjectData.strategic_context,
        deadline: task.deadline,
        decision_points: [],
        weekly_objectives: [],
        leverage_notes: `Original task strategic value: ${task.strategic_value}`,
        toggl_project_id: task.toggl_project_id,
      });
      
      // Create initial task in new project based on original task todos
      if (task.todos.length > 0) {
        const initialTask: Task = {
          id: MarkdownParser.generateId(),
          title: "Initial Implementation",
          description: `From original task: ${task.title}`,
          status: task.status,
          leverage_score: Math.min(task.leverage_score, 8), // Project tasks typically have lower individual leverage
          strategic_value: "Core implementation of promoted project",
          deadline: task.deadline,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          todos: task.todos,
          success_criteria: task.success_criteria,
          blockers: task.blockers,
          tags: task.tags,
        };
        
        await this.storage.addTask(newProject.location, initialTask);
      }
      
      // Remove original task
      project.tasks.splice(taskIndex, 1);
      await this.storage.saveProject(project);
      
      // Update focus if this was the current task
      const currentFocus = await this.focusTracker.getCurrentFocus();
      if (currentFocus?.task_id === task.id) {
        await this.focusTracker.clearCurrentFocus();
      }
      
      return {
        success: true,
        message: `⬆️📋 Promoted task "${task.title}" to new project "${newProject.name}" (Leverage: ${newProject.leverage_score}/10, ${newProject.time_allocation}% allocation)`,
        data: {
          original_task: task.title,
          new_project: newProject.name,
          project_location: newProject.location,
          leverage_score: newProject.leverage_score,
          time_allocation: newProject.time_allocation,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to promote to project: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Bulk process inbox items
   */
  async bulkProcessInbox(
    projectName: string,
    actions: Array<{
      item_id: string;
      action: "promote" | "archive" | "keep";
      task_data?: {
        title: string;
        leverage_score: number;
        strategic_value: string;
        deadline?: string;
      };
    }>
  ): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const results = {
        promoted: 0,
        archived: 0,
        kept: 0,
        errors: [] as string[],
      };
      
      for (const actionItem of actions) {
        const item = project.inbox_items.find(i => i.id === actionItem.item_id);
        
        if (!item) {
          results.errors.push(`Item ${actionItem.item_id} not found`);
          continue;
        }
        
        try {
          switch (actionItem.action) {
            case "promote":
              if (!actionItem.task_data) {
                results.errors.push(`Task data required for promoting item: ${item.content}`);
                continue;
              }
              
              const task: Task = {
                id: MarkdownParser.generateId(),
                title: actionItem.task_data.title,
                description: `Promoted from inbox: ${item.content}`,
                status: "pending",
                leverage_score: actionItem.task_data.leverage_score,
                strategic_value: actionItem.task_data.strategic_value,
                deadline: actionItem.task_data.deadline ? new Date(actionItem.task_data.deadline).toISOString() : undefined,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                todos: [],
                success_criteria: [],
                blockers: [],
                tags: [],
              };
              
              await this.storage.addTask(projectName, task);
              
              item.status = "promoted";
              item.promoted_at = new Date().toISOString();
              item.promoted_to_type = "task";
              item.promoted_to_id = task.id;
              
              results.promoted++;
              break;
              
            case "archive":
              item.status = "archived";
              results.archived++;
              break;
              
            case "keep":
              results.kept++;
              break;
          }
        } catch (error) {
          results.errors.push(`Error processing ${item.content}: ${error}`);
        }
      }
      
      await this.storage.saveProject(project);
      
      let message = `📊 Bulk processed ${actions.length} inbox items:\n`;
      message += `• ⬆️ Promoted: ${results.promoted}\n`;
      message += `• 📦 Archived: ${results.archived}\n`;
      message += `• 📥 Kept: ${results.kept}\n`;
      
      if (results.errors.length > 0) {
        message += `• ❌ Errors: ${results.errors.length}\n\n`;
        message += `**Errors:**\n${results.errors.join('\n')}`;
      }
      
      return {
        success: results.errors.length === 0,
        message,
        data: results
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to bulk process inbox: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}