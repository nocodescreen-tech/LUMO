// One semantic icon per destination. Use the same icon in the menu and search.
import {
  LayoutDashboard, Briefcase, Target, Bell, Calculator, CalendarDays, ClipboardCheck,
  KeyRound, Banknote, Users2, UserCheck, Landmark, BookOpen, Coins, FileText, Wrench,
  Building2, LifeBuoy, ShieldCheck, ScrollText, Settings, ShoppingCart, Package,
  Users, UserPlus, Receipt, ShoppingBag, History, BarChart3, Wallet, Truck, CreditCard,
  Archive, User, Store, Palette, Cpu, CircleDollarSign, GlassWater,
} from 'lucide-react';

export const workspaceIcons = {
  '/':LayoutDashboard,'/executive':Briefcase,'/crm':Target,'/notifications':Bell,
  '/budgets':Calculator,'/leave':CalendarDays,'/expense-approvals':ClipboardCheck,
  '/access-governance':KeyRound,'/payroll':Banknote,'/hr':Users2,'/staff-assignments':UserCheck,
  '/treasury':Landmark,'/accounting':BookOpen,'/receivables':Coins,'/documents':FileText,
  '/bar':GlassWater,'/repairs':Wrench,'/inventory':Building2,'/support':LifeBuoy,'/superadmin':ShieldCheck,
  '/settings':Settings,'/activities':ScrollText,'/pos':ShoppingCart,'/products':Package,
  '/clients':Users,'/subusers':UserPlus,'/sales':Receipt,'/purchases':ShoppingBag,
  '/stock-history':History,'/stats':BarChart3,'/cash':Wallet,'/fournisseurs':Truck,
  '/dettes':CircleDollarSign,'/subscription':CreditCard
} as const;
export type WorkspacePath = keyof typeof workspaceIcons;

export const settingsSections = [
  {id:'profile',icon:User,fr:'Mon profil',en:'My profile',descriptionFr:'Nom, téléphone et photo',descriptionEn:'Name, phone and photo'},
  {id:'business',icon:Store,fr:'Entreprise',en:'Business',descriptionFr:'Coordonnées, devise et taux de change',descriptionEn:'Contact details, currency and exchange rate'},
  {id:'appearance',icon:Palette,fr:'Apparence',en:'Appearance',descriptionFr:'Thème, langue et confort de lecture',descriptionEn:'Theme, language and reading comfort'},
  {id:'modules',icon:Cpu,fr:'Modules et intégrations',en:'Modules and integrations',descriptionFr:'Fonctions accessibles dans l’espace',descriptionEn:'Features available in the workspace'},
  {id:'security',icon:ShieldCheck,fr:'Sécurité',en:'Security',descriptionFr:'Mot de passe et double authentification',descriptionEn:'Password and two-factor authentication'},
  {id:'backup',icon:Archive,fr:'Sauvegardes',en:'Backups',descriptionFr:'Exports chiffrés et historique',descriptionEn:'Encrypted exports and history'},
] as const;
export function visibleSettings(role?: string) {
  return settingsSections.filter(s=>s.id==='backup'?role==='admin':
    (s.id==='modules'||s.id==='security')?role==='admin'||role==='superadmin':true);
}
const historicalSettings:Record<string,string>={profil:'profile',equipe:'profile',securite:'security',theme:'appearance',devise:'business'};
export function settingsSection(hash:string, role?:string) {
  const wanted=hash.replace(/^#/,'');
  const id=historicalSettings[wanted]||wanted;
  return visibleSettings(role).find(section=>section.id===id)?.id||'profile';
}
export const searchable = (value:string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();

export const relatedSettings = [
  {path:'/notifications',fr:'Notifications',en:'Notifications',descriptionFr:'Consultez vos alertes et choisissez celles à recevoir.',descriptionEn:'Review alerts and choose which ones to receive.'},
  {path:'/subscription',fr:'Abonnement',en:'Subscription',descriptionFr:'Consultez votre offre, vos quotas et vos factures.',descriptionEn:'View your plan, usage limits and invoices.'},
  {path:'/support',fr:'Assistance',en:'Support',descriptionFr:'Créez une demande et suivez la réponse de LUMO.',descriptionEn:'Open a ticket and follow the response from LUMO.'},
  {path:'/access-governance',fr:'Accès et permissions',en:'Access and permissions',descriptionFr:'Gérez les rôles et les droits des collaborateurs.',descriptionEn:'Manage team roles and permissions.'},
  {path:'/documents',fr:'Documents commerciaux',en:'Commercial documents',descriptionFr:'Créez et retrouvez vos devis, factures et bons de livraison.',descriptionEn:'Create and find quotes, invoices and delivery notes.'},
] as const;
export type RelatedSettingsPath = typeof relatedSettings[number]['path'];
