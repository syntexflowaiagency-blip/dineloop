import { promises as fs } from 'node:fs';
import path from 'node:path';
import { reduceMutation } from '@/lib/domain/reducer';
import type { Mutation } from '@/lib/domain/reducer';
import { createSeedSnapshot } from '@/lib/domain/seed';
import type { Snapshot } from '@/lib/domain/types';
import { liveSnapshot, type DataAdapter } from './adapter';

const STORE_PATH = path.join(process.cwd(), 'data', 'demo-store.json');

export class LocalDemoAdapter implements DataAdapter {
  readonly name = 'local' as const;
  private queue: Promise<unknown> = Promise.resolve();

  private async read(): Promise<Snapshot> {
    try {
      const raw = await fs.readFile(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Snapshot;
      if (!parsed?.restaurant?.id) throw new Error('Invalid demo store');
      return liveSnapshot({ ...parsed, adapter: 'local' });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        console.warn('[tableflow] demo store unreadable; reseeding.', error);
      }
      const seeded = createSeedSnapshot();
      await this.write(seeded);
      return seeded;
    }
  }

  private async write(snapshot: Snapshot) {
    await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify({ ...snapshot, adapter: 'local' }, null, 2), 'utf8');
  }

  async getSnapshot(): Promise<Snapshot> {
    return this.queue.then(() => this.read());
  }

  async apply(mutation: Mutation): Promise<Snapshot> {
    const run = this.queue.then(async () => {
      const current = await this.read();
      const next = reduceMutation(current, mutation);
      const withAdapter = { ...next, adapter: 'local' as const };
      await this.write(withAdapter);
      return withAdapter;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
