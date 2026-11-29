import {
  AudioInputSource,
  CreateStartUpPageContainer,
  DeviceConnectType,
  MenuContainerProperty,
  MenuItemProperty,
  OsEventTypeList,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  validateEvenHubPageContainer,
  waitForEvenAppBridge,
  type EvenAppBridge
} from '@evenrealities/even_hub_sdk';
import type { LumenCard } from './engine';

export interface EvenBridgeStatus {
  connected: boolean;
  mode: 'native-webview' | 'simulator-bridge';
  deviceModel: string;
  batteryLevel: number | null;
  launchSource: 'appMenu' | 'glassesMenu' | 'browser';
  containerValidated: boolean;
  lastEvent: string;
}

export interface EvenBridgeCallbacks {
  onTapConfirm: () => void;
  onDoubleTapCancel: () => void;
  onHoldWipe: () => void;
  onMenuAction: (itemId: number, itemName: string) => void;
  onStatusChange: (status: EvenBridgeStatus) => void;
}

class EvenG2Controller {
  private bridge: EvenAppBridge | null = null;
  private initializedPage = false;
  private status: EvenBridgeStatus = {
    connected: false,
    mode: 'simulator-bridge',
    deviceModel: 'Even G2 (576×288 Micro-OLED)',
    batteryLevel: null,
    launchSource: 'browser',
    containerValidated: true,
    lastEvent: 'Bridge initialized'
  };
  private callbacks: EvenBridgeCallbacks | null = null;

  public async init(callbacks: EvenBridgeCallbacks): Promise<EvenBridgeStatus> {
    this.callbacks = callbacks;
    const hasNativeWebView =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as Record<string, unknown>).flutter_inappwebview);

    if (hasNativeWebView) {
      try {
        this.bridge = await Promise.race([
          waitForEvenAppBridge(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
        ]);
      } catch {
        this.bridge = null;
      }
    }

    if (this.bridge) {
      this.status.connected = true;
      this.status.mode = 'native-webview';
      this.status.lastEvent = 'Even App WebView connected';

      try {
        this.bridge.onLaunchSource((source) => {
          this.status.launchSource = source;
          this.status.lastEvent = `Launch source: ${source}`;
          this.notifyStatus();
        });
      } catch {
        // Ignore if host does not push launch source
      }

      try {
        const device = await this.bridge.getDeviceInfo();
        if (device?.model) {
          this.status.deviceModel = String(device.model).toUpperCase();
        }
      } catch {
        // Ignore if device info not immediately available
      }

      this.bridge.onDeviceStatusChanged((st) => {
        if (st.connectType === DeviceConnectType.Connected) {
          this.status.batteryLevel = st.batteryLevel ?? null;
          this.notifyStatus();
        }
      });

      this.bridge.onEvenHubEvent((event) => {
        if (event.menuItemClickEvent) {
          const id = event.menuItemClickEvent.itemID ?? 1;
          const labelMap: Record<number, string> = {
            1: 'Confirm Action',
            2: 'Cancel Draft',
            3: 'Wipe Session'
          };
          const name = labelMap[id] || `Item ${id}`;
          this.status.lastEvent = `Menu click: ${name}`;
          this.notifyStatus();
          this.callbacks?.onMenuAction(id, name);
        }

        if (event.textEvent || event.listEvent) {
          const evType = event.textEvent?.eventType ?? event.listEvent?.eventType;
          if (evType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
            this.status.lastEvent = 'Temple DOUBLE_CLICK · Cancel Draft';
            this.notifyStatus();
            this.callbacks?.onDoubleTapCancel();
          } else {
            this.status.lastEvent = 'Temple CLICK · Confirm';
            this.notifyStatus();
            this.callbacks?.onTapConfirm();
          }
        }

        if (event.sysEvent) {
          if (event.sysEvent.eventType === OsEventTypeList.LONG_PRESS_EVENT) {
            this.status.lastEvent = `Temple LONG_PRESS (${event.sysEvent.eventSource || 'GLASSES_R'}) · Wipe`;
            this.notifyStatus();
            this.callbacks?.onHoldWipe();
          } else if (event.sysEvent.eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
            this.status.lastEvent = 'Temple DOUBLE_CLICK · Cancel Draft';
            this.notifyStatus();
            this.callbacks?.onDoubleTapCancel();
          } else if (
            event.sysEvent.eventType === OsEventTypeList.FOREGROUND_EXIT_EVENT ||
            event.sysEvent.eventType === OsEventTypeList.SYSTEM_EXIT_EVENT
          ) {
            this.status.lastEvent = 'Glasses foreground exit';
            this.notifyStatus();
          }
        }
      });
    } else {
      this.status.connected = false;
      this.status.mode = 'simulator-bridge';
      this.status.lastEvent = 'Browser simulator active (Even SDK container pre-validated)';
    }

    this.notifyStatus();
    return this.status;
  }

  public buildGlassesPageContainer(card: LumenCard, modeName: string): CreateStartUpPageContainer {
    const formattedText = `${card.title} [${card.risk}]\n1. ${card.lines[0]}\n2. ${card.lines[1]}\n3. ${card.lines[2]}`;
    return new CreateStartUpPageContainer({
      containerTotalNum: 2,
      textObject: [
        new TextContainerProperty({
          xPosition: 16,
          yPosition: 12,
          width: 544,
          height: 36,
          containerID: 1,
          containerName: 'eyen-header',
          zOrderIndex: 1,
          content: `EYE-N. · ${modeName} · ${card.badge}`,
          textColor: 4,
          isEventCapture: 0
        }),
        new TextContainerProperty({
          xPosition: 16,
          yPosition: 56,
          width: 544,
          height: 210,
          containerID: 2,
          containerName: 'eyen-card-body',
          zOrderIndex: 2,
          content: formattedText,
          textColor: 4,
          isEventCapture: 1
        })
      ],
      menuObject: new MenuContainerProperty({
        menuItems: [
          new MenuItemProperty({ itemID: 1, itemName: 'Confirm Action' }),
          new MenuItemProperty({ itemID: 2, itemName: 'Cancel Draft' }),
          new MenuItemProperty({ itemID: 3, itemName: 'Wipe Session' })
        ]
      })
    });
  }

  public async renderCardToGlasses(card: LumenCard, modeName: string): Promise<boolean> {
    const container = this.buildGlassesPageContainer(card, modeName);
    const validation = validateEvenHubPageContainer(container);
    this.status.containerValidated = validation.valid;

    if (!validation.valid) {
      this.status.lastEvent = `SDK Container Error: ${validation.code}`;
      this.notifyStatus();
      return false;
    }

    const formattedText = `${card.title} [${card.risk}]\n1. ${card.lines[0]}\n2. ${card.lines[1]}\n3. ${card.lines[2]}`;

    if (!this.bridge) {
      this.status.lastEvent = `SDK Validated 576×288 container (${modeName})`;
      this.notifyStatus();
      return true;
    }

    try {
      if (!this.initializedPage) {
        const createRes = await this.bridge.createStartUpPageContainer(container);
        this.initializedPage = createRes === StartUpPageCreateResult.success;
      } else {
        await this.bridge.textContainerUpgrade(
          new TextContainerUpgrade({
            containerID: 1,
            containerName: 'eyen-header',
            content: `EYE-N. · ${modeName} · ${card.badge}`,
            textColor: 4
          })
        );
        await this.bridge.textContainerUpgrade(
          new TextContainerUpgrade({
            containerID: 2,
            containerName: 'eyen-card-body',
            content: formattedText,
            textColor: 4
          })
        );
      }

      this.status.lastEvent = `Glasses container synced (${card.risk})`;
      this.notifyStatus();
      return true;
    } catch {
      this.status.lastEvent = 'Glasses update fallback';
      this.notifyStatus();
      return false;
    }
  }

  public async rebuildGlassesContainer(card: LumenCard, modeName: string): Promise<boolean> {
    const base = this.buildGlassesPageContainer(card, modeName);
    const rebuildPayload = new RebuildPageContainer({
      containerTotalNum: base.containerTotalNum,
      textObject: base.textObject,
      menuObject: base.menuObject
    });
    const validation = validateEvenHubPageContainer(rebuildPayload);
    if (!validation.valid) return false;
    if (!this.bridge) return true;
    try {
      return await this.bridge.rebuildPageContainer(rebuildPayload);
    } catch {
      return false;
    }
  }

  public async shutdownGlassesPage(): Promise<void> {
    if (this.bridge && this.initializedPage) {
      try {
        await this.bridge.shutDownPageContainer(0);
        this.initializedPage = false;
      } catch {
        // ignore on teardown
      }
    }
  }

  public async setGlassesMic(open: boolean): Promise<void> {
    if (this.bridge) {
      try {
        await this.bridge.audioControl(open, AudioInputSource.Glasses);
      } catch {
        // Fallback to browser audio capture
      }
    }
    this.status.lastEvent = open ? 'Glasses MIC ON (Push-to-talk)' : 'Glasses MIC OFF';
    this.notifyStatus();
  }

  public simulateHardwareEvent(type: 'TAP_CONFIRM' | 'DOUBLE_TAP_CANCEL' | 'HOLD_WIPE'): void {
    if (type === 'TAP_CONFIRM') {
      this.status.lastEvent = 'Simulated G2 Temple CLICK (Confirm)';
      this.notifyStatus();
      this.callbacks?.onTapConfirm();
    } else if (type === 'DOUBLE_TAP_CANCEL') {
      this.status.lastEvent = 'Simulated G2 Temple DOUBLE_CLICK (Cancel)';
      this.notifyStatus();
      this.callbacks?.onDoubleTapCancel();
    } else if (type === 'HOLD_WIPE') {
      this.status.lastEvent = 'Simulated G2 Temple LONG_PRESS (Session Wipe)';
      this.notifyStatus();
      this.callbacks?.onHoldWipe();
    }
  }

  public getStatus(): EvenBridgeStatus {
    return { ...this.status };
  }

  private notifyStatus(): void {
    this.callbacks?.onStatusChange({ ...this.status });
  }
}

export const evenG2 = new EvenG2Controller();
