export interface PipelineExecutionContext {
  signal: AbortSignal;
  onProgress?: (progress: number, message?: string) => void;
}

/**
 * Composable processing unit representing any standalone media transformation
 * (e.g., frame crop, AI background removal, format encode, filter, or ZIP export)
 * that can be combined across custom feature pipelines without tight coupling.
 */
export interface PipelineStep<TInput, TOutput, TContext = PipelineExecutionContext> {
  readonly id: string;
  readonly label: string;
  execute(input: TInput, ctx: TContext): Promise<TOutput>;
}

/**
 * Chains two standalone PipelineSteps cleanly into a single reusable composite step,
 * propagating cancellation checks and optional step telemetry.
 */
export function chainPipelineSteps<A, B, C, TContext extends PipelineExecutionContext = PipelineExecutionContext>(
  first: PipelineStep<A, B, TContext>,
  second: PipelineStep<B, C, TContext>,
  compositeId = `${first.id}->${second.id}`
): PipelineStep<A, C, TContext> {
  return {
    id: compositeId,
    label: `${first.label} + ${second.label}`,
    async execute(input: A, ctx: TContext): Promise<C> {
      if (ctx.signal.aborted) {
        throw new DOMException("Pipeline aborted", "AbortError");
      }
      const mid = await first.execute(input, ctx);
      if (ctx.signal.aborted) {
        throw new DOMException("Pipeline aborted", "AbortError");
      }
      return second.execute(mid, ctx);
    },
  };
}

/**
 * Executes an ordered dynamic list of homogeneous transform steps (such as
 * crop -> resize -> optional AI effect -> sharpen) over any shared payload.
 */
export async function runComposableStepSequence<T, TContext extends PipelineExecutionContext = PipelineExecutionContext>(
  initialValue: T,
  steps: ReadonlyArray<PipelineStep<T, T, TContext>>,
  ctx: TContext
): Promise<T> {
  let current = initialValue;
  for (const step of steps) {
    if (ctx.signal.aborted) {
      throw new DOMException("Pipeline aborted", "AbortError");
    }
    current = await step.execute(current, ctx);
  }
  return current;
}
