import { QueryConfig } from 'pg';

const sql = (strings: TemplateStringsArray, ...values: unknown[]): QueryConfig => {
    let text = '';
    // biome-ignore lint/suspicious/noExplicitAny: we must use any in this case
    const params: any = [];

    strings.forEach((str, i) => {
        text += str;

        if (i < values.length) {
            const value = values[i];

            if (Array.isArray(value)) {
                if (value.length === 0) {
                    // Edge case: empty array → produce "NULL" to avoid syntax errors
                    text += 'NULL';
                } else {
                    const placeholders = value.map((v) => {
                        params.push(v);
                        return `$${params.length}`;
                    });
                    text += placeholders.join(', ');
                }
            } else {
                params.push(value);
                text += `$${params.length}`;
            }
        }
    });

    return { text, values: params };
};

export default sql;
