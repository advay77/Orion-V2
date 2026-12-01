# Orion Architecture

Orion is a multi-agent orchestration console: it plans user objectives, runs specialized LLM agents, streams execution over SSE, and materializes code/docs into a virtual filesystem for preview and export.

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Frontend Dashboard                        │
│              (Real-time Execution Monitoring)                │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│                    API Routes                                │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  POST /api/orion/execute - Run objective (SSE stream)│   │
│  │  GET  /api/orion/state   - Health check              │   │
│  │                                                      │   │
│  └──────────────────────────────────────────────────────┘   │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│                  Orchestrator                                │
│  • Coordinates all agents and systems                        │
│  • Executes plans sequentially with feedback                 │
│  • Manages execution lifecycle                               │
│  • Provides real-time execution updates                      │
└────────────────────┬────────────────────────────────────────┘
                     │
        ┌────────────┼────────────┐
        │            │            │
        ▼            ▼            ▼
   ┌────────┐  ┌────────┐  ┌──────────┐
   │Planning│  │Execution         │
   │Engine  │  │Tracking          │
   └────────┘  └──────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────┐
│                  Planning Engine                             │
│  • Receives objectives from users                            │
│  • Dispatches to Planner Agent                              │
│  • Manages plan generation                                   │
│  • Tracks execution state and progress                       │
│  • Computes summaries and metrics                            │
└─────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────┐
│                   Planner Agent                              │
│          Model: DeepSeek V4 Pro                             │
│  • Analyzes objective                                        │
│  • Breaks down into executable tasks                         │
│  • Prioritizes by dependency and importance                  │
│  • Assigns tasks to appropriate agents                       │
│  • Returns structured plan with reasoning                    │
└─────────────────────────────────────────────────────────────┘
        │
        └─────────────────┬────────────────────┬────────────┐
                          │                    │            │
                          ▼                    ▼            ▼
        ┌─────────────────────────┐  ┌──────────────────┐  ┌──────────────────┐
        │  Engineering Agent      │  │  Research Agent  │  │ Marketing Agent  │
        │  Model: Qwen Coder 235B │  │  Model: GLM-5.2  │  │ Model: DeepSeek  │
        │                         │  │                  │  │ V4 Pro           │
        │ • Architecture design   │  │ • Market research│  │ • Brand strategy │
        │ • Code strategy         │  │ • Trend analysis │  │ • Campaign plan  │
        │ • Implementation plans  │  │ • Competitive    │  │ • Messaging      │
        │ • Performance optim.    │  │   analysis       │  │ • Growth tactics │
        │ • Technical guidance    │  │ • Data insights  │  │ • ROI planning   │
        └─────────────────────────┘  └──────────────────┘  └──────────────────┘
        │                                 │                      │
        └─────────────────┬───────────────┴──────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────────────────────┐
        │         Shared Memory System                    │
        │  • Global context accessible to all agents     │
        │  • Tracks task results and reasoning            │
        │  • Maintains execution history                  │
        │  • Enables cross-agent knowledge sharing        │
        └─────────────────────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────────────────────┐
        │         OpenRouter Client                       │
        │  • Unified API to multiple open-source models  │
        │  • Handles streaming and non-streaming         │
        │  • Manages authentication and headers           │
        │  • Rate limiting and error handling             │
        └─────────────────────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────────────────────┐
        │         OpenRouter API Service                  │
        │  • DeepSeek V4 Pro                             │
        │  • Qwen 3 Coder (235B)                         │
        │  • GLM-5.2                                      │
        │  • Additional open-source models                │
        └─────────────────────────────────────────────────┘
```

## Component Details

### 1. Orchestrator (`lib/orion/orchestrator.ts`)
The central coordinator of the Orion system.

**Responsibilities:**
- Receives objectives from users
- Delegates to planning engine
- Executes generated plans
- Manages agent lifecycle
- Provides real-time execution updates

**Key Methods:**
```typescript
async executePlan(objective: string): Promise<Plan>
getCurrentPlan(): Plan | null
getExecutionState(): ExecutionState
getPlanSummary(): PlanSummary
onExecutionUpdate(callback: Function): void
```

### 2. Planning Engine (`lib/orion/planning-engine.ts`)
Manages plan generation and execution tracking.

**Responsibilities:**
- Communicates with Planner Agent
- Parses and structures plan responses
- Tracks execution state
- Manages agent running status
- Computes metrics and summaries

**State Management:**
- `currentPlan`: Active plan being executed
- `executionState`: Running tasks, agents, metrics
- `sharedMemory`: Cross-agent context

### 3. Base Agent (`lib/orion/base-agent.ts`)
Abstract foundation for all specialized agents.

**Key Features:**
- System prompt engineering
- Task context building
- Response parsing and validation
- Memory integration
- Error handling and recovery

**Lifecycle:**
```
Context Setup → Generate Prompt → Call Model → Parse Response 
    → Store Results → Update Memory → Return Response
```

### 4. Specialized Agents

#### Planner Agent (`lib/orion/agents/planner.ts`)
**Model**: DeepSeek V4 Pro
- Analyzes objectives for required tasks
- Prioritizes by dependency and importance
- Assigns to appropriate specialized agents
- Generates reasoning for plan structure

#### Engineering Agent (`lib/orion/agents/engineering.ts`)
**Model**: Qwen 3 Coder (235B)
- System architecture and design expertise
- Code generation and implementation strategy
- Technical problem solving
- Performance optimization

#### Research Agent (`lib/orion/agents/research.ts`)
**Model**: GLM-5.2
- Market and competitive analysis
- Technology research and trends
- Data-driven insights
- Evidence-based recommendations

#### Marketing Agent (`lib/orion/agents/marketing.ts`)
**Model**: DeepSeek V4 Pro
- Brand strategy and positioning
- Campaign planning and tactics
- Customer segmentation
- Growth optimization

### 5. Shared Memory System (`lib/orion/shared-memory.ts`)
Global context accessible to all agents during execution.

**Features:**
- Key-value storage with timestamps
- Task result persistence
- Reasoning and analysis tracking
- Cross-agent information sharing
- Execution history

**Example Memory Contents:**
```json
{
  "task_1_result": "Task output",
  "task_1_reasoning": "How task was solved",
  "engineering_agent_active": true,
  "plan_objective": "Original objective",
  "market_research_findings": "R&D results"
}
```

### 6. OpenRouter Client (`lib/orion/openrouter-client.ts`)
Unified interface to OpenRouter API for all models.

**Methods:**
```typescript
async chat(model, messages, systemPrompt): Promise<string>
async stream(model, messages, systemPrompt): Promise<AsyncIterable>
```

**Supported Models (defaults — see `model-config.ts` / `model-router.ts`):**
- DeepSeek Chat V3.1 free (`deepseek/deepseek-chat-v3.1:free`)
- DeepSeek R1 free (`deepseek/deepseek-r1:free`)
- Qwen3 Coder free (`qwen/qwen3-coder:free`)
- Qwen3 Plus free (`qwen/qwen3.6-plus:free`)
- MiniMax M2.5 free (`minimax/minimax-m2.5:free`)
- OpenRouter Auto (`openrouter/auto`)

### 7. Model Configuration (`lib/orion/model-config.ts`)
Centralized default model assignment for each agent.

**Default Configuration:**
```typescript
AGENT_MODELS = {
  planner: 'deepseek/deepseek-chat-v3.1:free',
  engineering: 'qwen/qwen3-coder:free',
  research: 'deepseek/deepseek-r1:free',
  marketing: 'qwen/qwen3.6-plus:free',
}
```

**Override via Environment:**
```env
PLANNER_MODEL=deepseek/deepseek-r1:free
ENGINEERING_MODEL=qwen/qwen3-coder:free
```

## Execution Flow

### Step 1: Objective Input
```
User Input: "Build a mobile app for tracking fitness goals"
    ↓
Dashboard → API Endpoint → Orchestrator.executePlan()
```

### Step 2: Plan Generation
```
Orchestrator → Planning Engine
    ↓
Planning Engine → Planner Agent (DeepSeek V4 Pro)
    ↓
Planner analyzes objective and generates tasks:
  - Task 1: Define app architecture (→ Engineering)
  - Task 2: Research market trends (→ Research)
  - Task 3: Create marketing strategy (→ Marketing)
```

### Step 3: Task Execution
```
Orchestrator iterates through tasks:

For each task:
  1. Mark agent as running
  2. Build task context with shared memory
  3. Call appropriate agent with task context
  4. Receive and parse response
  5. Store results in shared memory
  6. Mark task complete/failed
  7. Send execution update to dashboard
  8. Brief delay before next task
```

### Step 4: Result Aggregation
```
Planning Engine computes summary:
  - Total tasks: 3
  - Completed: 3
  - Failed: 0
  - Total duration: X seconds
  
Results are delivered in the final `result` SSE event of
POST /api/orion/execute. Nothing is stored server-side between requests.
```

## Data Flow

### Request Flow
```
Browser → POST /api/orion/execute (SSE)
   ↓
Orchestrator.executePlan(objective)
   ↓
Planning Engine → Planner Agent
   ↓
Parse plan → Store in memory
   ↓
For each task → Agent execution
   ↓
Artifact engine → `result` event
   ↓
Browser receives → Dashboard updates
```

### Real-time Updates
```
Orchestrator.executePlan() calls:
  notifyUpdate(status, data)
    ↓
Route writes each update as an SSE event
    ↓
Dashboard renders real-time updates

If the browser disconnects (or presses Stop), request.signal aborts
and the orchestrator stops issuing further LLM calls.
```

## Memory Management

### Task-Level Memory
Each task stores in shared memory:
```json
{
  "task_<id>_result": "Task output",
  "task_<id>_reasoning": "Solution approach",
  "task_<id>_status": "completed|failed"
}
```

### Plan-Level Memory
```json
{
  "plan_<id>": { /* Full plan object */ },
  "last_plan": { /* Most recent plan */ }
}
```

### Agent-Specific Memory
```json
{
  "<agent>_agent_active": true|false,
  "<agent>_task_result": { /* Result */ }
}
```

## Error Handling

### Task Execution Errors
```
Try: Execute task with agent
  ↓
Catch: Error occurs
  ↓
Action: Mark task as failed
  ↓
Store: Error message in memory
  ↓
Continue: Next task
```

### Model Errors
```
OpenRouter API Error
  ↓
Retry: Built into OpenAI client
  ↓
Fallback: Return error response
  ↓
Agent: Gracefully handle failure
```

## Performance Considerations

### Sequential Execution
- Tasks execute one at a time
- Allows shared memory to accumulate context
- Prevents agent conflicts
- Enables knowledge sharing between agents

### Model Selection Impact
```
Fast Execution:     MiniMax M3, Kimi K2.7
Balanced:          DeepSeek V4, Qwen Coder, GLM-5.2
High Quality:      DeepSeek R1 (slower)
```

### Optimization Strategies
1. Use faster models for simple tasks
2. Use specialized models for critical tasks
3. Batch related tasks together
4. Reuse shared memory from previous tasks

## Extension Points

### Adding New Agents
1. Extend `BaseAgent`
2. Implement `getSystemPrompt()`
3. Register in Orchestrator
4. Add model configuration

### Adding New Models
1. Update `lib/orion/model-config.ts`
2. Add to `MODEL_CONFIG` object
3. Assign to agent in `AGENT_MODELS`
4. Document in MODELS_GUIDE.md

### Custom Task Types
1. Extend `Task` interface in types
2. Update Planner to assign new type
3. Create agent method for type
4. Update dashboard UI if needed

## Security Architecture

### API Key Management
- `OPENROUTER_API_KEY` stored in environment
- Never exposed to client
- Only accessible server-side

### Data Isolation
- Shared memory isolated per execution
- No cross-plan memory leakage
- Client state separate from server state

### Rate Limiting
- OpenRouter handles API rate limits
- Automatic backoff and retry
- Error messages returned to user

## Monitoring and Debugging

### Console Logs
```typescript
console.log(`[orion] ${agentType} agent executing task: ${taskId}`);
```

### Health Check
```bash
curl http://localhost:3000/api/orion/state
```

### Dashboard Monitoring
- Real-time task progress
- Agent status indicators
- Shared memory inspector
- Execution history

## Conclusion

Orion's architecture provides a clean separation of concerns with specialized agents working through a coordinated orchestration system. The use of open-source models ensures transparency, cost-effectiveness, and full control over the AI infrastructure. The system is designed to be extensible, allowing for custom agents and models as needed.
