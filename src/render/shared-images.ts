import { Texture } from 'three';

export type ImageStart = (url: string, loaded: (texture: Texture) => void, failed: () => void) => Texture;

export interface SharedImage {
  readonly texture: Texture;
  readonly done: Promise<void>;
}

export interface SharedImages {
  use(url: string): SharedImage;
  held(): number;
}

interface Held {
  readonly base: Texture;
  readonly arrived: Promise<boolean>;
  users: number;
}

function startHeld(start: ImageStart, url: string, settle: (texture: Texture) => void): Held {
  const started: Texture[] = [];
  const arrived: Promise<boolean> = new Promise<boolean>((resolve: (ok: boolean) => void): void => {
    started.push(
      start(
        url,
        (loaded: Texture): void => {
          settle(loaded);
          resolve(true);
        },
        (): void => resolve(false),
      ),
    );
  });
  const base: Texture | undefined = started[0];
  if (base === undefined) throw new Error(`Image ${url} did not start loading`);
  return { base, arrived, users: 0 };
}

export function createSharedImages(start: ImageStart, settle: (texture: Texture) => void): SharedImages {
  const images: Map<string, Held> = new Map<string, Held>();
  return {
    use(url: string): SharedImage {
      const known: Held | undefined = images.get(url);
      const held: Held = known ?? startHeld(start, url, settle);
      if (known === undefined) images.set(url, held);
      held.users += 1;
      const texture: Texture = new Texture();
      texture.source = held.base.source;
      let released: boolean = false;
      texture.addEventListener('dispose', (): void => {
        if (released) return;
        released = true;
        held.users -= 1;
        if (held.users > 0 || images.get(url) !== held) return;
        images.delete(url);
        held.base.dispose();
      });
      const ready = async (): Promise<void> => {
        if (!(await held.arrived) || released) return;
        texture.flipY = held.base.flipY;
        texture.needsUpdate = true;
      };
      return { texture, done: ready() };
    },
    held(): number {
      return images.size;
    },
  };
}
