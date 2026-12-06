/**
 * Canonical 8-Stage Default Engineering Task Lifecycle for Nesteir:
 *   1. new_work_assigned          — New work assigned
 *   2. triage                     — Triage & root-cause isolation
 *   3. spec_writing               — Spec Writing & acceptance criteria
 *   4. implementation             — Implementation & telemetry instrumentation
 *   5. verification_computer_use  — Verification (Computer Use / live browser E2E)
 *   6. code_review                — Code review & automated quality gates
 *   7. ship                       — Ship (commit, CI/CD & deployment)
 *   8. monitor_usage              — Monitor Usage of shipped build
 */

export type TaskLifecycleStageId =
  | 'new_work_assigned'
  | 'triage'
  | 'spec_writing'
  | 'implementation'
  | 'verification_computer_use'
  | 'code_review'
  | 'ship'
  | 'monitor_usage';

export interface TaskLifecycleStageSpec {
  order: number;
  id: TaskLifecycleStageId;
  label: string;
  shortLabel: string;
  gateRequirement: string;
  defaultStatus: 'active' | 'enforced';
}

export const DEFAULT_TASK_LIFECYCLE_STAGES: readonly TaskLifecycleStageSpec[] = [
  {
    order: 1,
    id: 'new_work_assigned',
    label: 'New work assigned',
    shortLabel: 'Assigned',
    gateRequirement: 'Capture user request, visual evidence, affected surfaces, and success metrics.',
    defaultStatus: 'enforced',
  },
  {
    order: 2,
    id: 'triage',
    label: 'Triage',
    shortLabel: 'Triage',
    gateRequirement: 'Reproduce deterministically, isolate file/line root causes, and rank P0/P1/P2.',
    defaultStatus: 'enforced',
  },
  {
    order: 3,
    id: 'spec_writing',
    label: 'Spec Writing',
    shortLabel: 'Spec',
    gateRequirement: 'Define architecture, edge cases, acceptance criteria, and telemetry signals.',
    defaultStatus: 'enforced',
  },
  {
    order: 4,
    id: 'implementation',
    label: 'Implementation',
    shortLabel: 'Implement',
    gateRequirement: 'Ship type-safe code, regression tests, and usage-monitor instrumentation.',
    defaultStatus: 'enforced',
  },
  {
    order: 5,
    id: 'verification_computer_use',
    label: 'Verification (Computer Use)',
    shortLabel: 'Computer Use',
    gateRequirement: 'Visually verify real multi-turn flows and UI state in a live browser.',
    defaultStatus: 'enforced',
  },
  {
    order: 6,
    id: 'code_review',
    label: 'Code review',
    shortLabel: 'Code Review',
    gateRequirement: 'Pass full diff audit, Next.js build, 15-agent E2E tests, and Python safety suites.',
    defaultStatus: 'enforced',
  },
  {
    order: 7,
    id: 'ship',
    label: 'Ship',
    shortLabel: 'Ship',
    gateRequirement: 'Land atomic commits, trigger CI/CD, and publish verified build.',
    defaultStatus: 'enforced',
  },
  {
    order: 8,
    id: 'monitor_usage',
    label: 'Monitor Usage of my building',
    shortLabel: 'Monitor Usage',
    gateRequirement: 'Track live query volume, latency, verification rate, and user feedback on /dashboard.',
    defaultStatus: 'active',
  },
] as const;

export const DEFAULT_TASK_PIPELINE_SUMMARY =
  'New work assigned -> Triage -> Spec Writing -> Implementation -> Verification(Computer Use) -> Code review -> Ship -> Monitor Usage of my building';

export interface LifecycleTaskRun {
  taskId: string;
  title: string;
  currentStage: TaskLifecycleStageId;
  completedStages: TaskLifecycleStageId[];
  startedAt: string;
  updatedAt: string;
}

export function createDefaultTaskRun(taskId: string, title: string): LifecycleTaskRun {
  const now = new Date().toISOString();
  return {
    taskId,
    title: title.trim() || 'Untitled Product Task',
    currentStage: 'new_work_assigned',
    completedStages: [],
    startedAt: now,
    updatedAt: now,
  };
}

export function advanceTaskStage(run: LifecycleTaskRun): LifecycleTaskRun {
  const idx = DEFAULT_TASK_LIFECYCLE_STAGES.findIndex((s) => s.id === run.currentStage);
  const completed = run.completedStages.includes(run.currentStage)
    ? [...run.completedStages]
    : [...run.completedStages, run.currentStage];
  const nextStage =
    idx >= 0 && idx < DEFAULT_TASK_LIFECYCLE_STAGES.length - 1
      ? DEFAULT_TASK_LIFECYCLE_STAGES[idx + 1].id
      : run.currentStage;
  return {
    ...run,
    currentStage: nextStage,
    completedStages: completed,
    updatedAt: new Date().toISOString(),
  };
}
