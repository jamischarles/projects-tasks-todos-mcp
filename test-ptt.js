#!/usr/bin/env node

/**
 * Simple test script to verify PTT MCP server functionality
 * Run with: node test-ptt.js
 */

import { spawn } from 'child_process';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const TEST_DIR = './test-workspace';

// Test scenarios to run
const tests = [
  {
    name: "Create Test Project",
    tool: "ptt_create_project",
    args: {
      name: "PTT Test Project",
      leverage_score: 7,
      time_allocation: 80,
      strategic_context: "Testing the PTT system functionality and workflows",
      description: "A test project to verify all PTT features work correctly"
    }
  },
  {
    name: "List Projects",
    tool: "ptt_list_projects",
    args: {}
  },
  {
    name: "Add Inbox Item",
    tool: "ptt_add_to_inbox",
    args: {
      project_name: "PTT Test Project",
      content: "Research advanced markdown parsing techniques"
    }
  },
  {
    name: "Add Another Inbox Item",
    tool: "ptt_add_to_inbox", 
    args: {
      project_name: "PTT Test Project",
      content: "Implement error handling for edge cases"
    }
  },
  {
    name: "Review Inbox",
    tool: "ptt_review_inbox",
    args: {
      project_name: "PTT Test Project"
    }
  },
  {
    name: "Promote to Task",
    tool: "ptt_promote_to_task",
    args: {
      project_name: "PTT Test Project",
      item_content: "Research advanced markdown",
      task_title: "Research and Implement Advanced Markdown Parsing",
      leverage_score: 6,
      strategic_value: "Improve parsing accuracy and support more markdown features",
      success_criteria: ["Parse complex nested structures", "Handle edge cases gracefully"]
    }
  },
  {
    name: "Create Direct Task",
    tool: "ptt_create_task",
    args: {
      project_name: "PTT Test Project",
      title: "Write Unit Tests",
      leverage_score: 8,
      strategic_value: "Ensure system reliability and catch regressions early",
      description: "Comprehensive test suite for all PTT functionality",
      success_criteria: ["90%+ code coverage", "All edge cases tested"]
    }
  },
  {
    name: "List Tasks",
    tool: "ptt_list_tasks",
    args: {
      project_name: "PTT Test Project"
    }
  },
  {
    name: "Start Task",
    tool: "ptt_start_task",
    args: {
      project_name: "PTT Test Project",
      task_title: "Write Unit Tests"
    }
  },
  {
    name: "Get Current Focus",
    tool: "ptt_get_current_focus",
    args: {}
  },
  {
    name: "Add Todo",
    tool: "ptt_add_todo",
    args: {
      project_name: "PTT Test Project",
      task_title: "Write Unit Tests",
      todo_content: "Set up Jest testing framework"
    }
  },
  {
    name: "Add Another Todo",
    tool: "ptt_add_todo",
    args: {
      project_name: "PTT Test Project", 
      task_title: "Write Unit Tests",
      todo_content: "Write tests for project creation"
    }
  },
  {
    name: "Complete Todo",
    tool: "ptt_complete_todo",
    args: {
      project_name: "PTT Test Project",
      task_title: "Write Unit Tests",
      todo_content: "Set up Jest testing framework"
    }
  },
  {
    name: "Get Task Details",
    tool: "ptt_get_task",
    args: {
      project_name: "PTT Test Project",
      task_title: "Write Unit Tests"
    }
  },
  {
    name: "PTT System Status",
    tool: "ptt_status",
    args: {}
  }
];

async function runMCPTool(tool, args) {
  return new Promise((resolve, reject) => {
    const mcpProcess = spawn('node', ['./dist/index.js'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PTT_LOCAL_DIR: TEST_DIR }
    });

    let stdout = '';
    let stderr = '';

    mcpProcess.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    mcpProcess.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    mcpProcess.on('close', (code) => {
      if (code === 0) {
        try {
          // Parse JSON-RPC response
          const lines = stdout.split('\n').filter(line => line.trim());
          const response = JSON.parse(lines[lines.length - 1]);
          resolve(response);
        } catch (error) {
          reject(new Error(`Failed to parse response: ${error.message}\nStdout: ${stdout}\nStderr: ${stderr}`));
        }
      } else {
        reject(new Error(`Process exited with code ${code}\nStderr: ${stderr}`));
      }
    });

    // Send JSON-RPC request
    const request = {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: tool,
        arguments: args
      }
    };

    mcpProcess.stdin.write(JSON.stringify(request) + '\n');
    mcpProcess.stdin.end();
  });
}

async function runTests() {
  console.log('🧪 Starting PTT MCP Server Tests\n');
  console.log(`📁 Test workspace: ${TEST_DIR}\n`);

  let passed = 0;
  let failed = 0;

  for (const test of tests) {
    process.stdout.write(`📋 ${test.name}... `);
    
    try {
      const response = await runMCPTool(test.tool, test.args);
      
      if (response.result && response.result.content && response.result.content[0]) {
        const message = response.result.content[0].text;
        if (message.includes('❌')) {
          console.log('❌ FAILED');
          console.log(`   Error: ${message.replace(/❌\s*/, '')}`);
          failed++;
        } else {
          console.log('✅ PASSED');
          passed++;
        }
      } else {
        console.log('❌ FAILED');
        console.log('   No response content');
        failed++;
      }
    } catch (error) {
      console.log('❌ FAILED');
      console.log(`   Error: ${error.message}`);
      failed++;
    }
    
    // Small delay between tests
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  console.log(`\n📊 Test Results:`);
  console.log(`✅ Passed: ${passed}`);
  console.log(`❌ Failed: ${failed}`);
  console.log(`📈 Success Rate: ${Math.round((passed / (passed + failed)) * 100)}%`);

  // Check if test files were created
  console.log(`\n📁 Generated Files:`);
  const expectedFiles = [
    `${TEST_DIR}/ptt-test-project/README.md`,
    `${TEST_DIR}/ptt-test-project/inbox.md`,
    `${TEST_DIR}/ptt-test-project/tasks.md`,
  ];

  for (const file of expectedFiles) {
    if (existsSync(file)) {
      console.log(`✅ ${file}`);
    } else {
      console.log(`❌ ${file} (missing)`);
    }
  }

  if (passed === tests.length) {
    console.log(`\n🎉 All tests passed! PTT system is working correctly.`);
    process.exit(0);
  } else {
    console.log(`\n⚠️ Some tests failed. Check the output above for details.`);
    process.exit(1);
  }
}

// Check if built
if (!existsSync('./dist/index.js')) {
  console.error('❌ Project not built. Run "npm run build" first.');
  process.exit(1);
}

runTests().catch((error) => {
  console.error('💥 Test runner failed:', error);
  process.exit(1);
});