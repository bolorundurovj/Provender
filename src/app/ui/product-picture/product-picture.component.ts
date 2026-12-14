import { ChangeDetectionStrategy, Component, inject, input, resource } from '@angular/core';
import { ProductPictures } from '../../core/products/product-pictures';

@Component({
  selector: 'pv-product-picture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (image.value(); as src) {
      <img alt="" [src]="src" (error)="image.set(null)" />
    } @else {
      <ng-content />
    }`,
  styleUrl: './product-picture.component.scss',
})
export class ProductPictureComponent {
  readonly filename = input.required<string | null>();
  private readonly pictures = inject(ProductPictures);
  protected readonly image = resource({
    params: () => this.filename() ?? undefined,
    loader: ({ params }) => this.pictures.load(params).catch(() => null),
  });
}
