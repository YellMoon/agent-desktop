import { describe, it, expect, vi } from 'vitest';
import { ComputerUseController } from './controller';
import type { ComputerUsePlatform } from './platform';

function makePlatform() {
  const platform: ComputerUsePlatform = {
    captureScreen: vi.fn(async () => ({ buffer: Buffer.from('pngdata'), width: 800, height: 600 })),
    moveMouse: vi.fn(async () => {}),
    click: vi.fn(async () => {}),
    type: vi.fn(async () => {}),
    key: vi.fn(async () => {})
  };
  return { platform, captureScreen: platform.captureScreen as ReturnType<typeof vi.fn>, click: platform.click as ReturnType<typeof vi.fn>, type: platform.type as ReturnType<typeof vi.fn> };
}

describe('ComputerUseController', () => {
  it('截图返回 base64 且保留宽高', async () => {
    const { platform, captureScreen } = makePlatform();
    const ctrl = new ComputerUseController(platform);
    const shot = await ctrl.screenshot();
    expect(shot.data.startsWith('data:image/png;base64')).toBe(true);
    expect(shot.width).toBe(800);
    expect(shot.height).toBe(600);
    expect(captureScreen).toHaveBeenCalled();
  });

  it('点击传递坐标和默认按钮', async () => {
    const { platform, click } = makePlatform();
    const ctrl = new ComputerUseController(platform);
    await ctrl.mouseClick(100, 200);
    expect(click).toHaveBeenCalledWith(100, 200, 'left');
  });

  it('右键点击传递 right', async () => {
    const { platform, click } = makePlatform();
    const ctrl = new ComputerUseController(platform);
    await ctrl.mouseClick(100, 200, 'right');
    expect(click).toHaveBeenCalledWith(100, 200, 'right');
  });

  it('键盘输入透传', async () => {
    const { platform, type } = makePlatform();
    const ctrl = new ComputerUseController(platform);
    await ctrl.typeText('hello');
    expect(type).toHaveBeenCalledWith('hello');
  });
});