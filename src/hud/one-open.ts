export interface OneOpen {
  opened(close: () => void): void;
  closed(close: () => void): void;
}

export function createOneOpen(): OneOpen {
  let current: (() => void) | null = null;
  return {
    opened(close: () => void): void {
      const previous: (() => void) | null = current;
      current = close;
      if (previous !== null && previous !== close) previous();
    },
    closed(close: () => void): void {
      if (current === close) current = null;
    },
  };
}
