import { z } from "zod";
import { MarkdownStorage } from "../services/markdown-storage.js";
import { FocusTracker } from "../services/focus-tracker.js";
import { FocusContext, PTTResponse } from "../types/core.js";

export class FocusTools {
  private storage: MarkdownStorage;
  private focusTracker: FocusTracker;

  constructor(storage: MarkdownStorage, focusTracker: FocusTracker) {
    this.storage = storage;
    this.focusTracker = focusTracker;
  }

  /**
   * Get current focus status
   */
  async getCurrentFocus(): Promise<PTTResponse> {
    try {
      const currentFocus = await this.focusTracker.getCurrentFocus();
      const globalFocus = await this.focusTracker.loadGlobalFocus();
      
      if (!currentFocus) {
        return {
          success: true,
          message: `🎯 **No Current Focus**\n\nYou're not actively working on any task. Use \`ptt_start_task\` to begin working on a task.`,
          data: { 
            has_focus: false,
            active_projects: globalFocus.active_projects,
            context_switches: 0,
          }
        };
      }
      
      // Get project and task details
      const projects = await this.storage.listProjects();
      let projectName = "Unknown Project";
      let taskTitle = currentFocus.description;
      
      for (const projName of projects) {
        const project = await this.storage.loadProject(projName);
        if (project?.id === currentFocus.project_id) {
          projectName = project.name;
          const task = project.tasks.find(t => t.id === currentFocus.task_id);
          if (task) {
            taskTitle = task.title;
          }
          break;
        }
      }
      
      const startTime = new Date(currentFocus.started_at);
      const now = new Date();
      const elapsedMs = now.getTime() - startTime.getTime();
      const elapsedHours = Math.floor(elapsedMs / (1000 * 60 * 60));
      const elapsedMinutes = Math.floor((elapsedMs % (1000 * 60 * 60)) / (1000 * 60));
      
      let message = `⭐ **Current Focus**\n\n`;
      message += `🎯 **Task:** ${taskTitle}\n`;
      message += `📋 **Project:** ${projectName}\n`;
      message += `⏰ **Started:** ${startTime.toLocaleString()}\n`;
      message += `⏱️ **Elapsed:** ${elapsedHours}h ${elapsedMinutes}m\n`;
      
      if (currentFocus.estimated_completion) {
        const estimatedEnd = new Date(currentFocus.estimated_completion);
        message += `🎯 **Estimated Completion:** ${estimatedEnd.toLocaleString()}\n`;
      }
      
      message += `🔄 **Context Switches Today:** ${currentFocus.context_switch_count}\n\n`;
      
      // Show active projects
      if (globalFocus.active_projects.primary) {
        message += `📊 **Primary Project:** ${globalFocus.active_projects.primary.name} (${globalFocus.active_projects.primary.time_allocation}%)\n`;
      }
      
      if (globalFocus.active_projects.secondary) {
        message += `📋 **Secondary Project:** ${globalFocus.active_projects.secondary.name} (${globalFocus.active_projects.secondary.time_allocation}%)\n`;
      }
      
      // Show weekly objectives
      if (globalFocus.weekly_objectives.length > 0) {
        message += `\n🎯 **Weekly Objectives:**\n`;
        globalFocus.weekly_objectives.forEach(obj => {
          message += `• ${obj}\n`;
        });
      }
      
      return {
        success: true,
        message,
        data: {
          has_focus: true,
          current_focus: currentFocus,
          project_name: projectName,
          task_title: taskTitle,
          elapsed_time: `${elapsedHours}h ${elapsedMinutes}m`,
          context_switches: currentFocus.context_switch_count,
          active_projects: globalFocus.active_projects,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to get current focus: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Switch focus to a different task
   */
  async switchFocus(projectName: string, taskTitle: string): Promise<PTTResponse> {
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
      
      // Get current focus for context switch counting
      const currentFocus = await this.focusTracker.getCurrentFocus();
      const currentSwitches = currentFocus?.context_switch_count || 0;
      
      // Update previous task status if needed
      if (currentFocus && currentFocus.task_id) {
        // Find and update previous task status
        const projects = await this.storage.listProjects();
        for (const projName of projects) {
          const proj = await this.storage.loadProject(projName);
          if (proj?.id === currentFocus.project_id) {
            const prevTask = proj.tasks.find(t => t.id === currentFocus.task_id);
            if (prevTask && prevTask.status === "in_progress") {
              await this.storage.updateTask(projName, prevTask.id, { status: "paused" });
            }
            break;
          }
        }
      }
      
      // Update new task status to in_progress
      if (task.status !== "in_progress") {
        await this.storage.updateTask(projectName, task.id, { status: "in_progress" });
      }
      
      // Set new focus
      await this.focusTracker.setCurrentFocus({
        project_id: project.id,
        task_id: task.id,
        description: task.title,
        started_at: new Date().toISOString(),
        estimated_completion: task.deadline,
        context_switch_count: currentSwitches + 1,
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
      
      const switchCount = currentSwitches + 1;
      const switchWarning = switchCount > 3 ? 
        `\n\n⚠️ **Focus Warning:** ${switchCount} context switches today. Consider time-boxing to maintain focus.` : "";
      
      return {
        success: true,
        message: `🔄 Switched focus to "${task.title}" in "${project.name}" (Leverage: ${task.leverage_score}/10)${switchWarning}`,
        data: {
          project: project.name,
          task: task.title,
          leverage_score: task.leverage_score,
          context_switches: switchCount,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to switch focus: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Stop current focus (take a break or end work session)
   */
  async stopFocus(): Promise<PTTResponse> {
    try {
      const currentFocus = await this.focusTracker.getCurrentFocus();
      
      if (!currentFocus) {
        return {
          success: true,
          message: `🎯 No active focus to stop. You're not currently working on any task.`,
        };
      }
      
      // Calculate work duration
      const startTime = new Date(currentFocus.started_at);
      const now = new Date();
      const elapsedMs = now.getTime() - startTime.getTime();
      const elapsedHours = Math.floor(elapsedMs / (1000 * 60 * 60));
      const elapsedMinutes = Math.floor((elapsedMs % (1000 * 60 * 60)) / (1000 * 60));
      
      // Find and update current task status
      const projects = await this.storage.listProjects();
      let taskTitle = currentFocus.description;
      let projectName = "Unknown Project";
      
      for (const projName of projects) {
        const project = await this.storage.loadProject(projName);
        if (project?.id === currentFocus.project_id) {
          projectName = project.name;
          const task = project.tasks.find(t => t.id === currentFocus.task_id);
          if (task) {
            taskTitle = task.title;
            if (task.status === "in_progress") {
              await this.storage.updateTask(projName, task.id, { status: "paused" });
            }
          }
          break;
        }
      }
      
      // Clear focus
      await this.focusTracker.clearCurrentFocus();
      
      return {
        success: true,
        message: `⏸️ Stopped focus on "${taskTitle}" in "${projectName}"\n\n⏱️ Work duration: ${elapsedHours}h ${elapsedMinutes}m\n\n💡 Task has been paused. Use \`ptt_start_task\` to resume or start a new task.`,
        data: {
          stopped_task: taskTitle,
          stopped_project: projectName,
          work_duration: `${elapsedHours}h ${elapsedMinutes}m`,
          context_switches: currentFocus.context_switch_count,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to stop focus: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Get focus statistics and insights
   */
  async getFocusStats(): Promise<PTTResponse> {
    try {
      const stats = await this.focusTracker.getFocusStats();
      const globalFocus = await this.focusTracker.loadGlobalFocus();
      
      let message = `📊 **Focus Statistics**\n\n`;
      
      // Current focus status
      if (stats.currentFocus) {
        const startTime = new Date(stats.currentFocus.started_at);
        const elapsedMs = Date.now() - startTime.getTime();
        const elapsedHours = Math.floor(elapsedMs / (1000 * 60 * 60));
        const elapsedMinutes = Math.floor((elapsedMs % (1000 * 60 * 60)) / (1000 * 60));
        
        message += `⭐ **Currently Focused:** ${stats.currentFocus.description}\n`;
        message += `⏱️ **Session Duration:** ${elapsedHours}h ${elapsedMinutes}m\n`;
      } else {
        message += `🎯 **Currently Focused:** None\n`;
      }
      
      message += `🔄 **Context Switches Today:** ${stats.contextSwitches}\n`;
      message += `📋 **Active Projects:** ${stats.activeProjects}\n\n`;
      
      // Weekly objectives progress
      if (stats.weeklyObjectives.length > 0) {
        message += `🎯 **Weekly Objectives (${stats.weeklyObjectives.length}):**\n`;
        stats.weeklyObjectives.forEach(obj => {
          message += `• ${obj}\n`;
        });
        message += `\n`;
      }
      
      // Context stack (recent focus history)
      if (globalFocus.context_stack.length > 0) {
        message += `📚 **Recent Focus History:**\n`;
        globalFocus.context_stack.slice(0, 5).forEach((context, index) => {
          const statusEmoji = context.status === "active" ? "⭐" : "⏸️";
          const timeInfo = new Date(context.entered).toLocaleTimeString();
          message += `${statusEmoji} ${context.description} (${timeInfo})\n`;
        });
        message += `\n`;
      }
      
      // Focus rules reminder
      message += `🎯 **Focus Rules:**\n`;
      globalFocus.focus_rules.forEach(rule => {
        message += `• ${rule}\n`;
      });
      
      // Recommendations based on stats
      if (stats.contextSwitches > 5) {
        message += `\n⚠️ **Recommendation:** High context switching detected. Consider time-boxing and deeper focus sessions.`;
      } else if (stats.contextSwitches === 0) {
        message += `\n✨ **Well done:** Maintaining focus without context switches today!`;
      }
      
      return {
        success: true,
        message,
        data: {
          current_focus: stats.currentFocus,
          context_switches: stats.contextSwitches,
          active_projects: stats.activeProjects,
          weekly_objectives: stats.weeklyObjectives,
          context_stack: globalFocus.context_stack,
        }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to get focus stats: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Add weekly objective
   */
  async addWeeklyObjective(objective: string): Promise<PTTResponse> {
    try {
      await this.focusTracker.addWeeklyObjective(objective);
      
      return {
        success: true,
        message: `🎯 Added weekly objective: ${objective}`,
        data: { objective }
      };
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to add weekly objective: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Set project priority (primary/secondary)
   */
  async setProjectPriority(
    projectName: string,
    priority: "primary" | "secondary",
    timeAllocation?: number
  ): Promise<PTTResponse> {
    try {
      const project = await this.storage.loadProject(projectName);
      
      if (!project) {
        return {
          success: false,
          message: `❌ Project "${projectName}" not found`,
        };
      }
      
      if (priority === "primary") {
        await this.focusTracker.setPrimaryProject(
          project.id,
          project.name,
          project.location,
          timeAllocation || project.time_allocation
        );
        
        return {
          success: true,
          message: `🎯 Set "${project.name}" as primary project (${timeAllocation || project.time_allocation}% time allocation)`,
        };
      } else {
        // For secondary, we need to update the global focus structure
        const globalFocus = await this.focusTracker.loadGlobalFocus();
        globalFocus.active_projects.secondary = {
          project_id: project.id,
          name: project.name,
          status: project.status,
          time_allocation: timeAllocation || project.time_allocation,
          location: project.location,
        };
        
        await this.focusTracker.saveGlobalFocus(globalFocus);
        
        return {
          success: true,
          message: `📋 Set "${project.name}" as secondary project (${timeAllocation || project.time_allocation}% time allocation)`,
        };
      }
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to set project priority: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}