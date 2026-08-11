export const DEFAULT_DANGEROUS_REGEX: RegExp[] = [
  /\brm\s+(-[a-zA-Z]*\s+)*-?r\b/i,
  /\brm\s+-rf\b/i,
  /\brm\s+-[a-zA-Z]*r\b/i,
  /\brm\s+--recursive\b/i,
  /\bdel\s+\/[a-z]/i,
  /\bdel\s+(?:\/[a-zA-Z]+\s+)*["']?[a-zA-Z]:[\\/]/i,
  /\bdel\s+(?:\/[a-zA-Z]+\s+)*\.?[\\/]/i,
  /\b(?:rd|rmdir)\s+(?:\/[a-zA-Z]+\s+)*["']?[a-zA-Z]:[\\/]/i,
  /\b(?:rd|rmdir)\s+[\\/]s/i,
  /\bremove-item\s+-?recurse\b/i,
  /\bremove-item\b/i,
  /\bri\s+-rf\b/i,
  /\berase\s+(?:\/[a-zA-Z]+\s+)*["']?[a-zA-Z]:[\\/]/i,
  /\bformat\b/i,
  /\bdrop\s+database\b/i,
  /\bshutdown\b/i,
  /\breboot\b/i,
  /\bgit\s+push\s+--force\b/i
];

export interface BlockedAction {
  toolName: string;
  input: Record<string, unknown>;
  at: number;
}

const MAX_AUDIT_LOG = 50;

export class PermissionEngine {
  private audit: BlockedAction[] = [];

  constructor(
    private dangerMode: boolean,
    private extraDangerousTools: string[] = [],
    private extraDangerousRegex: RegExp[] = []
  ) {}

  setDangerMode(enabled: boolean): void {
    this.dangerMode = enabled;
  }

  getDangerMode(): boolean {
    return this.dangerMode;
  }

  check(toolName: string, input: Record<string, unknown>): boolean {
    if (this.isDangerousTool(toolName, input)) {
      if (!this.dangerMode) {
        this.recordBlocked(toolName, input);
      }
      return this.dangerMode;
    }
    return true;
  }

  getAuditLog(): BlockedAction[] {
    return this.audit.slice();
  }

  private recordBlocked(toolName: string, input: Record<string, unknown>): void {
    this.audit.push({ toolName, input, at: Date.now() });
    if (this.audit.length > MAX_AUDIT_LOG) {
      this.audit = this.audit.slice(this.audit.length - MAX_AUDIT_LOG);
    }
  }

  isDangerous(toolName: string, input: Record<string, unknown>): boolean {
    return this.isDangerousTool(toolName, input);
  }

  private isDangerousTool(toolName: string, input: Record<string, unknown>): boolean {
    if (this.extraDangerousTools.includes(toolName)) return true;
    const strings: string[] = [];
    for (const value of Object.values(input)) {
      if (value === null || value === undefined) continue;
      strings.push(typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
    const haystack = `${toolName} ${strings.join(' ')}`;
    return [...DEFAULT_DANGEROUS_REGEX, ...this.extraDangerousRegex].some((re) => re.test(haystack));
  }
}