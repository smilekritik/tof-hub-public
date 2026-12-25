'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {discoverRaidParameters, applyDiscoveredParameters} = require('./raid-parameter-discovery.cjs');

function reportFile({publicDir,repoRoot}) {
  const site = path.resolve(publicDir);
  const local = path.join(repoRoot,'apps/web/public');
  return site === path.resolve(local) ? path.join(repoRoot,'ignore','raid-parameter-discovery.json')
    : path.join(path.dirname(site),'pre-release','raid-parameter-discovery.json');
}
function projectRaidParameters(raids,rawRoot,options) {
  const report = discoverRaidParameters(raids,rawRoot,options);
  report.reviewed = options.reviewed || require('./raid-tactics.cjs').auditReviewedBindings(raids,rawRoot,options.read);
  if (!options.reportOnly) applyDiscoveredParameters(raids,report);
  const file = reportFile(options);
  // --check is read-only and never requires ephemeral diagnostics from a previous run.
  const writeReport = !options.check && !process.env.TOF_BASE_PUBLIC_DIR;
  if (writeReport) {
    fs.mkdirSync(path.dirname(file), {recursive:true});
    const tmp = file + '.' + process.pid + '.tmp';
    try {
      fs.writeFileSync(tmp,JSON.stringify(report,null,2)+'\n');
      fs.renameSync(tmp,file);
    } finally {
      fs.rmSync(tmp,{force:true});
    }
  }
  const count = key => report.variants.reduce((n,v) => n + v[key].length,0);
  console.log('Original Challenge parameters: %d variants; %d direct bindings, %d effect candidates, %d curve declarations%s',
    report.variants.length,count('automatic'),count('candidates'),count('declarations'),writeReport ? '; report: '+file : '');
  return report;
}
module.exports = {projectRaidParameters};
