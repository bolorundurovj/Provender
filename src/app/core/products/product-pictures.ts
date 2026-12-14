import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { getPicture } from '../../api/grocy/pictures';

@Injectable({ providedIn: 'root' })
export class ProductPictures {
  private readonly api = inject(Api);
  async load(filename: string): Promise<string | null> {
    const result = await this.api.request(getPicture(filename));
    if (!result.ok) return null;
    const data = result.value;
    const mime = data.startsWith('/9j/')
      ? 'image/jpeg'
      : data.startsWith('iVBORw0KGgo')
        ? 'image/png'
        : data.startsWith('UklGR')
          ? 'image/webp'
          : data.startsWith('R0lGOD')
            ? 'image/gif'
            : null;
    return mime ? 'data:' + mime + ';base64,' + data : null;
  }
}
