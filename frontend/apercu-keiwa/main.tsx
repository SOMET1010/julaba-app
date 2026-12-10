/**
 * Aperçu isolé du portefeuille KEIWA : la page « / » montre la maquette
 * appliquée (« un portefeuille qui rassure »). Aucun contexte applicatif
 * réel n'est monté — les stubs suffisent au mode démo (le composant ne
 * lit le réseau qu'en mode application).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import '../src/styles/fonts.css';
import './apercu.css';
import { ApercuKeiwa } from '../src/app/components/wallet/KeiwaV2';

createRoot(document.getElementById('root')!).render(
  <MemoryRouter>
    <ApercuKeiwa />
  </MemoryRouter>,
);
