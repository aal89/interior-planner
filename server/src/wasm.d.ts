/** Imported `with { type: 'file' }`: the path of the file, which a compiled binary carries inside it. */
declare module '*.wasm' {
    const path: string;
    export default path;
}
