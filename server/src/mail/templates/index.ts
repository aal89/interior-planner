import { type Locale } from '../../i18n/translations';

// To add a template: create ./<name>.ts (copy registration.ts), export it here, add a preview entry
// below so it shows on /dev/mail, and add a send helper + EmailType entry in ../mailer.ts.
import { emailVerificationTemplate } from './emailVerification';
import { passwordResetTemplate } from './passwordReset';
import { registrationTemplate } from './registration';

export { registrationTemplate } from './registration';
export type { RegistrationTemplateData, MailTemplate } from './registration';
export { passwordResetTemplate } from './passwordReset';
export type { PasswordResetTemplateData } from './passwordReset';
export { emailVerificationTemplate } from './emailVerification';
export type { EmailVerificationTemplateData } from './emailVerification';

/** All templates with mock data, used by the dev preview endpoint. */
export const TEMPLATE_PREVIEWS = {
    registration: {
        label: 'Account registration',
        render: (locale: Locale) =>
            registrationTemplate(
                {
                    name: 'Jane',
                    verifyUrl: 'https://www.example.com/api/auth/verify-email?token=preview-mock-token-abc123',
                    expiresInHours: 24,
                },
                locale,
            ),
    },
    'password-reset': {
        label: 'Password reset',
        render: (locale: Locale) =>
            passwordResetTemplate(
                {
                    name: 'Jane',
                    resetUrl: 'https://www.example.com/reset-password?token=preview-mock-token-abc123',
                    expiresInHours: 2,
                },
                locale,
            ),
    },
    'email-verification': {
        label: 'Email address verification',
        render: (locale: Locale) =>
            emailVerificationTemplate(
                {
                    name: 'Jane',
                    verifyUrl: 'https://www.example.com/verify-email?token=preview-mock-token-abc123',
                    expiresInHours: 24,
                },
                locale,
            ),
    },
} satisfies Record<
    string,
    { label: string; render: (locale: Locale) => { subject: string; html: string; text: string } }
>;

export type TemplateName = keyof typeof TEMPLATE_PREVIEWS;
