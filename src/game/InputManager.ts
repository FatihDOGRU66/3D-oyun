import { ControlInputs, InputMode } from './types';

const STORAGE_KEY = 'streetlife_input_mode';

export type TouchButtonKey =
  | 'left'
  | 'right'
  | 'gas'
  | 'brake'
  | 'handbrake'
  | 'pitchUp'
  | 'pitchDown';

export interface OneShotActions {
  reset: boolean;
  cameraToggle: boolean;
  pauseToggle: boolean;
  muteToggle: boolean;
  vehicleToggle: boolean; // F
  interact: boolean; // E
  modToggle: boolean; // G
  mapToggle: boolean; // N
  multiplayerToggle: boolean; // O
  inventoryToggle: boolean; // I
  timeSkip: boolean; // T
  airportJump: boolean; // H
  selectPlaneIdx: number | null; // 1-4
}

export class InputManager {
  public mode: InputMode = 'pc';
  public controls: ControlInputs = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    pitchUp: 0,
    pitchDown: 0,
    sprint: 0,
  };
  public actions: OneShotActions = {
    reset: false,
    cameraToggle: false,
    pauseToggle: false,
    muteToggle: false,
    vehicleToggle: false,
    interact: false,
    modToggle: false,
    mapToggle: false,
    multiplayerToggle: false,
    inventoryToggle: false,
    timeSkip: false,
    airportJump: false,
    selectPlaneIdx: null,
  };

  private keyState: Record<string, boolean> = {};
  private touchState: Record<TouchButtonKey, boolean> = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    handbrake: false,
    pitchUp: false,
    pitchDown: false,
  };

  constructor() {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'mobile' || saved === 'pc') {
        this.mode = saved;
      } else {
        const hasTouch =
          'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
        const narrowViewport = window.innerWidth < 820;
        this.mode = hasTouch && narrowViewport ? 'mobile' : 'pc';
      }
    }
  }

  public setMode(nextMode: InputMode) {
    this.mode = nextMode;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, nextMode);
    }
    this.clearHeldInputs();
  }

  public toggleMode(): InputMode {
    const next: InputMode = this.mode === 'pc' ? 'mobile' : 'pc';
    this.setMode(next);
    return next;
  }

  public setTouchButton(key: TouchButtonKey, pressed: boolean) {
    this.touchState[key] = pressed;
  }

  public clearHeldInputs() {
    this.keyState = {};
    this.touchState = {
      left: false,
      right: false,
      gas: false,
      brake: false,
      handbrake: false,
      pitchUp: false,
      pitchDown: false,
    };
    this.controls.throttle = 0;
    this.controls.brake = 0;
    this.controls.steer = 0;
    this.controls.handbrake = 0;
    this.controls.pitchUp = 0;
    this.controls.pitchDown = 0;
    this.controls.sprint = 0;
  }

  public handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (!e.repeat) {
      if (e.code === 'KeyR') this.actions.reset = true;
      if (e.code === 'KeyC') this.actions.cameraToggle = true;
      if (e.code === 'KeyP' || e.code === 'Escape') {
        this.actions.pauseToggle = true;
      }
      if (e.code === 'KeyM') this.actions.muteToggle = true;
      if (e.code === 'KeyF') this.actions.vehicleToggle = true;
      if (e.code === 'KeyE') this.actions.interact = true;
      if (e.code === 'KeyG') this.actions.modToggle = true;
      if (e.code === 'KeyN') this.actions.mapToggle = true;
      if (e.code === 'KeyO') this.actions.multiplayerToggle = true;
      if (e.code === 'KeyI') this.actions.inventoryToggle = true;
      if (e.code === 'KeyT') this.actions.timeSkip = true;
      if (e.code === 'KeyH') this.actions.airportJump = true;
      if (e.code === 'Digit1') this.actions.selectPlaneIdx = 0;
      if (e.code === 'Digit2') this.actions.selectPlaneIdx = 1;
      if (e.code === 'Digit3') this.actions.selectPlaneIdx = 2;
      if (e.code === 'Digit4') this.actions.selectPlaneIdx = 3;
    }
    this.keyState[e.code] = true;
  };

  public handleKeyUp = (e: KeyboardEvent) => {
    this.keyState[e.code] = false;
  };

  public consumeActions(): OneShotActions {
    const snapshot = { ...this.actions };
    this.actions.reset = false;
    this.actions.cameraToggle = false;
    this.actions.pauseToggle = false;
    this.actions.muteToggle = false;
    this.actions.vehicleToggle = false;
    this.actions.interact = false;
    this.actions.modToggle = false;
    this.actions.mapToggle = false;
    this.actions.multiplayerToggle = false;
    this.actions.inventoryToggle = false;
    this.actions.timeSkip = false;
    this.actions.airportJump = false;
    this.actions.selectPlaneIdx = null;
    return snapshot;
  }

  public update(dt: number) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    let targetSteer = 0;
    let targetGas = 0;
    let targetBrake = 0;
    let targetHandbrake = 0;
    let pitchUp = 0;
    let pitchDown = 0;
    let sprint = 0;

    if (this.mode === 'mobile') {
      if (this.touchState.left) targetSteer -= 1;
      if (this.touchState.right) targetSteer += 1;
      if (this.touchState.gas) targetGas = 1;
      if (this.touchState.brake) targetBrake = 1;
      if (this.touchState.handbrake) targetHandbrake = 1;
      if (this.touchState.pitchUp) pitchUp = 1;
      if (this.touchState.pitchDown) pitchDown = 1;
    } else {
      if (this.keyState['KeyA'] || this.keyState['ArrowLeft']) targetSteer -= 1;
      if (this.keyState['KeyD'] || this.keyState['ArrowRight']) targetSteer += 1;
      if (this.keyState['KeyW'] || this.keyState['ArrowUp']) targetGas = 1;
      if (this.keyState['KeyS'] || this.keyState['ArrowDown']) targetBrake = 1;
      if (this.keyState['Space']) targetHandbrake = 1;
      if (this.keyState['KeyQ'] || this.keyState['ArrowUp']) pitchUp = 1;
      if (this.keyState['KeyZ'] || this.keyState['ArrowDown']) pitchDown = 1;
      if (this.keyState['ShiftLeft'] || this.keyState['ShiftRight']) sprint = 1;
    }

    const steerAlpha = 1 - Math.exp(-8 * safeDt);
    const gasAlpha = 1 - Math.exp(-14 * safeDt);
    const brakeAlpha = 1 - Math.exp(-18 * safeDt);

    this.controls.steer += (targetSteer - this.controls.steer) * steerAlpha;
    this.controls.throttle += (targetGas - this.controls.throttle) * gasAlpha;
    this.controls.brake += (targetBrake - this.controls.brake) * brakeAlpha;
    this.controls.handbrake = targetHandbrake;
    this.controls.pitchUp = pitchUp;
    this.controls.pitchDown = pitchDown;
    this.controls.sprint = sprint;
  }
}
