export interface CreateInput {
  readonly name: string;
  readonly plural?: string;
  readonly freezer?: boolean;
}

export type CreateResult =
  | { readonly ok: true; readonly id: number; readonly name: string }
  | { readonly ok: false; readonly message: string };

// What the create dialog needs to create one kind of related item; core supplies the Grocy side.
export interface CreateAdapter {
  readonly noun: string;
  readonly title: string;
  readonly description: string;
  readonly placeholder: string;
  readonly plural: boolean;
  readonly freezer: boolean;
  create(input: CreateInput): Promise<CreateResult>;
}

export interface SelectorOption {
  readonly id: number;
  readonly label: string;
  readonly meta?: string;
}

export interface CreatedItem {
  readonly id: number;
  readonly name: string;
}
