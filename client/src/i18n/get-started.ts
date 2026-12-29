import type { Locale } from '@/lib/languages';

type Image = { src: string; width: number; height: number; alt: string };

type Section = {
    /** Its #id in the address, the same in both languages. */
    id: string;
    title: string;
    intro: string;
    /** What to do, in order. */
    steps?: string[];
    image?: Image;
    /** What else there is to know or do. */
    points?: { title: string; body: string }[];
};

/** What the get started page (pages/GetStarted.tsx) says. Claim only what the editor does. */
type GetStartedContent = {
    title: string;
    intro: string;
    contents: string;
    tourTitle: string;
    tourBody: string;
    tourAction: string;
    aiTitle: string;
    aiBody: string;
    aiAction: string;
    enlarge: string;
    sections: Section[];
    ai: Section & {
        addressLabel: string;
        settingsLink: string;
        promptsTitle: string;
        prompts: string[];
    };
    shortcuts: { title: string; intro: string; keys: { keys: string; does: string }[] };
    helpTitle: string;
    helpBody: string;
    helpAction: string;
};

/** A screenshot of the editor in client/public/get-started, one per language. */
const shot = (name: string, alt: string, height = 1000): Image => ({
    src: `/get-started/${name}.webp`,
    width: 1600,
    height,
    alt,
});

export const GET_STARTED: Record<Locale, GetStartedContent> = {
    'en-US': {
        title: 'Get started',
        intro: 'What you can do with InterieurPlanner and how, from the first wall to a sheet for your client. Read it from top to bottom, or jump to what you need.',
        contents: 'On this page',
        tourTitle: 'Take the tour',
        tourBody: 'Six short steps through the editor, in the demo plan. Nothing you do there touches your own plans.',
        tourAction: 'Start the tour',
        aiTitle: 'Let AI draw for you',
        aiBody: 'Connect Claude or ChatGPT and say what you want. Your assistant draws and furnishes the plan.',
        aiAction: 'How to connect it',
        enlarge: 'Open the picture at full size',
        sections: [
            {
                id: 'first-plan',
                title: 'Make your first plan',
                intro: 'Plans live in projects. Make one project per home, renovation or client.',
                steps: [
                    'Go to Projects and choose New project. Give it a name you will recognise, such as the address.',
                    'Open the project and choose New plan. The editor opens with an empty plan.',
                    'Click the plan’s name at the top of the editor to change it, to “Ground floor” for example.',
                ],
                image: shot('project-en', 'A project with two plans, Ground floor and First floor', 500),
                points: [
                    {
                        title: 'Saving goes by itself',
                        body: 'Every change is saved to your account as you work. The toolbar says when it is done.',
                    },
                    {
                        title: 'One plan per floor or version',
                        body: 'Give each floor its own plan. Do the same to compare layouts of one room.',
                    },
                    {
                        title: 'Draw on a computer or tablet',
                        body: 'On a phone you can look at your plans, in 2D and 3D, but not change them.',
                    },
                ],
            },
            {
                id: 'draw',
                title: 'Draw walls, doors and windows',
                intro: 'Start with the walls: rooms, floors and the 3D view all follow from them. You see the lengths as you draw.',
                steps: [
                    'Pick the wall tool (W) and click where the first corner goes, then the next one. Hold Shift to lock to 45°.',
                    'Finish with a double-click, Enter or Esc.',
                    'Pick the door tool (D) or window tool (F) and click on a wall. A door opens towards the side your cursor is on.',
                    'Pick the stairs tool (S) and drag in the direction the stairs climb.',
                ],
                image: shot('draw-en', 'The walls of a ground floor being drawn with the wall tool'),
                points: [
                    {
                        title: 'Set the size first',
                        body: 'With the wall, door or window tool active, the toolbar has a field for the wall thickness or the width.',
                    },
                    {
                        title: 'No wall between two rooms?',
                        body: 'Turn on Open edge with the wall tool. It marks off an area without a wall, such as an open kitchen or a terrace.',
                    },
                    {
                        title: 'Name the rooms',
                        body: 'Pick the room names tool (T) and click in a room. Drag the name to move it.',
                    },
                ],
            },
            {
                id: 'edit',
                title: 'Change what is there',
                intro: 'With the select tool (V) you click something to open its panel, with everything you can set for it.',
                steps: [
                    'Click a wall and type the inner length you measured. The wall adjusts to it.',
                    'Drag a wall or one of its end points to move it. Doors and windows move along with their wall.',
                    'Press Delete to remove what is selected.',
                ],
                image: shot('edit-en', 'A selected wall with its panel: inner length, thickness, height and finish'),
                points: [
                    {
                        title: 'Doors and windows',
                        body: 'Choose hinged, double, sliding or pivot doors, and which way they open. Windows can have curtains or blinds.',
                    },
                    {
                        title: 'Wall finishes',
                        body: 'Give each side of a wall paint, wallpaper, panels or tiles. You see them in 3D.',
                    },
                    {
                        title: 'Made a mistake?',
                        body: 'Undo with ⌘Z, or Ctrl+Z on Windows. You can go many steps back.',
                    },
                ],
            },
            {
                id: 'furniture',
                title: 'Furnish the rooms',
                intro: 'The furniture library is under More, or press L. Everything in it has a real size, which you can change.',
                steps: [
                    'Search, or pick a category such as Living room or Kitchen.',
                    'Click a piece and then your plan, or drag it there. Cabinets, beds and sofas turn to stand against a wall.',
                    'Click the piece on your plan to set its size, colour and rotation.',
                ],
                image: shot('furniture-en', 'The furniture library beside a plan with a selected sofa'),
                points: [
                    {
                        title: 'Quicker placing',
                        body: 'Shift-click to place several of the same piece. R turns a piece, ⌘D or Ctrl+D duplicates it.',
                    },
                    {
                        title: 'Note what it is',
                        body: 'Fill in brand, model and colour under Specification. They go on the item list, and on the plan with Add callout.',
                    },
                    {
                        title: 'Your own furniture',
                        body: 'Your AI assistant can make a piece from a photo. You find it under Studio in the library.',
                    },
                ],
            },
            {
                id: 'finish',
                title: 'Add floors, notes and measurements',
                intro: 'These tools turn a drawing into a plan that explains itself.',
                image: shot('floors-en', 'The paint tool with its colours and floor patterns'),
                points: [
                    {
                        title: 'Floors and colours (B)',
                        body: 'Pick a colour and a pattern, such as planks, herringbone or tiles, and click in a room. The room has to be closed off by walls or open edges. Click furniture to colour that.',
                    },
                    {
                        title: 'Notes (N)',
                        body: 'Drag from what you want to point at to where the text goes, then type. The note looks written by hand.',
                    },
                    {
                        title: 'Measuring (M)',
                        body: 'Drag between two points to check a walkway. Green is 90 cm or more, amber 60 to 90 cm, red less than 60 cm.',
                    },
                ],
            },
            {
                id: 'style',
                title: 'Give it a hand-drawn look',
                intro: 'Choose More, Style to change how your plan is drawn. It changes nothing about the plan itself, and you can turn everything off again.',
                image: shot(
                    'style-en',
                    'A plan with pencil lines and marker-coloured floors, beside the style settings',
                ),
                points: [
                    {
                        title: 'Pencil',
                        body: 'Furniture, and the walls if you like, in graphite, charcoal, sepia or blue.',
                    },
                    { title: 'Marker', body: 'Floors look coloured in by hand, with streaks and darker edges.' },
                    {
                        title: 'Shadows and sunlight',
                        body: 'Shadows under the furniture add depth. Sunlight falls in through the windows in the outside walls.',
                    },
                ],
            },
            {
                id: 'view-3d',
                title: 'Look at it in 3D',
                intro: 'Click 3D at the left of the toolbar. Drag to turn, drag with the right button to move and scroll to zoom.',
                image: shot('3d-en', 'The same home in 3D, in its garden, seen from above'),
                points: [
                    {
                        title: 'Walk through it',
                        body: 'Choose the walking button at the bottom right and click to look around. Walk with W, A, S and D, and press Esc to stop.',
                    },
                    {
                        title: 'Low walls',
                        body: 'Lower the walls to see into every room at once.',
                    },
                    {
                        title: 'Heights',
                        body: 'Set the height of walls, doors and windows for the whole plan in the toolbar, or for one of them in its panel in 2D.',
                    },
                ],
            },
            {
                id: 'import',
                title: 'Start from an existing drawing',
                intro: 'Do you have a floor plan from an estate agent or architect? Then you do not have to draw it again.',
                steps: [
                    'Choose More, Import drawing and pick a PDF or image. It works best with a straight drawing with solid black walls.',
                    'Click two points you know the distance between and enter that distance, so the scale is right.',
                    'Choose Import. The walls, doors and windows are now in your plan. This replaces what was in it, but you can undo it.',
                ],
                image: {
                    src: '/guides/import-detected-en.webp',
                    width: 1400,
                    height: 1100,
                    alt: 'An imported drawing with the walls, doors and windows that were found',
                },
                points: [
                    {
                        title: 'Is the size not right?',
                        body: 'Choose More, Rescale plan, measure something you know the size of and type its real length.',
                    },
                    {
                        title: 'Rather trace it yourself',
                        body: 'With More, Drawing underneath, the drawing lies faintly under your plan, to scale, to draw over.',
                    },
                ],
            },
            {
                id: 'present',
                title: 'Present and share it',
                intro: 'Your plan is ready to show. You find all of this under More.',
                image: shot('present-en', 'The presentation sheet with the plan and a title block'),
                points: [
                    {
                        title: 'Presentation sheet',
                        body: 'Present puts your plan on A3 with a title block and your logo, and if you like a page with a 3D view and one with the item list. Print it or save it as PDF.',
                    },
                    {
                        title: 'Item list',
                        body: 'All the furniture with its sizes and specifications, to print or download as a spreadsheet (CSV).',
                    },
                    {
                        title: 'View link',
                        body: 'Share view link gives a link to look at the plan in 2D and 3D without an account, also on a phone. Nobody can change anything with it, and you can stop sharing at any time.',
                    },
                ],
            },
        ],
        ai: {
            id: 'ai',
            title: 'Work with an AI assistant',
            intro: 'InterieurPlanner works with your own AI assistant, such as Claude or ChatGPT. You say what you want in a chat, and your assistant draws it in your plan. You only connect it once.',
            steps: [
                'Copy the address below. You also find it in Settings, under AI assistants.',
                'In Claude, go to the Connectors page and choose Add custom connector. In ChatGPT, open Plugins on the website and choose Add custom MCP server.',
                'Paste the address, log in to InterieurPlanner when it asks and choose Allow.',
                'Ask your assistant to do something in InterieurPlanner. Name the project and plan it should work on.',
                'Keep the plan open in the editor: the changes show up there within seconds. Go on drawing yourself whenever you like.',
            ],
            addressLabel: 'The address for your assistant',
            settingsLink: 'See your connected assistants in Settings',
            promptsTitle: 'Things to ask',
            prompts: [
                'Make a project “Main Street 12” in InterieurPlanner and draw a living room of 6 by 4.5 metres with an open kitchen on the east side.',
                'Furnish the living room for a family of four. Light wood, a cream sofa and a dining table for six.',
                'It is tight between the sofa and the dining table. Can we have more room there?',
                'Copy this architect’s drawing into a new plan. (Add the PDF or picture.)',
                'Make this armchair as furniture for my InterieurPlanner. (Add a photo and the size.)',
                'Make my plan look hand-drawn, with evening sun through the windows.',
            ],
            image: {
                src: '/guides/ai-furnished-en.webp',
                width: 1600,
                height: 868,
                alt: 'A living room with an open kitchen, drawn and furnished by Claude',
            },
            points: [
                {
                    title: 'Which subscription?',
                    body: 'With Claude, a free account can add one custom connector. ChatGPT needs a Business, Enterprise or Edu plan. We checked this in December 2026; it may change.',
                },
                {
                    title: 'Be specific',
                    body: 'Give the sizes you know, who it is for and what you like. If something is not right, just say so.',
                },
                {
                    title: 'Check the result',
                    body: 'AI makes mistakes. Check the dimensions before you order or build anything. Undo in the editor also takes back changes your assistant made while the plan was open.',
                },
                {
                    title: 'What it can reach',
                    body: 'Your assistant can view, change and delete your projects and plans, and make furniture in the Studio. It cannot change your account or password. Disconnect it at any time in Settings.',
                },
            ],
        },
        shortcuts: {
            title: 'Keyboard shortcuts',
            intro: 'For the 2D view. On Windows, use Ctrl instead of ⌘.',
            keys: [
                { keys: 'V', does: 'Select' },
                { keys: 'W', does: 'Draw walls' },
                { keys: 'D', does: 'Doors' },
                { keys: 'F', does: 'Windows' },
                { keys: 'S', does: 'Stairs' },
                { keys: 'N', does: 'Notes' },
                { keys: 'B', does: 'Paint floors and furniture' },
                { keys: 'T', does: 'Room names' },
                { keys: 'M', does: 'Measure' },
                { keys: 'H', does: 'Pan' },
                { keys: 'L', does: 'Open or close the furniture library' },
                { keys: 'R', does: 'Turn the selected furniture or stairs' },
                { keys: '⌘ D', does: 'Duplicate the selected furniture' },
                { keys: 'Delete', does: 'Delete what is selected' },
                { keys: '⌘ Z', does: 'Undo' },
                { keys: '⇧ ⌘ Z', does: 'Redo' },
                { keys: 'Space', does: 'Hold and drag to move around' },
                { keys: 'Esc', does: 'Stop what you are drawing or placing' },
            ],
        },
        helpTitle: 'Still stuck?',
        helpBody: 'Ask us. We reply on the Support page.',
        helpAction: 'Go to Support',
    },
    'nl-NL': {
        title: 'Aan de slag',
        intro: 'Wat je met InterieurPlanner kunt en hoe het werkt, van de eerste muur tot een blad voor je klant. Lees het van boven naar beneden, of spring naar wat je nodig hebt.',
        contents: 'Op deze pagina',
        tourTitle: 'Volg de rondleiding',
        tourBody:
            'In zes korte stappen door de editor, in de demoplattegrond. Wat je daar doet, verandert niets aan je eigen plattegronden.',
        tourAction: 'Start de rondleiding',
        aiTitle: 'Laat AI voor je tekenen',
        aiBody: 'Koppel Claude of ChatGPT en zeg wat je wilt. Je assistent tekent de plattegrond en richt hem in.',
        aiAction: 'Zo koppel je hem',
        enlarge: 'Open de afbeelding op volledige grootte',
        sections: [
            {
                id: 'first-plan',
                title: 'Maak je eerste plattegrond',
                intro: 'Plattegronden zitten in projecten. Maak één project per woning, verbouwing of klant.',
                steps: [
                    'Ga naar Projecten en kies Nieuw project. Geef het een naam die je herkent, zoals het adres.',
                    'Open het project en kies Nieuwe plattegrond. De editor opent met een lege plattegrond.',
                    'Klik bovenin de editor op de naam van de plattegrond om die te wijzigen, bijvoorbeeld in “Begane grond”.',
                ],
                image: shot('project-nl', 'Een project met twee plattegronden, Begane grond en Eerste verdieping', 500),
                points: [
                    {
                        title: 'Opslaan gaat vanzelf',
                        body: 'Elke wijziging wordt tijdens het werken in je account bewaard. In de werkbalk zie je wanneer dat gebeurd is.',
                    },
                    {
                        title: 'Eén plattegrond per verdieping of variant',
                        body: 'Geef elke verdieping een eigen plattegrond. Doe dat ook als je indelingen van een kamer wilt vergelijken.',
                    },
                    {
                        title: 'Teken op een computer of tablet',
                        body: 'Op een telefoon kun je je plattegronden in 2D en 3D bekijken, maar niet aanpassen.',
                    },
                ],
            },
            {
                id: 'draw',
                title: 'Teken muren, deuren en ramen',
                intro: 'Begin met de muren: de kamers, de vloeren en de 3D-weergave volgen daaruit. Je ziet de lengtes terwijl je tekent.',
                steps: [
                    'Kies het muurgereedschap (W) en klik waar de eerste hoek komt, en dan de volgende. Houd Shift ingedrukt voor hoeken van 45°.',
                    'Stop met een dubbelklik, Enter of Esc.',
                    'Kies het gereedschap voor deuren (D) of ramen (F) en klik op een muur. Een deur gaat open naar de kant waar je cursor is.',
                    'Kies het trapgereedschap (S) en sleep in de richting waarin de trap omhoog gaat.',
                ],
                image: shot('draw-nl', 'De muren van een benedenverdieping, getekend met het muurgereedschap'),
                points: [
                    {
                        title: 'Stel eerst de maat in',
                        body: 'Bij het gereedschap voor muren, deuren en ramen staat in de werkbalk een veld voor de muurdikte of de breedte.',
                    },
                    {
                        title: 'Geen muur tussen twee ruimtes?',
                        body: 'Zet bij het muurgereedschap Open rand aan. Daarmee baken je een gebied af zonder muur, zoals een open keuken of een terras.',
                    },
                    {
                        title: 'Geef de kamers een naam',
                        body: 'Kies het gereedschap voor ruimtenamen (T) en klik in een kamer. Sleep de naam om hem te verplaatsen.',
                    },
                ],
            },
            {
                id: 'edit',
                title: 'Pas aan wat er staat',
                intro: 'Klik met het selectiegereedschap (V) op iets om het paneel te openen, met alles wat je ervan kunt instellen.',
                steps: [
                    'Klik op een muur en typ de binnenmaat die je hebt gemeten. De muur past zich aan.',
                    'Sleep een muur of een van de eindpunten om hem te verplaatsen. Deuren en ramen gaan met hun muur mee.',
                    'Druk op Delete om te verwijderen wat geselecteerd is.',
                ],
                image: shot(
                    'edit-nl',
                    'Een geselecteerde muur met zijn paneel: binnenmaat, dikte, hoogte en afwerking',
                ),
                points: [
                    {
                        title: 'Deuren en ramen',
                        body: 'Kies een draaideur, dubbele deur, schuifdeur of taatsdeur, en waarheen hij opengaat. Ramen kunnen gordijnen of jaloezieën krijgen.',
                    },
                    {
                        title: 'Wandafwerking',
                        body: 'Geef elke kant van een muur verf, behang, panelen of tegels. Je ziet ze in 3D.',
                    },
                    {
                        title: 'Foutje gemaakt?',
                        body: 'Maak het ongedaan met ⌘Z, of Ctrl+Z op Windows. Je kunt veel stappen terug.',
                    },
                ],
            },
            {
                id: 'furniture',
                title: 'Richt de kamers in',
                intro: 'De meubelbibliotheek staat onder Meer, of druk op L. Alles heeft een echte maat, die je kunt aanpassen.',
                steps: [
                    'Zoek een meubel, of kies een categorie zoals Woonkamer of Keuken.',
                    'Klik op een meubel en dan in je plattegrond, of sleep het erheen. Kasten, bedden en banken draaien vanzelf met hun rug naar de muur.',
                    'Klik op het meubel in je plattegrond om de maat, kleur en draaiing in te stellen.',
                ],
                image: shot('furniture-nl', 'De meubelbibliotheek naast een plattegrond met een geselecteerde bank'),
                points: [
                    {
                        title: 'Sneller plaatsen',
                        body: 'Shift-klik om hetzelfde meubel vaker neer te zetten. Met R draai je een meubel, met ⌘D of Ctrl+D maak je een kopie.',
                    },
                    {
                        title: 'Noteer wat het is',
                        body: 'Vul onder Specificatie merk, model en kleur in. Die komen op de meubellijst, en met Toelichting toevoegen ook in de plattegrond.',
                    },
                    {
                        title: 'Je eigen meubels',
                        body: 'Je AI-assistent kan een meubel maken van een foto. Je vindt het onder Studio in de bibliotheek.',
                    },
                ],
            },
            {
                id: 'finish',
                title: 'Voeg vloeren, notities en maten toe',
                intro: 'Met deze gereedschappen wordt je tekening een plattegrond die zichzelf uitlegt.',
                image: shot('floors-nl', 'Het kleurgereedschap met de kleuren en vloerpatronen'),
                points: [
                    {
                        title: 'Vloeren en kleuren (B)',
                        body: 'Kies een kleur en een patroon, zoals planken, visgraat of tegels, en klik in een kamer. De kamer moet dicht zijn, met muren of open randen. Klik op een meubel om dat te kleuren.',
                    },
                    {
                        title: 'Notities (N)',
                        body: 'Sleep van wat je wilt aanwijzen naar waar de tekst komt, en typ. De notitie ziet eruit alsof hij met de hand geschreven is.',
                    },
                    {
                        title: 'Meten (M)',
                        body: 'Sleep tussen twee punten om een looproute te controleren. Groen is 90 cm of meer, oranje 60 tot 90 cm en rood minder dan 60 cm.',
                    },
                ],
            },
            {
                id: 'style',
                title: 'Geef hem een handgetekende look',
                intro: 'Kies Meer, Stijl om te veranderen hoe je plattegrond getekend is. Aan de plattegrond zelf verandert niets, en je kunt alles weer uitzetten.',
                image: shot(
                    'style-nl',
                    'Een plattegrond met potloodlijnen en met marker gekleurde vloeren, naast de stijlinstellingen',
                ),
                points: [
                    {
                        title: 'Potlood',
                        body: 'Meubels, en als je wilt ook de muren, in grafiet, houtskool, sepia of blauw.',
                    },
                    {
                        title: 'Marker',
                        body: 'De vloeren lijken met de hand ingekleurd, met strepen en donkerdere randen.',
                    },
                    {
                        title: 'Schaduw en zonlicht',
                        body: 'Schaduw onder de meubels geeft diepte. Zonlicht valt naar binnen door de ramen in de buitenmuren.',
                    },
                ],
            },
            {
                id: 'view-3d',
                title: 'Bekijk het in 3D',
                intro: 'Klik links in de werkbalk op 3D. Sleep om te draaien, sleep met de rechterknop om te verschuiven en scroll om te zoomen.',
                image: shot('3d-nl', 'Dezelfde woning in 3D, in zijn tuin, van bovenaf'),
                points: [
                    {
                        title: 'Loop erdoorheen',
                        body: 'Kies rechtsonder de knop om rond te lopen en klik om rond te kijken. Lopen doe je met W, A, S en D, stoppen met Esc.',
                    },
                    {
                        title: 'Lage wanden',
                        body: 'Maak de wanden laag om in alle kamers tegelijk te kijken.',
                    },
                    {
                        title: 'Hoogtes',
                        body: 'Stel de hoogte van muren, deuren en ramen in voor de hele plattegrond in de werkbalk, of voor één ervan in het paneel in 2D.',
                    },
                ],
            },
            {
                id: 'import',
                title: 'Begin met een bestaande tekening',
                intro: 'Heb je een plattegrond van de makelaar of architect? Dan hoef je hem niet opnieuw te tekenen.',
                steps: [
                    'Kies Meer, Tekening importeren en kies een pdf of afbeelding. Dat werkt het best met een rechte tekening met effen zwarte muren.',
                    'Klik op twee punten waarvan je de afstand weet en vul die afstand in, zodat de schaal klopt.',
                    'Kies Importeren. De muren, deuren en ramen staan nu in je plattegrond. Dit vervangt wat erin stond, maar je kunt het ongedaan maken.',
                ],
                image: {
                    src: '/guides/import-detected-nl.webp',
                    width: 1400,
                    height: 1100,
                    alt: 'Een geïmporteerde tekening met de muren, deuren en ramen die zijn gevonden',
                },
                points: [
                    {
                        title: 'Klopt de maat niet?',
                        body: 'Kies Meer, Plan herschalen, meet iets waarvan je de maat weet en typ de echte lengte.',
                    },
                    {
                        title: 'Liever zelf overtekenen',
                        body: 'Met Meer, Tekening als onderlegger ligt de tekening licht en op schaal onder je plattegrond, om overheen te tekenen.',
                    },
                ],
            },
            {
                id: 'present',
                title: 'Presenteer en deel het',
                intro: 'Je plattegrond is klaar om te laten zien. Je vindt dit allemaal onder Meer.',
                image: shot('present-nl', 'Het presentatieblad met de plattegrond en een titelblok'),
                points: [
                    {
                        title: 'Presentatieblad',
                        body: 'Presenteren zet je plattegrond op A3 met een titelblok en je logo, en als je wilt een pagina met een 3D-beeld en een met de meubellijst. Print het of sla het op als pdf.',
                    },
                    {
                        title: 'Meubellijst',
                        body: 'Alle meubels met hun maten en specificaties, om te printen of als spreadsheet (csv) te downloaden.',
                    },
                    {
                        title: 'Kijklink',
                        body: 'Kijklink delen geeft een link om de plattegrond in 2D en 3D te bekijken zonder account, ook op een telefoon. Niemand kan er iets mee aanpassen, en je kunt altijd stoppen met delen.',
                    },
                ],
            },
        ],
        ai: {
            id: 'ai',
            title: 'Werk met een AI-assistent',
            intro: 'InterieurPlanner werkt met je eigen AI-assistent, zoals Claude of ChatGPT. Je zegt in een chat wat je wilt, en je assistent tekent het in je plattegrond. Koppelen hoeft maar één keer.',
            steps: [
                'Kopieer het adres hieronder. Je vindt het ook in Instellingen, onder AI-assistenten.',
                'In Claude ga je naar de pagina Connectors en kies je Add custom connector. In ChatGPT open je op de website Plugins en kies je Add custom MCP server.',
                'Plak het adres, log in bij InterieurPlanner als daarom gevraagd wordt en kies Toestaan.',
                'Vraag je assistent om iets te doen in InterieurPlanner. Noem het project en de plattegrond waar het om gaat.',
                'Houd de plattegrond open in de editor: de wijzigingen verschijnen daar binnen een paar seconden. Teken zelf verder wanneer je wilt.',
            ],
            addressLabel: 'Het adres voor je assistent',
            settingsLink: 'Bekijk je gekoppelde assistenten in Instellingen',
            promptsTitle: 'Dit kun je vragen',
            prompts: [
                'Maak in InterieurPlanner een project “Dorpsstraat 12” en teken een woonkamer van 6 bij 4,5 meter met aan de oostkant een open keuken.',
                'Richt de woonkamer in voor een gezin van vier. Licht hout, een crèmekleurige bank en een eettafel voor zes.',
                'Het is krap tussen de bank en de eettafel. Kan daar meer ruimte komen?',
                'Neem deze bouwtekening over in een nieuwe plattegrond. (Voeg de pdf of afbeelding toe.)',
                'Maak van deze fauteuil een meubel voor mijn InterieurPlanner. (Voeg een foto en de maten toe.)',
                'Laat mijn plattegrond er handgetekend uitzien, met avondzon door de ramen.',
            ],
            image: {
                src: '/guides/ai-furnished-nl.webp',
                width: 1600,
                height: 868,
                alt: 'Een woonkamer met open keuken, getekend en ingericht door Claude',
            },
            points: [
                {
                    title: 'Welk abonnement?',
                    body: 'Bij Claude kun je met een gratis account één eigen connector toevoegen. Voor ChatGPT heb je Business, Enterprise of Edu nodig. Dit hebben we in december 2026 nagekeken; het kan veranderen.',
                },
                {
                    title: 'Wees concreet',
                    body: 'Noem de maten die je weet, voor wie het is en wat je mooi vindt. Is iets niet goed, dan zeg je dat gewoon.',
                },
                {
                    title: 'Kijk het resultaat na',
                    body: 'AI maakt fouten. Controleer de maten voordat je iets bestelt of verbouwt. Met Ongedaan maken in de editor draai je ook wijzigingen terug die je assistent deed terwijl de plattegrond open stond.',
                },
                {
                    title: 'Waar hij bij kan',
                    body: 'Je assistent kan je projecten en plattegronden bekijken, wijzigen en verwijderen, en meubels maken in de Studio. Je account en wachtwoord kan hij niet wijzigen. Ontkoppelen kan altijd in Instellingen.',
                },
            ],
        },
        shortcuts: {
            title: 'Sneltoetsen',
            intro: 'Voor de 2D-weergave. Gebruik op Windows Ctrl in plaats van ⌘.',
            keys: [
                { keys: 'V', does: 'Selecteren' },
                { keys: 'W', does: 'Muren tekenen' },
                { keys: 'D', does: 'Deuren' },
                { keys: 'F', does: 'Ramen' },
                { keys: 'S', does: 'Trappen' },
                { keys: 'N', does: 'Notities' },
                { keys: 'B', does: 'Vloeren en meubels kleuren' },
                { keys: 'T', does: 'Ruimtenamen' },
                { keys: 'M', does: 'Meten' },
                { keys: 'H', does: 'Verschuiven' },
                { keys: 'L', does: 'De meubelbibliotheek openen of sluiten' },
                { keys: 'R', does: 'Het geselecteerde meubel of de trap draaien' },
                { keys: '⌘ D', does: 'Het geselecteerde meubel dupliceren' },
                { keys: 'Delete', does: 'Verwijderen wat geselecteerd is' },
                { keys: '⌘ Z', does: 'Ongedaan maken' },
                { keys: '⇧ ⌘ Z', does: 'Opnieuw' },
                { keys: 'Spatie', does: 'Ingedrukt houden en slepen om te verschuiven' },
                { keys: 'Esc', does: 'Stoppen met tekenen of plaatsen' },
            ],
        },
        helpTitle: 'Kom je er niet uit?',
        helpBody: 'Vraag het ons. Je krijgt antwoord op de Support-pagina.',
        helpAction: 'Naar Support',
    },
};
