import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { MarkdownStorage } from "./services/markdown-storage.js";
import { FocusTracker } from "./services/focus-tracker.js";
import { ProjectTools } from "./tools/project-tools.js";
import { TaskTools } from "./tools/task-tools.js";
import { InboxTools } from "./tools/inbox-tools.js";
import { FocusTools } from "./tools/focus-tools.js";

// Initialize services
const storage = new MarkdownStorage(process.env.PTT_LOCAL_DIR || "./.ptt");
const focusTracker = new FocusTracker(process.env.PTT_GLOBAL_FOCUS_PATH);

// Initialize tool classes
const projectTools = new ProjectTools(storage, focusTracker);
const taskTools = new TaskTools(storage, focusTracker);
const inboxTools = new InboxTools(storage, focusTracker);
const focusTools = new FocusTools(storage, focusTracker);

// Create MCP server
const server = new McpServer({
  name: "Projects-Tasks-Todos MCP Server",
  version: "0.1.0"
});

// Utility function to format responses
const formatResponse = (response: any) => ({
  content: [{
    type: "text" as const,
    text: response.message
  }]
});

// PROJECT MANAGEMENT TOOLS

server.tool("ptt_create_project",
  {
    name: z.string().describe("Project name"),
    leverage_score: z.number().min(1).max(10).describe("Leverage score (1-10)"),
    time_allocation: z.number().min(0).max(100).describe("Time allocation percentage"),
    strategic_context: z.string().describe("Strategic context and importance"),
    description: z.string().optional().describe("Project description"),
    deadline: z.string().optional().describe("Project deadline (ISO date)"),
    status: z.enum(["active", "planned", "paused"]).default("active").describe("Project status"),
  },
  async ({ name, leverage_score, time_allocation, strategic_context, description, deadline, status }) => {
    const response = await projectTools.createProject({
      name,
      leverage_score,
      time_allocation,
      strategic_context,
      description,
      deadline,
      status,
      decision_points: [],
      weekly_objectives: [],
    });
    return formatResponse(response);
  }
);

server.tool("ptt_list_projects",
  {},
  async () => {
    const response = await projectTools.listProjects();
    return formatResponse(response);
  }
);

server.tool("ptt_get_project",
  {
    project_name: z.string().describe("Project name to get details for"),
  },
  async ({ project_name }) => {
    const response = await projectTools.getProject(project_name);
    return formatResponse(response);
  }
);

server.tool("ptt_update_project",
  {
    project_name: z.string().describe("Project name to update"),
    leverage_score: z.number().min(1).max(10).optional().describe("New leverage score"),
    time_allocation: z.number().min(0).max(100).optional().describe("New time allocation"),
    status: z.string().optional().describe("New project status"),
    strategic_context: z.string().optional().describe("New strategic context"),
    description: z.string().optional().describe("New description"),
  },
  async ({ project_name, leverage_score, time_allocation, status, strategic_context, description }) => {
    const response = await projectTools.updateProject(project_name, {
      leverage_score,
      time_allocation,
      status,
      strategic_context,
      description,
    });
    return formatResponse(response);
  }
);

server.tool("ptt_archive_project",
  {
    project_name: z.string().describe("Project name to archive"),
  },
  async ({ project_name }) => {
    const response = await projectTools.archiveProject(project_name);
    return formatResponse(response);
  }
);

server.tool("ptt_set_primary_project",
  {
    project_name: z.string().describe("Project name to set as primary"),
  },
  async ({ project_name }) => {
    const response = await projectTools.setPrimaryProject(project_name);
    return formatResponse(response);
  }
);

// TASK MANAGEMENT TOOLS

server.tool("ptt_create_task",
  {
    project_name: z.string().describe("Project name to add task to"),
    title: z.string().describe("Task title"),
    leverage_score: z.number().min(1).max(10).describe("Task leverage score (1-10)"),
    strategic_value: z.string().describe("Strategic value description"),
    description: z.string().optional().describe("Task description"),
    deadline: z.string().optional().describe("Task deadline (ISO date)"),
    success_criteria: z.array(z.string()).optional().describe("Success criteria"),
    estimated_hours: z.number().optional().describe("Estimated hours to complete"),
    tags: z.array(z.string()).optional().describe("Task tags"),
  },
  async ({ project_name, title, leverage_score, strategic_value, description, deadline, success_criteria, estimated_hours, tags }) => {
    const response = await taskTools.createTask(project_name, {
      title,
      leverage_score,
      strategic_value,
      description,
      deadline,
      success_criteria,
      estimated_hours,
      tags,
    });
    return formatResponse(response);
  }
);

server.tool("ptt_list_tasks",
  {
    project_name: z.string().describe("Project name to list tasks from"),
    status: z.string().optional().describe("Filter by task status"),
  },
  async ({ project_name, status }) => {
    const response = await taskTools.listTasks(project_name, status);
    return formatResponse(response);
  }
);

server.tool("ptt_get_task",
  {
    project_name: z.string().describe("Project name"),
    task_title: z.string().describe("Task title or ID"),
  },
  async ({ project_name, task_title }) => {
    const response = await taskTools.getTask(project_name, task_title);
    return formatResponse(response);
  }
);

server.tool("ptt_update_task_status",
  {
    project_name: z.string().describe("Project name"),
    task_title: z.string().describe("Task title or ID"),
    status: z.enum(["pending", "in_progress", "completed", "paused", "blocked"]).describe("New task status"),
  },
  async ({ project_name, task_title, status }) => {
    const response = await taskTools.updateTaskStatus(project_name, task_title, status);
    return formatResponse(response);
  }
);

server.tool("ptt_start_task",
  {
    project_name: z.string().describe("Project name"),
    task_title: z.string().describe("Task title or ID to start working on"),
  },
  async ({ project_name, task_title }) => {
    const response = await taskTools.startTask(project_name, task_title);
    return formatResponse(response);
  }
);

server.tool("ptt_add_todo",
  {
    project_name: z.string().describe("Project name"),
    task_title: z.string().describe("Task title or ID"),
    todo_content: z.string().describe("Todo item content"),
  },
  async ({ project_name, task_title, todo_content }) => {
    const response = await taskTools.addTodo(project_name, task_title, todo_content);
    return formatResponse(response);
  }
);

server.tool("ptt_complete_todo",
  {
    project_name: z.string().describe("Project name"),
    task_title: z.string().describe("Task title or ID"),
    todo_content: z.string().describe("Todo content or ID to complete"),
  },
  async ({ project_name, task_title, todo_content }) => {
    const response = await taskTools.completeTodo(project_name, task_title, todo_content);
    return formatResponse(response);
  }
);

// INBOX MANAGEMENT TOOLS

server.tool("ptt_add_to_inbox",
  {
    project_name: z.string().describe("Project name to add inbox item to"),
    content: z.string().describe("Inbox item content"),
  },
  async ({ project_name, content }) => {
    const response = await inboxTools.addToInbox(project_name, content);
    return formatResponse(response);
  }
);

server.tool("ptt_list_inbox",
  {
    project_name: z.string().describe("Project name"),
    status: z.string().optional().describe("Filter by inbox item status"),
  },
  async ({ project_name, status }) => {
    const response = await inboxTools.listInboxItems(project_name, status);
    return formatResponse(response);
  }
);

server.tool("ptt_review_inbox",
  {
    project_name: z.string().describe("Project name to review inbox for"),
  },
  async ({ project_name }) => {
    const response = await inboxTools.reviewInbox(project_name);
    return formatResponse(response);
  }
);

server.tool("ptt_promote_to_task",
  {
    project_name: z.string().describe("Project name"),
    item_content: z.string().describe("Inbox item content or ID"),
    task_title: z.string().describe("New task title"),
    leverage_score: z.number().min(1).max(10).describe("Task leverage score (1-10)"),
    strategic_value: z.string().describe("Strategic value description"),
    deadline: z.string().optional().describe("Task deadline (ISO date)"),
    success_criteria: z.array(z.string()).optional().describe("Success criteria"),
  },
  async ({ project_name, item_content, task_title, leverage_score, strategic_value, deadline, success_criteria }) => {
    const response = await inboxTools.promoteToTask(project_name, item_content, {
      title: task_title,
      leverage_score,
      strategic_value,
      deadline,
      success_criteria,
    });
    return formatResponse(response);
  }
);

server.tool("ptt_demote_to_inbox",
  {
    project_name: z.string().describe("Project name"),
    task_title: z.string().describe("Task title or ID to demote"),
    reason: z.string().optional().describe("Reason for demotion"),
  },
  async ({ project_name, task_title, reason }) => {
    const response = await inboxTools.demoteToInbox(project_name, task_title, reason);
    return formatResponse(response);
  }
);

server.tool("ptt_promote_to_project",
  {
    project_name: z.string().describe("Current project name"),
    task_title: z.string().describe("Task title or ID to promote"),
    new_project_name: z.string().describe("New project name"),
    leverage_score: z.number().min(6).max(10).describe("Project leverage score (6-10)"),
    time_allocation: z.number().min(0).max(100).describe("Time allocation percentage"),
    strategic_context: z.string().describe("Strategic context for new project"),
  },
  async ({ project_name, task_title, new_project_name, leverage_score, time_allocation, strategic_context }) => {
    const response = await inboxTools.promoteToProject(project_name, task_title, {
      name: new_project_name,
      leverage_score,
      time_allocation,
      strategic_context,
    });
    return formatResponse(response);
  }
);

server.tool("ptt_archive_inbox_item",
  {
    project_name: z.string().describe("Project name"),
    item_content: z.string().describe("Inbox item content or ID to archive"),
  },
  async ({ project_name, item_content }) => {
    const response = await inboxTools.archiveInboxItem(project_name, item_content);
    return formatResponse(response);
  }
);

// FOCUS MANAGEMENT TOOLS

server.tool("ptt_get_current_focus",
  {},
  async () => {
    const response = await focusTools.getCurrentFocus();
    return formatResponse(response);
  }
);

server.tool("ptt_switch_focus",
  {
    project_name: z.string().describe("Project name"),
    task_title: z.string().describe("Task title or ID to switch focus to"),
  },
  async ({ project_name, task_title }) => {
    const response = await focusTools.switchFocus(project_name, task_title);
    return formatResponse(response);
  }
);

server.tool("ptt_stop_focus",
  {},
  async () => {
    const response = await focusTools.stopFocus();
    return formatResponse(response);
  }
);

server.tool("ptt_focus_stats",
  {},
  async () => {
    const response = await focusTools.getFocusStats();
    return formatResponse(response);
  }
);

server.tool("ptt_add_weekly_objective",
  {
    objective: z.string().describe("Weekly objective to add"),
  },
  async ({ objective }) => {
    const response = await focusTools.addWeeklyObjective(objective);
    return formatResponse(response);
  }
);

server.tool("ptt_set_project_priority",
  {
    project_name: z.string().describe("Project name"),
    priority: z.enum(["primary", "secondary"]).describe("Project priority level"),
    time_allocation: z.number().min(0).max(100).optional().describe("Time allocation percentage"),
  },
  async ({ project_name, priority, time_allocation }) => {
    const response = await focusTools.setProjectPriority(project_name, priority, time_allocation);
    return formatResponse(response);
  }
);

// UTILITY TOOLS

server.tool("ptt_status",
  {},
  async () => {
    try {
      const currentFocus = await focusTracker.getCurrentFocus();
      const projects = await storage.listProjects();
      const globalFocus = await focusTracker.loadGlobalFocus();
      
      let status = `📊 **PTT System Status**\n\n`;
      
      // Current focus
      if (currentFocus) {
        status += `⭐ **Current Focus:** ${currentFocus.description}\n`;
        const elapsed = Math.floor((Date.now() - new Date(currentFocus.started_at).getTime()) / (1000 * 60));
        status += `⏱️ **Focus Duration:** ${Math.floor(elapsed / 60)}h ${elapsed % 60}m\n`;
      } else {
        status += `🎯 **Current Focus:** None\n`;
      }
      
      status += `🔄 **Context Switches:** ${currentFocus?.context_switch_count || 0}\n\n`;
      
      // Projects summary
      status += `📋 **Projects:** ${projects.length} total\n`;
      if (globalFocus.active_projects.primary) {
        status += `• Primary: ${globalFocus.active_projects.primary.name} (${globalFocus.active_projects.primary.time_allocation}%)\n`;
      }
      if (globalFocus.active_projects.secondary) {
        status += `• Secondary: ${globalFocus.active_projects.secondary.name} (${globalFocus.active_projects.secondary.time_allocation}%)\n`;
      }
      
      // Weekly objectives
      if (globalFocus.weekly_objectives.length > 0) {
        status += `\n🎯 **Weekly Objectives:**\n`;
        globalFocus.weekly_objectives.forEach(obj => {
          status += `• ${obj}\n`;
        });
      }
      
      status += `\n💡 Use \`ptt_get_current_focus\` for detailed focus information`;
      
      return formatResponse({ success: true, message: status });
    } catch (error) {
      return formatResponse({
        success: false,
        message: `❌ Failed to get PTT status: ${error instanceof Error ? error.message : String(error)}`
      });
    }
  }
);

// Start the server
const transport = new StdioServerTransport();
await server.connect(transport);

console.error("PTT MCP Server running on stdio");