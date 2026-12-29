// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { searchLabel } from './searchLabel';

const renderTrigger = (html: string) => {
  document.body.innerHTML = html;
  return document.querySelector('button');
};

describe('searchLabel', () => {
  it('prefers the aria-label over the visible label', () => {
    const trigger = renderTrigger(
      '<label for="account">Account</label><button id="account" aria-label="Received into"></button>'
    );
    expect(searchLabel(trigger)).toBe('Search Received into');
  });

  it('is plain "Search" for a trigger with no name', () => {
    expect(searchLabel(renderTrigger('<button></button>'))).toBe('Search');
  });
});
