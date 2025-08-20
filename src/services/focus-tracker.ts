import { promises as fs } from 'fs';
import { resolve, dirname } from 'path';
import * as yaml from 'js-yaml';
import { GlobalFocus, FocusContext } from '../types/core.js';

export class FocusTracker {
  private globalFocusPath: string;
  
  constructor(globalFocusPath?: string) {
    this.globalFocusPath = resolve(
      globalFocusPath || 
      process.env.PTT_GLOBAL_FOCUS_PATH || 
      '~/.ptt/current-focus.yaml'
    );
    
    // Expand ~ to home directory
    if (this.globalFocusPath.startsWith('~/')) {
      const os = require('os');
      this.globalFocusPath = this.globalFocusPath.replace('~', os.homedir());
    }
  }

  /**
   * Ensure the global focus directory exists
   */
  private async ensureGlobalDir(): Promise<void> {
    const dir = dirname(this.globalFocusPath);
    try {
      await fs.mkdir(dir, { recursive: true });
    } catch (error) {
      // Directory might already exist
    }
  }

  /**
   * Load global focus state
   */
  async loadGlobalFocus(): Promise<GlobalFocus> {
    try {
      await this.ensureGlobalDir();
      const content = await fs.readFile(this.globalFocusPath, 'utf-8');
      const data = yaml.load(content) as any;
      
      // Validate and provide defaults
      const globalFocus: GlobalFocus = {
        metadata: {
          last_updated: data.metadata?.last_updated || new Date().toISOString(),
          week_start: data.metadata?.week_start || this.getWeekStart().toISOString(),
        },
        current_focus: data.current_focus ? {
          project_id: data.current_focus.project_id || data.current_focus.active_project,
          task_id: data.current_focus.task_id,
          description: data.current_focus.description || data.current_focus.active_task,
          started_at: data.current_focus.started_at || data.current_focus.focus_start_time,
          estimated_completion: data.current_focus.estimated_completion,
          context_switch_count: data.current_focus.context_switch_count || 0,
        } : undefined,
        active_projects: {
          primary: data.active_projects?.primary ? {
            project_id: data.active_projects.primary.project_id || data.active_projects.primary.name,
            name: data.active_projects.primary.name,
            status: data.active_projects.primary.status,
            time_allocation: data.active_projects.primary.time_allocation,
            location: data.active_projects.primary.location,
          } : undefined,
          secondary: data.active_projects?.secondary ? {
            project_id: data.active_projects.secondary.project_id || data.active_projects.secondary.name,
            name: data.active_projects.secondary.name,
            status: data.active_projects.secondary.status,
            time_allocation: data.active_projects.secondary.time_allocation,
            location: data.active_projects.secondary.location,
          } : undefined,
          deferred: data.active_projects?.deferred || [],
        },
        context_stack: data.context_stack || [],
        weekly_objectives: data.weekly_objectives || [],
        focus_rules: data.focus_rules || [
          "No more than 1 active project context switch per day",
          "Document context when switching between projects",
          "Update current_focus.yaml when changing primary focus",
          "Time-box investigations to prevent endless cycles"
        ],
      };
      
      return globalFocus;
    } catch (error) {
      // Return default structure if file doesn't exist
      return this.createDefaultGlobalFocus();
    }
  }

  /**
   * Save global focus state
   */
  async saveGlobalFocus(globalFocus: GlobalFocus): Promise<void> {
    await this.ensureGlobalDir();
    
    // Update metadata
    globalFocus.metadata.last_updated = new Date().toISOString();
    
    // Convert to YAML-friendly format
    const yamlData = {
      metadata: globalFocus.metadata,
      current_focus: globalFocus.current_focus,
      active_projects: globalFocus.active_projects,
      context_stack: globalFocus.context_stack,
      weekly_objectives: globalFocus.weekly_objectives,
      decision_points: [], // For compatibility with existing format
      focus_rules: globalFocus.focus_rules,
    };
    
    const yamlContent = yaml.dump(yamlData, {
      indent: 2,
      lineWidth: -1,
      noRefs: true,
      sortKeys: false,
    });
    
    // Add comment header
    const content = `# Current Focus Tracker
# Updated automatically - shows what you're working on right now

${yamlContent}`;
    
    await fs.writeFile(this.globalFocusPath, content, 'utf-8');
  }

  /**
   * Get current active task
   */
  async getCurrentFocus(): Promise<FocusContext | null> {
    const globalFocus = await this.loadGlobalFocus();
    return globalFocus.current_focus || null;
  }

  /**
   * Set current active task
   */
  async setCurrentFocus(focus: FocusContext): Promise<void> {
    const globalFocus = await this.loadGlobalFocus();
    
    // Update context switch count if switching to different project/task
    if (globalFocus.current_focus && 
        (globalFocus.current_focus.project_id !== focus.project_id ||
         globalFocus.current_focus.task_id !== focus.task_id)) {
      focus.context_switch_count = (globalFocus.current_focus.context_switch_count || 0) + 1;
    }
    
    globalFocus.current_focus = focus;
    
    // Add to context stack
    globalFocus.context_stack.unshift({
      project_id: focus.project_id,
      task_id: focus.task_id,
      description: focus.description,
      entered: focus.started_at,
      estimated_exit: focus.estimated_completion,
      status: "active",
    });
    
    // Mark previous context as paused
    if (globalFocus.context_stack.length > 1) {
      globalFocus.context_stack[1].status = "paused";
    }
    
    // Keep only last 10 context entries
    globalFocus.context_stack = globalFocus.context_stack.slice(0, 10);
    
    await this.saveGlobalFocus(globalFocus);
  }

  /**
   * Clear current focus (stop working)
   */
  async clearCurrentFocus(): Promise<void> {
    const globalFocus = await this.loadGlobalFocus();
    globalFocus.current_focus = undefined;
    
    // Mark current context as completed/paused
    if (globalFocus.context_stack.length > 0) {
      globalFocus.context_stack[0].status = "paused";
    }
    
    await this.saveGlobalFocus(globalFocus);
  }

  /**
   * Update project status in global focus
   */
  async updateProjectStatus(projectId: string, status: string, timeAllocation?: number): Promise<void> {
    const globalFocus = await this.loadGlobalFocus();
    
    // Update primary project if it matches
    if (globalFocus.active_projects.primary?.project_id === projectId) {
      globalFocus.active_projects.primary.status = status as any;
      if (timeAllocation !== undefined) {
        globalFocus.active_projects.primary.time_allocation = timeAllocation;
      }
    }
    
    // Update secondary project if it matches
    if (globalFocus.active_projects.secondary?.project_id === projectId) {
      globalFocus.active_projects.secondary.status = status as any;
      if (timeAllocation !== undefined) {
        globalFocus.active_projects.secondary.time_allocation = timeAllocation;
      }
    }
    
    // Update deferred projects
    const deferredIndex = globalFocus.active_projects.deferred.findIndex(p => p.project_id === projectId);
    if (deferredIndex >= 0) {
      globalFocus.active_projects.deferred[deferredIndex].status = status as any;
    }
    
    await this.saveGlobalFocus(globalFocus);
  }

  /**
   * Set primary project
   */
  async setPrimaryProject(projectId: string, name: string, location: string, timeAllocation: number = 90): Promise<void> {
    const globalFocus = await this.loadGlobalFocus();
    
    // Move current primary to secondary if exists
    if (globalFocus.active_projects.primary) {
      globalFocus.active_projects.secondary = {
        ...globalFocus.active_projects.primary,
        time_allocation: Math.max(0, 100 - timeAllocation),
      };
    }
    
    // Set new primary
    globalFocus.active_projects.primary = {
      project_id: projectId,
      name,
      status: "active",
      time_allocation: timeAllocation,
      location,
    };
    
    await this.saveGlobalFocus(globalFocus);
  }

  /**
   * Add weekly objective
   */
  async addWeeklyObjective(objective: string): Promise<void> {
    const globalFocus = await this.loadGlobalFocus();
    
    if (!globalFocus.weekly_objectives.includes(objective)) {
      globalFocus.weekly_objectives.push(objective);
      await this.saveGlobalFocus(globalFocus);
    }
  }

  /**
   * Get focus statistics
   */
  async getFocusStats(): Promise<{
    currentFocus: FocusContext | null;
    contextSwitches: number;
    weeklyObjectives: string[];
    activeProjects: number;
  }> {
    const globalFocus = await this.loadGlobalFocus();
    
    let activeProjects = 0;
    if (globalFocus.active_projects.primary) activeProjects++;
    if (globalFocus.active_projects.secondary) activeProjects++;
    activeProjects += globalFocus.active_projects.deferred.length;
    
    return {
      currentFocus: globalFocus.current_focus || null,
      contextSwitches: globalFocus.current_focus?.context_switch_count || 0,
      weeklyObjectives: globalFocus.weekly_objectives,
      activeProjects,
    };
  }

  /**
   * Create default global focus structure
   */
  private createDefaultGlobalFocus(): GlobalFocus {
    return {
      metadata: {
        last_updated: new Date().toISOString(),
        week_start: this.getWeekStart().toISOString(),
      },
      current_focus: undefined,
      active_projects: {
        primary: undefined,
        secondary: undefined,
        deferred: [],
      },
      context_stack: [],
      weekly_objectives: [],
      focus_rules: [
        "No more than 1 active project context switch per day",
        "Document context when switching between projects", 
        "Update current_focus.yaml when changing primary focus",
        "Time-box investigations to prevent endless cycles"
      ],
    };
  }

  /**
   * Get start of current week (Sunday)
   */
  private getWeekStart(): Date {
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    startOfWeek.setHours(0, 0, 0, 0);
    return startOfWeek;
  }
}