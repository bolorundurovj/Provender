import { type ApiError, type ApiResult } from '../../api/core/api-error';
import { Workflow, type WorkflowStep } from './workflow';

interface Context {
  readonly name: string;
  readonly productId?: number;
  readonly barcodeId?: number;
  readonly purchased?: boolean;
}

const context = { service: 'grocy', method: 'POST', path: 'x' } as const;
const ok = <T>(value: T): Promise<ApiResult<T>> => Promise.resolve({ ok: true, value });
const fail = (error: ApiError): Promise<ApiResult<never>> => Promise.resolve({ ok: false, error });

function steps(
  purchase: WorkflowStep<Context>['run'],
  reconcile?: WorkflowStep<Context>['reconcile'],
) {
  const createProduct = vi.fn(() => ok({ productId: 42 }));
  const addBarcode = vi.fn((c: Context) => ok({ barcodeId: (c.productId ?? 0) + 1 }));
  const definition: WorkflowStep<Context>[] = [
    { name: 'Create product', detail: 'POST /api/objects/products', run: createProduct },
    { name: 'Add barcode', run: addBarcode },
    { name: 'Purchase', run: purchase, ...(reconcile ? { reconcile } : {}) },
  ];
  return { definition, createProduct, addBarcode };
}

describe('Workflow', () => {
  it('runs each step in order, passing the context forward', async () => {
    const purchase = vi.fn((c: Context) => ok({ purchased: c.barcodeId === 43 }));
    const { definition } = steps(purchase);
    const workflow = new Workflow(definition, { name: 'Oat drink' });
    expect(workflow.steps().map((step) => step.status)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(workflow.steps().map((step) => step.detail)).toEqual([
      'POST /api/objects/products',
      null,
      null,
    ]);
    expect(await workflow.run()).toEqual({
      status: 'done',
      context: { name: 'Oat drink', productId: 42, barcodeId: 43, purchased: true },
    });
    expect(workflow.done()).toBe(true);
    expect(workflow.failedStep()).toBeNull();
  });

  it('stops at a failed step and resumes there without repeating done steps', async () => {
    const purchase = vi
      .fn<WorkflowStep<Context>['run']>()
      .mockImplementationOnce(() =>
        fail({ kind: 'Validation', message: "Amount can't be <= 0", ...context }),
      )
      .mockImplementationOnce(() => ok({ purchased: true }));
    const { definition, createProduct, addBarcode } = steps(purchase);
    const workflow = new Workflow(definition, { name: 'Oat drink' });
    expect(await workflow.run()).toMatchObject({ status: 'failed', step: 'Purchase' });
    expect(workflow.failedStep()).toEqual({
      name: 'Purchase',
      detail: null,
      status: 'failed',
      error: "Amount can't be <= 0",
    });
    expect(workflow.steps().map((step) => step.status)).toEqual(['done', 'done', 'failed']);
    expect((await workflow.run()).status).toBe('done');
    expect(createProduct).toHaveBeenCalledOnce();
    expect(addBarcode).toHaveBeenCalledOnce();
    expect(purchase).toHaveBeenCalledTimes(2);
    expect(workflow.result.purchased).toBe(true);
  });

  it('refuses to run while already running', async () => {
    let release: (value: ApiResult<Partial<Context>>) => void = () => undefined;
    const purchase = vi.fn(
      () =>
        new Promise<ApiResult<Partial<Context>>>((resolve) => {
          release = resolve;
        }),
    );
    const workflow = new Workflow(steps(purchase).definition, { name: 'x' });
    const first = workflow.run();
    await vi.waitFor(() => {
      expect(purchase).toHaveBeenCalled();
    });
    expect(workflow.running()).toBe(true);
    expect(await workflow.run()).toEqual({ status: 'busy' });
    release({ ok: true, value: {} });
    expect((await first).status).toBe('done');
    expect(workflow.running()).toBe(false);
  });

  it('does not repeat a step that took effect despite an ambiguous failure', async () => {
    const purchase = vi
      .fn<WorkflowStep<Context>['run']>()
      .mockImplementation(() => fail({ kind: 'Timeout', ...context }));
    const reconcile = vi.fn(() => Promise.resolve({ purchased: true }));
    const workflow = new Workflow(steps(purchase, reconcile).definition, { name: 'x' });
    expect(await workflow.run()).toMatchObject({ status: 'failed' });
    expect(workflow.failedStep()?.error).toBe('Timeout');
    expect((await workflow.run()).status).toBe('done');
    expect(reconcile).toHaveBeenCalledOnce();
    expect(purchase).toHaveBeenCalledOnce();
  });

  it('runs the step again when reconciling finds it did not take effect', async () => {
    const purchase = vi
      .fn<WorkflowStep<Context>['run']>()
      .mockImplementationOnce(() => fail({ kind: 'Network', ...context }))
      .mockImplementationOnce(() => fail({ kind: 'Validation', message: 'No', ...context }))
      .mockImplementationOnce(() => ok({ purchased: true }));
    const reconcile = vi.fn(() => Promise.resolve(null));
    const workflow = new Workflow(steps(purchase, reconcile).definition, { name: 'x' });
    await workflow.run();
    await workflow.run();
    expect(reconcile).toHaveBeenCalledOnce();
    expect((await workflow.run()).status).toBe('done');
    expect(reconcile).toHaveBeenCalledOnce();
    expect(purchase).toHaveBeenCalledTimes(3);
  });

  it('runs again directly after an ambiguous failure of a step without reconcile', async () => {
    const purchase = vi
      .fn<WorkflowStep<Context>['run']>()
      .mockImplementationOnce(() => fail({ kind: 'Cancelled', ...context }))
      .mockImplementationOnce(() => ok({ purchased: true }));
    const workflow = new Workflow(steps(purchase).definition, { name: 'x' });
    await workflow.run();
    expect((await workflow.run()).status).toBe('done');
  });
});
