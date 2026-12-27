import { APP_NAME } from '../constants';

export type Locale = 'en-US' | 'nl-NL';

export const authMessages = {
    'en-US': {
        nameEmailPasswordRequired: 'name, email and password are required',
        passwordTooShort: 'Password must be at least 8 characters',
        emailInUse: 'Email already in use',
        emailInvalid: 'Please enter a valid email address',
        emailPasswordRequired: 'email and password are required',
        invalidCredentials: 'Invalid credentials',
        accountBanned: 'Your account has been suspended',
        emailRequired: 'email is required',
        tokenPasswordRequired: 'token and password are required',
        invalidOrExpiredToken: 'This reset link is invalid or has expired',
        emailRateLimited: 'Too many requests. Please wait a few minutes before trying again.',
        emailUnavailable: 'Email service is currently unavailable. Please try again later.',
        currentPasswordRequired: 'Current password and new password are required',
        incorrectCurrentPassword: 'Current password is incorrect',
    },
    'nl-NL': {
        nameEmailPasswordRequired: 'naam, e-mailadres en wachtwoord zijn verplicht',
        passwordTooShort: 'Wachtwoord moet minimaal 8 tekens bevatten',
        emailInUse: 'E-mailadres is al in gebruik',
        emailInvalid: 'Voer een geldig e-mailadres in',
        emailPasswordRequired: 'e-mailadres en wachtwoord zijn verplicht',
        invalidCredentials: 'Ongeldige inloggegevens',
        accountBanned: 'Je account is geschorst',
        emailRequired: 'e-mailadres is verplicht',
        tokenPasswordRequired: 'token en wachtwoord zijn verplicht',
        invalidOrExpiredToken: 'Deze resetlink is ongeldig of verlopen',
        emailRateLimited: 'Te vaak geprobeerd. Wacht een paar minuten voordat je het opnieuw probeert.',
        emailUnavailable: 'De e-mailservice is momenteel niet beschikbaar. Probeer het later opnieuw.',
        currentPasswordRequired: 'Huidig wachtwoord en nieuw wachtwoord zijn verplicht',
        incorrectCurrentPassword: 'Huidig wachtwoord is onjuist',
    },
} as const;

export function getLocale(acceptLanguage: string | undefined): Locale {
    if (acceptLanguage && /^nl\b/i.test(acceptLanguage)) return 'nl-NL';
    return 'en-US';
}

export const mailMessages = {
    'en-US': {
        layout: {
            footer1: `© ${new Date().getFullYear()} ${APP_NAME}`,
            footer2: `You received this email because it is associated with your ${APP_NAME} account.`,
        },
        registration: {
            subject: `Welcome to ${APP_NAME}, {name}!`,
            heading: `Welcome to ${APP_NAME}, {name}!`,
            body: 'Your account is ready. Please verify your email address by clicking the button below — this confirms the address is yours and keeps your account secure.',
            cta: 'Verify email address →',
            expiresNotice: 'This link expires in {expiresLabel}.',
            urlFallback: "If the button doesn't work, copy and paste this link into your browser:",
            disclaimer: "If you didn't create this account, you can safely ignore this email.",
            hourSingular: 'hour',
            hourPlural: 'hours',
        },
        passwordReset: {
            subject: `Reset your ${APP_NAME} password`,
            heading: 'Reset your password',
            body: `Hi {name}, we received a request to reset the password for your ${APP_NAME} account. Click the button below to choose a new password.`,
            expiresNotice: 'This link expires in {expiresLabel}.',
            cta: 'Reset password →',
            urlFallback: "If the button doesn't work, copy and paste this link into your browser:",
            disclaimer:
                "If you didn't request a password reset, you can safely ignore this email — your password will not be changed.",
            hourSingular: 'hour',
            hourPlural: 'hours',
        },
        emailVerification: {
            subject: `Verify your ${APP_NAME} email address`,
            heading: 'Verify your email',
            body: 'Hi {name}, please verify your email address by clicking the button below. This confirms the address is yours and keeps your account secure.',
            cta: 'Verify email address →',
            expiresNotice: 'This link expires in {expiresLabel}.',
            urlFallback: "If the button doesn't work, copy and paste this link into your browser:",
            disclaimer: "If you didn't request this, you can safely ignore this email.",
            hourSingular: 'hour',
            hourPlural: 'hours',
        },
        supportReply: {
            subject: 'Reply to your question: {subject}',
            heading: 'You have a reply',
            body: 'Hi {name}, we replied to your support ticket “{subject}”. Read the reply and respond on the website.',
            cta: 'View reply →',
            urlFallback: "If the button doesn't work, copy and paste this link into your browser:",
            disclaimer: 'Replies to this email do not reach us. Please respond on the website instead.',
        },
    },
    'nl-NL': {
        layout: {
            footer1: `© ${new Date().getFullYear()} ${APP_NAME}`,
            footer2: `Je ontvangt deze e-mail omdat deze is gekoppeld aan jouw ${APP_NAME}-account.`,
        },
        registration: {
            subject: `Welkom bij ${APP_NAME}, {name}!`,
            heading: `Welkom bij ${APP_NAME}, {name}!`,
            body: 'Je account is klaar. Bevestig je e-mailadres door op de knop hieronder te klikken — dit bevestigt dat het adres van jou is en houdt je account veilig.',
            cta: 'E-mailadres bevestigen →',
            expiresNotice: 'Deze link verloopt over {expiresLabel}.',
            urlFallback: 'Als de knop niet werkt, kopieer en plak dan deze link in je browser:',
            disclaimer: 'Als jij dit account niet hebt aangemaakt, kun je deze e-mail veilig negeren.',
            hourSingular: 'uur',
            hourPlural: 'uur',
        },
        passwordReset: {
            subject: `Reset je ${APP_NAME}-wachtwoord`,
            heading: 'Stel een nieuw wachtwoord in',
            body: `Hoi {name}, we hebben een verzoek ontvangen om het wachtwoord van je ${APP_NAME}-account te resetten. Klik op de knop hieronder om een nieuw wachtwoord in te stellen.`,
            expiresNotice: 'Deze link verloopt over {expiresLabel}.',
            cta: 'Wachtwoord resetten →',
            urlFallback: 'Als de knop niet werkt, kopieer en plak dan deze link in je browser:',
            disclaimer:
                'Als jij dit niet hebt aangevraagd, kun je deze e-mail veilig negeren — je wachtwoord wordt niet gewijzigd.',
            hourSingular: 'uur',
            hourPlural: 'uren',
        },
        emailVerification: {
            subject: `Bevestig je ${APP_NAME} e-mailadres`,
            heading: 'Bevestig je e-mailadres',
            body: 'Hoi {name}, bevestig je e-mailadres door op de knop hieronder te klikken. Dit bevestigt dat het adres van jou is en houdt je account veilig.',
            cta: 'E-mailadres bevestigen →',
            expiresNotice: 'Deze link verloopt over {expiresLabel}.',
            urlFallback: 'Als de knop niet werkt, kopieer en plak dan deze link in je browser:',
            disclaimer: 'Als jij dit niet hebt aangevraagd, kun je deze e-mail veilig negeren.',
            hourSingular: 'uur',
            hourPlural: 'uren',
        },
        supportReply: {
            subject: 'Antwoord op je vraag: {subject}',
            heading: 'Je hebt antwoord',
            body: 'Hoi {name}, we hebben gereageerd op je supportticket “{subject}”. Lees het antwoord en reageer op de website.',
            cta: 'Antwoord bekijken →',
            urlFallback: 'Als de knop niet werkt, kopieer en plak dan deze link in je browser:',
            disclaimer: 'Antwoorden op deze e-mail komen niet bij ons aan. Reageer in plaats daarvan op de website.',
        },
    },
} as const;
