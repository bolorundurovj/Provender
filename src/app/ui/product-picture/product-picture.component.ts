import { ChangeDetectionStrategy, Component, inject, input, resource } from '@angular/core';
import { type PictureKind, ProductPictures } from '../../core/products/product-pictures';

@Component({
  selector: 'pv-product-picture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (image.value(); as src) {
      <img alt="" [src]="src" (error)="image.set(null)" />
    } @else {
      <ng-content />
    }`,
  styleUrl: './product-picture.component.scss',
  host: { '[class.cover]': "kind() === 'recipe'" },
})
export class ProductPictureComponent {
  readonly filename = input.required<string | null>();
  readonly kind = input<PictureKind>('product');
  private readonly pictures = inject(ProductPictures);
  protected readonly image = resource({
    params: () => {
      const filename = this.filename();
      return filename ? { filename, kind: this.kind() } : undefined;
    },
    loader: ({ params }) => this.pictures.load(params.filename, params.kind).catch(() => null),
  });
}
