import SetupGuide,{type SetupStep} from './SetupGuide';

export function showsWorkspaceSetup(plan:string[]|null|undefined,totalSales:number|undefined){
 return totalSales===0 || (totalSales===undefined&&Array.isArray(plan)&&plan.length===0);
}
export default function WorkspaceSetup({id,plan,products,sales}:{
 id:number;plan:string[]|null|undefined;products?:number;sales?:number;
}){
 if(!showsWorkspaceSetup(plan,sales))return null;
 const pos=Array.isArray(plan)?plan.includes('pos'):null;
 const steps:SetupStep[]=[
  {id:'business',title:['Vérifier l’entreprise et la devise','Review business and currency'],
   description:['Vérifiez le nom, la devise comptable et le taux avant une opération.','Check the name, accounting currency and exchange rate before recording transactions.'],
   action:{to:'/settings#business',label:['Vérifier','Review']}},
  {id:'products',title:['Préparer le catalogue','Set up the catalogue'],done:typeof products==='number'&&products>0,
   description:['Ajoutez un article avec son prix et sa devise.','Add an item with its price and currency.'],
   action:{to:'/products',label:['Ouvrir Produits','Open Products']}},
  {id:'checkout',title:['Préparer le point de vente','Prepare the point of sale'],
   description:pos===false?['Activez le Point de vente uniquement si vous utilisez une caisse.','Enable Point of sale only if you use a till.']:
    ['Choisissez l’emplacement puis ouvrez une caisse pour la première vente.','Choose a location, then open a register for your first sale.'],
   action:pos===false?{to:'/settings#modules',label:['Choisir les modules','Choose modules']}:{to:'/pos',label:['Ouvrir le POS','Open POS']}},
 ];
 return <SetupGuide id="workspace" hideForUser={id} title={['Préparer votre espace LUMO','Set up your LUMO workspace']}
  description={['Trois étapes avant la première vente. Aucune opération n’est créée par ce guide.','Three steps before your first sale. This guide never creates a transaction.']} steps={steps}/>;
}
