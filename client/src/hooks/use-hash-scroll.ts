import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Scrolls to the element the address's #hash names: the router changes pages without doing so. */
export const useHashScroll = () => {
    const { hash } = useLocation();
    useEffect(() => {
        if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    }, [hash]);
};
