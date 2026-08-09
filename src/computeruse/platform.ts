export interface CaptureResult {
  buffer: Buffer;
  width: number;
  height: number;
}

export interface ComputerUsePlatform {
  captureScreen(): Promise<CaptureResult>;
  moveMouse(x: number, y: number): Promise<void>;
  click(x: number, y: number, button?: 'left' | 'right'): Promise<void>;
  type(text: string): Promise<void>;
  key(keyName: string): Promise<void>;
}

export interface ScreenshotInfo {
  width: number;
  height: number;
  mimeType?: string;
}