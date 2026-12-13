import { FloorPlanEditor } from '@/components/FloorPlanEditor';
import { PublicNav } from '@/components/PublicNav';
import { useStudioFurniture } from '@/hooks/use-studio-furniture';

// The editor without an account: anyone can start drawing, and the plan stays in this browser.
// Someone who is logged in gets the Studio's furniture here too.
export const Editor = () => {
    const studio = useStudioFurniture();
    return (
        <div className="flex h-dvh flex-col bg-background">
            <PublicNav fluid />
            <main className="min-h-0 flex-1">{studio.ready && <FloorPlanEditor />}</main>
        </div>
    );
};
