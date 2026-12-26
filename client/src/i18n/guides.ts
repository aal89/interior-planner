import type { GuideId } from '@shared/routes';

import type { Locale } from '@/lib/languages';

type GuideImage = { src: string; width: number; height: number; alt: string; caption?: string };

/** What a content page says. Its address is in GUIDE_PATHS (shared/routes.ts), its layout in pages/Guide.tsx. */
export type GuideContent = {
    /** For the tab and search results; the description also for link previews. */
    seoTitle: string;
    description: string;
    /** What links to the page say. */
    link: string;
    title: string;
    intro: string;
    hero: GuideImage;
    stepsTitle: string;
    steps: { title: string; body: string[]; image?: GuideImage }[];
    tipsTitle: string;
    tipsIntro: string;
    tips: { title: string; body: string }[];
    faqTitle: string;
    faq: { question: string; answer: string }[];
    finalTitle: string;
    finalBody: string;
};

const planImage = (name: string) => ({ src: `/guides/${name}.webp`, width: 1600, height: 654 });

export const GUIDES: Record<GuideId, Record<Locale, GuideContent>> = {
    drawFloorPlan: {
        'nl-NL': {
            seoTitle: 'Plattegrond tekenen: gratis, online en op schaal | InterieurPlanner',
            description:
                'Zelf een plattegrond tekenen op schaal? Zo meet je je huis op en teken je muren, deuren, ramen en meubels. Gratis in je browser, proberen kan zonder account.',
            link: 'Plattegrond tekenen',
            title: 'Zelf een plattegrond tekenen, op schaal',
            intro: 'Met een rolmaat en een laptop kom je een heel eind. Hier lees je hoe je een woning opmeet en in vier stappen tekent, met een echte benedenverdieping als voorbeeld.',
            hero: {
                ...planImage('plan-furnished'),
                alt: 'Plattegrond van een benedenverdieping met keuken, eettafel, zithoek, hal en toilet, met de maten bij de muren',
                caption:
                    'Het voorbeeld op deze pagina: een benedenverdieping met een woonkamer van 4,92 m breed. Het is dezelfde plattegrond als in de demo.',
            },
            stepsTitle: 'Een plattegrond tekenen in vier stappen',
            steps: [
                {
                    title: 'Teken de muren',
                    body: [
                        'Kies het muurgereedschap en klik van hoek naar hoek. Je ziet de lengte terwijl je tekent, en muren klikken vast op elkaar en op een raster van 10 cm. Houd Shift ingedrukt voor rechte lijnen en hoeken van 45°.',
                        'Klopt een maat nog niet precies? Selecteer de muur en typ de binnenmaat die je hebt gemeten. Stel ook de muurdikte in: in dit voorbeeld zijn de dikste muren 29 cm.',
                    ],
                    image: {
                        ...planImage('plan-walls'),
                        alt: 'Alleen de muren van de benedenverdieping, met bij elke muur de binnenmaat',
                        caption: 'Eerst alleen de muren. De maten zijn binnenmaten, van muur tot muur.',
                    },
                },
                {
                    title: 'Zet deuren, ramen en trap erin',
                    body: [
                        'Klik op een muur om er een deur of raam in te zetten en geef het de juiste breedte. Kies bij een deur aan welke kant hij hangt en waarheen hij opengaat: dat bepaalt waar straks een kast kan staan.',
                        'Een trap teken je door te slepen in de richting waarin hij omhoog gaat. Hij kan recht zijn, een kwartslag draaien of een spiltrap zijn.',
                    ],
                    image: {
                        ...planImage('plan-doors-windows'),
                        alt: 'Dezelfde plattegrond met draaideuren, een schuifdeur, ramen met gordijnen en een trap',
                        caption: 'De stippellijnen laten zien hoeveel ruimte een deur nodig heeft.',
                    },
                },
                {
                    title: 'Richt de kamers in',
                    body: [
                        'Sleep meubels uit de bibliotheek in je plattegrond en geef ze de maat van je eigen spullen. De bank in het voorbeeld is 220 bij 95 cm. Banken, bedden en kasten gaan vanzelf tegen de muur staan.',
                        'Met het meetgereedschap controleer je de looproutes. Groen betekent 90 cm of meer, oranje 60 tot 90 cm en rood minder dan 60 cm.',
                    ],
                },
                {
                    title: 'Bekijk hem in 3D en print hem op schaal',
                    body: [
                        'Schakel met één klik naar 3D om te zien hoe de ruimte aanvoelt. Is het goed, maak er dan een A3-blad van om te printen of als pdf op te slaan. Als de woning past, is dat op schaal 1:50: 2 cm op papier is 1 m in het echt.',
                    ],
                    image: {
                        src: '/landing/room-3d.webp',
                        width: 1600,
                        height: 1074,
                        alt: 'Dezelfde woning in 3D, met lage muren zodat je in de kamers kijkt',
                    },
                },
            ],
            tipsTitle: 'Zo meet je je huis goed op',
            tipsIntro: 'Een plattegrond is zo goed als de maten die erin staan. Hiermee voorkom je de meeste fouten.',
            tips: [
                {
                    title: 'Maak eerst een schets',
                    body: 'Loop met pen en papier door het huis en teken elke kamer ongeveer na. Schrijf de maten er meteen bij.',
                },
                {
                    title: 'Meet van muur tot muur',
                    body: 'Meet boven de plinten, in centimeters. Het programma rekent ook met binnenmaten, dus je kunt ze zo overnemen.',
                },
                {
                    title: 'Meet ook de diagonaal',
                    body: 'Zijn de twee diagonalen van een rechthoekige kamer even lang, dan is hij haaks. Zo niet, dan staat er een muur scheef.',
                },
                {
                    title: 'Vergeet de muurdikte niet',
                    body: 'Meet die in een deuropening. Sla je dit over, dan passen de kamers in je tekening niet goed naast elkaar.',
                },
                {
                    title: 'Meet deuren en ramen vanaf een hoek',
                    body: 'Noteer de afstand tot de hoek en de breedte. Schrijf bij ramen ook op hoe hoog de vensterbank zit.',
                },
                {
                    title: 'Noteer wat vastzit',
                    body: 'Radiatoren, leidingkokers, stopcontacten en de meterkast bepalen mee waar je meubels kunnen staan.',
                },
            ],
            faqTitle: 'Veelgestelde vragen',
            faq: [
                {
                    question: 'Is een plattegrond tekenen gratis?',
                    answer: 'Ja, InterieurPlanner is op dit moment gratis. Je kunt de editor zonder account proberen in de demo; je wijzigingen blijven dan in je browser. Met een gratis account bewaar je je plattegronden en kun je er op elke computer mee verder.',
                },
                {
                    question: 'Moet ik een programma installeren?',
                    answer: 'Nee, InterieurPlanner werkt in je browser. Tekenen gaat het best op een laptop of computer met een muis. Je kunt het ook op een telefoon of tablet openen, maar met een touchscreen zijn de mogelijkheden in de editor beperkt.',
                },
                {
                    question: 'Ik heb al een plattegrond van de makelaar. Moet ik die overtekenen?',
                    answer: 'Meestal niet. Importeer de afbeelding of pdf en de muren, deuren en ramen worden herkend. Dat werkt het best met een rechte tekening met effen zwarte muren. Meet daarna één bekende afstand na, zodat de schaal klopt.',
                },
                {
                    question: 'Kan ik meerdere verdiepingen tekenen?',
                    answer: 'Ja. Elke verdieping is een eigen plattegrond, en je bewaart ze samen in één project. Zo kun je ook varianten van dezelfde kamer naast elkaar houden.',
                },
                {
                    question: 'Kan ik de plattegrond gebruiken voor een vergunning?',
                    answer: 'Hij is bedoeld voor je inrichting en om plannen te bespreken. Voor een vergunning gelden eigen eisen aan tekeningen. Vraag je gemeente of architect wat er nodig is.',
                },
            ],
            finalTitle: 'Begin met een woning die er al staat',
            finalBody:
                'Open de demo, verschuif een muur en kijk wat er gebeurt. Wil je je eigen huis tekenen en bewaren, maak dan een gratis account.',
        },
        'en-US': {
            seoTitle: 'Draw a floor plan to scale, free and online | InterieurPlanner',
            description:
                'How to draw your own floor plan to scale: measure your home, then draw the walls, doors, windows and furniture. Free in your browser, and you can try it without an account.',
            link: 'Draw a floor plan',
            title: 'Draw your own floor plan, to scale',
            intro: 'A tape measure and a laptop will get you a long way. This page shows how to measure a home and draw it in four steps, using a real ground floor as the example.',
            hero: {
                ...planImage('plan-furnished'),
                alt: 'Floor plan of a ground floor with a kitchen, dining table, seating area, hall and toilet, with lengths along the walls',
                caption:
                    'The example on this page: a ground floor with a living room 4.92 m wide. It is the same plan as in the demo.',
            },
            stepsTitle: 'Draw a floor plan in four steps',
            steps: [
                {
                    title: 'Draw the walls',
                    body: [
                        'Pick the wall tool and click from corner to corner. You see the length as you draw, and walls snap to each other and to a 10 cm grid. Hold Shift for straight lines and 45° angles.',
                        'Is a length not quite right yet? Select the wall and type the inner length you measured. Set the wall thickness too: the thickest walls in this example are 29 cm.',
                    ],
                    image: {
                        ...planImage('plan-walls'),
                        alt: 'Only the walls of the ground floor, each with its inner length',
                        caption: 'Walls first. The lengths are inner lengths, from wall to wall.',
                    },
                },
                {
                    title: 'Add doors, windows and stairs',
                    body: [
                        'Click a wall to put a door or window in it, then set its width. For a door, choose the side it hangs on and the way it opens: that decides where a cabinet can go later.',
                        'Draw stairs by dragging in the direction they climb. They can be straight, take a quarter turn or be a spiral.',
                    ],
                    image: {
                        ...planImage('plan-doors-windows'),
                        alt: 'The same floor plan with hinged doors, a sliding door, windows with curtains and a staircase',
                        caption: 'The dashed lines show how much room a door needs.',
                    },
                },
                {
                    title: 'Furnish the rooms',
                    body: [
                        'Drag furniture from the library onto your plan and give it the size of your own pieces. The sofa in the example is 220 by 95 cm. Sofas, beds and cabinets line up against the wall by themselves.',
                        'Check the walkways with the measuring tool. Green means 90 cm or more, amber 60 to 90 cm and red less than 60 cm.',
                    ],
                },
                {
                    title: 'See it in 3D and print it to scale',
                    body: [
                        'Switch to 3D with one click to see how the space feels. Once you are happy with it, turn it into an A3 sheet to print or save as PDF. If the home fits, that is at 1:50: 2 cm on paper is 1 m in real life.',
                    ],
                    image: {
                        src: '/landing/room-3d.webp',
                        width: 1600,
                        height: 1074,
                        alt: 'The same home in 3D, with low walls so you can look into the rooms',
                    },
                },
            ],
            tipsTitle: 'How to measure your home',
            tipsIntro: 'A floor plan is only as good as the measurements in it. These habits prevent most mistakes.',
            tips: [
                {
                    title: 'Make a sketch first',
                    body: 'Walk through the house with pen and paper and roughly draw each room. Write the measurements on it as you go.',
                },
                {
                    title: 'Measure from wall to wall',
                    body: 'Measure above the skirting boards, in centimetres. The editor works with inner lengths too, so you can enter them as they are.',
                },
                {
                    title: 'Measure the diagonals',
                    body: 'If both diagonals of a rectangular room are the same length, its corners are square. If not, one of the walls is at an angle.',
                },
                {
                    title: 'Include the wall thickness',
                    body: 'Measure it in a doorway. Skip this and the rooms in your drawing will not fit next to each other properly.',
                },
                {
                    title: 'Measure doors and windows from a corner',
                    body: 'Write down the distance to the corner and the width. For windows, note the height of the sill as well.',
                },
                {
                    title: 'Note what cannot move',
                    body: 'Radiators, pipe casings, sockets and the fuse box all affect where your furniture can go.',
                },
            ],
            faqTitle: 'Frequently asked questions',
            faq: [
                {
                    question: 'Is it free to draw a floor plan?',
                    answer: 'Yes, InterieurPlanner is free at the moment. You can try the editor in the demo without an account; your changes then stay in your browser. A free account saves your floor plans, so you can carry on with them on any computer.',
                },
                {
                    question: 'Do I need to install anything?',
                    answer: 'No, InterieurPlanner runs in your browser. Drawing works best on a laptop or computer with a mouse. You can open it on a phone or tablet too, but a touch screen gives you limited control in the editor.',
                },
                {
                    question: 'I already have a floor plan from the estate agent. Do I have to redraw it?',
                    answer: 'Usually not. Import the image or PDF and the walls, doors and windows are detected. This works best with a straight drawing that has solid black walls. Then measure one distance you know, so the scale is right.',
                },
                {
                    question: 'Can I draw more than one floor?',
                    answer: 'Yes. Each floor is its own plan, and you keep them together in one project. You can keep different versions of the same room that way too.',
                },
                {
                    question: 'Can I use the floor plan for a building permit?',
                    answer: 'It is meant for furnishing your home and discussing ideas. Permit drawings have their own requirements. Ask your local authority or architect what you need.',
                },
            ],
            finalTitle: 'Start with a home that is already there',
            finalBody:
                'Open the demo, move a wall and see what happens. To draw and save your own home, create a free account.',
        },
    },
};
