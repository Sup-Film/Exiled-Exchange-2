import fs from "fs";
import path from "path";

interface Block {
  from: number;
  until: number;
}

/**
 * Remembers across restarts how long the trade site blocks each kind of
 * request.
 */
export class TradeBlocks {
  private blocks: Record<string, Block> = {};

  constructor(private readonly filePath: string) {
    try {
      this.blocks = JSON.parse(fs.readFileSync(filePath, "utf8")) ?? {};
    } catch {
      // first run, or the file is damaged
    }
  }

  static kindOf(url: string): string | undefined {
    return /\/api\/trade2\/(search|exchange|fetch)\//.exec(url)?.[1];
  }

  secondsLeft(kind: string): number {
    const block = this.blocks[kind];
    const now = Date.now();
    // `from` is in the future when the system clock was set back
    if (!block || now < block.from || now >= block.until) return 0;
    return Math.ceil((block.until - now) / 1000);
  }

  add(kind: string, seconds: number) {
    if (seconds <= this.secondsLeft(kind)) return;
    const from = Date.now();
    this.blocks[kind] = { from, until: from + seconds * 1000 };
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.blocks));
    } catch {
      // still blocked until the app is closed
    }
  }
}
