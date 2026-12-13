import { FloorPlanEditor } from '@/components/FloorPlanEditor';
import { PublicNav } from '@/components/PublicNav';

// The editor without an account: anyone can start drawing, and the plan stays in this browser.
export const Editor = () => (
    <div className="flex h-dvh flex-col bg-background">
        <PublicNav fluid />
        <main className="min-h-0 flex-1">
            <FloorPlanEditor />
        </main>
    </div>
);
