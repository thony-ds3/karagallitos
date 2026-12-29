import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Cocina from './pages/Cocina.jsx';
import './styles.css';

// La segunda ventana (monitor de cocina) se abre con #cocina
const Raiz = () => (window.location.hash === '#cocina' ? <Cocina /> : <App />);
createRoot(document.getElementById('root')).render(<Raiz />);
