import type { Locale } from '@/lib/languages';

// The privacy page. It describes what the code does: when the app starts (or stops) keeping something about
// people, or sending it to another party, change it here in both languages, and the date with it.

type PrivacyContent = {
    link: string;
    seoTitle: string;
    description: string;
    title: string;
    updated: string;
    intro: string;
    sections: { title: string; body?: string[]; points?: { term: string; text: string }[] }[];
    contactTitle: string;
    /** Followed by the contact details in lib/app.ts, when they are filled in. */
    contactBody: string;
    contactSupport: string;
    googleLink: string;
    authorityLink: string;
};

export const PRIVACY: Record<Locale, PrivacyContent> = {
    'nl-NL': {
        link: 'Privacy en cookies',
        seoTitle: 'Privacy en cookies | InterieurPlanner',
        description: 'Welke gegevens InterieurPlanner bewaart, waarvoor, hoe lang, en hoe je ze inziet of verwijdert.',
        title: 'Privacy en cookies',
        updated: 'Laatst bijgewerkt op 30 december 2026',
        intro: 'Hier lees je welke gegevens InterieurPlanner bewaart, waarom, en wat je daar zelf over te zeggen hebt. We verkopen je gegevens niet.',
        sections: [
            {
                title: 'Als je de site bezoekt',
                points: [
                    {
                        term: 'IP-adres',
                        text: 'We zien je IP-adres en de pagina die je opent. We gebruiken dat om misbruik tegen te gaan en, als dat aanstaat, om de site te beperken tot bezoekers uit Nederland. De beheerder ziet een lijst van de laatste 100 adressen. Die staat alleen in het werkgeheugen van de server. Een adres dat we blokkeren of juist toelaten, bewaren we zolang dat nodig is.',
                    },
                    {
                        term: 'Gebruik van de site',
                        text: 'We tellen welke soorten pagina’s bekeken worden, in welke taal, hoe lang een bezoek duurt en of iemand is ingelogd. Een willekeurig nummer houdt één bezoek in één tabblad bij elkaar. Die cijfers koppelen we niet aan je naam of account.',
                    },
                    {
                        term: 'Technische logboeken',
                        text: 'We houden verzoeken en fouten bij om storingen op te lossen en de site te beveiligen. Daar kunnen de opgevraagde adressen op de site, een technisch nummer van je browser, je accountnummer en, bij verstuurde mails, je e-mailadres in staan.',
                    },
                    {
                        term: 'Demo',
                        text: 'Wat je in de demo tekent of importeert, blijft in je eigen browser. Het komt pas op onze server als je het in een project in je account bewaart.',
                    },
                ],
            },
            {
                title: 'Als je een account hebt',
                points: [
                    {
                        term: 'Accountgegevens',
                        text: 'Je naam, e-mailadres, taal, wanneer je het account maakte en of je e-mailadres bevestigd is. Je wachtwoord bewaren we alleen als hash: we kunnen het niet lezen.',
                    },
                    {
                        term: 'Laatste activiteit',
                        text: 'Wanneer je de site voor het laatst gebruikte en vanaf welk IP-adres. Een nieuw bezoek overschrijft het vorige. We gebruiken dit voor de beveiliging en het beheer van accounts.',
                    },
                    {
                        term: 'Projecten en plattegronden',
                        text: 'Alles wat je tekent en opslaat, ook namen, notities, instellingen en tekeningen die je importeert. Zet liever geen gevoelige gegevens van anderen in een naam of notitie.',
                    },
                    {
                        term: 'Studio-meubels',
                        text: 'Meubels die je in de Studio maakt, met de bron en afbeelding die erbij horen, zijn zichtbaar voor andere ingelogde gebruikers, met jouw naam erbij.',
                    },
                    {
                        term: 'Hulpvragen',
                        text: 'De berichten die je via Support stuurt en onze antwoorden.',
                    },
                    {
                        term: 'Blokkades',
                        text: 'Als we een account blokkeren, bewaren we dat en de reden.',
                    },
                ],
            },
            {
                title: 'Wie kan je gegevens zien',
                points: [
                    {
                        term: 'De beheerder',
                        text: 'Die ziet in het beheer je naam, e-mailadres, taal, laatste activiteit en IP-adres, de namen van je projecten en plattegronden, je hulpvragen en feedback. Als beheerder van de database kan die technisch ook bij de rest van wat je opslaat.',
                    },
                    {
                        term: 'Mensen met een kijklink',
                        text: 'Deel je een plattegrond, dan kan iedereen met de link hem bekijken, ook zonder account. Je kunt het delen altijd stoppen.',
                    },
                    {
                        term: 'Dienstverleners',
                        text: 'Partijen die voor ons e-mail versturen of techniek leveren, krijgen alleen wat daarvoor nodig is. Onze database en e-mail staan in de Europese Unie.',
                    },
                    {
                        term: 'Google',
                        text: 'Alleen als je cookies accepteert. Zie Cookies hieronder.',
                    },
                ],
            },
            {
                title: 'Als je een AI-assistent koppelt',
                body: [
                    'Een koppeling met bijvoorbeeld Claude of ChatGPT maak je zelf en kun je in Instellingen weer verbreken. De assistent kan dan je projecten en plattegronden bekijken en aanpassen, en meubels maken in de Studio. Wij bewaren welke assistent gekoppeld is, sinds wanneer en wanneer die voor het laatst gebruikt is.',
                    'Je gesprek zelf voer je bij de aanbieder van de assistent, en daar geldt zijn privacybeleid. Wij krijgen alleen wat de assistent naar ons stuurt. Dat kan ook feedback over InterieurPlanner zijn, met daarin wat je vroeg.',
                ],
            },
            {
                title: 'Cookies en opslag in je browser',
                points: [
                    {
                        term: 'Nodig om de site te laten werken',
                        text: 'We onthouden in je browser dat je bent ingelogd, je taal, thema, cookiekeuze, instellingen van de editor, je demo-plattegrond en technische nummers voor je bezoek. Eén cookie onthoudt 7 dagen of het zijmenu open staat. Hiervoor vragen we geen toestemming.',
                    },
                    {
                        term: 'Google Ads, alleen met jouw toestemming',
                        text: 'Accepteer je cookies, dan laden we een script van Google om te meten of onze advertenties bezoekers opleveren. Google krijgt dan onder meer je IP-adres, gegevens over je browser en de pagina die je bekijkt, en plaatst cookies waarvan de naam met _gcl_ begint. Die blijven doorgaans tot 90 dagen staan. Google kan gegevens ook buiten de Europese Unie verwerken. Gepersonaliseerde advertenties op basis van je bezoek staan uit.',
                    },
                    {
                        term: 'Je keuze aanpassen',
                        text: 'Dat kan altijd met de knop Cookiekeuze onderaan de pagina. Trek je je toestemming in, dan verwijderen we deze cookies.',
                    },
                ],
            },
            {
                title: 'Waarom we dit mogen',
                body: [
                    'Je account, je plattegronden en je hulpvragen verwerken we om je de dienst te leveren waar je om vraagt. Beveiliging, logboeken, statistieken en feedback verwerken we omdat we er belang bij hebben dat de site veilig is en goed werkt. Google Ads gebruiken we alleen met je toestemming.',
                ],
            },
            {
                title: 'Hoe lang we gegevens bewaren',
                points: [
                    {
                        term: 'Je account',
                        text: 'Zolang je het hebt. Verwijder je het in Instellingen, dan verdwijnen je accountgegevens, projecten, plattegronden, hulpvragen en AI-koppelingen meteen uit de database.',
                    },
                    {
                        term: 'Wat dan overblijft',
                        text: 'Studio-meubels blijven bestaan, omdat anderen ze in hun plattegrond kunnen gebruiken, en feedback van je AI-assistent ook. Ze zijn dan niet meer aan je account gekoppeld. Wil je dat we ook die verwijderen, laat het ons weten.',
                    },
                    {
                        term: 'Reservekopieën en logboeken',
                        text: 'Verwijderde gegevens kunnen nog in reservekopieën staan totdat die door nieuwere vervangen zijn. Logboeken bewaren we 15 dagen.',
                    },
                ],
            },
            {
                title: 'Jouw rechten',
                body: [
                    'Je kunt vragen om je gegevens in te zien, te verbeteren, te verwijderen, over te dragen of minder te gebruiken, en je kunt bezwaar maken. Toestemming kun je altijd intrekken. Je naam pas je zelf aan in Instellingen, en daar verwijder je ook je account.',
                    'Ben je het niet eens met hoe we met je gegevens omgaan, dan kun je een klacht indienen bij de Autoriteit Persoonsgegevens.',
                ],
            },
        ],
        contactTitle: 'Contact',
        contactBody: 'InterieurPlanner is verantwoordelijk voor de gegevens op deze pagina.',
        contactSupport: 'Heb je een account, stel je vraag dan via Support.',
        googleLink: 'Hoe Google gegevens gebruikt',
        authorityLink: 'Autoriteit Persoonsgegevens',
    },
    'en-US': {
        link: 'Privacy and cookies',
        seoTitle: 'Privacy and cookies | InterieurPlanner',
        description: 'What data InterieurPlanner keeps, what for, for how long, and how to see or delete it.',
        title: 'Privacy and cookies',
        updated: 'Last updated on 30 December 2026',
        intro: 'This page explains what data InterieurPlanner keeps, why, and what say you have in it. We do not sell your data.',
        sections: [
            {
                title: 'When you visit the site',
                points: [
                    {
                        term: 'IP address',
                        text: 'We see your IP address and the page you open. We use this to prevent abuse and, when that is switched on, to limit the site to visitors from the Netherlands. The administrator sees a list of the last 100 addresses, which is only held in the server’s working memory. An address we block or let in is kept for as long as that is needed.',
                    },
                    {
                        term: 'Use of the site',
                        text: 'We count which kinds of pages are viewed, in which language, how long a visit lasts and whether someone is logged in. A random number ties together one visit in one tab. We do not link these figures to your name or account.',
                    },
                    {
                        term: 'Technical logs',
                        text: 'We log requests and errors to fix faults and keep the site secure. These logs can hold the addresses requested on the site, a technical number for your browser, your account number and, for mails we send, your email address.',
                    },
                    {
                        term: 'Demo',
                        text: 'What you draw or import in the demo stays in your own browser. It only reaches our server when you save it to a project in your account.',
                    },
                ],
            },
            {
                title: 'When you have an account',
                points: [
                    {
                        term: 'Account details',
                        text: 'Your name, email address, language, when you created the account and whether your email address is confirmed. Your password is only kept as a hash: we cannot read it.',
                    },
                    {
                        term: 'Last activity',
                        text: 'When you last used the site and from which IP address. A new visit overwrites the previous one. We use this to secure and manage accounts.',
                    },
                    {
                        term: 'Projects and floor plans',
                        text: 'Everything you draw and save, including names, notes, settings and drawings you import. Please avoid putting sensitive data about others in a name or note.',
                    },
                    {
                        term: 'Studio furniture',
                        text: 'Furniture you make in the Studio, with its source and picture, is visible to other logged-in users, along with your name.',
                    },
                    {
                        term: 'Support questions',
                        text: 'The messages you send through Support and our answers.',
                    },
                    {
                        term: 'Bans',
                        text: 'If we ban an account, we keep that and the reason.',
                    },
                ],
            },
            {
                title: 'Who can see your data',
                points: [
                    {
                        term: 'The administrator',
                        text: 'The admin pages show your name, email address, language, last activity and IP address, the names of your projects and floor plans, your support questions and feedback. As they manage the database, the administrator can technically also reach the rest of what you save.',
                    },
                    {
                        term: 'People with a view link',
                        text: 'If you share a floor plan, anyone with the link can view it, also without an account. You can stop sharing at any time.',
                    },
                    {
                        term: 'Service providers',
                        text: 'Parties that send email or provide technology for us only get what they need for that. Our database and email are stored in the European Union.',
                    },
                    {
                        term: 'Google',
                        text: 'Only if you accept cookies. See Cookies below.',
                    },
                ],
            },
            {
                title: 'When you connect an AI assistant',
                body: [
                    'You make a connection with, for example, Claude or ChatGPT yourself, and can end it in Settings. The assistant can then view and change your projects and floor plans, and make furniture in the Studio. We keep which assistant is connected, since when, and when it was last used.',
                    'The conversation itself takes place with the provider of the assistant, under its privacy policy. We only receive what the assistant sends us. That can include feedback about InterieurPlanner, with what you asked for.',
                ],
            },
            {
                title: 'Cookies and storage in your browser',
                points: [
                    {
                        term: 'Needed to make the site work',
                        text: 'Your browser remembers that you are logged in, your language, theme, cookie choice, editor settings, your demo floor plan and technical numbers for your visit. One cookie remembers for 7 days whether the side menu is open. We do not ask permission for these.',
                    },
                    {
                        term: 'Google Ads, only with your permission',
                        text: 'If you accept cookies, we load a script from Google to measure whether our ads bring in visitors. Google then receives, among other things, your IP address, details about your browser and the page you are viewing, and places cookies whose names start with _gcl_. They usually stay for up to 90 days. Google may also process data outside the European Union. Personalised ads based on your visit are switched off.',
                    },
                    {
                        term: 'Changing your choice',
                        text: 'You can do so at any time with the Cookie choice button at the bottom of the page. If you withdraw your permission, we delete these cookies.',
                    },
                ],
            },
            {
                title: 'Why we are allowed to do this',
                body: [
                    'We process your account, floor plans and support questions to provide the service you ask for. We process security data, logs, statistics and feedback because we have an interest in a site that is safe and works well. We only use Google Ads with your permission.',
                ],
            },
            {
                title: 'How long we keep data',
                points: [
                    {
                        term: 'Your account',
                        text: 'For as long as you have it. If you delete it in Settings, your account details, projects, floor plans, support questions and AI connections are removed from the database at once.',
                    },
                    {
                        term: 'What remains',
                        text: 'Studio furniture stays, because others may use it in their floor plans, and so does feedback from your AI assistant. Both are then no longer linked to your account. If you want us to delete those too, let us know.',
                    },
                    {
                        term: 'Backups and logs',
                        text: 'Deleted data can remain in backups until newer ones have replaced them. We keep logs for 15 days.',
                    },
                ],
            },
            {
                title: 'Your rights',
                body: [
                    'You can ask to see, correct, delete or transfer your data, or to have us use it less, and you can object. You can always withdraw permission. You change your name yourself in Settings, where you can also delete your account.',
                    'If you disagree with how we handle your data, you can file a complaint with the Dutch data protection authority, the Autoriteit Persoonsgegevens.',
                ],
            },
        ],
        contactTitle: 'Contact',
        contactBody: 'InterieurPlanner is responsible for the data on this page.',
        contactSupport: 'If you have an account, ask your question through Support.',
        googleLink: 'How Google uses data',
        authorityLink: 'Autoriteit Persoonsgegevens',
    },
};
