export interface InputFrame {
  moveX: number;
  moveZ: number;
  lookX: number;
  lookY: number;
  attack: boolean;
  attackPressed: boolean;
  lift: boolean;
  liftPressed: boolean;
  liftReleased: boolean;
  jumpPressed: boolean;
  dodgePressed: boolean;
  sprint: boolean;
  interactPressed: boolean;
  potionPressed: boolean;
  armorPressed: boolean;
  weapon1: boolean;
  weapon2: boolean;
  quickEat: boolean;
  quickBrew: boolean;
  swapWeapon: boolean;
  unstuckPressed: boolean;
  mapPressed: boolean;
  pausePressed: boolean;
  cancelPressed: boolean;
  gamepadConnected: boolean;
}

function deadzone(v: number, dz = 0.18): number {
  if (!Number.isFinite(v) || Math.abs(v) < dz) return 0;
  return v;
}

function clampLook(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-48, Math.min(48, v));
}

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private mouseDown = false;
  private mousePressed = false;
  private prevButtons: boolean[] = [];
  private prevLift = false;
  private prevJump = false;
  private prevDodge = false;
  private prevInteract = false;
  private prevPotion = false;
  private prevArmor = false;
  private prevPause = false;
  private prevAttack = false;
  private prevSwap = false;
  private prevUnstuck = false;
  private prevMap = false;
  private prevCancel = false;
  pointerLocked = false;
  gamepadConnected = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", (e) => {
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (["Space", "Tab"].includes(e.code)) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.clearKeys());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.clearKeys();
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.pointerLocked) return;
      this.mouseDX += clampLook(e.movementX);
      this.mouseDY += clampLook(e.movementY);
    });
    window.addEventListener("mousedown", (e) => {
      if (e.button === 0) {
        this.mouseDown = true;
        this.mousePressed = true;
      }
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.mouseDX = 0;
      this.mouseDY = 0;
    });
    window.addEventListener("gamepadconnected", () => {
      this.gamepadConnected = true;
    });
    window.addEventListener("gamepaddisconnected", () => {
      this.gamepadConnected = navigator.getGamepads().some((g) => g);
    });
  }

  requestLock(): void {
    if (document.pointerLockElement === this.canvas) return;
    const lock = this.canvas.requestPointerLock();
    if (lock && typeof lock.catch === "function") void lock.catch(() => undefined);
  }

  clearKeys(): void {
    this.keys.clear();
    this.pressed.clear();
    this.mouseDown = false;
    this.mousePressed = false;
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  consume(): InputFrame {
    const pads = navigator.getGamepads();
    const pad = pads[0] ?? pads[1] ?? pads[2] ?? pads[3] ?? null;
    this.gamepadConnected = !!pad;

    let moveX = 0;
    let moveZ = 0;
    let lookX = this.mouseDX * 0.0022;
    let lookY = this.mouseDY * 0.0022;
    this.mouseDX = 0;
    this.mouseDY = 0;

    if (this.keys.has("KeyA")) moveX -= 1;
    if (this.keys.has("KeyD")) moveX += 1;
    if (this.keys.has("KeyW")) moveZ -= 1;
    if (this.keys.has("KeyS")) moveZ += 1;

    let attack = this.mouseDown;
    let lift = this.keys.has("KeyF") || this.pressed.has("KeyF");
    let jump = this.keys.has("Space") || this.pressed.has("Space");
    let dodge = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.pressed.has("ShiftLeft") || this.pressed.has("ShiftRight");
    let sprint = dodge;
    let interact = this.keys.has("KeyE") || this.keys.has("KeyY") || this.pressed.has("KeyE") || this.pressed.has("KeyY");
    let potion = this.keys.has("KeyH") || this.pressed.has("KeyH");
    let armor = this.keys.has("KeyQ") || this.pressed.has("KeyQ");
    let weapon1 = this.keys.has("Digit1") || this.pressed.has("Digit1");
    let weapon2 = this.keys.has("Digit2") || this.pressed.has("Digit2");
    let swap = this.keys.has("KeyR") || this.pressed.has("KeyR");
    let unstuck = this.keys.has("KeyU") || this.pressed.has("KeyU");
    let map = this.keys.has("KeyM") || this.pressed.has("KeyM");
    let pause = this.keys.has("Escape") || this.keys.has("KeyP") || this.pressed.has("Escape") || this.pressed.has("KeyP");
    let cancel = false;

    if (pad) {
      moveX += deadzone(pad.axes[0] ?? 0);
      moveZ += deadzone(pad.axes[1] ?? 0);
      lookX += deadzone(pad.axes[2] ?? 0) * 0.045;
      lookY += deadzone(pad.axes[3] ?? 0) * 0.045;
      const b = pad.buttons;
      const pressed = (i: number) => (b[i]?.value ?? 0) > 0.4 || !!b[i]?.pressed;
      attack = attack || pressed(7);
      lift = lift || pressed(6);
      jump = jump || pressed(0);
      dodge = dodge || pressed(1);
      sprint = sprint || pressed(1);
      interact = interact || pressed(3);
      potion = potion || pressed(8);
      swap = swap || pressed(4) || pressed(5);
      pause = pause || pressed(9);
      armor = armor || pressed(2);
      cancel = pressed(1);
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const frame: InputFrame = {
      moveX,
      moveZ,
      lookX,
      lookY,
      attack,
      attackPressed: (attack && !this.prevAttack) || this.mousePressed,
      lift,
      liftPressed: (lift && !this.prevLift) || this.pressed.has("KeyF"),
      liftReleased: !lift && this.prevLift,
      jumpPressed: (jump && !this.prevJump) || this.pressed.has("Space"),
      dodgePressed: (dodge && !this.prevDodge) || this.pressed.has("ShiftLeft") || this.pressed.has("ShiftRight"),
      sprint,
      interactPressed: (interact && !this.prevInteract) || this.pressed.has("KeyE") || this.pressed.has("KeyY"),
      potionPressed: (potion && !this.prevPotion) || this.pressed.has("KeyH"),
      armorPressed: (armor && !this.prevArmor) || this.pressed.has("KeyQ"),
      weapon1,
      weapon2,
      quickEat: this.pressed.has("Digit3"),
      quickBrew: this.pressed.has("Digit4"),
      swapWeapon: (swap && !this.prevSwap) || this.pressed.has("KeyR"),
      unstuckPressed: (unstuck && !this.prevUnstuck) || this.pressed.has("KeyU"),
      mapPressed: (map && !this.prevMap) || this.pressed.has("KeyM"),
      pausePressed: (pause && !this.prevPause) || this.pressed.has("Escape") || this.pressed.has("KeyP"),
      cancelPressed: cancel && !this.prevCancel,
      gamepadConnected: this.gamepadConnected,
    };

    this.prevAttack = attack;
    this.prevLift = lift;
    this.prevJump = jump;
    this.prevDodge = dodge;
    this.prevInteract = interact;
    this.prevPotion = potion;
    this.prevArmor = armor;
    this.prevPause = pause;
    this.prevSwap = swap;
    this.prevUnstuck = unstuck;
    this.prevMap = map;
    this.prevCancel = cancel;
    this.mousePressed = false;
    this.pressed.clear();
    this.prevButtons = pad ? pad.buttons.map((btn) => btn.pressed) : [];
    void this.prevButtons;
    return frame;
  }
}
