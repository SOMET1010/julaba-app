import { Navigate } from 'react-router';
import { useApp } from '../../contexts/AppContext';
import { BesoinsGrossiste } from './BesoinsGrossiste';
import { BesoinsSemiGrossiste } from './BesoinsSemiGrossiste';

/** Point d'entrée unique du besoin B2B, avec séparation stricte des rôles. */
export function ApprovisionnementB2B() {
  const { user } = useApp();
  if (user?.role !== 'marchand') return <Navigate to="/marchand" replace />;
  if (user.sousProfilMarchand === 'grossiste') return <BesoinsGrossiste />;
  if (user.sousProfilMarchand === 'demi_grossiste') return <BesoinsSemiGrossiste />;
  return <Navigate to="/marchand" replace />;
}
