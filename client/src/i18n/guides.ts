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

const image = (name: string, width: number, height: number) => ({ src: `/guides/${name}.webp`, width, height });
const planImage = (name: string) => image(name, 1600, 654);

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
                        'De tekening blijft licht op de achtergrond staan, zodat je kunt vergelijken. Kijk vooral naar de deuren. In dit voorbeeld klopten alle muren en ramen, maar kreeg de open doorgang naar de keuken een deur. Daar hebben we een schuifdeur van gemaakt.',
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
                    title: 'Let op deuren zonder kozijn',
                    body: 'Is een deur getekend als een open gat in de muur, zonder dunne lijnen erin, dan kan hij gemist worden.',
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
                    answer: 'Ja, met een gratis account. Koppel Claude of ChatGPT, geef de tekening en vraag om hem over te tekenen. Controleer daarna de maten, net als bij een import.',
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
                        'The drawing stays faintly in the background, so you can compare. Look at the doors in particular. In this example all walls and windows were right, but the open doorway to the kitchen was given a door. We turned that into a sliding door.',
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
                    title: 'Watch for doors without a frame',
                    body: 'A door drawn as an open gap in the wall, without thin lines in it, can be missed.',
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
                    answer: 'Yes, with a free account. Connect Claude or ChatGPT, give it the drawing and ask it to redraw it. Check the dimensions afterwards, as you would with an import.',
                },
            ],
            finalTitle: 'Try it with your own floor plan',
            finalBody: 'Open the demo, choose More and then Import drawing. A free account saves the result.',
        },
    },
};
