export interface FallibleModel {
  run: () => Promise<string>;
}

export class FallbackManager {
  constructor(private models: FallibleModel[]) {}

  async execute(): Promise<string> {
    let lastError: unknown;
    for (const m of this.models) {
      try {
        return await m.run();
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError ?? new Error('无可用模型');
  }
}