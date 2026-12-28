import type { ReactNode, ReactElement } from 'react';
import type { EditorProps } from './Workspace';
import type { OpeningDetails } from './OpeningWorkspace';
export function App(
  props: EditorProps & {
    index: number;
    changeClip: (index: number) => void;
    pending: ReactNode;
    onOpening: (details: OpeningDetails) => ReactNode;
    onError: (message: string, details?: OpeningDetails | null) => ReactNode;
  },
): ReactElement;
