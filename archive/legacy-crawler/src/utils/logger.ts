export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

class Logger {
  private currentLevel: LogLevel = LogLevel.INFO;

  setLevel(level: string) {
    switch (level.toUpperCase()) {
      case 'DEBUG':
        this.currentLevel = LogLevel.DEBUG;
        break;
      case 'WARN':
        this.currentLevel = LogLevel.WARN;
        break;
      case 'ERROR':
        this.currentLevel = LogLevel.ERROR;
        break;
      case 'INFO':
      default:
        this.currentLevel = LogLevel.INFO;
        break;
    }
  }

  private sanitize(message: string): string {
    // Redact tokens, passwords, authorization headers if present
    return message
      .replace(/bearer\s+[a-zA-Z0-9\-\._~\+\/]+=*/gi, 'bearer [REDACTED]')
      .replace(/password\s*=\s*['"]?[^'"]+['"]?/gi, 'password=[REDACTED]')
      .replace(/api_?key\s*=\s*['"]?[^'"]+['"]?/gi, 'api_key=[REDACTED]');
  }

  private format(levelStr: string, message: string, context?: object): string {
    const timestamp = new Date().toISOString();
    const sanitizedMsg = this.sanitize(message);
    const ctxStr = context ? ` ${JSON.stringify(context)}` : '';
    return `[${timestamp}] [${levelStr}] ${sanitizedMsg}${ctxStr}`;
  }

  debug(message: string, context?: object) {
    if (this.currentLevel <= LogLevel.DEBUG) {
      console.log(this.format('DEBUG', message, context));
    }
  }

  info(message: string, context?: object) {
    if (this.currentLevel <= LogLevel.INFO) {
      console.log(this.format('INFO', message, context));
    }
  }

  warn(message: string, context?: object) {
    if (this.currentLevel <= LogLevel.WARN) {
      console.warn(this.format('WARN', message, context));
    }
  }

  error(message: string, context?: object) {
    if (this.currentLevel <= LogLevel.ERROR) {
      console.error(this.format('ERROR', message, context));
    }
  }
}

export const logger = new Logger();
