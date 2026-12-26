import type { ReactNode, ReactElement } from 'react';
import type { EditorProps } from './Workspace';
export function App(
  props: EditorProps & {
    index: number;
    changeClip: (index: number) => void;
    openSource: () => void;
    restoreSource: (revision: string) => void;
    pending: ReactNode;
    onError: (message: string) => ReactNode;
  },
): ReactElement;
