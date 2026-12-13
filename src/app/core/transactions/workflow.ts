import { computed, signal } from '@angular/core';
import { type ApiResult } from '../../api/core/api-error';

export type StepStatus = 'waiting' | 'running' | 'done' | 'failed';

export interface WorkflowStep<C> {
  readonly name: string;
  readonly detail?: string;
  readonly run: (context: C) => Promise<ApiResult<Partial<C>>>;
  // Called before re-running a step whose last attempt had an ambiguous outcome; returns the
  // context update when the step had in fact taken effect, or null when it must run again.
  readonly reconcile?: (context: C) => Promise<Partial<C> | null>;
}

export interface StepState {
  readonly name: string;
  readonly detail: string | null;
  readonly status: StepStatus;
  readonly error: string | null;
}

export type WorkflowOutcome<C> =
  | { readonly status: 'done'; readonly context: C }
  | { readonly status: 'failed'; readonly step: string; readonly context: C }
  | { readonly status: 'busy' };

const AMBIGUOUS = new Set(['Network', 'Timeout', 'Cancelled']);

export class Workflow<C extends object> {
  private readonly stepState: ReturnType<typeof signal<readonly StepState[]>>;
  private readonly runningState = signal(false);
  private readonly ambiguous = new Set<number>();
  private context: C;

  readonly running = this.runningState.asReadonly();
  readonly steps: () => readonly StepState[];
  readonly failedStep = computed(
    () => this.steps().find((step) => step.status === 'failed') ?? null,
  );
  readonly done = computed(() => this.steps().every((step) => step.status === 'done'));

  constructor(
    private readonly definition: readonly WorkflowStep<C>[],
    initial: C,
  ) {
    this.context = initial;
    this.stepState = signal(
      definition.map((step) => ({
        name: step.name,
        detail: step.detail ?? null,
        status: 'waiting',
        error: null,
      })),
    );
    this.steps = this.stepState.asReadonly();
  }

  get result(): C {
    return this.context;
  }

  async run(): Promise<WorkflowOutcome<C>> {
    if (this.runningState()) {
      return { status: 'busy' };
    }
    this.runningState.set(true);
    try {
      for (const [index, step] of this.definition.entries()) {
        if (this.stepState()[index]?.status === 'done') {
          continue;
        }
        this.mark(index, 'running', null);
        if (this.ambiguous.has(index) && step.reconcile) {
          const applied = await step.reconcile(this.context);
          if (applied) {
            this.ambiguous.delete(index);
            this.context = { ...this.context, ...applied };
            this.mark(index, 'done', null);
            continue;
          }
        }
        const result = await step.run(this.context);
        if (!result.ok) {
          if (AMBIGUOUS.has(result.error.kind)) {
            this.ambiguous.add(index);
          } else {
            this.ambiguous.delete(index);
          }
          const message = 'message' in result.error ? result.error.message : result.error.kind;
          this.mark(index, 'failed', message);
          return { status: 'failed', step: step.name, context: this.context };
        }
        this.ambiguous.delete(index);
        this.context = { ...this.context, ...result.value };
        this.mark(index, 'done', null);
      }
      return { status: 'done', context: this.context };
    } finally {
      this.runningState.set(false);
    }
  }

  private mark(index: number, status: StepStatus, error: string | null): void {
    this.stepState.update((steps) =>
      steps.map((step, position) => (position === index ? { ...step, status, error } : step)),
    );
  }
}
