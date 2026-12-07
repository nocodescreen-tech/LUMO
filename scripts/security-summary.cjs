// Publish counts and scan state, never secret values, source excerpts or raw paths.
const fs=require('node:fs'),path=require('node:path');
const [mode,root]=process.argv.slice(2),read=n=>JSON.parse(fs.readFileSync(path.join(root,'raw',n+'.json'),'utf8')),status=n=>Number(fs.readFileSync(path.join(root,'raw',n+'.status'),'utf8'));
const result={mode,commit:process.env.GITHUB_SHA||null,generatedAt:new Date().toISOString(),scans:[]};
let failed=false;
// Semgrep messages and spans may contain source, paths or credentials.
function errorCounts(errors) {
  const allowed = new Set(['Fatal error', 'FatalError', 'Lexical error', 'LexicalError',
    'Syntax error', 'Parse error', 'ParseError', 'PartialParsing', 'Partial parsing',
    'SemgrepError', 'InvalidRuleSchemaError', 'Invalid rule schema', 'Invalid YAML',
    'Timeout', 'OutOfMemory', 'StackOverflow', 'FixpointTimeout', 'MatchingError',
    'IncompatibleRule', 'MissingPlugin', 'Pattern parse error', 'Other syntax error']);
  const counts = {};
  for (const error of errors) {
    const raw = Array.isArray(error?.type) ? error.type[0] : error?.type;
    const key = allowed.has(raw) ? raw : 'unclassified';
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function record(name,fn){try{result.scans.push({name,...fn()})}catch{result.scans.push({name,state:'unavailable'});failed=true;}}
if(mode==='secrets'){for(const kind of ['git','dir'])record(kind,()=>{const n='gitleaks-'+kind,s=status(n),rows=read(n);if(!Array.isArray(rows)||![0,23].includes(s))throw Error();const rules={};for(const row of rows){const k=String(row.RuleID||'unknown');rules[k]=(rules[k]||0)+1;}if(s===23||rows.length)failed=true;return {state:rows.length?'review-required':'completed',findings:rows.length,rules};});}
else if(mode==='sast') {
  for (const kind of ['commercial','legacy']) {
    const n = 'semgrep-' + kind;
    if (kind === 'legacy' && !fs.existsSync(path.join(root,'raw',n+'.status'))) continue;
    record(kind, () => {
      const exitCode = status(n);
      if (!Number.isInteger(exitCode) || exitCode < 0 || exitCode > 255) throw Error();
      let report;
      try { report = read(n); } catch {}
      if (!Array.isArray(report?.results) || !Array.isArray(report?.errors)) {
        failed = true;
        return {state:'unavailable', exitCode};
      }
      const severity = {};
      for (const row of report.results) {
        const raw = row?.extra?.severity;
        const key = ['INFO','WARNING','ERROR','LOW','MEDIUM','HIGH','CRITICAL'].includes(raw) ? raw : 'UNKNOWN';
        severity[key] = (severity[key] || 0) + 1;
      }
      const hasIssues = exitCode !== 0 || report.results.length > 0 || report.errors.length > 0;
      if (hasIssues) failed = true;
      return {
        state: hasIssues ? 'review-required' : 'completed', exitCode,
        findings:report.results.length, severity, scannerErrors:report.errors.length,
        scannerErrorTypes:errorCounts(report.errors),
        scannedFiles:Array.isArray(report.paths?.scanned) ? report.paths.scanned.length : null,
      };
    });
  }
}
else if(mode==='sbom'){for(const kind of ['server','client'])record(kind,()=>{const r=read('sbom-'+kind);if(r.bomFormat!=='CycloneDX'||!Array.isArray(r.components))throw Error();return {state:'completed',components:r.components.length,format:r.bomFormat};});}
else throw Error('Unknown summary mode');
fs.writeFileSync(path.join(root,'summary',mode+'.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
if (mode === 'sast' && process.env.GITHUB_STEP_SUMMARY) {
  const rows = result.scans.map(scan => [
    scan.name, scan.state, scan.findings ?? 'n/a', scan.scannerErrors ?? 'n/a',
    Object.entries(scan.scannerErrorTypes ?? {}).map(([kind, count]) => kind + ': ' + count).join(', ') || '—',
    scan.exitCode ?? 'n/a',
  ].join(' | '));
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
    '### Semgrep qualification (aggregate only)',
    'Source | State | Findings | Scanner errors | Error categories | Scanner exit',
    '--- | --- | ---: | ---: | --- | ---:',
    ...rows, '',
  ].join('\n'));
}
if(failed)process.exitCode=1;
