import type { ComputerUsePlatform } from './platform';

export interface ScreenshotData {
  data: string;
  width: number;
  height: number;
}

export class ComputerUseController {
  constructor(private platform: ComputerUsePlatform) {}

  async screenshot(): Promise<ScreenshotData> {
    const { buffer, width, height } = await this.platform.captureScreen();
    return {
      data: `data:image/png;base64,${buffer.toString('base64')}`,
      width,
      height
    };
  }

  async moveMouse(x: number, y: number): Promise<void> {
    await this.platform.moveMouse(x, y);
  }

  async mouseClick(x: number, y: number, button: 'left' | 'right' = 'left'): Promise<void> {
    await this.platform.click(x, y, button);
  }

  async typeText(text: string): Promise<void> {
    await this.platform.type(text);
  }

  async pressKey(key: string): Promise<void> {
    await this.platform.key(key);
  }
}