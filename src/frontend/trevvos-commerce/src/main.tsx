import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Connected } from './Connected';
import './styles.css';

const Root = import.meta.env.DEV && import.meta.env.MODE === 'connected' ? Connected : App;

createRoot(document.getElementById('root')!).render(<React.StrictMode><Root /></React.StrictMode>);
