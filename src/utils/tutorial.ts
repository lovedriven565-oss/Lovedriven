export type TutorialStep = 'steer' | 'rut' | 'trick' | 'nitro' | 'done';

export interface TutorialTelemetry {
  playerX: number;
  iceRutMeters: number;
  tricksDone: number;
  nitroActivations: number;
}

export type TutorialBaseline = Omit<TutorialTelemetry, 'playerX'>;

const ZERO_BASELINE: TutorialBaseline = { iceRutMeters: 0, tricksDone: 0, nitroActivations: 0 };

export function advanceTutorialStep(
  step: TutorialStep,
  telemetry: TutorialTelemetry,
  _baseline: TutorialBaseline = ZERO_BASELINE
): TutorialStep {
  if (step === 'steer' && Math.abs(telemetry.playerX) >= 2.2) return 'rut';
  if (step === 'rut' && telemetry.iceRutMeters >= 4) return 'trick';
  if (step === 'trick' && telemetry.tricksDone > 0) return 'nitro';
  if (step === 'nitro' && telemetry.nitroActivations > 0) return 'done';
  return step;
}

export function shouldHideCompletedTutorial(doneAt: number | null, elapsedTime: number): boolean {
  return doneAt !== null && elapsedTime - doneAt > 2.4;
}
