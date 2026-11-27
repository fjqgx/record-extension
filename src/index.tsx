
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './app';
import './styles/theme.css';


const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
} else {
  // console.error("Root element with ID 'root' not found");
}


// navigator.mediaDevices