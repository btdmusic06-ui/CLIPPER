import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { StudioLaunch } from './components/StartSplash';

const root = document.getElementById('root');
if (!root) {
  throw new Error('CLIPEX Studio root element is missing');
}

createRoot(root).render(
  <StrictMode>
    <StudioLaunch Studio={App} />
  </StrictMode>,
);
