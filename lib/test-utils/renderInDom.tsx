import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach } from 'vitest';

// For a test file under `// @vitest-environment happy-dom`: mounts the real
// component into the document, and unmounts it after each test.
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
});

export const renderInDom = async (node: React.ReactNode) => {
  const mounted = createRoot(
    document.body.appendChild(document.createElement('div'))
  );
  root = mounted;
  await act(async () => mounted.render(node));
};
