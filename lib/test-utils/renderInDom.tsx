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

/** Mounts `node`, and hands back how to render it again with new props. */
export const mountInDom = async (node: React.ReactNode) => {
  const root = createRoot(
    document.body.appendChild(document.createElement('div'))
  );
  roots.push(root);
  await act(async () => root.render(node));
  // Unmounts early, for a test of what happens after the component is gone.
  const unmount = () => {
    roots.splice(roots.indexOf(root), 1);
    act(() => root.unmount());
  };
  const rerender = (next: React.ReactNode) =>
    act(async () => root.render(next));
  return { rerender, unmount };
};

export const renderInDom = async (node: React.ReactNode) =>
  (await mountInDom(node)).unmount;
