export type DotNotation<T> = {
    [K in keyof T]: T[K] extends object
        ? K extends string
            ? T[K] extends () => unknown
                ? `${K}`
                : `${K}` | `${K}.${DotNotation<T[K]>}`
            : never
        : K extends string
          ? `${K}`
          : never;
}[keyof T];

export type DotNotationValue<T, Path extends string> = Path extends `${infer Key}.${infer Rest}`
    ? Key extends keyof T
        ? DotNotationValue<T[Key], Rest>
        : never
    : Path extends keyof T
      ? T[Path]
      : never;

export const setPropertyDeep = <T, Path extends DotNotation<T>>(
    obj: T,
    path: Path,
    value: DotNotationValue<T, Path>,
): void => {
    const parts = path.split('.') as (keyof T)[];

    // biome-ignore lint/suspicious/noExplicitAny: we must use any in this case
    let current: any = obj;

    for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i]!;
        if (!(part in current)) {
            current[part] = {};
        }
        current = current[part];
    }

    current[parts[parts.length - 1]] = value;
};

export const getPropertyDeep = <T, Path extends DotNotation<T>>(obj: T, path: Path): DotNotationValue<T, Path> => {
    const parts = path.split('.') as (keyof T)[];

    // biome-ignore lint/suspicious/noExplicitAny: we must use any in this case
    let result: any = obj;

    for (let i = 0; i < parts.length; i++) {
        const part = parts[i]!;
        if (!(part in result)) {
            throw new Error('Property does not exist');
        }
        result = result[part];
    }

    return result;
};
