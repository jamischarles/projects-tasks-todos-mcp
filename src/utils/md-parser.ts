import { promises as fs } from 'fs';
import { join, dirname } from 'path';
import { Project, Task, Todo, InboxItem, TaskStatus, TodoStatus } from '../types/core.js';

export interface ProjectMarkdownFiles {
  readme: string;
  inbox: string;
  tasks: string;
  currentContext: string;
  archive: string;
}

export class MarkdownParser {
  
  /**
   * Parse frontmatter-style metadata from markdown content
   */
  static parseFrontmatter(content: string): { metadata: Record<string, any>, body: string } {
    const frontmatterRegex = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
    const match = content.match(frontmatterRegex);
    
    if (!match) {
      return { metadata: {}, body: content };
    }
    
    const [, frontmatter, body] = match;
    const metadata: Record<string, any> = {};
    
    // Simple YAML-like parsing for key: value pairs
    frontmatter.split('\n').forEach(line => {
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.substring(0, colonIndex).trim();
        const value = line.substring(colonIndex + 1).trim();
        
        // Handle quoted strings, numbers, booleans
        if (value.startsWith('"') && value.endsWith('"')) {
          metadata[key] = value.slice(1, -1);
        } else if (!isNaN(Number(value))) {
          metadata[key] = Number(value);
        } else if (value === 'true' || value === 'false') {
          metadata[key] = value === 'true';
        } else {
          metadata[key] = value;
        }
      }
    });
    
    return { metadata, body };
  }

  /**
   * Parse README.md project overview
   */
  static parseProjectReadme(content: string): Partial<Project> {
    const { metadata, body } = this.parseFrontmatter(content);
    
    // Extract leverage score, time allocation, status from header
    const headerMatch = body.match(/\*\*PROJECT LEVERAGE SCORE: (\d+)\/10\*\* \| \*\*TIME ALLOCATION: (\d+)%\*\* \| \*\*STATUS: ([^*]+)\*\*/);
    
    let leverageScore = metadata.leverage_score || 5;
    let timeAllocation = metadata.time_allocation || 50;
    let status = metadata.status || "active";
    
    if (headerMatch) {
      leverageScore = parseInt(headerMatch[1]);
      timeAllocation = parseInt(headerMatch[2]);
      status = headerMatch[3].toLowerCase().trim();
    }
    
    // Extract strategic context
    const strategicMatch = body.match(/## STRATEGIC CONTEXT\n([\s\S]*?)(?=\n##|\n---|\Z)/);
    const strategicContext = strategicMatch ? strategicMatch[1].trim() : "";
    
    return {
      name: metadata.name,
      description: metadata.description,
      leverage_score: leverageScore,
      time_allocation: timeAllocation,
      status: status as any,
      strategic_context: strategicContext,
      deadline: metadata.deadline,
    };
  }

  /**
   * Parse tasks.md content
   */
  static parseTasksMarkdown(content: string): Task[] {
    const tasks: Task[] = [];
    const { body } = this.parseFrontmatter(content);
    
    // Split into task sections
    const taskSections = body.split(/(?=### TASK \d+:|### [^#]+\[LEVERAGE:)/);
    
    taskSections.forEach(section => {
      if (!section.trim()) return;
      
      // Extract task header info
      const titleMatch = section.match(/### (.+?) \[LEVERAGE: (\d+)\/10\]/);
      if (!titleMatch) return;
      
      const title = titleMatch[1].trim();
      const leverageScore = parseInt(titleMatch[2]);
      
      // Extract strategic value
      const strategicMatch = section.match(/\*\*STRATEGIC VALUE\*\*: (.+)/);
      const strategicValue = strategicMatch ? strategicMatch[1].trim() : "";
      
      // Extract deadline
      const deadlineMatch = section.match(/\*\*DEADLINE\*\*: (.+)/);
      const deadline = deadlineMatch ? deadlineMatch[1].trim() : undefined;
      
      // Extract todos
      const todos: Todo[] = [];
      const todoMatches = section.matchAll(/- \[([ x])\] (.+)/g);
      let todoIndex = 0;
      
      for (const match of todoMatches) {
        const [, checkmark, content] = match;
        todos.push({
          id: `todo-${todoIndex++}`,
          content: content.trim(),
          status: checkmark === 'x' ? "completed" : "pending",
          created_at: new Date().toISOString(),
          tags: [],
        });
      }
      
      // Extract success criteria
      const successCriteriaMatch = section.match(/\*\*SUCCESS CRITERIA\*\*:\n([\s\S]*?)(?=\n\*\*|\n---|\Z)/);
      const successCriteria: string[] = [];
      if (successCriteriaMatch) {
        const criteriaText = successCriteriaMatch[1];
        const criteriaMatches = criteriaText.matchAll(/- (.+)/g);
        for (const match of criteriaMatches) {
          successCriteria.push(match[1].trim());
        }
      }
      
      // Extract blockers
      const blockersMatch = section.match(/\*\*BLOCKERS\*\*:\n([\s\S]*?)(?=\n\*\*|\n---|\Z)/);
      const blockers: string[] = [];
      if (blockersMatch) {
        const blockersText = blockersMatch[1];
        const blockerMatches = blockersText.matchAll(/- (.+)/g);
        for (const match of blockerMatches) {
          blockers.push(match[1].trim());
        }
      }
      
      const task: Task = {
        id: this.generateId(),
        title,
        status: todos.every(t => t.status === "completed") ? "completed" : 
                section.includes("⭐ CURRENT") ? "in_progress" : "pending",
        leverage_score: leverageScore,
        strategic_value: strategicValue,
        deadline: deadline ? new Date(deadline).toISOString() : undefined,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        todos,
        success_criteria: successCriteria,
        blockers,
        tags: [],
      };
      
      tasks.push(task);
    });
    
    return tasks;
  }

  /**
   * Parse inbox.md content
   */
  static parseInboxMarkdown(content: string): InboxItem[] {
    const items: InboxItem[] = [];
    const { body } = this.parseFrontmatter(content);
    
    // Extract items from Ideas & Context Dump section
    const dumpMatch = body.match(/## Ideas & Context Dump\n([\s\S]*?)(?=\n##|\n---|\Z)/);
    if (!dumpMatch) return items;
    
    const dumpContent = dumpMatch[1];
    const itemMatches = dumpContent.matchAll(/(?:^|\n)[-*] (.+)/gm);
    
    let itemIndex = 0;
    for (const match of itemMatches) {
      const content = match[1].trim();
      if (content && !content.includes('<!--') && !content.includes('Example entries:')) {
        items.push({
          id: `inbox-${itemIndex++}`,
          content,
          status: "unprocessed",
          created_at: new Date().toISOString(),
          tags: [],
        });
      }
    }
    
    return items;
  }

  /**
   * Generate markdown content for README.md
   */
  static generateProjectReadme(project: Project): string {
    const header = `# ${project.name}

**PROJECT LEVERAGE SCORE: ${project.leverage_score}/10** | **TIME ALLOCATION: ${project.time_allocation}%** | **STATUS: ${project.status}**

## STRATEGIC CONTEXT
${project.strategic_context || ""}

---

## PROJECT OVERVIEW
${project.description || ""}

${project.deadline ? `**DEADLINE**: ${new Date(project.deadline).toLocaleDateString()}` : ""}

${project.weekly_objectives.length > 0 ? `
## WEEKLY OBJECTIVES
${project.weekly_objectives.map(obj => `- ${obj}`).join('\n')}
` : ""}

${project.decision_points.length > 0 ? `
## DECISION POINTS
${project.decision_points.map(dp => `- **${new Date(dp.date).toLocaleDateString()}**: ${dp.decision} (${dp.criteria})`).join('\n')}
` : ""}

${project.leverage_notes ? `
## LEVERAGE OPTIMIZATION NOTES
${project.leverage_notes}
` : ""}`;

    return header;
  }

  /**
   * Generate markdown content for tasks.md
   */
  static generateTasksMarkdown(project: Project): string {
    const activeTasks = project.tasks.filter(t => t.status !== "completed");
    const completedTasks = project.tasks.filter(t => t.status === "completed");
    
    let content = `# ${project.name} - Tasks

**PROJECT LEVERAGE SCORE: ${project.leverage_score}/10** | **TIME ALLOCATION: ${project.time_allocation}%** | **STATUS: ${project.status}**

## STRATEGIC CONTEXT
${project.strategic_context}

---

`;

    if (activeTasks.length > 0) {
      content += `## ACTIVE TASKS\n\n`;
      
      activeTasks.forEach(task => {
        const currentMarker = task.status === "in_progress" ? " ⭐ CURRENT" : "";
        content += `### ${task.title} [LEVERAGE: ${task.leverage_score}/10]${currentMarker}\n`;
        content += `**STRATEGIC VALUE**: ${task.strategic_value}\n`;
        if (task.deadline) {
          content += `**DEADLINE**: ${new Date(task.deadline).toLocaleDateString()}\n`;
        }
        content += `\n**TODOS**:\n`;
        
        task.todos.forEach(todo => {
          const checkbox = todo.status === "completed" ? "[x]" : "[ ]";
          content += `- ${checkbox} ${todo.content}\n`;
        });
        
        if (task.success_criteria.length > 0) {
          content += `\n**SUCCESS CRITERIA**:\n`;
          task.success_criteria.forEach(criteria => {
            content += `- ${criteria}\n`;
          });
        }
        
        if (task.blockers.length > 0) {
          content += `\n**BLOCKERS**:\n`;
          task.blockers.forEach(blocker => {
            content += `- ${blocker}\n`;
          });
        }
        
        content += `\n---\n\n`;
      });
    }

    if (completedTasks.length > 0) {
      content += `## COMPLETED WORK\n\n`;
      
      completedTasks.forEach(task => {
        content += `### ${task.title} [COMPLETED]\n`;
        task.todos.forEach(todo => {
          content += `- ✅ ${todo.content}\n`;
        });
        content += `\n`;
      });
      
      content += `---\n\n`;
    }

    if (project.leverage_notes) {
      content += `## LEVERAGE OPTIMIZATION NOTES\n\n${project.leverage_notes}`;
    }

    return content;
  }

  /**
   * Generate markdown content for inbox.md
   */
  static generateInboxMarkdown(project: Project): string {
    const content = `# ${project.name} - Project Inbox

**QUICK CONTEXT DUMP** - No organization required, just brain-to-file transfer

---

## Ideas & Context Dump

*Just throw ideas here - promote to tasks.md when ready to execute*

${project.inbox_items.map(item => `- ${item.content}`).join('\n')}

---

**PROMOTION RULE**: When ready to execute, move high-leverage items (6+/10) to tasks.md with deadline and todos`;

    return content;
  }

  /**
   * Generate a unique ID
   */
  static generateId(): string {
    return Math.random().toString(36).substr(2, 9);
  }

  /**
   * Ensure directory exists
   */
  static async ensureDir(dirPath: string): Promise<void> {
    try {
      await fs.mkdir(dirPath, { recursive: true });
    } catch (error) {
      // Directory might already exist
    }
  }
}