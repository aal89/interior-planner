import type { GuideId } from '@shared/routes';

import { SITE_URL } from '@/lib/app';
import type { Locale } from '@/lib/languages';

type GuideImage = { src: string; width: number; height: number; alt: string; caption?: string };

/** An exchange with an AI assistant: the question, what the assistant did in the plan, and its answer. */
type GuideChat = { user: string; tool: string; assistant: string };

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
    steps: { title: string; body: string[]; chat?: GuideChat; image?: GuideImage }[];
    tipsTitle: string;
    tipsIntro: string;
    tips: { title: string; body: string }[];
    faqTitle: string;
    faq: { question: string; answer: string }[];
    finalTitle: string;
    finalBody: string;
};

/** What to enter in an assistant to connect it. */
const CONNECTOR_URL = `${SITE_URL}/mcp`;

const image = (name: string, width: number, height: number) => ({ src: `/guides/${name}.webp`, width, height });
const planImage = (name: string) => image(name, 1600, 654);
const sceneImage = (name: string) => image(name, 1600, 838);
const sheetImage = (name: string) => image(name, 1600, 1116);
const listImage = (name: string) => image(name, 1600, 581);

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
    importFloorPlan: {
        'nl-NL': {
            seoTitle: 'Plattegrond importeren van makelaar of bouwtekening | InterieurPlanner',
            description:
                'Maak van een makelaarsplattegrond of bouwtekening (pdf of afbeelding) een plattegrond die je kunt aanpassen, inrichten en in 3D bekijken. Gratis in je browser.',
            link: 'Plattegrond importeren',
            title: 'Van makelaarsplattegrond naar eigen ontwerp',
            intro: 'Heb je al een plattegrond van de makelaar of een bouwtekening? Dan hoef je je huis niet opnieuw op te meten. Importeer de tekening, stel de schaal in en begin met inrichten.',
            hero: {
                ...image('import-furnished', 1600, 1241),
                alt: 'Ingerichte plattegrond van een appartement met woonkamer, keuken, badkamer en twee slaapkamers',
                caption: 'Dit appartement begon als een afbeelding. De muren, deuren en ramen komen uit de import.',
            },
            stepsTitle: 'Een plattegrond importeren in vier stappen',
            steps: [
                {
                    title: 'Kies de tekening',
                    body: [
                        'Kies in de editor Meer en dan Tekening importeren. Je kunt een pdf, PNG, JPG of WebP gebruiken. Heeft de pdf meer pagina’s, dan kies je de juiste.',
                        'Voor dit voorbeeld hebben we zelf een appartement getekend, in de stijl die makelaars vaak gebruiken.',
                    ],
                    image: {
                        ...image('import-drawing-nl', 1400, 1100),
                        alt: 'Plattegrond in makelaarsstijl met zwarte muren, kamernamen en maten',
                        caption: 'Zwarte muren, dunne lijnen voor deuren en ramen: zo’n tekening werkt het best.',
                    },
                },
                {
                    title: 'Stel de schaal in',
                    body: [
                        'De muren, deuren en ramen worden herkend en krijgen elk een kleur, zodat je meteen ziet of er iets ontbreekt.',
                        'Klik daarna op twee punten waarvan je de afstand weet en vul die in. Neem een lange maat, zoals de hele breedte van de woning: een klein foutje bij het klikken telt dan nauwelijks mee.',
                    ],
                    image: {
                        ...image('import-detected-nl', 1400, 1100),
                        alt: 'Dezelfde tekening met de herkende muren in groen, deuren in oranje en ramen in blauw, en een meetlijn over de hele breedte',
                        caption:
                            'Groen zijn muren, oranje deuren en doorgangen, blauw ramen. De stippellijn is de maat van 9,60 m die we invulden.',
                    },
                },
                {
                    title: 'Controleer het resultaat',
                    body: [
                        'De tekening blijft licht op de achtergrond staan, zodat je kunt vergelijken. Kijk vooral naar de deuren. In dit voorbeeld klopten alle muren, deuren en ramen. In de open doorgang naar de keuken hebben we later zelf een schuifdeur gezet.',
                        'Een muur verschuif je door hem te slepen. Ontbreekt er een deur of raam, klik dan op de muur om er een in te zetten.',
                    ],
                },
                {
                    title: 'Richt de woning in',
                    body: [
                        'Nu is het een gewone plattegrond. Kleur de vloeren, zet je meubels neer en bekijk het geheel in 3D.',
                    ],
                    image: {
                        ...image('import-3d', 1600, 1040),
                        alt: 'Hetzelfde appartement in 3D, van schuin boven, met meubels in alle kamers',
                    },
                },
            ],
            tipsTitle: 'Welke tekeningen werken goed?',
            tipsIntro:
                'De import zoekt naar effen, donkere muren. Hoe strakker de tekening, hoe minder je hoeft bij te werken.',
            tips: [
                {
                    title: 'Gebruik het originele bestand',
                    body: 'Een pdf of afbeelding uit de woningbrochure werkt beter dan een foto van een papieren afdruk.',
                },
                {
                    title: 'Zorg dat de tekening recht is',
                    body: 'De import herkent horizontale en verticale muren. Draai een scheve scan eerst recht. Schuine muren teken je zelf.',
                },
                {
                    title: 'Kies een groot formaat',
                    body: 'Op een klein plaatje zijn binnenmuren maar een paar pixels dik en vallen ze soms weg.',
                },
                {
                    title: 'Kijk welke kant deuren opengaan',
                    body: 'Sommige tekeningen laten alleen zien dat er een deur zit, niet hoe hij draait. De import kiest dan zelf een kant.',
                },
                {
                    title: 'Bouwtekening met arcering?',
                    body: 'Gearceerde of open muren worden niet goed herkend. Leg zo’n tekening op schaal onder je plattegrond en trek de muren over.',
                },
                {
                    title: 'Meet één muur na',
                    body: 'Maten in een brochure zijn soms afgerond. Meet een muur in het echt voordat je een kast op maat bestelt.',
                },
            ],
            faqTitle: 'Veelgestelde vragen',
            faq: [
                {
                    question: 'Kost het importeren iets?',
                    answer: 'Nee, InterieurPlanner is op dit moment gratis. Je kunt het importeren ook zonder account proberen in de demo.',
                },
                {
                    question: 'Wat als ik geen enkele maat weet?',
                    answer: 'Dan wordt de schaal geschat op basis van een gangbare muurdikte. Dat is een ruwe schatting. Meet later een deur of muur na en gebruik Plan herschalen; meubels die er al staan houden hun echte maat.',
                },
                {
                    question: 'Hoe gebruik ik een bouwtekening op schaal 1:50 of 1:100?',
                    answer: 'Kies in het menu Meer voor Tekening als onderlegger. Bij een pdf geef je de schaal op die in het titelblok staat, waarna de tekening op ware grootte onder je plattegrond ligt en je eroverheen tekent.',
                },
                {
                    question: 'Kan ik een schets of foto gebruiken?',
                    answer: 'De muren worden dan meestal niet herkend. Als onderlegger om over te trekken kan het wel, als je er een bekende afstand in aanwijst.',
                },
                {
                    question: 'Kan een AI-assistent de tekening voor me overnemen?',
                    answer: 'Ja. Koppel Claude of ChatGPT aan je gratis account (bij ChatGPT heb je daar een zakelijk of Edu-abonnement voor nodig), geef de tekening en vraag om hem over te tekenen. Controleer daarna de maten, net als bij een import.',
                },
            ],
            finalTitle: 'Probeer het met je eigen plattegrond',
            finalBody:
                'Open de demo, kies Meer en dan Tekening importeren. Met een gratis account bewaar je het resultaat.',
        },
        'en-US': {
            seoTitle: 'Import a floor plan from an image or PDF | InterieurPlanner',
            description:
                'Turn an estate agent’s floor plan or an architect’s drawing (PDF or image) into a plan you can change, furnish and view in 3D. Free in your browser.',
            link: 'Import a floor plan',
            title: 'Turn an existing floor plan into your own design',
            intro: 'Do you already have a floor plan from the estate agent, or an architect’s drawing? Then there is no need to measure your home again. Import the drawing, set the scale and start furnishing.',
            hero: {
                ...image('import-furnished', 1600, 1241),
                alt: 'Furnished floor plan of an apartment with a living room, kitchen, bathroom and two bedrooms',
                caption: 'This apartment started as an image. The walls, doors and windows come from the import.',
            },
            stepsTitle: 'Import a floor plan in four steps',
            steps: [
                {
                    title: 'Choose the drawing',
                    body: [
                        'In the editor, choose More and then Import drawing. You can use a PDF, PNG, JPG or WebP. If the PDF has several pages, pick the right one.',
                        'For this example we drew an apartment ourselves, in the style estate agents often use.',
                    ],
                    image: {
                        ...image('import-drawing-en', 1400, 1100),
                        alt: 'Floor plan in estate agent style with black walls, room names and dimensions',
                        caption: 'Black walls, thin lines for doors and windows: this kind of drawing works best.',
                    },
                },
                {
                    title: 'Set the scale',
                    body: [
                        'The walls, doors and windows are detected and each get a colour, so you can see right away if anything is missing.',
                        'Then click two points you know the distance between and enter it. Use a long distance, such as the full width of the home: a small slip while clicking then hardly matters.',
                    ],
                    image: {
                        ...image('import-detected-en', 1400, 1100),
                        alt: 'The same drawing with the detected walls in green, doors in orange and windows in blue, and a measuring line across the full width',
                        caption:
                            'Green is walls, orange doors and doorways, blue windows. The dashed line is the 9.60 m we entered.',
                    },
                },
                {
                    title: 'Check the result',
                    body: [
                        'The drawing stays faintly in the background, so you can compare. Look at the doors in particular. In this example all walls, doors and windows were right. We later put a sliding door in the open doorway to the kitchen ourselves.',
                        'Drag a wall to move it. If a door or window is missing, click the wall to add one.',
                    ],
                },
                {
                    title: 'Furnish the home',
                    body: [
                        'From here on it is a normal floor plan. Colour the floors, place your furniture and look at the whole home in 3D.',
                    ],
                    image: {
                        ...image('import-3d', 1600, 1040),
                        alt: 'The same apartment in 3D, seen from above at an angle, with furniture in every room',
                    },
                },
            ],
            tipsTitle: 'Which drawings work well?',
            tipsIntro: 'The import looks for solid, dark walls. The cleaner the drawing, the less there is to correct.',
            tips: [
                {
                    title: 'Use the original file',
                    body: 'A PDF or image from the property brochure works better than a photo of a printout.',
                },
                {
                    title: 'Make sure the drawing is straight',
                    body: 'The import detects horizontal and vertical walls. Straighten a tilted scan first. Draw angled walls yourself.',
                },
                {
                    title: 'Pick a large size',
                    body: 'In a small picture, inner walls are only a few pixels thick and sometimes disappear.',
                },
                {
                    title: 'Check which way doors open',
                    body: 'Some drawings only show that there is a door, not which way it swings. The import then picks a side for you.',
                },
                {
                    title: 'Hatched architect’s drawing?',
                    body: 'Hatched or outlined walls are not detected well. Lay a drawing like that under your plan, to scale, and trace the walls.',
                },
                {
                    title: 'Measure one wall yourself',
                    body: 'Dimensions in a brochure are sometimes rounded. Measure the real wall before you order a fitted cabinet.',
                },
            ],
            faqTitle: 'Frequently asked questions',
            faq: [
                {
                    question: 'Does importing cost anything?',
                    answer: 'No, InterieurPlanner is free at the moment. You can also try importing in the demo, without an account.',
                },
                {
                    question: 'What if I do not know any of the dimensions?',
                    answer: 'The scale is then estimated from a typical wall thickness. That is a rough guess. Measure a door or wall later and use Rescale plan; furniture you have already placed keeps its real size.',
                },
                {
                    question: 'How do I use an architect’s drawing at 1:50 or 1:100?',
                    answer: 'In the More menu, choose Drawing underneath. For a PDF, enter the scale given in its title block. The drawing then lies under your plan at its real size, and you draw over it.',
                },
                {
                    question: 'Can I use a sketch or a photo?',
                    answer: 'The walls are usually not detected then. You can still lay it under your plan to trace, as long as you can point out one distance you know.',
                },
                {
                    question: 'Can an AI assistant copy the drawing for me?',
                    answer: 'Yes. Connect Claude or ChatGPT to your free account (ChatGPT needs a business or Edu plan for this), give it the drawing and ask it to redraw it. Check the dimensions afterwards, as you would with an import.',
                },
            ],
            finalTitle: 'Try it with your own floor plan',
            finalBody: 'Open the demo, choose More and then Import drawing. A free account saves the result.',
        },
    },
    roomIn3d: {
        'nl-NL': {
            seoTitle: 'Kamer inrichten in 3D: gratis en online | InterieurPlanner',
            description:
                'Richt je kamer in 3D in, met je eigen maten en meubels. Teken in 2D, schakel met één klik naar 3D en loop op ooghoogte door je huis. Gratis in je browser.',
            link: 'Kamer inrichten in 3D',
            title: 'Richt je kamer in en loop er in 3D doorheen',
            intro: 'Op een plattegrond zie je of de bank past. In 3D zie je hoe het voelt als hij er staat. Je tekent in 2D en schakelt met één klik om, zonder iets te installeren.',
            hero: {
                ...sceneImage('3d-living'),
                alt: 'Woonkamer in 3D op ooghoogte, met een witte bank, een schilderij, een piano, een boekenkast en een schuifpui naar de tuin',
                caption: 'De woonkamer uit onze demo. Je kunt er zelf doorheen lopen, ook zonder account.',
            },
            stepsTitle: 'Van plattegrond naar 3D in vier stappen',
            steps: [
                {
                    title: 'Teken je kamer op maat',
                    body: [
                        'Begin in 2D: teken de muren met de maten die je hebt opgemeten en zet deuren en ramen erin. De 3D-weergave maak je niet apart, die volgt vanzelf uit je plattegrond.',
                        'Eén kamer is genoeg. Teken je de kamers ernaast ook, dan zie je straks hoe ze in elkaar overlopen.',
                    ],
                    image: {
                        ...planImage('plan-furnished'),
                        alt: 'Plattegrond van een benedenverdieping met zithoek, eettafel en keuken',
                        caption: 'Dezelfde benedenverdieping in 2D, van bovenaf getekend.',
                    },
                },
                {
                    title: 'Zet je meubels neer',
                    body: [
                        'Sleep meubels uit de bibliotheek en geef ze de breedte, diepte en hoogte van je eigen spullen. Kies ook de kleuren, de vloer en de afwerking van de wanden: verf, behang, panelen of tegels.',
                        'Juist de hoogte telt in 3D. Een kast van 2 meter hoog maakt een kamer heel anders dan een dressoir van 80 cm, terwijl ze op een plattegrond bijna hetzelfde lijken.',
                    ],
                },
                {
                    title: 'Schakel naar 3D',
                    body: [
                        'Klik op 3D en je ziet het huis van schuin boven. Sleep om te draaien en scroll om dichterbij te komen. Zitten de muren in de weg, maak ze dan met één knop laag.',
                        'Staat er iets niet goed? Ga terug naar 2D, verschuif het en schakel weer om.',
                    ],
                    image: {
                        ...sceneImage('3d-overview'),
                        alt: 'De benedenverdieping in 3D van schuin boven, met keuken, wenteltrap, eettafel en zithoek',
                        caption: 'Hier zie je in één keer hoe keuken, eettafel en zithoek bij elkaar staan.',
                    },
                },
                {
                    title: 'Loop erdoorheen',
                    body: [
                        'Klik op het poppetje en je staat op ooghoogte in de kamer. Kijk rond met de muis en loop met W, A, S en D of de pijltjestoetsen. Ga bijvoorbeeld bij de bank staan en kijk naar de keuken.',
                    ],
                    image: {
                        ...sceneImage('3d-kitchen'),
                        alt: 'Vanuit de zithoek gezien in 3D: een eettafel met stoelen, daarachter het kookeiland en rechts een fauteuil',
                        caption: 'Vanuit de zithoek kijk je over de eettafel naar de keuken.',
                    },
                },
            ],
            tipsTitle: 'Waar let je op in 3D?',
            tipsIntro: 'Loop deze punten langs voordat je iets koopt of verplaatst.',
            tips: [
                {
                    title: 'Wat zie je als je binnenkomt?',
                    body: 'Ga in de deuropening staan. Het eerste wat je ziet, bepaalt voor een groot deel hoe de kamer overkomt.',
                },
                {
                    title: 'Hoge kasten',
                    body: 'Kijk of een hoge kast geen licht wegneemt of te dicht op een doorgang staat.',
                },
                {
                    title: 'Meubels voor het raam',
                    body: 'Vergelijk de rugleuning met de vensterbank. Zet die eerst op de juiste hoogte, anders klopt het beeld niet.',
                },
                {
                    title: 'Het uitzicht vanaf de bank',
                    body: 'Ga staan waar je straks zit en kijk rond. Zie je de tuin, de tv of juist het aanrecht?',
                },
                {
                    title: 'Kleur op een hele wand',
                    body: 'Op een staaltje lijkt een kleur vaak lichter dan op een hele wand. Probeer er in 3D een paar uit.',
                },
                {
                    title: 'Meet looproutes in 2D',
                    body: 'In 3D loop je dwars door meubels heen. Of je er echt langs kunt, zie je met het meetgereedschap in 2D: houd 90 cm aan.',
                },
            ],
            faqTitle: 'Veelgestelde vragen',
            faq: [
                {
                    question: 'Is een kamer inrichten in 3D gratis?',
                    answer: 'Ja, InterieurPlanner is op dit moment gratis, ook de 3D-weergave. In de demo probeer je het zonder account. Met een gratis account bewaar je je plattegronden.',
                },
                {
                    question: 'Moet ik iets installeren?',
                    answer: 'Nee. Het werkt in de browser, zolang die 3D ondersteunt. Alle gangbare browsers van nu doen dat.',
                },
                {
                    question: 'Werkt het op een telefoon of tablet?',
                    answer: 'Je kunt het huis in 3D bekijken, draaien en inzoomen. Tekenen en rondlopen gaan het best op een computer met muis en toetsenbord.',
                },
                {
                    question: 'Ziet het eruit als een foto?',
                    answer: 'Nee. Het is een helder model met zonlicht en schaduw, zonder plafond. Het is bedoeld om te zien of de indeling, de maten en de kleuren kloppen.',
                },
                {
                    question: 'Kan ik mijn eigen meubels gebruiken?',
                    answer: 'Je kunt elk meubel uit de bibliotheek de maten en de kleur van je eigen meubel geven. Met een AI-assistent kun je ook een meubel laten namaken van een foto.',
                },
                {
                    question: 'Hoe laat ik het aan iemand anders zien?',
                    answer: 'Deel een kijklink vanuit je account. Daarmee bekijkt iemand je plattegrond in 2D en 3D, ook op een telefoon en zonder account. Of zet een 3D-beeld op het presentatieblad en print het.',
                },
            ],
            finalTitle: 'Hoe ziet jouw kamer eruit in 3D?',
            finalBody: 'Loop eerst rond in de demo, of maak een gratis account en teken je eigen kamer.',
        },
        'en-US': {
            seoTitle: 'Design a room in 3D: free and online | InterieurPlanner',
            description:
                'Design your room in 3D with your own measurements and furniture. Draw in 2D, switch to 3D with one click and walk through your home at eye level. Free, in your browser.',
            link: 'Design a room in 3D',
            title: 'Furnish your room and walk through it in 3D',
            intro: 'A floor plan tells you whether the sofa fits. In 3D you see what the room feels like once it is there. You draw in 2D and switch with one click, with nothing to install.',
            hero: {
                ...sceneImage('3d-living'),
                alt: 'A living room in 3D at eye level, with a white sofa, a painting, a piano, a bookcase and a sliding door to the garden',
                caption: 'The living room from our demo. You can walk through it yourself, even without an account.',
            },
            stepsTitle: 'From floor plan to 3D in four steps',
            steps: [
                {
                    title: 'Draw your room to size',
                    body: [
                        'Start in 2D: draw the walls with the sizes you measured, then add doors and windows. There is no separate 3D model to build, because it follows from your floor plan.',
                        'One room is enough. If you draw the rooms next to it too, you will see how they run into each other.',
                    ],
                    image: {
                        ...planImage('plan-furnished'),
                        alt: 'Floor plan of a ground floor with a seating area, dining table and kitchen',
                        caption: 'The same ground floor in 2D, drawn from above.',
                    },
                },
                {
                    title: 'Place your furniture',
                    body: [
                        'Drag furniture from the library and give it the width, depth and height of your own pieces. Choose the colours, the floor and the wall finish too: paint, wallpaper, panelling or tiles.',
                        'Height is what counts in 3D. A cabinet 2 metres tall changes a room far more than an 80 cm sideboard, while on a floor plan the two look almost the same.',
                    ],
                },
                {
                    title: 'Switch to 3D',
                    body: [
                        'Click 3D and you see the home from above, at an angle. Drag to turn it and scroll to get closer. If the walls are in the way, one button makes them low.',
                        'Something in the wrong place? Go back to 2D, move it and switch again.',
                    ],
                    image: {
                        ...sceneImage('3d-overview'),
                        alt: 'The ground floor in 3D from above, with a kitchen, spiral staircase, dining table and seating area',
                        caption: 'You can see at once how the kitchen, dining table and seating area sit together.',
                    },
                },
                {
                    title: 'Walk through it',
                    body: [
                        'Click the walking figure and you stand in the room at eye level. Look around with the mouse and walk with W, A, S and D or the arrow keys. Try standing by the sofa and looking towards the kitchen.',
                    ],
                    image: {
                        ...sceneImage('3d-kitchen'),
                        alt: 'Seen from the seating area in 3D: a dining table with chairs, the kitchen island behind it and an armchair on the right',
                        caption: 'From the seating area you look across the dining table to the kitchen.',
                    },
                },
            ],
            tipsTitle: 'What should you look for in 3D?',
            tipsIntro: 'Go through these before you buy or move anything.',
            tips: [
                {
                    title: 'What do you see as you walk in?',
                    body: 'Stand in the doorway. The first thing you see does a lot to set the mood of the room.',
                },
                {
                    title: 'Tall cabinets',
                    body: 'Check that a tall cabinet does not block the light or stand too close to a doorway.',
                },
                {
                    title: 'Furniture under a window',
                    body: 'Compare the back of the sofa with the window sill. Set the sill to its real height first, or the picture will be wrong.',
                },
                {
                    title: 'The view from the sofa',
                    body: 'Stand where you will be sitting and look around. Do you see the garden, the TV or the kitchen sink?',
                },
                {
                    title: 'Colour on a whole wall',
                    body: 'A colour often looks lighter on a sample than on a whole wall. Try a few of them in 3D.',
                },
                {
                    title: 'Measure walkways in 2D',
                    body: 'In 3D you walk straight through furniture. To know whether you can really get past, use the measuring tool in 2D: aim for 90 cm.',
                },
            ],
            faqTitle: 'Frequently asked questions',
            faq: [
                {
                    question: 'Is designing a room in 3D free?',
                    answer: 'Yes, InterieurPlanner is free at the moment, including the 3D view. You can try it in the demo without an account. With a free account you can save your floor plans.',
                },
                {
                    question: 'Do I have to install anything?',
                    answer: 'No. It works in your browser, as long as that supports 3D. All common browsers today do.',
                },
                {
                    question: 'Does it work on a phone or tablet?',
                    answer: 'You can view the home in 3D, turn it and zoom in. Drawing and walking around work best on a computer with a mouse and keyboard.',
                },
                {
                    question: 'Does it look like a photo?',
                    answer: 'No. It is a clear model with sunlight and shadows, without a ceiling. It is meant to show whether the layout, sizes and colours work.',
                },
                {
                    question: 'Can I use my own furniture?',
                    answer: 'You can give any piece from the library the size and colour of your own. With an AI assistant you can also have a piece recreated from a photo.',
                },
                {
                    question: 'How do I show it to someone else?',
                    answer: 'Share a view-only link from your account. It lets someone see your plan in 2D and 3D, also on a phone and without an account. Or put a 3D view on the presentation sheet and print it.',
                },
            ],
            finalTitle: 'What does your room look like in 3D?',
            finalBody: 'Take a walk around the demo first, or create a free account and draw your own room.',
        },
    },
    aiFloorPlan: {
        'nl-NL': {
            seoTitle: 'Plattegrond maken met AI: Claude en ChatGPT | InterieurPlanner',
            description:
                'Laat Claude of ChatGPT je plattegrond tekenen en inrichten. Je zegt wat je wilt en krijgt een echte plattegrond op schaal, die je zelf kunt aanpassen en in 3D bekijkt.',
            link: 'Plattegrond maken met AI',
            title: 'Vertel wat je wilt, AI tekent je plattegrond',
            intro: 'Koppel InterieurPlanner aan je AI-assistent en ontwerp in gewone taal. Je krijgt geen plaatje, maar een plattegrond op schaal met echte muren en meubels, die je daarna zelf kunt aanpassen.',
            hero: {
                ...image('ai-furnished-nl', 1600, 868),
                alt: 'Ingerichte plattegrond van een woonkamer met open keuken, in handgetekende stijl',
                caption:
                    'Claude tekende deze plattegrond via de koppeling met InterieurPlanner. Het gesprek hieronder hebben we voor deze pagina kort uitgeschreven.',
            },
            stepsTitle: 'Van gesprek naar plattegrond',
            steps: [
                {
                    title: 'Koppel je assistent',
                    body: [
                        `Maak een gratis account bij InterieurPlanner. Voeg daarna in je assistent een eigen connector toe met het adres ${CONNECTOR_URL} en log in als daarom gevraagd wordt. Dat hoeft maar één keer.`,
                        'In Claude doe je dat op de pagina Connectors, met Add custom connector. In ChatGPT open je op de website Plugins en kies je Add custom MCP server. In de vragen onderaan lees je welk abonnement je nodig hebt.',
                    ],
                },
                {
                    title: 'Beschrijf de ruimte',
                    body: [
                        'Noem de maten die je weet en waar de ramen en deuren zitten. De rest vult je assistent in.',
                    ],
                    chat: {
                        user: 'Teken een woonkamer van 6 bij 4,5 meter met aan de oostkant een open keuken van 3 meter breed. Een groot raam op het zuiden, en een tuindeur in de keuken.',
                        tool: 'Muren, ramen, deuren en vloeren getekend',
                        assistant:
                            'De ruimte staat erop: een woonkamer van 27 m² met een visgraatvloer en een keuken van 13,5 m² met tegels, zonder muur ertussen. Zal ik hem inrichten?',
                    },
                    image: {
                        ...image('ai-room-nl', 1600, 868),
                        alt: 'Lege plattegrond van een woonkamer met visgraatvloer en een open keuken met tegels',
                    },
                },
                {
                    title: 'Laat hem inrichten',
                    body: [
                        'Zeg voor wie het is en wat je mooi vindt. Je assistent kiest meubels en zet ze op ware grootte neer.',
                    ],
                    chat: {
                        user: 'Richt het in voor een gezin van vier. Licht hout, een crèmekleurige bank en een eettafel voor zes.',
                        tool: '16 meubels geplaatst',
                        assistant:
                            'Klaar. De bank staat onder het raam met de tv ertegenover. De eettafel staat tussen de zithoek en de keuken, en aan het werkblok kun je met z’n tweeën zitten.',
                    },
                },
                {
                    title: 'Stuur bij in gewone taal',
                    body: [
                        'Is iets niet goed, dan zeg je dat. Je assistent past de plattegrond aan die er al is en begint niet opnieuw.',
                    ],
                    chat: {
                        user: 'Het is krap tussen de bank en de eettafel. Kan daar meer ruimte komen?',
                        tool: 'Eettafel gedraaid en verschoven',
                        assistant:
                            'Ik heb de tafel een kwartslag gedraaid en iets naar de keuken geschoven. De doorgang naast de bank is nu 100 cm in plaats van 75 cm.',
                    },
                },
                {
                    title: 'Werk het zelf af',
                    body: [
                        'De plattegrond staat gewoon in je project. Open hem in de editor, versleep een stoel, bekijk alles in 3D of maak er een presentatieblad van. Je kunt steeds wisselen tussen zelf tekenen en vragen.',
                    ],
                    image: {
                        ...image('ai-3d', 1600, 821),
                        alt: 'Dezelfde woonkamer met open keuken in 3D, van schuin boven',
                        caption: 'Dezelfde plattegrond in de 3D-weergave van de editor.',
                    },
                },
            ],
            tipsTitle: 'Wat kun je nog meer vragen?',
            tipsIntro: 'Een paar opdrachten om mee te beginnen. Hoe concreter je bent, hoe beter het resultaat.',
            tips: [
                {
                    title: '“Neem deze bouwtekening over”',
                    body: 'Geef een pdf of afbeelding. Je assistent legt hem op schaal onder de plattegrond en tekent de muren eroverheen.',
                },
                {
                    title: '“Maak dit meubel na”',
                    body: 'Laat een foto zien van een kast of stoel, met de maten erbij. Hij komt in de meubelbibliotheek en je kunt hem meteen neerzetten.',
                },
                {
                    title: '“Past er een bed van 180 breed?”',
                    body: 'Je assistent kent de maten van de kamer, de deuren en de ramen en kan het meteen proberen.',
                },
                {
                    title: '“Maak drie varianten”',
                    body: 'Vraag om een paar indelingen van dezelfde kamer, elk als eigen plattegrond in je project.',
                },
                {
                    title: '“Laat het er handgetekend uitzien”',
                    body: 'Potloodlijnen, met stift gekleurde vloeren en zonlicht door de ramen. Het voorbeeld hierboven is ook in zo’n stijl getekend.',
                },
                {
                    title: '“Zet alle meubels op een rij”',
                    body: 'Je krijgt een lijst met de meubels uit je plattegrond en hun maten, handig als je gaat winkelen.',
                },
            ],
            faqTitle: 'Veelgestelde vragen',
            faq: [
                {
                    question: 'Welk abonnement heb ik nodig?',
                    answer: 'InterieurPlanner is op dit moment gratis, ook met AI. Bij Claude kun je volgens Anthropic ook met een gratis account één eigen connector toevoegen. Bij ChatGPT noemt OpenAI de abonnementen Business, Enterprise en Edu, en werkt het alleen op de website. Dit hebben we in december 2026 nagekeken; het kan veranderen.',
                },
                {
                    question: 'Wat is het verschil met een AI-plaatje van een interieur?',
                    answer: 'Een gemaakt plaatje ziet er mooi uit, maar de maten kloppen niet en je kunt er niets in verschuiven. Hier tekent de AI in een echte editor: elke muur en elk meubel heeft een maat en je kunt alles aanpassen.',
                },
                {
                    question: 'Maakt AI ook fouten?',
                    answer: 'Ja. In ons voorbeeld vergat Claude eerst de spoelbak in de keuken. Kijk het resultaat dus na, en controleer de maten voordat je iets bestelt of verbouwt.',
                },
                {
                    question: 'Wat kan mijn assistent in mijn account zien?',
                    answer: 'Je projecten en plattegronden: hij kan ze bekijken, maken, aanpassen en verwijderen. In Instellingen zie je welke assistenten gekoppeld zijn en kun je ze weer loskoppelen.',
                },
                {
                    question: 'Kan ik het proberen zonder account?',
                    answer: 'De AI-koppeling heeft een account nodig, omdat je assistent de plattegrond in jouw project bewaart. De editor zelf kun je zonder account proberen in de demo.',
                },
            ],
            finalTitle: 'Wat wil jij laten tekenen?',
            finalBody: 'Maak een gratis account, koppel je assistent en beschrijf je eerste kamer.',
        },
        'en-US': {
            seoTitle: 'Make a floor plan with AI: Claude and ChatGPT | InterieurPlanner',
            description:
                'Let Claude or ChatGPT draw and furnish your floor plan. Say what you want and get a real plan, to scale, that you can change yourself and view in 3D.',
            link: 'Make a floor plan with AI',
            title: 'Say what you want, AI draws your floor plan',
            intro: 'Connect InterieurPlanner to your AI assistant and design in plain language. You do not get a picture but a floor plan to scale, with real walls and furniture that you can change yourself afterwards.',
            hero: {
                ...image('ai-furnished-en', 1600, 868),
                alt: 'Furnished floor plan of a living room with an open kitchen, in a hand-drawn style',
                caption:
                    'Claude drew this floor plan through the InterieurPlanner connector. We wrote out the conversation below, in short, for this page.',
            },
            stepsTitle: 'From conversation to floor plan',
            steps: [
                {
                    title: 'Connect your assistant',
                    body: [
                        `Create a free InterieurPlanner account. Then add a custom connector in your assistant with the address ${CONNECTOR_URL} and log in when asked. You only do this once.`,
                        'In Claude, go to the Connectors page and choose Add custom connector. In ChatGPT, open Plugins on the website and choose Add custom MCP server. The questions below say which subscription you need.',
                    ],
                },
                {
                    title: 'Describe the space',
                    body: [
                        'Give the dimensions you know and say where the windows and doors are. Your assistant fills in the rest.',
                    ],
                    chat: {
                        user: 'Draw a living room of 6 by 4.5 metres with an open kitchen, 3 metres wide, on the east side. A large window to the south, and a garden door in the kitchen.',
                        tool: 'Drew walls, windows, doors and floors',
                        assistant:
                            'The space is ready: a 27 m² living room with a herringbone floor and a 13.5 m² tiled kitchen, with no wall in between. Shall I furnish it?',
                    },
                    image: {
                        ...image('ai-room-en', 1600, 868),
                        alt: 'Empty floor plan of a living room with a herringbone floor and an open, tiled kitchen',
                    },
                },
                {
                    title: 'Have it furnished',
                    body: [
                        'Say who it is for and what you like. Your assistant picks furniture and places it at its real size.',
                    ],
                    chat: {
                        user: 'Furnish it for a family of four. Light wood, a cream sofa and a dining table for six.',
                        tool: '16 pieces placed',
                        assistant:
                            'Done. The sofa is under the window, facing the TV. The dining table stands between the seating area and the kitchen, and the worktop block has two seats.',
                    },
                },
                {
                    title: 'Adjust it in plain language',
                    body: [
                        'If something is not right, say so. Your assistant changes the plan that is already there and does not start over.',
                    ],
                    chat: {
                        user: 'It is tight between the sofa and the dining table. Can we have more room there?',
                        tool: 'Turned and moved the dining table',
                        assistant:
                            'I gave the table a quarter turn and moved it slightly towards the kitchen. The gap beside the sofa is now 100 cm instead of 75 cm.',
                    },
                },
                {
                    title: 'Finish it yourself',
                    body: [
                        'The plan is right there in your project. Open it in the editor, move a chair, see everything in 3D or turn it into a presentation sheet. You can keep switching between drawing and asking.',
                    ],
                    image: {
                        ...image('ai-3d', 1600, 821),
                        alt: 'The same living room with open kitchen in 3D, seen from above at an angle',
                        caption: 'The same floor plan in the editor’s 3D view.',
                    },
                },
            ],
            tipsTitle: 'What else can you ask?',
            tipsIntro: 'A few requests to start with. The more specific you are, the better the result.',
            tips: [
                {
                    title: '“Copy this architect’s drawing”',
                    body: 'Hand over a PDF or image. Your assistant lays it under the plan, to scale, and draws the walls over it.',
                },
                {
                    title: '“Recreate this piece of furniture”',
                    body: 'Show a photo of a cabinet or chair and give its size. It goes into the furniture library, ready to place.',
                },
                {
                    title: '“Does a 180 cm wide bed fit?”',
                    body: 'Your assistant knows the size of the room and where the doors and windows are, and can try it right away.',
                },
                {
                    title: '“Make three versions”',
                    body: 'Ask for a few layouts of the same room, each as its own floor plan in your project.',
                },
                {
                    title: '“Make it look hand-drawn”',
                    body: 'Pencil lines, floors coloured in with markers and sunlight through the windows. The example above is drawn in a style like that too.',
                },
                {
                    title: '“List all the furniture”',
                    body: 'You get a list of the furniture in your plan with its sizes, handy when you go shopping.',
                },
            ],
            faqTitle: 'Frequently asked questions',
            faq: [
                {
                    question: 'Which subscription do I need?',
                    answer: 'InterieurPlanner is free at the moment, AI included. According to Anthropic, you can add one custom connector to Claude with a free account too. For ChatGPT, OpenAI names the Business, Enterprise and Edu plans, and it only works on the website. We checked this in December 2026; it may change.',
                },
                {
                    question: 'How is this different from an AI picture of an interior?',
                    answer: 'A generated picture looks nice, but its dimensions are not right and you cannot move anything in it. Here the AI draws in a real editor: every wall and every piece of furniture has a size, and you can change all of it.',
                },
                {
                    question: 'Does AI make mistakes?',
                    answer: 'Yes. In our example, Claude first forgot the kitchen sink. So look the result over, and check the dimensions before you order or build anything.',
                },
                {
                    question: 'What can my assistant see in my account?',
                    answer: 'Your projects and floor plans: it can view, create, change and delete them. Settings shows which assistants are connected, and lets you disconnect them.',
                },
                {
                    question: 'Can I try it without an account?',
                    answer: 'The AI connection needs an account, because your assistant saves the floor plan in your project. You can try the editor itself without an account, in the demo.',
                },
            ],
            finalTitle: 'What would you like drawn?',
            finalBody: 'Create a free account, connect your assistant and describe your first room.',
        },
    },
    clientPresentation: {
        'nl-NL': {
            seoTitle: 'Interieurontwerp maken en presenteren | InterieurPlanner',
            description:
                'Presenteer je interieurontwerp op een verzorgd A3-blad: plattegrond op schaal, 3D-beeld en meubellijst, met je eigen logo. Print het of stuur een pdf of kijklink.',
            link: 'Interieurontwerp presenteren',
            title: 'Laat zien hoe je interieur eruit komt te zien',
            intro: 'Een plan in je hoofd is lastig uit te leggen, of het nu voor je partner, de aannemer of een klant is. Hier maak je van je plattegrond een presentatie op A3, met een 3D-beeld en een meubellijst. Werk je als ontwerper, dan zet je je eigen logo erbij.',
            hero: {
                ...sheetImage('sheet-nl'),
                alt: 'Presentatieblad op A3 met een gekleurde plattegrond, handgeschreven notities bij de meubels, een schaalbalk en een titelblok',
                caption: 'Een blad uit InterieurPlanner, met een verzonnen opdrachtgever en studio.',
            },
            stepsTitle: 'Van ontwerp naar presentatie',
            steps: [
                {
                    title: 'Kies hoe je tekening eruitziet',
                    body: [
                        'Open Stijl en geef de plattegrond de uitstraling van een handtekening: potloodlijnen, vloeren met markerstrepen, schaduw onder de meubels en zonlicht door de ramen. Je ziet meteen wat een instelling doet.',
                        'De tekening blijft op schaal. Verschuif je later een kast, dan verandert het blad vanzelf mee.',
                    ],
                },
                {
                    title: 'Schrijf erbij wat het is',
                    body: [
                        'Geef een meubel een merk, model, kleur en opmerking. Met één klik zet je die als handgeschreven notitie op de plattegrond, met een lijn naar het meubel. In het voorbeeld hierboven zie je dat bij de bank en het vloerkleed.',
                        'Je vult het één keer in. Dezelfde gegevens komen ook in de meubellijst.',
                    ],
                },
                {
                    title: 'Kies een beeld in 3D',
                    body: [
                        'Loop in 3D door het ontwerp tot je het beeld hebt dat je wilt laten zien en klik op de camera. Dat beeld komt op een eigen blad.',
                    ],
                    image: {
                        ...sheetImage('sheet-3d-nl'),
                        alt: 'Presentatieblad met een 3D-beeld van de woonkamer op ooghoogte en hetzelfde titelblok',
                        caption: 'Hetzelfde ontwerp, gezien vanaf de eettafel.',
                    },
                },
                {
                    title: 'Voeg de meubellijst toe',
                    body: [
                        'Alle meubels uit het ontwerp staan op een rij, met aantal, kleur, maat en opmerkingen. Je kunt de lijst ook als csv downloaden en in een spreadsheet openen, bijvoorbeeld om er prijzen bij te zetten.',
                    ],
                    image: {
                        ...listImage('sheet-list-nl'),
                        alt: 'Meubellijst op het presentatieblad met kolommen voor aantal, meubel, merk, model, kleur, maat en opmerkingen',
                    },
                },
                {
                    title: 'Print het, of stuur het op',
                    body: [
                        'Vul in het titelblok in wat je nodig hebt, zoals het project, het adres en je naam. Een opdrachtgever en logo kunnen er ook bij. Print de bladen op A3 of sla ze op als pdf.',
                        'Wil iemand liever zelf rondkijken, deel dan een kijklink. Die opent de plattegrond in 2D en 3D, ook op een telefoon en zonder account. Pas je iets aan, dan is dat daar vanzelf te zien.',
                    ],
                },
            ],
            tipsTitle: 'Tips om je ontwerp te laten zien',
            tipsIntro: 'Een goed blad helpt, maar het gesprek doet het werk.',
            tips: [
                {
                    title: 'Begin met de plattegrond',
                    body: 'Laat eerst zien waar alles staat. Daarna is het 3D-beeld veel sneller te begrijpen.',
                },
                {
                    title: 'Kies één sterk 3D-beeld',
                    body: 'Neem de plek waar de bewoners het vaakst zullen zijn, zoals de bank of de eettafel.',
                },
                {
                    title: 'Houd notities kort',
                    body: 'Schrijf op het blad alleen wat de ander moet weten. De rest past in de meubellijst.',
                },
                {
                    title: 'Zet erbij wat blijft',
                    body: 'Een notitie als “Bestaande keuken” voorkomt vragen over wat er wel en niet nieuw is.',
                },
                {
                    title: 'Verander het ter plekke',
                    body: 'Houd je laptop erbij. Vraagt iemand of de tafel gedraaid kan, dan draai je hem en kijken jullie samen.',
                },
                {
                    title: 'Print op ware grootte',
                    body: 'Kies 100% en niet “aanpassen aan pagina”. Alleen dan klopt de schaal en kun je op het blad meten.',
                },
            ],
            faqTitle: 'Veelgestelde vragen',
            faq: [
                {
                    question: 'Wat kost het?',
                    answer: 'InterieurPlanner is op dit moment gratis, ook als je het voor je werk gebruikt. In de demo kun je zonder account een presentatieblad maken.',
                },
                {
                    question: 'Staat er reclame van InterieurPlanner op het blad?',
                    answer: 'Nee. Op de bladen staan alleen de gegevens en het logo die jij invult. Een kijklink opent wel op onze website, met ons logo bovenaan.',
                },
                {
                    question: 'Op welke schaal staat de plattegrond?',
                    answer: 'Op 1:50 als de woning op A3 past. Is hij groter, dan kiest het programma een kleinere schaal en zet die op het blad. Er staat ook een schaalbalk bij.',
                },
                {
                    question: 'Kan ik een tekening van een architect of makelaar gebruiken?',
                    answer: 'Ja. Importeer de tekening en laat de muren overnemen, of leg hem onder je plattegrond en teken hem over. Controleer daarna altijd de maten.',
                },
                {
                    question: 'Kan iemand met de kijklink mijn ontwerp aanpassen?',
                    answer: 'Nee, met die link kun je alleen kijken. Je kunt het delen ook weer stoppen, dan werkt de link niet meer.',
                },
                {
                    question: 'Krijg ik er fotorealistische beelden mee?',
                    answer: 'Nee. De 3D-beelden zijn heldere modellen die indeling, maten en kleuren laten zien. Voor foto-echte beelden heb je een renderprogramma nodig.',
                },
            ],
            finalTitle: 'Maak je eigen presentatie',
            finalBody:
                'Open de demo en kies Presenteren in het menu Meer, of maak een gratis account en begin met je eigen plattegrond.',
        },
        'en-US': {
            seoTitle: 'Create an interior design presentation | InterieurPlanner',
            description:
                'Present your interior design on a polished A3 sheet: a floor plan to scale, a 3D view and an item list, with your own logo. Print it, or send a PDF or view link.',
            link: 'Present an interior design',
            title: 'Show how your interior will look',
            intro: 'A plan in your head is hard to explain, whether it is to your partner, a contractor or a client. Turn your floor plan into an A3 presentation with a 3D view and an item list. If you work as a designer, you can add your own logo.',
            hero: {
                ...sheetImage('sheet-en'),
                alt: 'A3 presentation sheet with a coloured floor plan, handwritten notes next to the furniture, a scale bar and a title block',
                caption: 'A sheet from InterieurPlanner, with a made-up client and studio.',
            },
            stepsTitle: 'From design to presentation',
            steps: [
                {
                    title: 'Choose how your drawing looks',
                    body: [
                        'Open Style and give the floor plan the look of a hand drawing: pencil lines, floors with marker strokes, shadows under the furniture and sunlight through the windows. You see right away what each setting does.',
                        'The drawing stays to scale. If you move a cabinet later, the sheet changes with it.',
                    ],
                },
                {
                    title: 'Say what everything is',
                    body: [
                        'Give a piece of furniture a brand, model, colour and note. One click puts them on the plan as a handwritten callout, with a line to the piece. In the example above, look at the sofa and the rug.',
                        'You enter it once. The same details also appear in the item list.',
                    ],
                },
                {
                    title: 'Pick a view in 3D',
                    body: [
                        'Walk through the design in 3D until you have the view you want to show, then click the camera. That view gets a sheet of its own.',
                    ],
                    image: {
                        ...sheetImage('sheet-3d-en'),
                        alt: 'Presentation sheet with a 3D view of the living room at eye level and the same title block',
                        caption: 'The same design, seen from the dining table.',
                    },
                },
                {
                    title: 'Add the item list',
                    body: [
                        'Every piece of furniture in the design is listed with its quantity, colour, size and notes. You can also download the list as a CSV file and open it in a spreadsheet, to add prices for example.',
                    ],
                    image: {
                        ...listImage('sheet-list-en'),
                        alt: 'Item list on the presentation sheet, with columns for quantity, item, brand, model, colour, size and notes',
                    },
                },
                {
                    title: 'Print it, or send it',
                    body: [
                        'Fill in what you need in the title block, such as the project, the address and your name. You can add a client and a logo too. Print the sheets on A3 or save them as a PDF.',
                        'If someone would rather look around, share a view-only link. It opens the plan in 2D and 3D, also on a phone and without an account. When you change something, it shows up there automatically.',
                    ],
                },
            ],
            tipsTitle: 'Tips for showing your design',
            tipsIntro: 'A good sheet helps, but the conversation does the work.',
            tips: [
                {
                    title: 'Start with the floor plan',
                    body: 'Show where everything goes first. After that, the 3D view is much easier to understand.',
                },
                {
                    title: 'Choose one strong 3D view',
                    body: 'Pick the spot where the people living there will spend the most time, such as the sofa or the dining table.',
                },
                {
                    title: 'Keep callouts short',
                    body: 'Only write what others need to know on the sheet. The rest fits in the item list.',
                },
                {
                    title: 'Say what stays',
                    body: 'A note such as “Existing kitchen” prevents questions about what is new and what is not.',
                },
                {
                    title: 'Change it on the spot',
                    body: 'Keep your laptop at hand. If someone asks whether the table can be turned, turn it and look together.',
                },
                {
                    title: 'Print at actual size',
                    body: 'Choose 100% and not “fit to page”. Only then is the scale right, so you can measure on the sheet.',
                },
            ],
            faqTitle: 'Frequently asked questions',
            faq: [
                {
                    question: 'What does it cost?',
                    answer: 'InterieurPlanner is free at the moment, also when you use it for work. In the demo you can make a presentation sheet without an account.',
                },
                {
                    question: 'Does the sheet advertise InterieurPlanner?',
                    answer: 'No. The sheets only show the details and the logo you fill in. A view-only link does open on our website, with our logo at the top.',
                },
                {
                    question: 'What scale is the floor plan?',
                    answer: '1:50 if the home fits on A3. If it is larger, the program picks a smaller scale and prints it on the sheet. There is a scale bar too.',
                },
                {
                    question: 'Can I use a drawing from an architect or estate agent?',
                    answer: 'Yes. Import the drawing and have the walls traced, or lay it under your floor plan and draw over it. Always check the dimensions afterwards.',
                },
                {
                    question: 'Can someone with the view-only link change my design?',
                    answer: 'No, that link is only for looking. You can also stop sharing, and then the link no longer works.',
                },
                {
                    question: 'Does it make photorealistic images?',
                    answer: 'No. The 3D views are clear models that show the layout, sizes and colours. For images that look like photos you need rendering software.',
                },
            ],
            finalTitle: 'Make your own presentation',
            finalBody:
                'Open the demo and choose Present in the More menu, or create a free account and start with your own floor plan.',
        },
    },
};
