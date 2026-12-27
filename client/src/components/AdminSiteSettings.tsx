import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemSeparator,
    ItemTitle,
} from '@/components/ui/item';
import { http } from '@/lib/http';

// Part of the Admin pages, so its copy is hardcoded English — see DESIGN_PATTERNS.md.

interface SiteSettingsState {
    registration_enabled: boolean;
    registration_disabled_message: string;
    theme_toggle_enabled: boolean;
}

export function SiteSettingsSection() {
    const [settings, setSettings] = useState<SiteSettingsState | null>(null);
    const [loading, setLoading] = useState(false);
    const [messageValue, setMessageValue] = useState('');

    useEffect(() => {
        http.get<SiteSettingsState>('/api/admin/settings').then((res) => {
            if (res.ok) {
                setSettings(res.data);
                setMessageValue(res.data.registration_disabled_message);
            }
        });
    }, []);

    async function patchSettings(patch: Partial<SiteSettingsState>) {
        setLoading(true);
        const res = await http.patch('/api/admin/settings', patch);
        if (res.ok) {
            setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
            toast.success('Settings saved');
        } else {
            toast.error('Failed to save settings');
        }
        setLoading(false);
    }

    if (!settings) return <p className="text-sm text-muted-foreground">Loading…</p>;

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-sm font-semibold text-foreground">Site settings</h3>
                <p className="mt-1 text-sm text-muted-foreground">Global configuration for the site.</p>
            </div>

            {/* One panel, divided rows — the group owns the border, the items stay borderless. */}
            <ItemGroup className="gap-0 rounded-xl border border-border has-data-[size=sm]:gap-0">
                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Registration</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            Allow new users to create an account.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Switch
                            checked={settings.registration_enabled}
                            disabled={loading}
                            onCheckedChange={(checked) => patchSettings({ registration_enabled: checked })}
                        />
                    </ItemActions>
                </Item>

                <ItemSeparator className="my-0" />

                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Disabled message</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            Shown on the signup page when registration is off.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions className="flex-col sm:flex-row items-stretch sm:items-center">
                        <Input
                            value={messageValue}
                            onChange={(e) => setMessageValue(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') patchSettings({ registration_disabled_message: messageValue });
                            }}
                            disabled={loading}
                            className="w-full sm:w-72 text-xs h-8"
                            placeholder="Registration is currently closed."
                        />
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs shrink-0"
                            disabled={loading || messageValue === settings.registration_disabled_message}
                            onClick={() => patchSettings({ registration_disabled_message: messageValue })}
                        >
                            Save
                        </Button>
                    </ItemActions>
                </Item>

                <ItemSeparator className="my-0" />

                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Theme toggle</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            Light/dark/system switch in the navbar. Off forces the light theme for everyone, including
                            users already on dark.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Switch
                            checked={settings.theme_toggle_enabled}
                            disabled={loading}
                            onCheckedChange={(checked) => patchSettings({ theme_toggle_enabled: checked })}
                        />
                    </ItemActions>
                </Item>
            </ItemGroup>
        </div>
    );
}
