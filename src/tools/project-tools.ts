import { z } from "zod";
import { MarkdownStorage } from "../services/markdown-storage.js";
import { FocusTracker } from "../services/focus-tracker.js";
import { CreateProjectData, PTTResponse } from "../types/core.js";

export class ProjectTools {
  private storage: MarkdownStorage;
  private focusTracker: FocusTracker;

  constructor(storage: MarkdownStorage, focusTracker: FocusTracker) {
    this.storage = storage;
    this.focusTracker = focusTracker;
  }

  /**
   * Create a new project
   */
  async createProject(data: CreateProjectData): Promise<PTTResponse> {
    try {
      const project = await this.storage.createProject(data);
      
      // Set as primary project if no current primary exists
      const globalFocus = await this.focusTracker.loadGlobalFocus();
      if (!globalFocus.active_projects.primary) {
        await this.focusTracker.setPrimaryProject(
          project.id,
          project.name,
          project.location,
          project.time_allocation
        );
      }
      
      return {
        success: true,
        message: `✅ Created project "${project.name}" with leverage score ${project.leverage_score}/10`,
        data: {
          project_id: project.id,
          name: project.name,
          location: project.location,
          leverage_score: project.leverage_score,
          time_allocation: project.time_allocation,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to create project: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * List all projects
   */
  async listProjects(): Promise<PTTResponse> {
    try {
      const projectNames = await this.storage.listProjects();
      
      if (projectNames.length === 0) {
        return {
          success: true,
          message: "📁 No projects found. Create your first project with ptt_create_project",
          data: { projects: [] }
        };
      }
      
      // Load project details
      const projects = [];
      for (const name of projectNames) {
        const project = await this.storage.loadProject(name);
        if (project) {
          projects.push({
            name: project.name,
            status: project.status,
            leverage_score: project.leverage_score,
            time_allocation: project.time_allocation,
            location: project.location,
            tasks_count: project.tasks.length,
            active_tasks: project.tasks.filter(t => t.status === "in_progress" || t.status === "pending").length,
            inbox_items: project.inbox_items.length,
          });
        }
      }
      
      // Sort by leverage score and time allocation
      projects.sort((a, b) => {
        if (a.status === "active" && b.status !== "active") return -1;
        if (b.status === "active" && a.status !== "active") return 1;
        return b.leverage_score - a.leverage_score;
      });
      
      const projectList = projects.map(p => 
        `📋 **${p.name}** (${p.status}) - Leverage: ${p.leverage_score}/10, Time: ${p.time_allocation}%\n` +
        `   📂 Location: ${p.location}\n` +
        `   📊 Tasks: ${p.active_tasks}/${p.tasks_count} active, ${p.inbox_items} inbox items`
      ).join('\n\n');
      
      return {
        success: true,
        message: `📁 Found ${projects.length} projects:\n\n${projectList}`,
        data: { projects }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to list projects: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Get project details
   */
  async getProject(projectName: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      const activeTasks = project.tasks.filter(t => t.status === "in_progress" || t.status === "pending");
      const completedTasks = project.tasks.filter(t => t.status === "completed");
      const currentTask = project.tasks.find(t => t.status === "in_progress");
      
      let summary = `📋 **${project.name}**\n`;
      summary += `📊 Leverage Score: ${project.leverage_score}/10 | Time Allocation: ${project.time_allocation}%\n`;
      summary += `📍 Status: ${project.status} | Location: ${project.location}\n\n`;
      
      if (project.strategic_context) {
        summary += `🎯 **Strategic Context:**\n${project.strategic_context}\n\n`;
      }
      
      if (currentTask) {
        summary += `⭐ **Current Task:** ${currentTask.title} (Leverage: ${currentTask.leverage_score}/10)\n\n`;
      }
      
      summary += `📈 **Progress:**\n`;
      summary += `• Active Tasks: ${activeTasks.length}\n`;
      summary += `• Completed Tasks: ${completedTasks.length}\n`;
      summary += `• Inbox Items: ${project.inbox_items.length}\n\n`;
      
      if (project.weekly_objectives.length > 0) {
        summary += `🎯 **Weekly Objectives:**\n${project.weekly_objectives.map(obj => `• ${obj}`).join('\n')}\n\n`;
      }
      
      if (activeTasks.length > 0) {
        summary += `📋 **Active Tasks:**\n`;
        activeTasks.forEach(task => {
          const currentMarker = task.status === "in_progress" ? " ⭐" : "";
          summary += `• ${task.title} (${task.leverage_score}/10)${currentMarker}\n`;
        });
      }
      
      return {
        success: true,
        message: summary,
        data: project
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to get project: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Archive a project
   */
  async archiveProject(projectName: string): Promise<PTTResponse> {
    try {
      await this.storage.archiveProject(projectName);
      
      // Update global focus if this was the active project
      const globalFocus = await this.focusTracker.loadGlobalFocus();
      if (globalFocus.active_projects.primary?.name === projectName) {
        await this.focusTracker.updateProjectStatus(globalFocus.active_projects.primary.project_id, "archived");
      }
      if (globalFocus.active_projects.secondary?.name === projectName) {
        await this.focusTracker.updateProjectStatus(globalFocus.active_projects.secondary.project_id, "archived");
      }
      
      return {
        success: true,
        message: `📦 Archived project "${projectName}"`,
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to archive project: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Update project details
   */
  async updateProject(
    projectName: string,
    updates: {
      leverage_score?: number;
      time_allocation?: number;
      status?: string;
      strategic_context?: string;
      description?: string;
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
      
      // Apply updates
      if (updates.leverage_score !== undefined) project.leverage_score = updates.leverage_score;
      if (updates.time_allocation !== undefined) project.time_allocation = updates.time_allocation;
      if (updates.status !== undefined) project.status = updates.status as any;
      if (updates.strategic_context !== undefined) project.strategic_context = updates.strategic_context;
      if (updates.description !== undefined) project.description = updates.description;
      
      await this.storage.saveProject(project);
      
      // Update global focus if needed
      if (updates.status || updates.time_allocation) {
        await this.focusTracker.updateProjectStatus(
          project.id,
          project.status,
          project.time_allocation
        );
      }
      
      return {
        success: true,
        message: `✅ Updated project "${projectName}"`,
        data: {
          leverage_score: project.leverage_score,
          time_allocation: project.time_allocation,
          status: project.status,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to update project: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Set project as primary focus
   */
  async setPrimaryProject(projectName: string): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      await this.focusTracker.setPrimaryProject(
        project.id,
        project.name,
        project.location,
        project.time_allocation
      );
      
      return {
        success: true,
        message: `🎯 Set "${project.name}" as primary project (${project.time_allocation}% time allocation)`,
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to set primary project: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}