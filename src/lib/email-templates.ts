/**
 * Email templates for TubeForge transactional emails.
 *
 * All templates use inline CSS for maximum email client compatibility,
 * include dark-mode support via @media (prefers-color-scheme: dark),
 * and support English (default) locale with locale-aware fallback.
 */

import { productName } from '@/app/autopost/market-locales';
import { escapeHtml } from './sanitize';

interface TemplateResult {
  senderName?: string;
  subject: string;
  html: string;
  text?: string;
}

type TemplateData = Record<string, string | number>;

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co';

// ---------------------------------------------------------------------------
// Shared layout
// ---------------------------------------------------------------------------

function layout(body: string, locale: string): string {
  const unsubscribeText = locale === 'en'
    ? 'Unsubscribe'
    : 'Unsubscribe';
  const legalText = locale === 'en'
    ? 'You are receiving this email because you have a TubeForge account. If you did not create an account, please ignore this email.'
    : 'You received this email because you have a TubeForge account. If you did not create an account, please ignore this email.';

  return `<!DOCTYPE html>
<html lang="${locale || 'en'}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="color-scheme" content="light dark"/>
<meta name="supported-color-schemes" content="light dark"/>
<title>TubeForge</title>
<style>
  @media (prefers-color-scheme: dark) {
    body, .email-body { background-color: #1a1a2e !important; }
    .email-container { background-color: #16213e !important; }
    .email-header { background-color: #0f3460 !important; }
    .text-primary { color: #e0e0e0 !important; }
    .text-secondary { color: #b0b0b0 !important; }
    .email-footer { background-color: #0f0f23 !important; color: #888 !important; }
  }
</style>
</head>
<body class="email-body" style="margin:0;padding:0;background-color:#f4f4f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f7;">
<tr><td align="center" style="padding:24px 16px;">

<!-- Container -->
<table role="presentation" class="email-container" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);max-width:600px;width:100%;">

<!-- Header -->
<tr>
  <td class="email-header" style="background-color:#6c5ce7;padding:28px 32px;text-align:center;">
    <span style="font-size:28px;font-weight:800;color:#ffffff;letter-spacing:1px;">TUBEFORGE</span>
  </td>
</tr>

<!-- Body -->
<tr>
  <td style="padding:32px 32px 24px;">
    ${body}
  </td>
</tr>

<!-- Footer -->
<tr>
  <td class="email-footer" style="background-color:#fafafa;padding:20px 32px;text-align:center;font-size:12px;color:#888;line-height:1.6;">
    <p style="margin:0 0 8px;">${legalText}</p>
    <a href="${APP_URL}/settings/notifications" style="color:#6c5ce7;text-decoration:underline;">${unsubscribeText}</a>
    <p style="margin:8px 0 0;color:#aaa;">&copy; ${new Date().getFullYear()} TubeForge. All rights reserved.</p>
  </td>
</tr>

</table>
</td></tr></table>
</body>
</html>`;
}

function ctaButton(text: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px auto;">
<tr><td style="background-color:#6c5ce7;border-radius:8px;">
  <a href="${href}" target="_blank" style="display:inline-block;padding:14px 32px;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;">${text}</a>
</td></tr></table>`;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

function welcomeTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const name = String(data.name || '');

  if (locale === 'en') {
    const greeting = name ? `Hi ${name}!` : 'Welcome!';
    return {
      subject: 'Welcome to TubeForge!',
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          Thanks for joining TubeForge. Here is how to get started:
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:20px;">
          <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">1</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Look up YouTube videos — public info, stats, and tags</span>
          </td></tr>
          <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">2</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Explore AI-powered analytics and tools</span>
          </td></tr>
          <tr><td style="padding:12px 0;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">3</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Upgrade your plan to unlock all features</span>
          </td></tr>
        </table>
        ${ctaButton('Go to Dashboard', `${APP_URL}/dashboard`)}
      `, locale),
    };
  }

  // Russian (default)
  const greeting = name ? `Hi, ${name}!` : 'Welcome!';
  return {
    subject: 'Welcome to TubeForge!',
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        Thank you for joining TubeForge. Here is how to get started:
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:20px;">
        <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">1</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Look up YouTube videos — public info, stats, and tags</span>
        </td></tr>
        <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">2</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Use AI analytics and tools</span>
        </td></tr>
        <tr><td style="padding:12px 0;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">3</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Upgrade your plan to unlock all features</span>
        </td></tr>
      </table>
      ${ctaButton('Go to Dashboard', `${APP_URL}/dashboard`)}
    `, locale),
  };
}

function paymentReceiptTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const plan = String(data.plan || 'PRO');
  const amount = String(data.amount || '0');
  const date = String(data.date || new Date().toLocaleDateString());
  const nextBilling = String(data.nextBilling || '');

  if (locale === 'en') {
    return {
      subject: `Payment received - TubeForge ${plan}`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Payment Received</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          Your payment has been processed successfully.
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;border:1px solid #eee;border-radius:8px;overflow:hidden;">
          <tr style="background:#fafafa;">
            <td style="padding:12px 16px;font-weight:600;color:#555;width:40%;">Plan</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;">${plan}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Amount</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${amount}</td>
          </tr>
          <tr style="background:#fafafa;">
            <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Date</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${date}</td>
          </tr>
          ${nextBilling ? `<tr>
            <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Next billing</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${nextBilling}</td>
          </tr>` : ''}
        </table>
        ${ctaButton('View Billing', `${APP_URL}/settings/billing`)}
      `, locale),
    };
  }

  return {
    subject: `Payment received \u2014 TubeForge ${plan}`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Payment received</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        Your payment has been processed successfully.
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;border:1px solid #eee;border-radius:8px;overflow:hidden;">
        <tr style="background:#fafafa;">
          <td style="padding:12px 16px;font-weight:600;color:#555;width:40%;">Plan</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;">${plan}</td>
        </tr>
        <tr>
          <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Amount</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${amount}</td>
        </tr>
        <tr style="background:#fafafa;">
          <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Date</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${date}</td>
        </tr>
        ${nextBilling ? `<tr>
          <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Next charge</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${nextBilling}</td>
        </tr>` : ''}
      </table>
      ${ctaButton('Manage subscription', `${APP_URL}/settings/billing`)}
    `, locale),
  };
}

function planChangeTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const oldPlan = String(data.oldPlan || 'FREE');
  const newPlan = String(data.newPlan || 'PRO');

  const featuresByPlan: Record<string, string[]> = {
    en: {
      PRO: ['Unlimited video analyses', 'All AI tools', 'Priority support'],
      STUDIO: ['Everything in PRO', '4K quality', 'API access', 'Team collaboration'],
    } as unknown as string[],
    ru: {
      PRO: ['Unlimited video analysis', 'All AI tools', 'Priority support'],
      STUDIO: ['Everything in PRO', '4K quality', 'API access', 'Team collaboration'],
    } as unknown as string[],
  };

  const features = ((featuresByPlan[locale] ?? featuresByPlan.ru) as unknown as Record<string, string[]>)[newPlan] ?? [];

  if (locale === 'en') {
    return {
      subject: `Your plan has been updated - ${newPlan}`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Plan Updated</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 8px;">
          Your plan has been changed:
        </p>
        <p style="text-align:center;margin:20px 0;">
          <span style="display:inline-block;padding:8px 16px;background:#eee;border-radius:6px;color:#888;font-weight:600;">${oldPlan}</span>
          <span style="display:inline-block;padding:0 12px;color:#6c5ce7;font-size:20px;font-weight:700;">&rarr;</span>
          <span style="display:inline-block;padding:8px 16px;background:#6c5ce7;border-radius:6px;color:#fff;font-weight:600;">${newPlan}</span>
        </p>
        ${features.length > 0 ? `
        <p class="text-primary" style="color:#555;font-size:15px;margin:20px 0 12px;font-weight:600;">New features unlocked:</p>
        <ul style="margin:0 0 20px;padding-left:20px;">
          ${features.map((f: string) => `<li class="text-primary" style="color:#555;padding:4px 0;font-size:15px;">${f}</li>`).join('')}
        </ul>` : ''}
        ${ctaButton('Explore Features', `${APP_URL}/dashboard`)}
      `, locale),
    };
  }

  return {
    subject: `Plan upgraded \u2014 ${newPlan}`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Plan upgraded</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 8px;">
        Your plan has been changed:
      </p>
      <p style="text-align:center;margin:20px 0;">
        <span style="display:inline-block;padding:8px 16px;background:#eee;border-radius:6px;color:#888;font-weight:600;">${oldPlan}</span>
        <span style="display:inline-block;padding:0 12px;color:#6c5ce7;font-size:20px;font-weight:700;">&rarr;</span>
        <span style="display:inline-block;padding:8px 16px;background:#6c5ce7;border-radius:6px;color:#fff;font-weight:600;">${newPlan}</span>
      </p>
      ${features.length > 0 ? `
      <p class="text-primary" style="color:#555;font-size:15px;margin:20px 0 12px;font-weight:600;">New features:</p>
      <ul style="margin:0 0 20px;padding-left:20px;">
        ${features.map((f: string) => `<li class="text-primary" style="color:#555;padding:4px 0;font-size:15px;">${f}</li>`).join('')}
      </ul>` : ''}
      ${ctaButton('Open Dashboard', `${APP_URL}/dashboard`)}
    `, locale),
  };
}

function referralCommissionTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const amount = String(data.amount || '0');
  const totalBalance = String(data.totalBalance || '0');
  const referredUser = String(data.referredUser || '');

  if (locale === 'en') {
    return {
      subject: `You earned ${amount} from a referral!`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Referral Commission Earned!</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          Great news! Someone you referred just made a payment.
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;border:1px solid #eee;border-radius:8px;overflow:hidden;">
          ${referredUser ? `<tr style="background:#fafafa;">
            <td style="padding:12px 16px;font-weight:600;color:#555;width:40%;">Referred user</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;">${referredUser}</td>
          </tr>` : ''}
          <tr>
            <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Commission</td>
            <td style="padding:12px 16px;color:#6c5ce7;font-weight:700;border-top:1px solid #eee;">${amount}</td>
          </tr>
          <tr style="background:#fafafa;">
            <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Total balance</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${totalBalance}</td>
          </tr>
        </table>
        ${ctaButton('View Referrals', `${APP_URL}/referral`)}
      `, locale),
    };
  }

  return {
    subject: `You earned ${amount} from the referral program!`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Referral commission!</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        Great news! A user you invited made a payment.
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;border:1px solid #eee;border-radius:8px;overflow:hidden;">
        ${referredUser ? `<tr style="background:#fafafa;">
          <td style="padding:12px 16px;font-weight:600;color:#555;width:40%;">User</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;">${referredUser}</td>
        </tr>` : ''}
        <tr>
          <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Commission</td>
          <td style="padding:12px 16px;color:#6c5ce7;font-weight:700;border-top:1px solid #eee;">${amount}</td>
        </tr>
        <tr style="background:#fafafa;">
          <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">Total balance</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;border-top:1px solid #eee;">${totalBalance}</td>
        </tr>
      </table>
      ${ctaButton('Referral program', `${APP_URL}/referral`)}
    `, locale),
  };
}

// ---------------------------------------------------------------------------
// Drip campaign templates
// ---------------------------------------------------------------------------

function dayThreeTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const name = String(data.name || '');
  const projectCount = Number(data.projectCount || 0);

  if (locale === 'en') {
    const greeting = name ? `Hi ${name}!` : 'Hi there!';
    return {
      subject: `You created ${projectCount} project${projectCount !== 1 ? 's' : ''} — here's what else you can do`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          You've already created <strong>${projectCount}</strong> project${projectCount !== 1 ? 's' : ''}! Here's what else you can do with TubeForge:
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:20px;">
          <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">1</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Generate AI thumbnails for your videos</span>
          </td></tr>
          <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">2</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Use AI to optimize your video metadata for SEO</span>
          </td></tr>
          <tr><td style="padding:12px 0;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">3</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Publish directly to YouTube from TubeForge</span>
          </td></tr>
        </table>
        ${ctaButton('Explore Tools', `${APP_URL}/tools`)}
      `, locale),
    };
  }

  const greeting = name ? `Hi, ${name}!` : 'Hello!';
  return {
    subject: `You created ${projectCount} project${projectCount === 1 ? '' : 's'} — here is what else you can do`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        You have created <strong>${projectCount}</strong> project${projectCount === 1 ? '' : 's'}! Here is what else you can do in TubeForge:
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:20px;">
        <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">1</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Generate AI thumbnails for videos</span>
        </td></tr>
        <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">2</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Use AI to optimize metadata and SEO</span>
        </td></tr>
        <tr><td style="padding:12px 0;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">3</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Publish videos to YouTube directly from TubeForge</span>
        </td></tr>
      </table>
      ${ctaButton('Open Tools', `${APP_URL}/tools`)}
    `, locale),
  };
}

function daySevenTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const name = String(data.name || '');
  const projectCount = Number(data.projectCount || 0);
  const aiUsed = Number(data.aiUsed || 0);

  if (locale === 'en') {
    const greeting = name ? `Hi ${name}!` : 'Hi there!';
    return {
      subject: 'Your free plan usage — ready to scale up?',
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          It's been a week! Here's your usage so far:
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;border:1px solid #eee;border-radius:8px;overflow:hidden;">
          <tr style="background:#fafafa;">
            <td style="padding:12px 16px;font-weight:600;color:#555;width:50%;">Projects created</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;font-weight:700;">${projectCount} / 3</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">AI generations used</td>
            <td class="text-primary" style="padding:12px 16px;color:#333;font-weight:700;border-top:1px solid #eee;">${aiUsed} / 5</td>
          </tr>
        </table>
        <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 20px;">
          Upgrade to <strong>Pro</strong> for 25 projects, 100 AI generations per month, 1080p export, and no watermark.
        </p>
        ${ctaButton('Upgrade to Pro', `${APP_URL}/billing`)}
      `, locale),
    };
  }

  const greeting = name ? `Hi, ${name}!` : 'Hello!';
  return {
    subject: 'Your free plan — ready to scale up?',
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        A week has passed! Here are your stats:
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;border:1px solid #eee;border-radius:8px;overflow:hidden;">
        <tr style="background:#fafafa;">
          <td style="padding:12px 16px;font-weight:600;color:#555;width:50%;">Projects created</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;font-weight:700;">${projectCount} / 3</td>
        </tr>
        <tr>
          <td style="padding:12px 16px;font-weight:600;color:#555;border-top:1px solid #eee;">AI generations used</td>
          <td class="text-primary" style="padding:12px 16px;color:#333;font-weight:700;border-top:1px solid #eee;">${aiUsed} / 5</td>
        </tr>
      </table>
      <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 20px;">
        Upgrade to <strong>Pro</strong>: 25 projects, 100 AI generations per month, 1080p export and no watermark.
      </p>
      ${ctaButton('Upgrade to Pro', `${APP_URL}/billing`)}
    `, locale),
  };
}

// ---------------------------------------------------------------------------
// Team & notification templates
// ---------------------------------------------------------------------------

function teamInviteTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const inviterName = String(data.inviterName || '');
  const teamName = String(data.teamName || '');
  const acceptUrl = String(data.acceptUrl || `${APP_URL}/teams`);

  if (locale === 'en') {
    return {
      subject: `${inviterName} invited you to team "${teamName}"`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Team Invitation</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          <strong>${inviterName}</strong> has invited you to join the team <strong>${teamName}</strong> on TubeForge.
        </p>
        <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
          Accept the invitation to start collaborating on projects together.
        </p>
        ${ctaButton('Accept Invitation', acceptUrl)}
        <p style="color:#999;font-size:12px;text-align:center;margin-top:16px;">If you did not expect this invitation, you can safely ignore this email.</p>
      `, locale),
    };
  }

  return {
    subject: `${inviterName} invited you to team "${teamName}"`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Team invitation</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        <strong>${inviterName}</strong> invites you to join the team <strong>${teamName}</strong> on TubeForge.
      </p>
      <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
        Accept the invitation to start collaborating on projects.
      </p>
      ${ctaButton('Accept invitation', acceptUrl)}
      <p style="color:#999;font-size:12px;text-align:center;margin-top:16px;">If you were not expecting this invitation, please ignore this email.</p>
    `, locale),
  };
}

function planChangeConfirmationTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const userName = String(data.userName || '');
  const oldPlan = String(data.oldPlan || 'FREE');
  const newPlan = String(data.newPlan || 'PRO');

  if (locale === 'en') {
    const greeting = userName ? `Hi ${userName}!` : 'Hi there!';
    return {
      subject: `Your plan was changed from ${oldPlan} to ${newPlan}`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          Your TubeForge plan has been updated.
        </p>
        <p style="text-align:center;margin:20px 0;">
          <span style="display:inline-block;padding:8px 16px;background:#eee;border-radius:6px;color:#888;font-weight:600;">${oldPlan}</span>
          <span style="display:inline-block;padding:0 12px;color:#6c5ce7;font-size:20px;font-weight:700;">&rarr;</span>
          <span style="display:inline-block;padding:8px 16px;background:#6c5ce7;border-radius:6px;color:#fff;font-weight:600;">${newPlan}</span>
        </p>
        <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
          If you did not make this change, please contact support immediately.
        </p>
        ${ctaButton('View Account Settings', `${APP_URL}/settings/billing`)}
      `, locale),
    };
  }

  const greeting = userName ? `Hi, ${userName}!` : 'Hello!';
  return {
    subject: `Your plan changed from ${oldPlan} to ${newPlan}`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        Your TubeForge plan has been updated.
      </p>
      <p style="text-align:center;margin:20px 0;">
        <span style="display:inline-block;padding:8px 16px;background:#eee;border-radius:6px;color:#888;font-weight:600;">${oldPlan}</span>
        <span style="display:inline-block;padding:0 12px;color:#6c5ce7;font-size:20px;font-weight:700;">&rarr;</span>
        <span style="display:inline-block;padding:8px 16px;background:#6c5ce7;border-radius:6px;color:#fff;font-weight:600;">${newPlan}</span>
      </p>
      <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
        If you did not make this change, please contact support.
      </p>
      ${ctaButton('Account settings', `${APP_URL}/settings/billing`)}
    `, locale),
  };
}

function commentMentionTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const authorName = String(data.authorName || '');
  const projectName = String(data.projectName || '');
  const commentText = String(data.commentText || '');

  // Truncate comment text to 200 chars for the email preview
  const truncatedComment = commentText.length > 200
    ? commentText.slice(0, 200) + '...'
    : commentText;

  if (locale === 'en') {
    return {
      subject: `${authorName} mentioned you in "${projectName}"`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">You were mentioned in a comment</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          <strong>${authorName}</strong> mentioned you in a comment on the project <strong>${projectName}</strong>.
        </p>
        <div style="margin:20px 0;padding:16px 20px;background:#f8f8fc;border-left:4px solid #6c5ce7;border-radius:0 8px 8px 0;">
          <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0;font-style:italic;">&ldquo;${truncatedComment}&rdquo;</p>
        </div>
        ${ctaButton('View Comment', `${APP_URL}/dashboard`)}
      `, locale),
    };
  }

  return {
    subject: `${authorName} mentioned you in "${projectName}"`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">You were mentioned in a comment</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        <strong>${authorName}</strong> mentioned you in a comment on project <strong>${projectName}</strong>.
      </p>
      <div style="margin:20px 0;padding:16px 20px;background:#f8f8fc;border-left:4px solid #6c5ce7;border-radius:0 8px 8px 0;">
        <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0;font-style:italic;">&laquo;${truncatedComment}&raquo;</p>
      </div>
      ${ctaButton('View comment', `${APP_URL}/dashboard`)}
    `, locale),
  };
}

// ---------------------------------------------------------------------------
// Re-engagement templates
// ---------------------------------------------------------------------------

function reengagementDay3Template(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const name = String(data.name || '');

  if (locale === 'en') {
    const greeting = name ? `Hi ${name}!` : 'Hi there!';
    return {
      subject: 'Your project is waiting for you',
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          We noticed you haven't been back in a few days. Your project is still here, ready for you to continue.
        </p>
        <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
          Pick up right where you left off &mdash; your AI-generated scenes, edits, and settings are all saved.
        </p>
        ${ctaButton('Continue Your Project', `${APP_URL}/dashboard`)}
      `, locale),
    };
  }

  const greeting = name ? `Hi, ${name}!` : 'Hi there!';
  return {
    subject: 'Your project is waiting for you',
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        We noticed you haven't been back in a few days. Your project is still here, ready for you to continue.
      </p>
      <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
        Pick up right where you left off &mdash; your AI-generated scenes, edits, and settings are all saved.
      </p>
      ${ctaButton('Continue Your Project', `${APP_URL}/dashboard`)}
    `, locale),
  };
}

function reengagementDay7Template(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const name = String(data.name || '');

  if (locale === 'en') {
    const greeting = name ? `Hi ${name}!` : 'Hi there!';
    return {
      subject: 'We added new features — check them out',
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          While you were away, we've been busy improving TubeForge:
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:20px;">
          <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">\u2728</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Improved AI generation quality</span>
          </td></tr>
          <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">\uD83C\uDFA8</span>
            <span class="text-primary" style="color:#333;font-size:15px;">New templates and styles</span>
          </td></tr>
          <tr><td style="padding:12px 0;">
            <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">\u26A1</span>
            <span class="text-primary" style="color:#333;font-size:15px;">Faster export and rendering</span>
          </td></tr>
        </table>
        ${ctaButton('Explore Updates', `${APP_URL}/dashboard`)}
      `, locale),
    };
  }

  const greeting = name ? `Hi, ${name}!` : 'Hi there!';
  return {
    subject: 'We added new features — check them out',
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        While you were away, we've been busy improving TubeForge:
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:20px;">
        <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">\u2728</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Improved AI generation quality</span>
        </td></tr>
        <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">\uD83C\uDFA8</span>
          <span class="text-primary" style="color:#333;font-size:15px;">New templates and styles</span>
        </td></tr>
        <tr><td style="padding:12px 0;">
          <span style="display:inline-block;width:28px;height:28px;background:#6c5ce7;color:#fff;border-radius:50%;text-align:center;line-height:28px;font-weight:700;margin-right:12px;">\u26A1</span>
          <span class="text-primary" style="color:#333;font-size:15px;">Faster export and rendering</span>
        </td></tr>
      </table>
      ${ctaButton('Explore Updates', `${APP_URL}/dashboard`)}
    `, locale),
  };
}

function reengagementDay14Template(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const name = String(data.name || '');

  if (locale === 'en') {
    const greeting = name ? `Hi ${name}!` : 'Hi there!';
    return {
      subject: 'Special 20% discount on Pro — just for you',
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          We miss you! As a special offer, here's an exclusive <strong>20% discount</strong> on TubeForge Pro.
        </p>
        <div style="text-align:center;margin:24px 0;padding:20px;background:#6c5ce710;border-radius:12px;border:1px solid #6c5ce720;">
          <span style="font-size:32px;font-weight:800;color:#6c5ce7;letter-spacing:-.02em;">20% OFF</span>
          <p style="color:#555;font-size:14px;margin:8px 0 0;">Use code <strong style="color:#6c5ce7;">COMEBACK20</strong> at checkout</p>
        </div>
        <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
          Unlock unlimited projects, 1080p export, no watermark, and AI-powered tools.
        </p>
        ${ctaButton('Claim Your Discount', `${APP_URL}/billing?promo=COMEBACK20`)}
        <p style="color:#999;font-size:12px;text-align:center;margin-top:16px;">Offer valid for 48 hours</p>
      `, locale),
    };
  }

  const greeting = name ? `Hi, ${name}!` : 'Hi there!';
  return {
    subject: 'Special 20% discount on Pro — just for you',
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">${greeting}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        We miss you! As a special offer, here's an exclusive <strong>20% discount</strong> on TubeForge Pro.
      </p>
      <div style="text-align:center;margin:24px 0;padding:20px;background:#6c5ce710;border-radius:12px;border:1px solid #6c5ce720;">
        <span style="font-size:32px;font-weight:800;color:#6c5ce7;letter-spacing:-.02em;">20% OFF</span>
        <p style="color:#555;font-size:14px;margin:8px 0 0;">Use code <strong style="color:#6c5ce7;">COMEBACK20</strong> at checkout</p>
      </div>
      <p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 24px;">
        Unlock unlimited projects, 1080p export, no watermark, and AI-powered tools.
      </p>
      ${ctaButton('Claim Your Discount', `${APP_URL}/billing?promo=COMEBACK20`)}
      <p style="color:#999;font-size:12px;text-align:center;margin-top:16px;">Offer valid for 48 hours</p>
    `, locale),
  };
}

// ---------------------------------------------------------------------------
// Payment failed template
// ---------------------------------------------------------------------------

function paymentFailedTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const plan = String(data.plan || 'PRO');
  const attempt = Number(data.attempt || 1);

  if (locale === 'en') {
    return {
      subject: `Payment failed - TubeForge ${plan}`,
      html: layout(`
        <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Payment Failed</h1>
        <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
          We were unable to process your payment for TubeForge <strong>${plan}</strong> (attempt ${attempt}).
          Please update your payment method to keep your subscription active.
        </p>
        ${attempt >= 3
          ? `<p style="color:#e74c3c;font-size:15px;line-height:1.6;margin:0 0 20px;font-weight:600;">
              This was the final retry. Your account has been downgraded to the Free plan.
              Update your payment method and resubscribe to restore access.
            </p>`
          : `<p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 20px;">
              We will retry automatically, but we recommend updating your payment details now.
            </p>`
        }
        ${ctaButton('Update Payment Method', `${APP_URL}/settings/billing`)}
      `, locale),
    };
  }

  return {
    subject: `Payment failed \u2014 TubeForge ${plan}`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">Payment Failed</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 20px;">
        We were unable to process your payment for TubeForge <strong>${plan}</strong> (attempt ${attempt}).
        Please update your payment method to keep your subscription active.
      </p>
      ${attempt >= 3
        ? `<p style="color:#e74c3c;font-size:15px;line-height:1.6;margin:0 0 20px;font-weight:600;">
            This was the final retry. Your account has been downgraded to the Free plan.
            Update your payment method and resubscribe to restore access.
          </p>`
        : `<p class="text-primary" style="color:#555;font-size:15px;line-height:1.6;margin:0 0 20px;">
            We will retry automatically, but we recommend updating your payment details now.
          </p>`
      }
      ${ctaButton('Update Payment Method', `${APP_URL}/settings/billing`)}
    `, locale),
  };
}

// ---------------------------------------------------------------------------
// Contact form submission — notification to support
// ---------------------------------------------------------------------------

function contactFormTemplate(data: TemplateData): TemplateResult {
  const senderName = String(data.name || 'Unknown');
  const senderEmail = String(data.email || 'Unknown');
  const subjectLine = String(data.subject || 'General');
  const msg = String(data.message || '');
  const senderIp = String(data.ip || 'Unknown');
  const submittedAt = String(data.submittedAt || new Date().toISOString());

  return {
    subject: `[Contact Form] ${subjectLine} — from ${senderName}`,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;">New Contact Form Submission</h1>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:20px;">
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #eee;">
            <strong style="color:#555;font-size:14px;display:inline-block;width:100px;">Name:</strong>
            <span class="text-primary" style="color:#333;font-size:15px;">${senderName}</span>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #eee;">
            <strong style="color:#555;font-size:14px;display:inline-block;width:100px;">Email:</strong>
            <a href="mailto:${senderEmail}" style="color:#6c5ce7;font-size:15px;text-decoration:none;">${senderEmail}</a>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #eee;">
            <strong style="color:#555;font-size:14px;display:inline-block;width:100px;">Subject:</strong>
            <span class="text-primary" style="color:#333;font-size:15px;">${subjectLine}</span>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #eee;">
            <strong style="color:#555;font-size:14px;display:inline-block;width:100px;">IP Address:</strong>
            <span class="text-secondary" style="color:#888;font-size:13px;">${senderIp}</span>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #eee;">
            <strong style="color:#555;font-size:14px;display:inline-block;width:100px;">Submitted:</strong>
            <span class="text-secondary" style="color:#888;font-size:13px;">${submittedAt}</span>
          </td>
        </tr>
      </table>
      <div style="background:#f8f9fa;border-radius:8px;padding:16px 20px;margin:16px 0;">
        <strong style="color:#555;font-size:14px;display:block;margin-bottom:8px;">Message:</strong>
        <p class="text-primary" style="color:#333;font-size:15px;line-height:1.6;margin:0;white-space:pre-wrap;">${msg}</p>
      </div>
      <p class="text-secondary" style="color:#888;font-size:13px;margin:20px 0 0;">Reply directly to the sender at <a href="mailto:${senderEmail}" style="color:#6c5ce7;">${senderEmail}</a></p>
    `, 'en'),
  };
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

function emailVerificationTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale || 'en');
  const code = String(data.code || '');
  const ttlMinutes = Number(data.ttlMinutes || 15);

  const isRu = locale === 'ru';
  const subject = isRu
    ? `Код для входа в TubeForge: ${code}`
    : `Your TubeForge sign-in code: ${code}`;
  const heading = isRu ? 'Код для входа' : 'Your sign-in code';
  const intro = isRu
    ? 'Введите этот код, чтобы продолжить вход в TubeForge:'
    : 'Enter this code to finish signing in to TubeForge:';
  const expiry = isRu
    ? `Код действителен ${ttlMinutes} минут. После использования он перестаёт работать.`
    : `This code is valid for ${ttlMinutes} minutes and works only once.`;
  const ignoreNote = isRu
    ? 'Если вы не запрашивали этот код — просто проигнорируйте письмо. Никто не сможет войти без доступа к вашей почте.'
    : 'Did not request this? You can safely ignore this email — your account stays secure.';

  const codeBlock = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px auto;">
    <tr><td style="background:#f4f3ff;border:1px solid #ddd6fe;border-radius:12px;padding:20px 32px;">
      <div style="font-family:'SF Mono','Menlo','Consolas',monospace;font-size:36px;font-weight:700;letter-spacing:8px;color:#4c1d95;text-align:center;">${code}</div>
    </td></tr>
  </table>`;

  return {
    subject,
    html: layout(`
      <h1 class="text-primary" style="margin:0 0 16px;font-size:24px;color:#333;text-align:center;">${heading}</h1>
      <p class="text-primary" style="color:#555;font-size:16px;line-height:1.6;margin:0 0 8px;text-align:center;">${intro}</p>
      ${codeBlock}
      <p class="text-secondary" style="color:#888;font-size:14px;line-height:1.5;margin:0 0 12px;text-align:center;">${expiry}</p>
      <p class="text-secondary" style="color:#888;font-size:13px;line-height:1.5;margin:24px 0 0;text-align:center;">${ignoreNote}</p>
    `, locale),
  };
}

// ---------------------------------------------------------------------------
// Autopost mobile app («Автопостинг» / Auto Post Scheduler)
// ---------------------------------------------------------------------------

const supportMailCopy = {
  de: { team: 'Support', reply: 'Antwortadresse' }, fr: { team: 'Assistance', reply: 'Adresse de réponse' },
  'pt-br': { team: 'Suporte', reply: 'E-mail para resposta' },
  en: { team: 'Support', reply: 'Reply to' },
  ru: { team: 'Поддержка', reply: 'Почта для ответа' },
  kk: { team: 'Қолдау', reply: 'Жауап беруге арналған пошта' },
  es: { team: 'Soporte', reply: 'Responder a' },
} as const;

function autopostSupportTemplate(data: TemplateData): TemplateResult {
  const locale = data.locale === 'de' || data.locale === 'fr' || data.locale === 'pt-br' || data.locale === 'ru' || data.locale === 'kk' || data.locale === 'es' ? data.locale : 'en';
  const copy = supportMailCopy[locale];
  const topic = String(data.subject);
  const email = String(data.email);
  const message = String(data.message);
  const brand = locale === 'ru' ? 'Автопостинг видео' : 'Auto Post Scheduler';
  const subject = `${brand} · ${topic}`;
  return {
    subject,
    text: `${subject}\n\n${message}\n\n${copy.reply}: ${email}`,
    html: `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f3f5fa;color:#15203a;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px"><tr><td style="padding:28px">
<p style="margin:0 0 24px;color:#254bc1;font-size:16px;font-weight:bold">${brand} · ${copy.team}</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">${escapeHtml(topic)}</h1>
<p style="margin:0 0 24px;line-height:1.6;overflow-wrap:anywhere">${escapeHtml(message).replace(/\r?\n/g, '<br>')}</p>
<p style="margin:0;padding-top:16px;border-top:1px solid #dbe2ef;font-size:14px;color:#44506a">${copy.reply}: <a style="color:#254bc1" href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
</td></tr></table></td></tr></table></body></html>`,
  };
}

const autopostCodeCopy = {
  de: { subject: 'Dein Anmeldecode für Auto Post Scheduler', heading: 'Dein Anmeldecode',
    intro: 'Gib diesen Code auf dem Anmeldebildschirm von Auto Post Scheduler ein.', expiry: (n: number) => `Dieser Code gilt ${n} Minuten und kann nur einmal verwendet werden.`,
    ignoreNote: 'Teile diesen Code mit niemandem. Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren.' },
  fr: { subject: 'Votre code de connexion à Auto Post Scheduler', heading: 'Votre code de connexion',
    intro: 'Saisissez ce code sur l’écran de connexion à Auto Post Scheduler.', expiry: (n: number) => `Ce code est valable ${n} minutes et ne peut servir qu’une fois.`,
    ignoreNote: 'Ne communiquez ce code à personne. Si vous ne l’avez pas demandé, vous pouvez ignorer cet e-mail.' },
  'pt-br': { subject: 'Seu código de acesso ao Auto Post Scheduler', heading: 'Seu código de acesso',
    intro: 'Digite este código na tela de acesso do Auto Post Scheduler.', expiry: (n: number) => `O código vale por ${n} minutos e só pode ser usado uma vez.`,
    ignoreNote: 'Não compartilhe este código. Se você não o solicitou, pode ignorar este e-mail.' },
  en: { subject: 'Your Auto Post Scheduler sign-in code', heading: 'Your sign-in code',
    intro: 'Enter this code on the Auto Post Scheduler sign-in screen.', expiry: (n: number) => `This code is valid for ${n} minutes and works only once.`,
    ignoreNote: 'Never share this code. If you did not request it, ignore this email.' },
  ru: { subject: 'Код для входа в «Автопостинг видео»', heading: 'Код для входа',
    intro: 'Введите этот код на экране входа в «Автопостинг видео».', expiry: (n: number) => `Код действует ${n} минут и срабатывает один раз.`,
    ignoreNote: 'Никому не сообщайте код. Если вы его не запрашивали, проигнорируйте письмо.' },
  kk: { subject: 'Auto Post Scheduler қызметіне кіру коды', heading: 'Кіру коды',
    intro: 'Бұл кодты Auto Post Scheduler қызметіне кіру экранына енгізіңіз.', expiry: (n: number) => `Код ${n} минут бойы жарамды және бір рет қолданылады.`,
    ignoreNote: 'Кодты ешкімге бермеңіз. Егер кодты сұратпаған болсаңыз, бұл хатты елемеңіз.' },
  es: { subject: 'Tu código de acceso a Auto Post Scheduler', heading: 'Tu código de acceso',
    intro: 'Introduce este código en la pantalla de acceso a Auto Post Scheduler.', expiry: (n: number) => `Este código es válido durante ${n} minutos y solo se puede usar una vez.`,
    ignoreNote: 'No compartas este código. Si no lo has solicitado, ignora este mensaje.' },
} as const;

function autopostSignInCodeTemplate(data: TemplateData): TemplateResult {
  const requested = String(data.locale ?? 'en').toLowerCase();
  const locale = Object.hasOwn(autopostCodeCopy, requested) ? requested as keyof typeof autopostCodeCopy : 'en';
  const brand = productName(locale);
  const { subject, heading, intro, ignoreNote } = autopostCodeCopy[locale];
  const code = String(data.code || '');
  const expiry = autopostCodeCopy[locale].expiry(Number(data.ttlMinutes || 15));
  const confirmation = typeof data.confirmationUrl === 'string' && data.confirmationUrl.startsWith('https://tubeforge.co/autopost/access?')
    ? { url: data.confirmationUrl, label: String(data.confirmationLabel || 'Confirm access') } : null;
  return {
    senderName: brand,
    subject,
    text: [brand, confirmation && (confirmation.label + ': ' + confirmation.url), intro, code, expiry, ignoreNote].filter(Boolean).join('\n\n'),
    html: `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${subject}</title>
</head>
<body style="margin:0;background:#f5f7fc;font-family:Arial,sans-serif;color:#15203a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f7fc;">
    <tr><td align="center" style="padding:32px 14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#ffffff;border:1px solid #dce3f1;border-radius:18px;">
        <tr><td style="padding:28px 24px;">
          <p style="margin:0 0 22px;font-size:17px;font-weight:700;color:#254bc1;">${brand}</p>
          <h1 style="margin:0 0 12px;font-size:27px;line-height:1.2;color:#15203a;">${heading}</h1>
          <p style="margin:0 0 20px;font-size:16px;line-height:1.55;color:#394761;">${intro}</p>
          ${confirmation ? `<p><a href="${escapeHtml(confirmation.url)}">${escapeHtml(confirmation.label)}</a></p>` : ''}
          <p style="margin:0 0 16px;padding:16px 10px;background:#edf2ff;border-radius:12px;color:#203e9e;font-family:Menlo,Consolas,monospace;font-size:36px;font-weight:700;line-height:1.2;letter-spacing:5px;text-align:center;">${code}</p>
          <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#4c5870;">${expiry}</p>
          <p style="margin:0;padding-top:16px;border-top:1px solid #dce3f1;font-size:14px;line-height:1.55;color:#4c5870;">${ignoreNote}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  };
}

function autopostAccountDeletedTemplate(data: TemplateData): TemplateResult {
  const locale = String(data.locale ?? 'en').toLowerCase();
  const channels = Number(data.channels || 0);
  const messages: Record<string, readonly [string,string,string]> = {
    en: ['Your TubeForge account was deleted', 'Your account, schedule and uploaded files were deleted. Videos already published stay on their platforms.', 'If this was not you, reply to this email.'],
    ru: ['Аккаунт TubeForge удалён', 'Ваш аккаунт, расписание и загруженные файлы удалены. Уже опубликованные видео остаются на площадках.', 'Если это сделали не вы, ответьте на это письмо.'],
    es: ['Se eliminó tu cuenta de TubeForge', 'Tu cuenta, el calendario y los archivos subidos se eliminaron. Los vídeos ya publicados permanecen en las plataformas.', 'Si no fuiste tú, responde a este correo.'],
    'pt-br': ['Sua conta do TubeForge foi excluída', 'Sua conta, a agenda e os arquivos enviados foram excluídos. Os vídeos já publicados permanecem nas plataformas.', 'Se não foi você, responda a este e-mail.'],
    de: ['Dein TubeForge-Konto wurde gelöscht', 'Dein Konto, der Zeitplan und die hochgeladenen Dateien wurden gelöscht. Bereits veröffentlichte Videos bleiben auf den Plattformen.', 'Wenn du das nicht veranlasst hast, antworte auf diese E-Mail.'],
    fr: ['Votre compte TubeForge a été supprimé', 'Votre compte, le calendrier et les fichiers envoyés ont été supprimés. Les vidéos déjà publiées restent sur les plateformes.', 'Si vous n’êtes pas à l’origine de cette action, répondez à cet e-mail.'],
  };
  const countLabel: Record<string,string> = { en:'YouTube channels disconnected',ru:'Отключено каналов YouTube',es:'Canales de YouTube desconectados','pt-br':'Canais do YouTube desconectados',de:'Getrennte YouTube-Kanäle',fr:'Chaînes YouTube dissociées' };
  const selected = Object.hasOwn(messages,locale) ? locale : 'en';
  const [subject,body,note] = messages[selected];
  const summary = countLabel[selected] + ': ' + channels;
  return { subject, text:[subject,body,summary,note].join('\n\n'),
    html:`<!doctype html><html lang="${selected}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:16px/1.6 Arial,sans-serif;color:#15203a;padding:24px"><main style="max-width:520px;margin:auto"><p style="color:#2854ec;font-weight:bold">TubeForge</p><h1 style="font-size:24px">${subject}</h1><p>${body}</p><p>${summary}</p><p>${note}</p></main></body></html>`,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type EmailTemplate = 'welcome' | 'payment-receipt' | 'plan-change' | 'referral-commission' | 'day-three' | 'day-seven' | 'reengagement-day3' | 'reengagement-day7' | 'reengagement-day14' | 'team-invite' | 'plan-change-confirmation' | 'comment-mention' | 'payment-failed' | 'contact-form' | 'email-verification' | 'autopost-support' | 'autopost-sign-in-code' | 'autopost-account-deleted';

const templates: Record<EmailTemplate, (data: TemplateData) => TemplateResult> = {
  'welcome': welcomeTemplate,
  'payment-receipt': paymentReceiptTemplate,
  'plan-change': planChangeTemplate,
  'referral-commission': referralCommissionTemplate,
  'day-three': dayThreeTemplate,
  'day-seven': daySevenTemplate,
  'reengagement-day3': reengagementDay3Template,
  'reengagement-day7': reengagementDay7Template,
  'reengagement-day14': reengagementDay14Template,
  'team-invite': teamInviteTemplate,
  'plan-change-confirmation': planChangeConfirmationTemplate,
  'comment-mention': commentMentionTemplate,
  'payment-failed': paymentFailedTemplate,
  'contact-form': contactFormTemplate,
  'autopost-support': autopostSupportTemplate,
  'email-verification': emailVerificationTemplate,
  'autopost-sign-in-code': autopostSignInCodeTemplate,
  'autopost-account-deleted': autopostAccountDeletedTemplate,
};

export function getTemplate(template: EmailTemplate, data: TemplateData): TemplateResult {
  const fn = templates[template];
  if (!fn) {
    throw new Error(`[email] Unknown template: ${template}`);
  }
  return fn(data);
}

