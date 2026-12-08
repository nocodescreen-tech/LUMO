import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import { relatedSettings, workspaceIcons, type RelatedSettingsPath } from './workspaceNavigation';
import '../pages/service-commercial.css';
import { LoadFailure } from './LoadFailure';

export function RelatedSettingsHeader({ path, actions }: { path: RelatedSettingsPath; actions?: ReactNode }) {
  const { language } = useTranslation();
  const fr = language !== 'en';
  const item = relatedSettings.find(entry => entry.path === path)!;
  const Icon = workspaceIcons[path];
  return <header className="settings-linked-header">
    <Link className="settings-back-link" to="/settings"><ChevronLeft size={16} aria-hidden="true"/>{fr ? 'Paramètres' : 'Settings'}</Link>
    <div className="settings-page-header">
      <div className="settings-page-heading">
        <span className="settings-heading-icon"><Icon size={23} aria-hidden="true"/></span>
        <div><h1>{fr ? item.fr : item.en}</h1><p>{fr ? item.descriptionFr : item.descriptionEn}</p></div>
      </div>
      {actions && <div className="sa-row-actions">{actions}</div>}
    </div>
  </header>;
}

const loadingCopy: Record<RelatedSettingsPath, [string, string]> = {
  '/notifications':['Notifications indisponibles','Notifications unavailable'],
  '/subscription':['Abonnement indisponible','Subscription unavailable'],
  '/support':['Demandes d’assistance indisponibles','Support requests unavailable'],
  '/access-governance':['Droits des collaborateurs indisponibles','Team permissions unavailable'],
  '/documents':['Documents commerciaux indisponibles','Commercial documents unavailable'],
};
export function RelatedSettingsFailure({ path, onRetry }: { path: RelatedSettingsPath; onRetry: () => void }) {
  const { language } = useTranslation();
  const fr = language !== 'en';
  return <LoadFailure compact title={loadingCopy[path][fr ? 0 : 1]}
    description={fr ? 'Impossible de charger cette section pour le moment. Réessayez dans un instant.' : 'This section could not be loaded. Try again in a moment.'}
    onRetry={onRetry}/>;
}
