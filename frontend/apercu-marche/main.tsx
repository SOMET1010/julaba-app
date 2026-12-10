/**
 * Aperçu isolé du marché virtuel : la page « / » montre le parcours complet.
 * Aucun contexte applicatif réel n'est monté — les stubs suffisent au mode
 * démo (le composant ne lit le réseau qu'en mode application).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import '../src/styles/fonts.css';
import './apercu.css';
import { ApercuMarche } from '../src/app/components/marchand/MarcheVirtuelV2';

createRoot(document.getElementById('root')!).render(
  <MemoryRouter>
    <ApercuMarche />
  </MemoryRouter>,
);
