// Matadi and Kinshasa use UTC+01 for current commercial journal records.
function activityDateRange(value) {
    if (typeof value !== 'string' || !/^[2-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
    const day = new Date(value+'T00:00:00.000Z');
    if (!Number.isFinite(+day) || day.toISOString().slice(0,10)!==value) return null;
    const start = new Date(+day-3600000);
    return {start,end:new Date(+start+86400000)};
}

const escapeActivitySearch = value => value.replace(/[\\%_]/g, '\\$&');
const categoryTypes = new Map([
    ['PRODUIT', ['PRODUIT','CREATION_PRODUIT','MODIF_PRODUIT','SUPPRESSION_PRODUIT']],
    ['DETTE', ['DETTE','DETTE_REGLEMENT']],
    ['VENTE', ['VENTE']],
    ['CONNEXION',['CONNEXION','DECONNEXION']],
]);
module.exports = {activityDateRange,escapeActivitySearch,categoryTypes};
