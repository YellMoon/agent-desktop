import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export type TokenScope = 'dial' | 'device';

export interface DeviceClaims {
  deviceId: string;
  scope: TokenScope;
}

export interface DeviceRegistry {
  has(deviceId: string): boolean;
  register(deviceId: string, secret: string): void;
  verify(deviceId: string, secret: string): boolean;
}

function hashSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf-8').digest('hex');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export class MemoryDeviceRegistry implements DeviceRegistry {
  private secrets = new Map<string, string>();

  has(deviceId: string): boolean {
    return this.secrets.has(deviceId);
  }

  register(deviceId: string, secret: string): void {
    this.secrets.set(deviceId, hashSecret(secret));
  }

  verify(deviceId: string, secret: string): boolean {
    const stored = this.secrets.get(deviceId);
    return stored !== undefined && timingSafeEqualHex(stored, hashSecret(secret));
  }
}

export class AuthService {
  private signingKey: Uint8Array;

  constructor(signingSecret: string, private registry: DeviceRegistry) {
    this.signingKey = new TextEncoder().encode(signingSecret);
  }

  register(deviceId: string, secret: string): void {
    this.registry.register(deviceId, secret);
  }

  has(deviceId: string): boolean {
    return this.registry.has(deviceId);
  }

  verify(deviceId: string, secret: string): boolean {
    return this.registry.verify(deviceId, secret);
  }

  async issueToken(deviceId: string, scope: TokenScope, ttlSeconds = 86400): Promise<string> {
    return await new SignJWT({ deviceId, scope })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(this.signingKey);
  }

  async verifyToken(token: string): Promise<DeviceClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.signingKey, { algorithms: ['HS256'] });
      const deviceId = payload.deviceId;
      const scope = payload.scope;
      if (typeof deviceId !== 'string' || (scope !== 'dial' && scope !== 'device')) return null;
      return { deviceId, scope };
    } catch {
      return null;
    }
  }
}