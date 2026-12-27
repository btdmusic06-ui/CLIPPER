import type { ReactNode, ReactElement } from 'react';
import type { EditorProps } from './Workspace';
export function App(
  props: EditorProps & {
    index: number;
    changeClip: (index: number) => void;
    pending: ReactNode;
    onError: (message: string) => ReactNode;
  },
): ReactElement;
