const archiveUuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const digestPattern=/^[0-9a-f]{64}$/i;
const pendingReviewMs=2*60*60*1000;

type BackupRunEvidence={
 mode?:unknown;ownerId?:unknown;archiveId?:unknown;digest?:unknown;
 status?:unknown;createdAt?:unknown;finishedAt?:unknown;
};

export function backupRecoveryReference(run:BackupRunEvidence){
 if(run.mode!=='SCHEDULED'||typeof run.ownerId!=='number'||!Number.isSafeInteger(run.ownerId)||run.ownerId<1||
    typeof run.archiveId!=='string'||run.archiveId.length!==36||!archiveUuid.test(run.archiveId)||
    typeof run.digest!=='string'||run.digest.length!==64||!digestPattern.test(run.digest))return null;
 return {ownerId:run.ownerId,archiveId:run.archiveId.toLowerCase(),sha256:run.digest.toLowerCase()};
}
export type BackupRecoveryReference=NonNullable<ReturnType<typeof backupRecoveryReference>>;

export function recoveryCommand(reference:BackupRecoveryReference){
 const safe=backupRecoveryReference({mode:'SCHEDULED',ownerId:reference.ownerId,archiveId:reference.archiveId,digest:reference.sha256});
 if(!safe)return '';
 const {ownerId,archiveId,sha256}=safe;
 return `LUMO_VERIFY_REMOTE_ARCHIVE=true node scripts/verify-remote-archive.cjs --owner-id ${ownerId} --archive-id ${archiveId} --sha256 ${sha256}`;
}

export function backupNeedsReview(run:BackupRunEvidence,now=Date.now()){
 if(run.mode!=='SCHEDULED'||run.status!=='RUNNING'||run.finishedAt!=null||typeof run.createdAt!=='string')return false;
 const started=Date.parse(run.createdAt);
 return Number.isFinite(started)&&now-started>=pendingReviewMs;
}
