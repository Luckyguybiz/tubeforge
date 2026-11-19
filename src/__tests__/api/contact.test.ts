// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/contact/route';

const { mockRateLimit, mockDbCreate, mockSendEmail } = vi.hoisted(() => ({
  mockRateLimit: vi.fn(), mockDbCreate: vi.fn(), mockSendEmail: vi.fn(),
}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: mockRateLimit }));
vi.mock('@/lib/email', () => ({ sendEmailWithReceipt: mockSendEmail }));
vi.mock('@/server/db', () => ({ db: { contactSubmission: { create: mockDbCreate } } }));

async function handleContactPost(payload: unknown, ip = '127.0.0.1', userAgent = 'test-agent') {
  const req = new NextRequest('https://tubeforge.co/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': ip, 'user-agent': userAgent },
    body: JSON.stringify(payload),
  });
  const response = await POST(req);
  return { status: response.status, body: await response.json(), headers: { 'Retry-After': response.headers.get('Retry-After') } };
}

describe('POST /api/contact', () => {
  const validPayload = {
    name: 'John Doe', email: 'john@example.com', subject: 'Feedback', message: 'This is a test message that is long enough.',
  };
  beforeEach(() => {
    vi.resetAllMocks();
    mockRateLimit.mockResolvedValue({ success: true, reset: Date.now() + 3600_000 });
    mockDbCreate.mockResolvedValue({ id: 'cs-1' });
    mockSendEmail.mockResolvedValue(true);
  });

  it('validates required fields', async () => {
    // Missing name
    const r1 = await handleContactPost({ email: 'a@b.com', subject: 'Hi', message: 'Long enough msg' });
    expect(r1.status).toBe(400);
    expect(r1.body.error).toBe('Validation failed');
    expect(r1.body.details).toBeDefined();

    // Missing email
    const r2 = await handleContactPost({ name: 'A', subject: 'Hi', message: 'Long enough msg' });
    expect(r2.status).toBe(400);

    // Missing subject
    const r3 = await handleContactPost({ name: 'A', email: 'a@b.com', message: 'Long enough msg' });
    expect(r3.status).toBe(400);

    // Missing message
    const r4 = await handleContactPost({ name: 'A', email: 'a@b.com', subject: 'Hi' });
    expect(r4.status).toBe(400);
  });

  it('rejects invalid email', async () => {
    const result = await handleContactPost({
      ...validPayload,
      email: 'not-an-email',
    });

    expect(result.status).toBe(400);
    expect(result.body.error).toBe('Validation failed');
    const details = result.body.details as Record<string, string[]>;
    expect(details.email).toBeDefined();
    expect(details.email[0]).toContain('email');
  });

  it('rejects short message', async () => {
    const result = await handleContactPost({
      ...validPayload,
      message: 'Too short',
    });

    expect(result.status).toBe(400);
    expect(result.body.error).toBe('Validation failed');
    const details = result.body.details as Record<string, string[]>;
    expect(details.message).toBeDefined();
  });

  it('sanitizes input with stripTags', async () => {
    await handleContactPost({
      name: '<b>John</b>',
      email: 'john@example.com',
      subject: '<script>alert(1)</script>Feedback',
      message: '<img src=x onerror=alert(1)>This is a test message.',
    });

    expect(mockDbCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ name: 'John', subject: 'alert(1)Feedback', message: 'This is a test message.' }) });
  });

  it('rate limits by IP', async () => {
    mockRateLimit.mockResolvedValueOnce({ success: false, remaining: 0, reset: Date.now() + 1800_000 });

    const result = await handleContactPost(validPayload, '1.2.3.4');

    expect(result.status).toBe(429);
    expect(result.body.error).toContain('Too many submissions');
    expect(result.headers?.['Retry-After']).toBeDefined();

    expect(mockRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'contact:1.2.3.4',
        limit: 3,
        window: 3600,
      }),
    );
  });

  it('saves submission to database', async () => {
    const result = await handleContactPost(validPayload, '10.0.0.1', 'Mozilla/5.0');

    expect(result.status).toBe(200);
    expect(result.body.success).toBe(true);
    expect(mockDbCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'John Doe',
        email: 'john@example.com',
        subject: 'Feedback',
        message: 'This is a test message that is long enough.',
        ipAddress: '10.0.0.1',
        userAgent: 'Mozilla/5.0',
      }),
    });
  });

  it('succeeds even if DB save fails', async () => {
    mockDbCreate.mockRejectedValueOnce(new Error('DB connection error'));

    const result = await handleContactPost(validPayload);

    expect(result.status).toBe(200);
    expect(result.body.success).toBe(true);
  });

  it('rejects honeypot submissions without saving', async () => {
    const result = await handleContactPost({
      ...validPayload,
      website: 'http://spam.com',
    });

    expect(result.status).toBe(400);
    expect(mockDbCreate).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('lowercases email before saving', async () => {
    await handleContactPost({
      ...validPayload,
      email: 'John@EXAMPLE.COM',
    });

    expect(mockDbCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'john@example.com',
      }),
    });
  });

  it('accepts an Auto Post request with just a reply address and sends to the fixed support mailbox', async () => {
    const result = await handleContactPost({ ...validPayload, name: undefined, product: 'autopost' });
    expect(result.status).toBe(200);
    expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'support@tubeforge.co', replyTo: validPayload.email, template: 'autopost-support',
    }));
  });

  it('keeps a durable request when the email provider declines', async () => {
    mockSendEmail.mockResolvedValue(false);
    expect((await handleContactPost(validPayload)).body.success).toBe(true);
  });

  it('accepts an unsigned deletion request with just the account email and routes it to privacy', async () => {
    const request = { product: 'autopost', topic: 'delete-account', locale: 'fr', email: 'Creator@example.com' };
    const response = await handleContactPost(request);
    expect(response.status).toBe(200);
    expect(mockDbCreate).not.toHaveBeenCalled();
    expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'privacy@tubeforge.co', replyTo: 'creator@example.com', template: 'autopost-support',
      data: expect.objectContaining({ subject: 'Demande de suppression de compte', message: expect.stringContaining('Vérifiez') }),
    }));
  });

  it.each([
    ['en', 'Account deletion request'], ['ru', 'Запрос на удаление аккаунта'], ['de', 'Anfrage zur Kontolöschung'],
    ['es', 'Solicitud de eliminación de cuenta'], ['pt-br', 'Solicitação de exclusão de conta'],
    ['fr', 'Demande de suppression de compte'], ['kk', 'Аккаунтты жою туралы өтініш'],
  ])('uses the form language for the privacy email in %s', async (locale, subject) => {
    await handleContactPost({ product: 'autopost', topic: 'delete-account', email: validPayload.email, locale });
    expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ locale, subject }) }));
  });

  it('allows a privacy request to be retried if its mailbox did not accept it', async () => {
    mockSendEmail.mockResolvedValue(false);
    const result = await handleContactPost({ product: 'autopost', topic: 'delete-account', email: validPayload.email });
    expect(result.status).toBe(503);
    expect(result.body.success).toBeUndefined();
    expect(mockDbCreate).not.toHaveBeenCalled();
  });

  it('requires the Auto Post product and a valid email for a deletion request', async () => {
    expect((await handleContactPost({ topic: 'delete-account', email: 'creator@example.com' })).status).toBe(400);
    expect((await handleContactPost({ product: 'autopost', topic: 'delete-account', email: '' })).status).toBe(400);
    expect(mockDbCreate).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('returns a retryable error when neither destination accepts the message', async () => {
    mockDbCreate.mockRejectedValue(new Error('unavailable'));
    mockSendEmail.mockResolvedValue(false);
    const result = await handleContactPost(validPayload);
    expect(result.status).toBe(503);
    expect(result.body.success).toBeUndefined();
  });
});
