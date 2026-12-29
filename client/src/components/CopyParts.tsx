import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';

// Things to copy into an AI assistant: the address to connect it with, and examples of what to ask.

/** Copies `text`, and says so for a moment. */
export const CopyButton = ({ text, ...props }: { text: string } & React.ComponentProps<typeof Button>) => {
    const { t } = useLanguage();
    const [copied, setCopied] = useState(false);
    return (
        <Button
            variant="outline"
            onClick={() => {
                void navigator.clipboard.writeText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
            }}
            {...props}
        >
            {copied ? t.connections.copied : t.connections.copy}
        </Button>
    );
};

/** The address to add as a connector in an AI assistant. */
export const ConnectorAddress = () => {
    const { t } = useLanguage();
    const address = `${window.location.origin}/mcp`;
    return (
        <div className="flex gap-2">
            <Input
                readOnly
                value={address}
                aria-label={t.connections.address}
                className="font-mono text-xs"
                onFocus={(e) => e.target.select()}
            />
            <CopyButton text={address} />
        </div>
    );
};

/** Examples of what to ask an AI assistant, each to copy. */
export const PromptList = ({ prompts }: { prompts: string[] }) => (
    <ul className="space-y-2">
        {prompts.map((prompt) => (
            <li key={prompt} className="flex items-start gap-2 rounded-lg bg-muted p-2.5">
                <p className="flex-1 text-sm text-foreground">“{prompt}”</p>
                <CopyButton text={prompt} variant="ghost" size="xs" className="shrink-0" />
            </li>
        ))}
    </ul>
);
