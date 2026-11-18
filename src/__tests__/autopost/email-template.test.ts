import { describe, expect, it } from 'vitest';
import { getTemplate } from '@/lib/email-templates';

describe('Auto Post sign-in email', () => {
  it.each([
    ['ru', 'Код для входа в Автопостинг', 'Код действует 15 минут'],
    ['en', 'Your Auto Post Scheduler sign-in code', 'This code is valid for 15 minutes'],
  ])('renders a transactional message in %s', (locale, subject, expiry) => {
    const email = getTemplate('autopost-sign-in-code', { code: '012345', locale, ttlMinutes: 15 });

    expect(email.subject).toBe(subject);
    expect(email.html).toContain(`<html lang="${locale}">`);
    expect(email.html).toContain('012345');
    expect(email.html).toContain(expiry);
    expect(email.html).not.toMatch(/<a\b|<img\b|Unsubscribe/i);
    expect(email.text).toContain('012345');
    expect(email.text).toContain(expiry);
  });
});
