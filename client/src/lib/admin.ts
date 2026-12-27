// Dates on the Admin pages, which are in English for everyone. Timestamps are unix seconds.

export function formatDateTime(unix: number) {
    return new Date(unix * 1000).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export function formatDate(unix: number) {
    return new Date(unix * 1000).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}
