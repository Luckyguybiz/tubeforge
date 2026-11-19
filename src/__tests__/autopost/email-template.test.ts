import { describe, expect, it } from 'vitest';
import { getTemplate } from '@/lib/email-templates';

describe('Auto Post sign-in email', () => {
  it.each([
    ['ru', 'Код для входа в Автопостинг', 'Код действует 15 минут'],
    ['en', 'Your Auto Post Scheduler sign-in code', 'This code is valid for 15 minutes'],
    ['kk', 'Auto Post жүйесіне кіру коды', 'Код 15 минут бойы жарамды'],
    ['es', 'Tu código de acceso a Auto Post', 'Este código es válido durante 15 minutos'],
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

it('renders a support message with plain text and safe HTML', () => {
  const email = getTemplate('autopost-support', { subject: 'Channels & videos', message: 'First line\nSecond <line>', email: 'writer@example.com' });
  expect(email.text).toContain('First line\nSecond <line>');
  expect(email.html).toContain('First line<br>Second &lt;line&gt;');
  expect(email.html).toContain('Channels &amp; videos');
  expect(email.html).toContain('mailto:writer@example.com');
});

it.each([
  ['ru', 'Поддержка', 'Почта для ответа'],
  ['es', 'Soporte', 'Responder a'],
  ['kk', 'Қолдау', 'Жауап беруге арналған пошта'],
])('matches the support form language in %s', (locale, heading, reply) => {
  const email = getTemplate('autopost-support', { locale, subject: 'Topic', message: 'Example message', email: 'writer@example.com' });
  expect(email.html).toContain(`lang="${locale}"`);
  expect(email.html).toContain(heading);
  expect(email.html).toContain(reply);
  expect(email.text).toContain(reply);
});
