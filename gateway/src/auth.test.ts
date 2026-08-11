import { describe, it, expect, beforeEach } from 'vitest';
import { AuthService, MemoryDeviceRegistry } from './auth.js';

const SIGNING = 'phase2-secret-key';
const SECRET = 'device-secret-abc';

describe('MemoryDeviceRegistry', () => {
  it('register 幂等并可通过 verify 校验', () => {
    const reg = new MemoryDeviceRegistry();
    reg.register('dev-1', SECRET);
    expect(reg.has('dev-1')).toBe(true);
    expect(reg.verify('dev-1', SECRET)).toBe(true);
    expect(reg.verify('dev-1', 'wrong')).toBe(false);
  });

  it('未注册设备 verify 失败', () => {
    const reg = new MemoryDeviceRegistry();
    expect(reg.verify('ghost', SECRET)).toBe(false);
  });
});

describe('AuthService', () => {
  let auth: AuthService;
  beforeEach(() => {
    auth = new AuthService(SIGNING, new MemoryDeviceRegistry());
    auth.register('dev-1', SECRET);
  });

  it('签发并校验 dial token', async () => {
    const token = await auth.issueToken('dev-1', 'dial');
    const claims = await auth.verifyToken(token);
    expect(claims).not.toBeNull();
    expect(claims!.deviceId).toBe('dev-1');
    expect(claims!.scope).toBe('dial');
  });

  it('签发并校验 device token', async () => {
    const token = await auth.issueToken('dev-1', 'device');
    const claims = await auth.verifyToken(token);
    expect(claims!.scope).toBe('device');
  });

  it('篡改 token 后校验失败', async () => {
    const token = await auth.issueToken('dev-1', 'dial');
    const tampered = token.slice(0, -4) + 'abcd';
    expect(await auth.verifyToken(tampered)).toBeNull();
  });

  it('用错误密钥签发的 token 校验失败', async () => {
    const other = new AuthService('other-key', new MemoryDeviceRegistry());
    const token = await other.issueToken('dev-1', 'dial');
    expect(await auth.verifyToken(token)).toBeNull();
  });
});