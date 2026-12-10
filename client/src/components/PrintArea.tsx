import { createPortal } from 'react-dom';

/**
 * A page laid out off-screen at its printed size, so whatever it holds (the plan canvas included)
 * is measured at that size. Printing shows it and nothing else; see the print rules in index.css.
 * Mount it while the thing it prints is open, then call `printPage`.
 */
export const PrintArea = ({
    width,
    minHeight,
    children,
}: {
    /** CSS length, e.g. `420mm`. */
    width: string;
    minHeight?: string;
    children: React.ReactNode;
}) =>
    createPortal(
        <div
            className="print-root bg-white text-black"
            style={{ position: 'fixed', left: '-100000px', top: 0, width, minHeight, colorScheme: 'light' }}
            aria-hidden="true"
        >
            {children}
        </div>,
        document.body,
    );

/** Print the mounted PrintArea on paper of `size` (CSS `@page` size, e.g. `A3 landscape`). */
export const printPage = (size: string, margin = '0') => {
    const style = document.createElement('style');
    style.textContent = `@page { size: ${size}; margin: ${margin}; }`;
    document.head.appendChild(style);
    const done = () => {
        style.remove();
        window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
};
