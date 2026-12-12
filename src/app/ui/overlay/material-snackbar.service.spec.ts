import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSnackBarHarness } from '@angular/material/snack-bar/testing';
import { MaterialSnackbarService } from './material-snackbar.service';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Dummy {}

describe('MaterialSnackbarService', () => {
  it('shows one snack bar with Undo for 6 seconds and runs Undo once', async () => {
    const service = TestBed.inject(MaterialSnackbarService);
    const open = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    const undo = vi.fn();
    service.show({ message: 'Consumed 1 Pot of Greek yoghurt', undo });
    expect(open.mock.calls[0]?.[2]?.duration).toBe(6000);
    const loader = TestbedHarnessEnvironment.documentRootLoader(TestBed.createComponent(Dummy));
    const snackBar = await loader.getHarness(MatSnackBarHarness);
    expect(await snackBar.getMessage()).toBe('Consumed 1 Pot of Greek yoghurt');
    expect(await snackBar.getActionDescription()).toBe('Undo');
    expect(await snackBar.getAriaLive()).toBe('polite');
    await snackBar.dismissWithAction();
    expect(undo).toHaveBeenCalledOnce();
  });

  it('shows a message without an action and can be dismissed', async () => {
    const service = TestBed.inject(MaterialSnackbarService);
    service.show({ message: 'Greek yoghurt was changed on another device. Nothing was booked.' });
    const loader = TestbedHarnessEnvironment.documentRootLoader(TestBed.createComponent(Dummy));
    const snackBar = await loader.getHarness(MatSnackBarHarness);
    expect(await snackBar.hasAction()).toBe(false);
    service.dismiss();
    expect(await loader.getAllHarnesses(MatSnackBarHarness)).toHaveLength(0);
  });
});
