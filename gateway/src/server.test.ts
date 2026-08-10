import { describe, it, expect } from 'vitest';
import { gatewayVersion } from './server.js';

describe('gateway scaffold', () => {
  it('暴露版本号', () => {
    expect(gatewayVersion()).toBe('0.1.0');
  });
});