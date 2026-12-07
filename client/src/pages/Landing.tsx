import { FloorPlanEditor } from '@/components/FloorPlanEditor';
import { PublicNav } from '@/components/PublicNav';

// The homepage is the editor itself: anyone can start drawing without an account.
export const Landing = () => (
    <div className="flex h-dvh flex-col bg-background">
        <PublicNav fluid />
        <main className="min-h-0 flex-1">
            <FloorPlanEditor />
        </main>
    </div>
);
