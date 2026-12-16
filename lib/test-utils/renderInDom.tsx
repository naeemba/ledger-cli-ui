import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach } from 'vitest';

// For a test file under `// @vitest-environment happy-dom`: mounts the real
// component into the document, and unmounts it after each test.
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.innerHTML = '';
});

export const renderInDom = async (node: React.ReactNode) => {
  const root = createRoot(
    document.body.appendChild(document.createElement('div'))
  );
  roots.push(root);
  await act(async () => root.render(node));
  // Unmounts early, for a test of what happens after the component is gone.
  return () => {
    roots.splice(roots.indexOf(root), 1);
    act(() => root.unmount());
  };
};
