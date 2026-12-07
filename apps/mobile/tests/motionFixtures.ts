import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Execute production subscription/hook code, replacing only React and OS APIs.
export function production(env: Record<string, unknown>, file = 'motionShared.ts') {
  const code = ts.transpile(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
  });
  const exports: Record<string, any> = {};
  new Function('require', 'exports', code)(
    (name: string) => (name === 'react' ? env.React : name === 'framer-motion' ? env.Framer : env),
    exports,
  );
  return exports;
}

export function hooks() {
  const slots: any[] = [];
  let cursor = 0;
  let effects: (() => void)[] = [];
  return {
    React: {
      useState(initial: any) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [
          slots[index],
          (value: any) => {
            slots[index] = typeof value === 'function' ? value(slots[index]) : value;
          },
        ];
      },
      useRef(value: any) {
        const index = cursor++;
        return (slots[index] ??= { current: value });
      },
      useEffect(run: () => (() => void) | void, dependencies: unknown[]) {
        const index = cursor++,
          previous = slots[index];
        if (!previous || dependencies.some((value, i) => value !== previous.dependencies[i]))
          effects.push(() => {
            previous?.cleanup?.();
            slots[index] = { dependencies, cleanup: run() };
          });
      },
    },
    render<T>(run: () => T) {
      cursor = 0;
      effects = [];
      const result = run();
      effects.forEach((run) => run());
      return result;
    },
    unmount() {
      slots.forEach((value) => value?.cleanup?.());
    },
  };
}
