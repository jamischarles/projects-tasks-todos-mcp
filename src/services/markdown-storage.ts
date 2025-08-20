import { promises as fs } from 'fs';
import { join, resolve } from 'path';
import { Project, CreateProjectData, Task, InboxItem } from '../types/core.js';
import { MarkdownParser } from '../utils/md-parser.js';

export class MarkdownStorage {
  private baseDir: string;
  
  constructor(baseDir: string = './.ptt') {
    this.baseDir = resolve(baseDir);
  }

  /**
   * Get the directory path for a project
   */
  private getProjectDir(projectName: string): string {
    return join(this.baseDir, projectName);
  }

  /**
   * Get file paths for a project
   */
  private getProjectFiles(projectName: string) {
    const projectDir = this.getProjectDir(projectName);
    return {
      readme: join(projectDir, 'README.md'),
      inbox: join(projectDir, 'inbox.md'),
      tasks: join(projectDir, 'tasks.md'),
      currentContext: join(projectDir, 'current-context.md'),
      archive: join(projectDir, 'archive.md'),
    };
  }

  /**
   * Check if a project exists
   */
  async projectExists(projectName: string): Promise<boolean> {
    try {
      const files = this.getProjectFiles(projectName);
      await fs.access(files.readme);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * List all projects
   */
  async listProjects(): Promise<string[]> {
    try {
      await MarkdownParser.ensureDir(this.baseDir);
      const entries = await fs.readdir(this.baseDir, { withFileTypes: true });
      const projects: string[] = [];
      
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const readmePath = join(this.baseDir, entry.name, 'README.md');
          try {
            await fs.access(readmePath);
            projects.push(entry.name);
          } catch {
            // Skip directories without README.md
          }
        }
      }
      
      return projects;
    } catch {
      return [];
    }
  }

  /**
   * Create a new project
   */
  async createProject(data: CreateProjectData): Promise<Project> {
    const projectName = data.name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const projectDir = this.getProjectDir(projectName);
    const files = this.getProjectFiles(projectName);
    
    // Check if project already exists
    if (await this.projectExists(projectName)) {
      throw new Error(`Project '${projectName}' already exists`);
    }
    
    // Create project directory
    await MarkdownParser.ensureDir(projectDir);
    
    // Create project object
    const project: Project = {
      id: MarkdownParser.generateId(),
      name: data.name,
      description: data.description,
      status: data.status,
      leverage_score: data.leverage_score,
      time_allocation: data.time_allocation,
      strategic_context: data.strategic_context,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deadline: data.deadline,
      tasks: [],
      inbox_items: [],
      location: projectName,
      decision_points: data.decision_points || [],
      weekly_objectives: data.weekly_objectives || [],
      leverage_notes: data.leverage_notes,
      toggl_project_id: data.toggl_project_id,
    };
    
    // Generate markdown files
    const readmeContent = MarkdownParser.generateProjectReadme(project);
    const inboxContent = MarkdownParser.generateInboxMarkdown(project);
    const tasksContent = MarkdownParser.generateTasksMarkdown(project);
    
    // Write files
    await fs.writeFile(files.readme, readmeContent, 'utf-8');
    await fs.writeFile(files.inbox, inboxContent, 'utf-8');
    await fs.writeFile(files.tasks, tasksContent, 'utf-8');
    await fs.writeFile(files.currentContext, `# ${data.name} - Current Context\n\n*Current work context and notes*\n`, 'utf-8');
    await fs.writeFile(files.archive, `# ${data.name} - Archive\n\n*Completed tasks and decisions*\n`, 'utf-8');
    
    return project;
  }

  /**
   * Load a project from markdown files
   */
  async loadProject(projectName: string): Promise<Project | null> {
    if (!await this.projectExists(projectName)) {
      return null;
    }
    
    const files = this.getProjectFiles(projectName);
    
    try {
      // Read all markdown files
      const [readmeContent, inboxContent, tasksContent] = await Promise.all([
        fs.readFile(files.readme, 'utf-8'),
        fs.readFile(files.inbox, 'utf-8').catch(() => ''),
        fs.readFile(files.tasks, 'utf-8').catch(() => ''),
      ]);
      
      // Parse project data from README
      const projectData = MarkdownParser.parseProjectReadme(readmeContent);
      
      // Parse tasks
      const tasks = tasksContent ? MarkdownParser.parseTasksMarkdown(tasksContent) : [];
      
      // Parse inbox items
      const inboxItems = inboxContent ? MarkdownParser.parseInboxMarkdown(inboxContent) : [];
      
      // Create full project object
      const project: Project = {
        id: MarkdownParser.generateId(),
        name: projectData.name || projectName,
        description: projectData.description,
        status: projectData.status || "active",
        leverage_score: projectData.leverage_score || 5,
        time_allocation: projectData.time_allocation || 50,
        strategic_context: projectData.strategic_context || "",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        deadline: projectData.deadline,
        tasks,
        inbox_items: inboxItems,
        location: projectName,
        decision_points: [],
        weekly_objectives: [],
        toggl_project_id: projectData.toggl_project_id,
      };
      
      return project;
    } catch (error) {
      console.error(`Error loading project ${projectName}:`, error);
      return null;
    }
  }

  /**
   * Save project changes back to markdown files
   */
  async saveProject(project: Project): Promise<void> {
    const projectName = project.location || project.name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const projectDir = this.getProjectDir(projectName);
    const files = this.getProjectFiles(projectName);
    
    // Ensure directory exists
    await MarkdownParser.ensureDir(projectDir);
    
    // Update timestamp
    project.updated_at = new Date().toISOString();
    
    // Generate updated content
    const readmeContent = MarkdownParser.generateProjectReadme(project);
    const inboxContent = MarkdownParser.generateInboxMarkdown(project);
    const tasksContent = MarkdownParser.generateTasksMarkdown(project);
    
    // Write files
    await Promise.all([
      fs.writeFile(files.readme, readmeContent, 'utf-8'),
      fs.writeFile(files.inbox, inboxContent, 'utf-8'),
      fs.writeFile(files.tasks, tasksContent, 'utf-8'),
    ]);
  }

  /**
   * Archive a project (move to archive status)
   */
  async archiveProject(projectName: string): Promise<void> {
    const project = await this.loadProject(projectName);
    if (!project) {
      throw new Error(`Project '${projectName}' not found`);
    }
    
    project.status = "archived";
    await this.saveProject(project);
  }

  /**
   * Delete a project completely
   */
  async deleteProject(projectName: string): Promise<void> {
    const projectDir = this.getProjectDir(projectName);
    
    try {
      // Remove entire project directory
      await fs.rm(projectDir, { recursive: true, force: true });
    } catch (error) {
      throw new Error(`Failed to delete project '${projectName}': ${error}`);
    }
  }

  /**
   * Add item to project inbox
   */
  async addToInbox(projectName: string, content: string): Promise<InboxItem> {
    const project = await this.loadProject(projectName);
    if (!project) {
      throw new Error(`Project '${projectName}' not found`);
    }
    
    const inboxItem: InboxItem = {
      id: MarkdownParser.generateId(),
      content,
      status: "unprocessed",
      created_at: new Date().toISOString(),
      tags: [],
    };
    
    project.inbox_items.push(inboxItem);
    await this.saveProject(project);
    
    return inboxItem;
  }

  /**
   * Add task to project
   */
  async addTask(projectName: string, task: Task): Promise<void> {
    const project = await this.loadProject(projectName);
    if (!project) {
      throw new Error(`Project '${projectName}' not found`);
    }
    
    project.tasks.push(task);
    await this.saveProject(project);
  }

  /**
   * Update a task in a project
   */
  async updateTask(projectName: string, taskId: string, updates: Partial<Task>): Promise<void> {
    const project = await this.loadProject(projectName);
    if (!project) {
      throw new Error(`Project '${projectName}' not found`);
    }
    
    const taskIndex = project.tasks.findIndex(t => t.id === taskId);
    if (taskIndex === -1) {
      throw new Error(`Task '${taskId}' not found in project '${projectName}'`);
    }
    
    project.tasks[taskIndex] = { ...project.tasks[taskIndex], ...updates, updated_at: new Date().toISOString() };
    await this.saveProject(project);
  }
}