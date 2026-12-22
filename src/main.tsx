import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary';
import {FeedbackProvider} from './components/ui/FeedbackSystem';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <FeedbackProvider>
      <App />
    </FeedbackProvider>
  </ErrorBoundary>
);
