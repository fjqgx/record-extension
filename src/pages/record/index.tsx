
import React from 'react';
import { createRoot } from 'react-dom/client';
import { RecordComponent } from '../../components/record-components';
import '../../styles/theme.css';


const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<RecordComponent></RecordComponent>);
} else {
  // console.error("Root element with ID 'root' not found");
}
