// A menu item whose page is not part of this app: the whole page is loaded from the Worker.
import { useEffect } from 'react';
import { LoadingRows } from '../../kit/states.tsx';

export function leaveTo(path: string) {
  return function Leave() {
    useEffect(() => { location.replace(path); }, []);
    return <LoadingRows label="Loading" />;
  };
}
