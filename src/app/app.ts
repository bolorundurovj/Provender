import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { WebShellComponent } from './shells/web/web-shell.component';

@Component({
  selector: 'pv-root',
  imports: [RouterOutlet, WebShellComponent],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
