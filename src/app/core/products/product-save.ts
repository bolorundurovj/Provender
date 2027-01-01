import { uploadPicture } from '../../api/grocy/pictures';
import type { ProductPicture } from '../../platform/product-picture';
import { type ApiResult } from '../../api/core/api-error';
import { type ApiRequester } from '../../api/core/api-client';
import { bookingCommand } from '../../api/grocy/bookings';
import { type ProductInput, productBarcodes, products } from '../../api/grocy/master-data';
import { createObject, listObjects, updateObject } from '../../api/grocy/objects';
import { getStockLog } from '../../api/grocy/stock';
import { type DueType, NEVER_DUE_DATE } from '../../api/grocy/stock.models';
import { addDays } from '../../api/grocy/stock-status';
import { type BookingState } from '../transactions/booking-coordinator';
import { type TransactionCoordinator } from '../transactions/transaction-coordinator';
import { Workflow, type WorkflowStep } from '../transactions/workflow';

export interface ProductFormValues {
  readonly picture?: ProductPicture | null;
  readonly name: string;
  readonly groupId: number | null;
  readonly locationId: number;
  readonly unitId: number;
  readonly purchaseUnitId: number | null;
  readonly barcodes: readonly string[];
  readonly minStockAmount: number;
  readonly defaultDueDays: number;
  readonly dueType: DueType;
  readonly dueDaysAfterOpen: number;
  readonly dueDaysAfterFreezing: number;
  readonly quickConsumeAmount: number;
  readonly storeId: number | null;
  readonly parentProductId: number | null;
  readonly purchaseAmount: number | null;
  // A due date picked for the first purchase; null follows the default due days.
  readonly purchaseDueDate?: string | null;
  // Price per stock unit of the first purchase.
  readonly purchasePrice?: number | null;
}

interface SaveContext {
  readonly productId: number | null;
}

function input(values: ProductFormValues): ProductInput {
  return {
    name: values.name.trim(),
    locationId: values.locationId,
    quantityUnitStockId: values.unitId,
    minStockAmount: values.minStockAmount,
    dueType: values.dueType,
    defaultDueDays: values.defaultDueDays,
    defaultDueDaysAfterOpen: values.dueDaysAfterOpen,
    defaultDueDaysAfterFreezing: values.dueDaysAfterFreezing,
    quickConsumeAmount: values.quickConsumeAmount,
    ...(values.groupId === null ? {} : { productGroupId: values.groupId }),
    ...(values.purchaseUnitId === null ? {} : { quantityUnitPurchaseId: values.purchaseUnitId }),
    ...(values.storeId === null ? {} : { storeId: values.storeId }),
    ...(values.parentProductId === null ? {} : { parentProductId: values.parentProductId }),
  };
}

function missingId(): ApiResult<never> {
  return {
    ok: false,
    error: {
      kind: 'Validation',
      message: 'The product was not created yet.',
      service: 'grocy',
      method: 'POST',
      path: 'objects/products',
    },
  };
}

// A barcode that belongs to another product and is moved to this one (States S4).
export interface BarcodeMove {
  readonly barcode: string;
  readonly barcodeId: number;
}

export interface SavePlan {
  readonly uploadedPicture?: string | null;
  readonly editId: number | null;
  readonly moves?: readonly BarcodeMove[];
  readonly barcodeNotes?: Readonly<Record<string, string>>;
  // Barcodes Grocy already has for this product; only the others are added.
  readonly knownBarcodes: readonly string[];
  readonly purchaseLabel: string | null;
}

// Saving a product is several Grocy calls (R-PF-2): create or update the product, add each new
// barcode, then the optional first purchase. Steps that succeeded are never sent again, so a
// retry after a failed purchase cannot create the product twice.
export class ProductSave {
  readonly workflow: Workflow<SaveContext>;
  private readonly newBarcodes: readonly string[];
  private savedPurchase: (BookingState & { status: 'saved' }) | null = null;

  constructor(
    private readonly api: ApiRequester,
    private readonly coordinator: TransactionCoordinator,
    private readonly values: ProductFormValues,
    private readonly plan: SavePlan,
    private readonly today: string,
  ) {
    const editId = plan.editId;
    const known = new Set(plan.knownBarcodes);
    this.newBarcodes = values.barcodes.filter((barcode) => !known.has(barcode));
    const steps: WorkflowStep<SaveContext>[] = [
      editId === null
        ? {
            name: 'Create product',
            detail: 'POST /api/objects/products',
            run: async () => {
              const result = await this.api.request(createObject(products, input(values)));
              return result.ok ? { ok: true, value: { productId: result.value } } : result;
            },
            reconcile: () => this.findByName(),
          }
        : {
            name: 'Save changes',
            detail: `PUT /api/objects/products/${String(editId)}`,
            run: async () => {
              const result = await this.api.request(updateObject(products, editId, input(values)));
              return result.ok ? { ok: true, value: {} } : result;
            },
          },
      ...this.newBarcodes.map((barcode): WorkflowStep<SaveContext> => {
        const move = plan.moves?.find((entry) => entry.barcode === barcode);
        return move ? this.moveStep(move) : this.addStep(barcode);
      }),
    ];
    const picture = values.picture;
    if (picture) {
      if (plan.uploadedPicture !== picture.filename)
        steps.push({
          name: 'Upload picture',
          detail: 'PUT /api/files/productpictures/{filename}',
          run: async () => {
            const result = await this.api.request(uploadPicture(picture));
            return result.ok ? { ok: true, value: {} } : result;
          },
        });
      steps.push({
        name: 'Save picture',
        detail: 'PUT /api/objects/products/{id}',
        run: async (context) => {
          if (context.productId === null) return missingId();
          const result = await this.api.request(
            updateObject(products, context.productId, { pictureFileName: picture.filename }),
          );
          return result.ok ? { ok: true, value: {} } : result;
        },
      });
    }
    if (plan.purchaseLabel !== null && values.purchaseAmount !== null) {
      steps.push({
        name: plan.purchaseLabel,
        detail: 'POST /api/stock/products/{id}/add',
        run: (context) => this.book(context),
        reconcile: (context) => this.purchased(context),
      });
    }
    this.workflow = new Workflow<SaveContext>(steps, { productId: editId });
  }

  // The confirmed purchase, for the Undo on the saved message.
  get purchase(): (BookingState & { status: 'saved' }) | null {
    return this.savedPurchase;
  }

  get purchaseStep(): string | null {
    return this.plan.purchaseLabel !== null && this.values.purchaseAmount !== null
      ? this.plan.purchaseLabel
      : null;
  }

  // Barcodes in Grocy after this attempt, so a later save does not send them again.
  get uploadedPicture(): string | null {
    return this.workflow.steps().some((s) => s.name === 'Upload picture' && s.status === 'done')
      ? (this.values.picture?.filename ?? null)
      : (this.plan.uploadedPicture ?? null);
  }

  get knownBarcodes(): readonly string[] {
    const done = new Set(
      this.workflow
        .steps()
        .filter((step) => step.status === 'done')
        .map((step) => step.name),
    );
    return [
      ...this.plan.knownBarcodes,
      ...this.newBarcodes.filter(
        (barcode) => done.has(`Add barcode ${barcode}`) || done.has(`Move barcode ${barcode}`),
      ),
    ];
  }

  get productId(): number | null {
    return this.workflow.result.productId;
  }

  private addStep(barcode: string): WorkflowStep<SaveContext> {
    const note = this.plan.barcodeNotes?.[barcode];
    return {
      name: `Add barcode ${barcode}`,
      detail: 'POST /api/objects/product_barcodes',
      run: async (context) => {
        if (context.productId === null) return missingId();
        const result = await this.api.request(
          createObject(productBarcodes, {
            productId: context.productId,
            barcode,
            ...(note ? { note } : {}),
          }),
        );
        return result.ok ? { ok: true, value: {} } : result;
      },
      reconcile: (context) => this.barcodeSaved(context, barcode),
    };
  }

  // Updates the existing barcode record, so Grocy never holds the barcode twice.
  private moveStep(move: BarcodeMove): WorkflowStep<SaveContext> {
    return {
      name: `Move barcode ${move.barcode}`,
      detail: `PUT /api/objects/product_barcodes/${String(move.barcodeId)}`,
      run: async (context) => {
        if (context.productId === null) return missingId();
        const result = await this.api.request(
          updateObject(productBarcodes, move.barcodeId, { productId: context.productId }),
        );
        return result.ok ? { ok: true, value: {} } : result;
      },
    };
  }

  private async book(context: SaveContext): Promise<ApiResult<Partial<SaveContext>>> {
    const amount = this.values.purchaseAmount;
    if (context.productId === null || amount === null) return missingId();
    const due =
      this.values.defaultDueDays < 0
        ? NEVER_DUE_DATE
        : (this.values.purchaseDueDate ?? addDays(this.today, this.values.defaultDueDays));
    const outcome = await this.coordinator.book({
      command: bookingCommand('purchase', context.productId, {
        amount,
        dueDate: due,
        locationId: this.values.locationId,
        ...(typeof this.values.purchasePrice === 'number'
          ? { price: this.values.purchasePrice }
          : {}),
        ...(this.values.storeId === null ? {} : { shoppingLocationId: this.values.storeId }),
      }),
      label: `Purchase ${String(amount)}`,
    });
    if (outcome.status === 'saved') {
      this.savedPurchase = outcome;
      return { ok: true, value: {} };
    }
    const request = {
      service: 'grocy' as const,
      method: 'POST' as const,
      path: `stock/products/${String(context.productId)}/add`,
    };
    if (outcome.status === 'uncertain') {
      return { ok: false, error: { kind: 'Network', ...request } };
    }
    const message =
      outcome.status === 'failed'
        ? (('message' in outcome.error ? outcome.error.message : null) ?? outcome.error.kind)
        : 'the purchase was not saved';
    return { ok: false, error: { kind: 'Validation', message, ...request } };
  }

  // A new product has no stock log of its own, so any purchase row there is this save's.
  private async purchased(context: SaveContext): Promise<Partial<SaveContext> | null> {
    if (context.productId === null) return null;
    const log = await this.api.request(getStockLog({ productId: context.productId, limit: 5 }));
    return log.ok && log.value.some((row) => row.type === 'purchase' && !row.undone) ? {} : null;
  }

  private async findByName(): Promise<Partial<SaveContext> | null> {
    const result = await this.api.request(
      listObjects(products, { where: { name: this.values.name.trim() } }),
    );
    const found = result.ok ? result.value[0] : undefined;
    return found ? { productId: found.id } : null;
  }

  private async barcodeSaved(
    context: SaveContext,
    barcode: string,
  ): Promise<Partial<SaveContext> | null> {
    const result = await this.api.request(listObjects(productBarcodes, { where: { barcode } }));
    return result.ok && result.value.some((row) => row.productId === context.productId) ? {} : null;
  }
}
