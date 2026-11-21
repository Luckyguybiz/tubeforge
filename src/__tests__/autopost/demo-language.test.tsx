import { expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { DemoPlanner } from '@/app/autopost/demo/DemoPlanner';
import { demoCopy } from '@/app/autopost/demo/copy';

it('sets the document language on navigation and restores it on leaving the demo', () => {
  const previous = document.documentElement.lang;
  const view = render(<DemoPlanner locale="ru" c={demoCopy.ru} messages={{}} />);
  try {
    expect(document.documentElement.lang).toBe('ru');
    view.rerender(<DemoPlanner locale="pt-br" c={demoCopy['pt-br']} messages={{}} />);
    expect(document.documentElement.lang).toBe('pt-BR');
  } finally {
    view.unmount();
  }
  expect(document.documentElement.lang).toBe(previous);
});
